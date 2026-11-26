import React, { useState, useEffect, useCallback } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.jsx'
import {
  Shield,
  CalendarDays,
  AlertTriangle,
  RotateCcw,
  Settings,
  Zap,
  Clock3,
  ShieldCheck,
  Circle,
  Lock,
} from 'lucide-react'
import Button from '../../components/Button.jsx'
import FormAlert from '../../components/auth/FormAlert.jsx'
import PlanUpgradeBanner from '../../components/billing/PlanUpgradeBanner.jsx'
import OwnerLayout from '../../components/vault/OwnerLayout.jsx'
import PageHeader from '../../components/vault/PageHeader.jsx'
import { LoadingState, ErrorState } from '../../components/vault/PageStates.jsx'
import usePlanAccess from '../../hooks/usePlanAccess.js'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { computeDmsView, dateLabel, formatCountdown, formatTimeInterval } from '../../vault/dmsLogic.js'
import {
  getDmsStatusApi,
  saveDmsConfigApi,
  checkInDmsApi,
  emergencyCheckInDmsApi,
  getDmsAuditLogsApi,
  getHandoverCasesApi,
} from '../../services/dmsService.js'


// Native <optgroup> labels only support plain text: browser/OS emoji render inconsistently.
// Show a consistent Lucide SVG alongside the native select while retaining keyboard
// navigation, accessible option groups, and existing numeric configuration values.
function DmsScheduleSelect({ id, value, onChange, children }) {
  const SelectedIcon = Number(value) <= 120
    ? Zap
    : Number(value) < 86400
      ? Clock3
      : ShieldCheck

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 13,
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'flex',
          alignItems: 'center',
          color: 'var(--color-primary, #0F6B52)',
          pointerEvents: 'none',
          zIndex: 1,
        }}
      >
        <SelectedIcon size={18} strokeWidth={1.9} />
      </span>
      <select
        id={id}
        value={value}
        onChange={onChange}
        style={{ paddingLeft: 42 }}
      >
        {children}
      </select>
    </div>
  )
}

export default function DeadMansSwitchPage() {
  const { language } = useLanguage()
  const isVi = language === 'vi'
  const { endSession } = useAuth()
  const { isPaidPlan, loadingPlan } = usePlanAccess()
  const isLockedFreePlan = !loadingPlan && !isPaidPlan
  const location = useLocation()

  // Real backend states
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState(null)
  const [dmsData, setDmsData] = useState(null)
  const [logs, setLogs] = useState([])
  const [handoverCases, setHandoverCases] = useState([])
  const [syncing, setSyncing] = useState(false)
  const [apiError, setApiError] = useState('')
  const [successToast, setSuccessToast] = useState('')
  const [clock, setClock] = useState(() => Date.now())
  const [simulatedOffsetMs, setSimulatedOffsetMs] = useState(0) // for presentation testing

  // Form states for config in seconds (matching backend schema: 60s interval, 60s grace default)
  const [formInterval, setFormInterval] = useState(60)
  const [formGrace, setFormGrace] = useState(60)
  const [isEditingConfig, setIsEditingConfig] = useState(false)

  // Live timer tick every 1 second
  useEffect(() => {
    const timerId = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timerId)
  }, [])

  // Auto-dismiss success toast
  useEffect(() => {
    if (successToast) {
      const t = setTimeout(() => setSuccessToast(''), 5000)
      return () => clearTimeout(t)
    }
  }, [successToast])

  // Map API audit logs to UI format (100% from backend, supporting all SQL check_in_type values)
  const mapAuditLogs = useCallback((apiLogs) => {
    if (!Array.isArray(apiLogs) || apiLogs.length === 0) {
      return []
    }
    return apiLogs.map((log) => {
      let title = isVi ? 'Xác thực nhịp tim' : 'Owner Heartbeat Confirmed'
      let via = isVi ? 'Hệ thống tự động' : 'System Heartbeat'

      if (log.checkInType === 'MANUAL_DASHBOARD' || log.checkInType === 'manual_web') {
        title = isVi ? 'Điểm danh thủ công trên bảng điều khiển' : 'Manual Dashboard Check-in'
        via = isVi ? 'Bảng điều khiển web' : 'Manual Dashboard'
      } else if (log.checkInType === 'EMERGENCY_RESTORE') {
        title = isVi ? 'Khôi phục trạng thái an toàn khẩn cấp' : 'Emergency State Restored'
        via = isVi ? 'Xác thực khẩn cấp' : 'Emergency Check-in'
      } else if (log.checkInType === 'WEB_APP_LOGIN') {
        title = isVi ? 'Xác thực đăng nhập chủ tài khoản' : 'Owner Heartbeat Confirmed'
        via = isVi ? 'Đăng nhập ứng dụng web' : 'Web App Login'
      } else if (log.checkInType === 'email_heartbeat') {
        title = isVi ? 'Xác thực nhịp tim qua liên kết Email' : 'Email Heartbeat Confirmed'
        via = isVi ? 'Email xác nhận' : 'Email Heartbeat'
      }

      return {
        id: log.logId,
        title,
        via,
        date: dateLabel(log.recordedAt, isVi ? 'vi-VN' : 'en-US'),
        status: log.status || 'verified',
      }
    })
  }, [isVi])

  // Load DMS status, audit logs, and handover cases directly from Backend API
  const loadDmsData = useCallback(async () => {
    const token = localStorage.getItem('token') || localStorage.getItem('legacyvault-access-token')
    if (!token) {
      endSession({ state: { from: location.pathname } })
      return
    }

    setLoading(true)
    setPageError(null)

    try {
      // 1. GET /api/v1/dms/status
      const statusData = await getDmsStatusApi()
      setDmsData(statusData)
      const rawIntervalSec = Number(statusData?.checkInIntervalSeconds ?? statusData?.checkInIntervalDays ?? 60)
      const rawGraceSec = Number(statusData?.gracePeriodSeconds ?? statusData?.gracePeriodDays ?? 60)
      setFormInterval(rawIntervalSec > 0 ? rawIntervalSec : 60)
      setFormGrace(rawGraceSec >= 0 ? rawGraceSec : 60)

      // 2. GET /api/v1/dms/audit-logs
      try {
        const logsData = await getDmsAuditLogsApi()
        setLogs(Array.isArray(logsData) ? mapAuditLogs(logsData) : [])
      } catch (logErr) {
        console.warn('Failed to fetch audit logs:', logErr)
        setLogs([])
      }

      // 3. GET /api/v1/handover/cases
      try {
        const casesData = await getHandoverCasesApi()
        setHandoverCases(Array.isArray(casesData) ? casesData : [])
      } catch (caseErr) {
        console.warn('Failed to fetch handover cases:', caseErr)
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem('token')
        localStorage.removeItem('legacyvault-access-token')
        endSession({
          state: {
            from: location.pathname,
            message: isVi
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : 'Session expired. Please log in again.',
          },
        })
        return
      }
      setPageError(err.data?.error || err.data?.message || err.message || (isVi ? 'Không thể tải dữ liệu DMS từ máy chủ.' : 'Failed to load DMS data from server.'))
    } finally {
      setLoading(false)
    }
  }, [isVi, location.pathname, mapAuditLogs, endSession])

  // Initial fetch on mount
  useEffect(() => {
    loadDmsData()
  }, [loadDmsData])

  // Đồng bộ ngầm trạng thái DMS và Hồ sơ bàn giao khi chuyển giai đoạn (không gây loading giật trang)
  const syncDmsStateSilently = useCallback(async () => {
    try {
      const statusData = await getDmsStatusApi()
      if (statusData) {
        setDmsData(statusData)
      }
      const casesData = await getHandoverCasesApi().catch(() => null)
      if (Array.isArray(casesData)) {
        setHandoverCases(casesData)
      }
    } catch (err) {
      console.warn('Silent DMS sync warning:', err)
    }
  }, [])

  // 2. POST /api/v1/dms/config: Save DMS configuration to backend (Backend resets timer from now)
  const saveConfig = async () => {
    setSyncing(true)
    setApiError('')
    setSuccessToast('')

    try {
      const res = await saveDmsConfigApi({
        checkInIntervalSeconds: Number(formInterval),
        gracePeriodSeconds: Number(formGrace),
      })

      setSimulatedOffsetMs(0)
      setIsEditingConfig(false)
      setSuccessToast(
        isVi
          ? "Cấu hình Dead Man's Switch đã được lưu và thời gian đếm ngược đã được đặt lại thành công!"
          : "Dead Man's Switch configuration saved and countdown timer has been reset successfully!",
      )

      if (res?.config) {
        setDmsData(res.config)
        const nextInterval = Number(res.config.checkInIntervalSeconds ?? res.config.checkInIntervalDays ?? formInterval)
        const nextGrace = Number(res.config.gracePeriodSeconds ?? res.config.gracePeriodDays ?? formGrace)
        setFormInterval(nextInterval > 0 ? nextInterval : 60)
        setFormGrace(nextGrace >= 0 ? nextGrace : 60)
      } else {
        const updatedStatus = await getDmsStatusApi()
        setDmsData(updatedStatus)
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem('token')
        localStorage.removeItem('legacyvault-access-token')
        endSession({
          state: {
            from: location.pathname,
            message: isVi
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : 'Session expired. Please log in again.',
          },
        })
        return
      }
      setApiError(err.data?.error || err.data?.message || err.message)
    } finally {
      setSyncing(false)
    }
  }

  // 3. POST /api/v1/dms/check-in: Heartbeat confirmation (Reset timer)
  const handleCheckIn = async () => {
    setSyncing(true)
    setApiError('')
    setSuccessToast('')

    try {
      const res = await checkInDmsApi()
      setSimulatedOffsetMs(0)

      setSuccessToast(
        res.message ||
          (isVi
            ? 'Xác thực nhịp tim thành công. Bộ đếm đã được đặt lại về trạng thái an toàn.'
            : 'Heartbeat confirmed. Timer has been reset to active state.'),
      )
      const [updatedStatus, updatedLogs] = await Promise.all([
        getDmsStatusApi(),
        getDmsAuditLogsApi().catch(() => []),
      ])
      setDmsData(updatedStatus)
      setLogs(mapAuditLogs(updatedLogs))
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem('token')
        localStorage.removeItem('legacyvault-access-token')
        endSession({
          state: {
            from: location.pathname,
            message: isVi
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : 'Session expired. Please log in again.',
          },
        })
        return
      }
      setApiError(err.data?.error || err.data?.message || err.message)
    } finally {
      setSyncing(false)
    }
  }

  // 4. POST /api/v1/dms/emergency-check-in: Emergency Check-in during Grace Period
  const handleEmergencyCheckIn = async () => {
    setSyncing(true)
    setApiError('')
    setSuccessToast('')

    try {
      const res = await emergencyCheckInDmsApi()
      setSimulatedOffsetMs(0)

      setSuccessToast(
        res.message ||
          (isVi
            ? 'Đã hủy kích hoạt chuyển giao khẩn cấp! Trạng thái két đã được khôi phục an toàn.'
            : 'Emergency check-in confirmed. Safe state restored!'),
      )
      const [updatedStatus, updatedLogs] = await Promise.all([
        getDmsStatusApi(),
        getDmsAuditLogsApi().catch(() => []),
      ])
      setDmsData(updatedStatus)
      setLogs(mapAuditLogs(updatedLogs))
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem('token')
        localStorage.removeItem('legacyvault-access-token')
        endSession({
          state: {
            from: location.pathname,
            message: isVi
              ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
              : 'Session expired. Please log in again.',
          },
        })
        return
      }
      setApiError(err.data?.error || err.data?.message || err.message)
    } finally {
      setSyncing(false)
    }
  }

  // Real backend calculations in seconds
  const intervalSeconds = dmsData?.checkInIntervalSeconds ?? dmsData?.checkInIntervalDays ?? formInterval
  const graceSeconds = dmsData?.gracePeriodSeconds ?? dmsData?.gracePeriodDays ?? formGrace
  const simulatedNow = clock + simulatedOffsetMs

  const lastCheck = dmsData?.lastCheckInAt || new Date().toISOString()

  const due = (simulatedOffsetMs === 0 && dmsData?.nextCheckInAt)
    ? new Date(dmsData.nextCheckInAt)
    : new Date(new Date(lastCheck).getTime() + intervalSeconds * 1000)

  const graceEnd = new Date(due.getTime() + graceSeconds * 1000)

  const elapsed = due.getTime() - simulatedNow
  const graceRemaining = graceEnd.getTime() - simulatedNow

  // Derive DMS View: supports backend statuses 'active', 'due_soon', 'grace_period', 'triggered'
  const dms = computeDmsView({
    configured: !!dmsData,
    now: simulatedNow,
    nextCheckIn: due,
    graceEndsAt: graceEnd,
    backendStatus: simulatedOffsetMs !== 0 ? null : dmsData?.status,
    apiError,
    intervalMs: intervalSeconds * 1000,
  })

  // Tự động đồng bộ ngầm với Backend ngay khi đồng hồ đếm ngược chuyển trạng thái (Soon / Grace Period / Gần hết Grace Period / Triggered)
  const hasDmsData = !!dmsData
  const graceReminderThresholdMs =
    graceSeconds <= 300
      ? Math.min(30000, Math.max(10000, (graceSeconds * 1000) / 3))
      : Math.min(3 * 86400000, Math.max(3600000, (graceSeconds * 1000) / 3))
  const isGraceEndingSoon =
    dms === 'warning' && graceRemaining > 0 && graceRemaining <= graceReminderThresholdMs

  useEffect(() => {
    if (loading || !hasDmsData || simulatedOffsetMs !== 0) return
    if (dms === 'soon' || dms === 'warning' || dms === 'triggered' || isGraceEndingSoon) {
      const timer1 = setTimeout(() => {
        syncDmsStateSilently()
      }, 300)
      const timer2 =
        dms === 'triggered'
          ? setTimeout(() => {
              syncDmsStateSilently()
            }, 1500)
          : null
      return () => {
        clearTimeout(timer1)
        if (timer2) clearTimeout(timer2)
      }
    }
  }, [dms, isGraceEndingSoon, loading, hasDmsData, simulatedOffsetMs, syncDmsStateSilently])

  const dueText = dateLabel(due, isVi ? 'vi-VN' : 'en-US', true)
  const lastText = dateLabel(lastCheck, isVi ? 'vi-VN' : 'en-US', true)
  const graceText = dateLabel(graceEnd, isVi ? 'vi-VN' : 'en-US', true)

  const intervalText = formatTimeInterval(intervalSeconds, isVi)
  const graceDurationText = formatTimeInterval(graceSeconds, isVi)

  return (
    <OwnerLayout>
      <PageHeader
        scene="dms"
        hue="rose"
        title={isVi ? "Công tắc an toàn (Dead Man's Switch)" : "Dead Man's Switch"}
        description={
          isVi
            ? 'Tự động kích hoạt quy trình chuyển giao di sản số nếu chủ tài khoản không phản hồi sau một khoảng thời gian thiết lập.'
            : 'Automated fail-safe trigger that initiates handover verification if you are unable to check in.'
        }
        status={
          !loading && !loadingPlan && (
            isLockedFreePlan ? (
              <span className="badge amber">
                <Lock size={12} style={{ marginRight: 6, verticalAlign: 'middle' }} aria-hidden="true" />
                {isVi ? 'TẠM DỪNG (GÓI FREE)' : 'PAUSED (FREE PLAN)'}
              </span>
            ) : dmsData ? (
              <span
                className={`badge ${
                  dms === 'active'
                    ? 'green'
                    : dms === 'soon'
                    ? 'amber'
                    : 'red'
                }`}
              >
                <Circle size={9} strokeWidth={0} fill="currentColor" style={{ marginRight: 6, verticalAlign: 'middle' }} aria-hidden="true" />
                {dms === 'active'
                  ? isVi ? 'ĐANG GIÁM SÁT' : 'MONITORING ACTIVE'
                  : dms === 'soon'
                  ? isVi ? 'SẮP ĐẾN HẠN' : 'CHECK-IN DUE SOON'
                  : dms === 'warning'
                  ? isVi ? 'ĐANG TRONG THỜI GIAN ÂN HẠN' : 'GRACE PERIOD WARNING'
                  : dms === 'triggered'
                  ? isVi ? 'ĐÃ KÍCH HOẠT CHUYỂN GIAO' : 'HANDOVER TRIGGERED'
                  : isVi ? 'LỖI TRẠNG THÁI' : 'STATUS ERROR'}
              </span>
            ) : null
          )
        }
      />

      {(loading || loadingPlan) && (
        <LoadingState
          label={isVi ? "Đang đồng bộ trạng thái Dead Man's Switch từ máy chủ…" : "Syncing Dead Man's Switch from server…"}
        />
      )}

      {!loading && !loadingPlan && pageError && (
        <ErrorState
          message={pageError}
          retryLabel={isVi ? 'Thử lại' : 'Retry'}
          onRetry={loadDmsData}
        />
      )}

      {!loading && !loadingPlan && !pageError && isLockedFreePlan && (
        <>
          <PlanUpgradeBanner
            feature="dms"
            hasExistingData={Boolean(dmsData?.dmsId)}
          />

          {dmsData?.dmsId && (
            <>
              <div className="dms-grid">
                <section className="panel parameters">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h3 style={{ margin: 0 }}>{isVi ? 'Cấu hình đã bảo lưu (Chỉ xem)' : 'Preserved Parameters (Read-only)'}</h3>
                    <span className="badge amber">
                      <Lock size={12} style={{ marginRight: 4 }} />
                      {isVi ? 'Đã tạm dừng' : 'Paused'}
                    </span>
                  </div>
                  <div>
                    <span>{isVi ? 'Chu kỳ kiểm tra' : 'Check-in Interval'}</span>
                    <b>{intervalText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Thời gian ân hạn' : 'Grace Period'}</span>
                    <b>{graceDurationText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Lần điểm danh gần nhất' : 'Last Check-in'}</span>
                    <b>{lastText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Đại diện thi hành' : 'Designated Executor'}</span>
                    <b>
                      {dmsData?.executorName
                        ? `${dmsData.executorName} (${dmsData.executorEmail || ''})`
                        : (isVi ? 'Chưa chỉ định' : 'None')}
                    </b>
                  </div>
                </section>
              </div>

              {logs.length > 0 && (
                <>
                  <h3 className="audit-heading">
                    {isVi ? 'Nhật ký điểm danh trước đây (Check-In Audit Log)' : 'Previous Check-In Audit Log'}
                  </h3>
                  <div className="panel audit-table">
                    {logs.map((item, idx) => (
                      <div className="audit-row" key={item.id || idx}>
                        <div>
                          <b>{item.title}</b>
                          <small>{item.via}</small>
                        </div>
                        <span>{item.date}</span>
                        <span className="badge green">{isVi ? 'Hợp lệ' : 'Verified'}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}

      {!loading && !loadingPlan && !pageError && !isLockedFreePlan && (
        <>
          {successToast && (
            <div style={{ marginBottom: '16px' }}>
              <FormAlert tone="success">{successToast}</FormAlert>
            </div>
          )}

          {apiError && (
            <div style={{ marginBottom: '16px' }}>
              <FormAlert tone="error">{apiError}</FormAlert>
            </div>
          )}

          {/* CẤU HÌNH / THAY ĐỔI THAM SỐ DMS */}
          {(!dmsData || isEditingConfig) && (
            <div className="dms-grid">
              <section className="panel config-card">
                <h3>{isVi ? 'Cấu hình chu kỳ điểm danh tự động' : 'Configure Automated Trigger'}</h3>
                <label className="flow-form-label" htmlFor="dms-checkin-interval">
                  {isVi ? 'Chu kỳ điểm danh định kỳ' : 'Check-in Interval'}
                </label>
                <DmsScheduleSelect
                  id="dms-checkin-interval"
                  value={formInterval}
                  onChange={(e) => setFormInterval(Number(e.target.value))}
                >
                  <optgroup label={isVi ? 'Chế độ kiểm thử / Thử nghiệm nhanh' : 'Quick Demo / Testing Mode'}>
                    <option value={60}>{isVi ? '1 Phút (60s) — Mặc định kiểm thử' : '1 Minute (60s) — Test Default'}</option>
                  </optgroup>
                  <optgroup label={isVi ? 'Theo Giờ' : 'Hourly Schedule'}>
                    <option value={3600}>{isVi ? '1 Giờ (3,600s)' : '1 Hour (3,600s)'}</option>
                    <option value={7200}>{isVi ? '2 Giờ (7,200s)' : '2 Hours (7,200s)'}</option>
                    <option value={21600}>{isVi ? '6 Giờ (21,600s)' : '6 Hours (21,600s)'}</option>
                    <option value={43200}>{isVi ? '12 Giờ (43,200s)' : '12 Hours (43,200s)'}</option>
                  </optgroup>
                  <optgroup label={isVi ? 'Chế độ thực tế / Production' : 'Production Schedule'}>
                    <option value={86400}>{isVi ? '1 Ngày (86,400s)' : '1 Day (86,400s)'}</option>
                    <option value={604800}>{isVi ? '7 Ngày (1 tuần)' : '7 Days (1 week)'}</option>
                    <option value={2592000}>{isVi ? '1 Tháng (30 ngày)' : '1 Month (30 days)'}</option>
                    <option value={7776000}>{isVi ? '3 Tháng (90 ngày)' : '3 Months (90 days)'}</option>
                    <option value={15552000}>{isVi ? '6 Tháng (180 ngày)' : '6 Months (180 days)'}</option>
                    <option value={31536000}>{isVi ? '1 Năm (365 ngày)' : '1 Year (365 days)'}</option>
                  </optgroup>
                </DmsScheduleSelect>
                <p>
                  {isVi
                    ? 'Khoảng thời gian định kỳ bạn cần đăng nhập hoặc xác nhận để hệ thống biết bạn vẫn an toàn.'
                    : 'The maximum frequency you are required to sign in and confirm you are safe.'}
                </p>

                <label className="flow-form-label" htmlFor="dms-grace-period">
                  {isVi ? 'Thời gian ân hạn bổ sung' : 'Grace Period'}
                </label>
                <DmsScheduleSelect
                  id="dms-grace-period"
                  value={formGrace}
                  onChange={(e) => setFormGrace(Number(e.target.value))}
                >
                  <optgroup label={isVi ? 'Chế độ kiểm thử / Thử nghiệm nhanh' : 'Quick Demo / Testing Mode'}>
                    <option value={60}>{isVi ? '1 Phút (60s) — Mặc định kiểm thử' : '1 Minute (60s) — Test Default'}</option>
                  </optgroup>
                  <optgroup label={isVi ? 'Theo Giờ' : 'Hourly Schedule'}>
                    <option value={3600}>{isVi ? '1 Giờ (3,600s)' : '1 Hour (3,600s)'}</option>
                    <option value={7200}>{isVi ? '2 Giờ (7,200s)' : '2 Hours (7,200s)'}</option>
                    <option value={21600}>{isVi ? '6 Giờ (21,600s)' : '6 Hours (21,600s)'}</option>
                    <option value={43200}>{isVi ? '12 Giờ (43,200s)' : '12 Hours (43,200s)'}</option>
                  </optgroup>
                  <optgroup label={isVi ? 'Chế độ thực tế / Production' : 'Production Schedule'}>
                    <option value={86400}>{isVi ? '1 Ngày (86,400s)' : '1 Day (86,400s)'}</option>
                    <option value={259200}>{isVi ? '3 Ngày' : '3 Days'}</option>
                    <option value={604800}>{isVi ? '7 Ngày (1 tuần)' : '7 Days (1 week)'}</option>
                    <option value={1209600}>{isVi ? '14 Ngày (2 tuần)' : '14 Days (2 weeks)'}</option>
                    <option value={2592000}>{isVi ? '30 Ngày (1 tháng)' : '30 Days (1 month)'}</option>
                  </optgroup>
                </DmsScheduleSelect>
                <p>
                  {isVi
                    ? 'Thời gian chờ thêm sau khi quá hạn trước khi hệ thống gửi cảnh báo và bàn giao cho người thi hành.'
                    : 'Extra time granted after a missed check-in before official handover procedures start.'}
                </p>

                <label className="flow-form-label">
                  {isVi ? 'Đại diện thi hành nhận thông báo' : 'Notification Contact'}
                </label>
                <div className="readonly">
                  {dmsData?.executorName
                    ? `${dmsData.executorName} (Executor) — ${dmsData.executorEmail || 'No email'}`
                    : isVi
                    ? 'Chưa chỉ định người thi hành đã xác thực (Vui lòng gán trong mục Danh bạ)'
                    : 'No verified executor assigned (Please assign in Contacts)'}
                </div>
                <p>
                  {isVi
                    ? 'Hệ thống sẽ bảo mật và gửi thông báo kiểm tra đến liên hệ này khi bước vào giai đoạn ân hạn.'
                    : 'We will securely contact this executor once the grace period begins.'}
                </p>

                <hr style={{ margin: '20px 0', borderColor: 'var(--color-border)', opacity: 0.5 }} />

                <div style={{ display: 'flex', gap: '12px' }}>
                  <Button onClick={saveConfig} disabled={syncing}>
                    {syncing
                      ? isVi ? 'Đang lưu...' : 'Saving…'
                      : isVi ? 'Lưu cấu hình lên máy chủ' : 'Save Configuration'}
                  </Button>
                  {dmsData && (
                    <Button variant="secondary" onClick={() => setIsEditingConfig(false)}>
                      {isVi ? 'Hủy' : 'Cancel'}
                    </Button>
                  )}
                </div>
              </section>

              <aside className="how-card">
                <h3>
                  <Shield size={20} />
                  {isVi ? 'Cơ chế hoạt động ra sao?' : 'How does it work?'}
                </h3>
                <p>
                  {isVi
                    ? '1. Định kỳ theo chu kỳ đã chọn, bạn chỉ cần đăng nhập web hoặc bấm nút "Điểm danh" để đặt lại bộ đếm.'
                    : '1. Periodically, you simply log in or click "Check-in Now" to reset the countdown timer.'}
                </p>
                <p>
                  {isVi
                    ? '2. Nếu bạn quên hoặc vắng mặt quá hạn, hệ thống sẽ kích hoạt Thời gian ân hạn (Grace Period) và gửi nhiều cảnh báo khẩn cấp đến bạn.'
                    : '2. If you miss a deadline, the Grace Period begins and urgent alerts are sent to prevent false triggers.'}
                </p>
                <p>
                  {isVi
                    ? '3. Nếu hết thời gian ân hạn mà không có phản hồi, hồ sơ chuyển giao sẽ được kích hoạt để người thi hành và công chứng viên làm thủ tục giải phóng tài sản cho người thừa kế.'
                    : '3. If the grace period expires without check-in, legal verification opens to securely release designated assets to beneficiaries.'}
                </p>
              </aside>
            </div>
          )}

          {/* STATE 2: ACTIVE */}
          {!isEditingConfig && dms === 'active' && (
            <>
              <div className="dms-grid">
                <section className="panel timer-card">
                  <div className="timer-label">
                    {isVi ? 'HẠN ĐIỂM DANH TIẾP THEO TRONG' : 'NEXT CHECK-IN DUE IN'}
                  </div>
                  <div className="timer-value">{formatCountdown(elapsed)}</div>
                  <Button onClick={handleCheckIn} disabled={syncing}>
                    <CalendarDays size={18} />
                    {syncing
                      ? isVi ? 'Đang cập nhật...' : 'Checking in…'
                      : isVi ? 'Điểm danh ngay (Đặt lại thời gian)' : 'Check-in Now (Reset Timer)'}
                  </Button>
                </section>

                <section className="panel parameters">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h3 style={{ margin: 0 }}>{isVi ? 'Tham số đang áp dụng' : 'Active Parameters'}</h3>
                    <button
                      type="button"
                      onClick={() => setIsEditingConfig(true)}
                      className="auth-link"
                      style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.875rem' }}
                    >
                      <Settings size={15} />
                      {isVi ? 'Thay đổi' : 'Edit'}
                    </button>
                  </div>
                  <div>
                    <span>{isVi ? 'Chu kỳ kiểm tra' : 'Check-in Interval'}</span>
                    <b>{intervalText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Thời gian ân hạn' : 'Grace Period'}</span>
                    <b>{graceDurationText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Lần điểm danh gần nhất' : 'Last Check-in'}</span>
                    <b>{lastText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Hạn chót tiếp theo' : 'Next Deadline'}</span>
                    <b>{dueText}</b>
                  </div>
                  <div>
                    <span>{isVi ? 'Đại diện thi hành' : 'Designated Executor'}</span>
                    <b>
                      {dmsData?.executorName
                        ? `${dmsData.executorName} (${dmsData.executorEmail || ''})`
                        : (isVi ? 'Chưa chỉ định' : 'None')}
                    </b>
                  </div>
                </section>
              </div>

              <h3 className="audit-heading">
                {isVi ? 'Nhật ký điểm danh (Check-In Audit Log)' : 'Check-In Audit Log'}
              </h3>
              <div className="panel audit-table">
                {logs.map((item, idx) => (
                  <div className="audit-row" key={item.id || idx}>
                    <div>
                      <b>{item.title}</b>
                      <small>{item.via}</small>
                    </div>
                    <span>{item.date}</span>
                    <span className="badge green">{isVi ? 'Hợp lệ' : 'Verified'}</span>
                  </div>
                ))}
                {logs.length === 0 && (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--color-muted)' }}>
                    {isVi ? 'Chưa có nhật ký điểm danh nào được ghi nhận trên máy chủ.' : 'No audit logs recorded on the server yet.'}
                  </div>
                )}
              </div>
            </>
          )}

          {/* STATE 3: DUE SOON or GRACE WARNING */}
          {!isEditingConfig && (dms === 'soon' || dms === 'warning') && (
            <>
              <div
                className={`state-notice ${dms === 'warning' ? 'red-notice' : 'amber-notice'}`}
              >
                <AlertTriangle size={22} style={{ flexShrink: 0 }} />
                <span>
                  {dms === 'soon'
                    ? isVi
                      ? `Hạn kiểm tra an toàn tiếp theo của bạn là ${dueText}. Hãy bấm điểm danh ngay để giữ kho tài sản luôn được bảo vệ an toàn.`
                      : `Your scheduled check-in window closes on ${dueText}. Check in on time to maintain active vault security.`
                    : isVi
                    ? `CẢNH BÁO: Bạn đã bỏ lỡ hạn điểm danh lúc ${dueText}! Hệ thống đã chuyển sang đếm ngược ${graceDurationText} ân hạn khẩn cấp. Hãy bấm xác nhận ngay để hủy kích hoạt chuyển giao!`
                    : `WARNING: You missed the check-in deadline (${dueText}). The ${graceDurationText} Grace Period has been initiated. Check in immediately to restore your safe status.`}
                </span>
              </div>

              <div className="dms-grid">
                <section
                  className={`panel timer-card bordered ${
                    dms === 'warning' ? 'red-border' : 'amber-border'
                  }`}
                >
                  <div className="timer-label" style={{ color: dms === 'warning' ? '#dc2626' : '#d97706' }}>
                    {dms === 'soon'
                      ? isVi ? 'THỜI GIAN CÒN LẠI ĐẾN HẠN' : 'TIME UNTIL DEADLINE'
                      : isVi ? 'THỜI GIAN ÂN HẠN CÒN LẠI' : 'GRACE PERIOD REMAINING'}
                  </div>
                  <div
                    className="timer-value"
                    style={{ color: dms === 'warning' ? '#dc2626' : '#d97706' }}
                  >
                    {formatCountdown(dms === 'soon' ? elapsed : graceRemaining)}
                  </div>
                  <Button
                    onClick={dms === 'warning' ? handleEmergencyCheckIn : handleCheckIn}
                    disabled={syncing}
                    style={{
                      background: dms === 'warning' ? '#dc2626' : '#d97706',
                      color: '#ffffff',
                    }}
                  >
                    <CalendarDays size={18} />
                    {syncing
                      ? (isVi ? 'Đang xác thực…' : 'Processing…')
                      : dms === 'soon'
                      ? (isVi ? 'Điểm danh ngay' : 'Check-in Now')
                      : (isVi ? 'Điểm danh khẩn cấp (Hủy báo động)' : 'Emergency Check-in (Restore Safe State)')}
                  </Button>
                </section>

                <section className="panel timeline">
                  <div className="timeline-head">
                    <h3>{isVi ? 'Tiến trình thời gian' : 'Handoff Timeline'}</h3>
                    <span className={`badge ${dms === 'warning' ? 'red' : 'amber'}`}>
                      {dms === 'warning' ? (isVi ? 'KHẨN CẤP' : 'ACTIVE GRACE') : (isVi ? 'SẮP ĐẾN HẠN' : 'UPCOMING')}
                    </span>
                  </div>
                  <div className="timeline-item t1">
                    <div className="timeline-dot" />
                    <div>
                      <b>{isVi ? 'Hạn điểm danh định kỳ' : 'Check-In Deadline'}</b>
                      <small>{dueText}</small>
                    </div>
                  </div>
                  <div className="timeline-item t2">
                    <div className="timeline-dot" />
                    <div>
                      <b>{isVi ? 'Hết hạn thời gian ân hạn' : 'Grace Period Expiration'}</b>
                      <small>{graceText}</small>
                    </div>
                  </div>
                </section>
              </div>

              <h3 className="audit-heading">
                {isVi ? 'Nhật ký điểm danh (Check-In Audit Log)' : 'Check-In Audit Log'}
              </h3>
              <div className="panel audit-table">
                {logs.map((item, idx) => (
                  <div className="audit-row" key={item.id || idx}>
                    <div>
                      <b>{item.title}</b>
                      <small>{item.via}</small>
                    </div>
                    <span>{item.date}</span>
                    <span className="badge green">{isVi ? 'Hợp lệ' : 'Verified'}</span>
                  </div>
                ))}
                {logs.length === 0 && (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--color-muted)' }}>
                    {isVi ? 'Chưa có nhật ký điểm danh nào được ghi nhận trên máy chủ.' : 'No audit logs recorded on the server yet.'}
                  </div>
                )}
              </div>
            </>
          )}

          {/* STATE 4: TRIGGERED */}
          {!isEditingConfig && dms === 'triggered' && (
            <section className="panel triggered-panel">
              <div className="trigger-icon">
                <AlertTriangle size={36} />
              </div>
              <h2>{isVi ? 'Quy trình chuyển giao di sản đã kích hoạt' : 'Handover Process Activated'}</h2>
              <p>
                {isVi
                  ? 'Hạn điểm danh định kỳ và thời gian ân hạn đã kết thúc mà không có phản hồi từ chủ tài khoản.'
                  : 'The scheduled check-in interval and grace period have expired without owner confirmation.'}
              </p>

              <div className="trigger-detail">
                <b>{isVi ? 'Hồ sơ bàn giao' : 'Handover Case'}</b>
                <span>
                  {handoverCases.length > 0
                    ? `${handoverCases[0].caseNumber} (${handoverCases[0].status})`
                    : (isVi ? 'Đã tạo phiên bàn giao di sản số' : 'Handover case initiated')}
                </span>
              </div>
              <div className="trigger-detail">
                <b>{isVi ? 'Thông báo người thi hành' : 'Executor Notification'}</b>
                <span>
                  {dmsData?.executorName
                    ? `${dmsData.executorName} (${dmsData.executorEmail || ''})`
                    : (isVi ? 'Đã gửi thông báo bảo mật đến người giám sát' : 'Security notice sent to designated executor')}
                </span>
              </div>
              <div className="trigger-detail">
                <b>{isVi ? 'Trạng thái két số' : 'Vault Access Status'}</b>
                <span>{isVi ? 'Đã khóa — Yêu cầu xác thực công chứng pháp lý' : 'Locked — legal verification required'}</span>
              </div>

              <div className="trigger-footnote">
                {isVi
                  ? 'Bước tiếp theo: Flow 5 — Xác thực pháp lý và công chứng trước khi tài sản được giải phóng cho người thụ hưởng.'
                  : 'Next step: Flow 5 — Legal Verification before any assets are released.'}
              </div>

              <div style={{ marginTop: 24 }}>
                <Button variant="secondary" onClick={handleCheckIn} disabled={syncing}>
                  <RotateCcw size={16} />
                  {isVi ? 'Khôi phục lại két (Reset State)' : 'Reset State'}
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </OwnerLayout>
  )
}
