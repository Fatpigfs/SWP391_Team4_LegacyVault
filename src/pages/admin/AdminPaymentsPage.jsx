import { useMemo, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import Button from '../../components/Button.jsx'
import FormAlert from '../../components/auth/FormAlert.jsx'
import { AdminLayout } from '../../components/admin/AdminParts.jsx'
import { ConfirmDialog } from '../../components/handover/HandoverParts.jsx'
import { ErrorState, LoadingState } from '../../components/vault/PageStates.jsx'
import useAsync from '../../hooks/useAsync.js'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import {
  assignUnmatchedPayment,
  getAdminPaymentOverview,
  listUnmatchedPayments,
} from '../../services/adminService.js'

function formatVnd(amount, currency = 'VND') {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: currency || 'VND',
  }).format(Number(amount || 0))
}

function formatCompactVnd(amount) {
  const num = Number(amount || 0)
  if (num === 0) return '0 ₫'
  if (num >= 1_000_000) {
    const m = num / 1_000_000
    return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, '')}tr`
  }
  if (num >= 1_000) {
    const k = num / 1_000
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, '')}k`
  }
  return `${num} ₫`
}

const PLOT_HEIGHT_PX = 168

function computeNiceYMax(rawMax) {
  if (!rawMax || rawMax <= 0) return 10000
  const rawStep = rawMax / 4
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const residual = rawStep / magnitude
  let niceMultiplier = 1
  if (residual > 5) niceMultiplier = 10
  else if (residual > 2.5) niceMultiplier = 5
  else if (residual > 2) niceMultiplier = 2.5
  else if (residual > 1) niceMultiplier = 2
  return niceMultiplier * magnitude * 4
}

function formatDateTime(value, language) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date)
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toDateInputValue(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function toMonthInputValue(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`
}

function parseTxDate(tx) {
  const raw = tx?.transactionDate || tx?.createdAt
  if (!raw) return null
  const parsed = new Date(raw)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function displayPlanName(planId) {
  const normalized = String(planId || '').toLowerCase()
  if (normalized === 'plus') return 'Yearly Plan'
  if (normalized === 'essentials') return 'Essentials'
  if (normalized === 'free') return 'Free'
  return planId || '—'
}

function getMatchLabel(matchStatus, isVi) {
  if (matchStatus === 'MANUAL_ASSIGNED') {
    return isVi ? 'Gán thủ công' : 'Manual Assigned'
  }
  return isVi ? 'Thành công' : 'Success'
}

const EMPTY_LIST = []

function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
}

function matchRowQuery(fields, normalizedQuery) {
  if (!normalizedQuery) return true
  const haystack = fields.map((item) => normalizeSearchText(item)).join(' ')
  return normalizedQuery
    .split(/\s+/)
    .every((token) => haystack.includes(token))
}

async function loadAdminPaymentsBundle() {
  const [overview, unmatched] = await Promise.all([
    getAdminPaymentOverview(),
    listUnmatchedPayments({ page: 0, size: 100 }),
  ])
  return { overview, unmatched }
}

export default function AdminPaymentsPage() {
  const { language } = useLanguage()
  const isVi = language === 'vi'
  const { status, data, error, reload } = useAsync(
    loadAdminPaymentsBundle,
    'admin-sepay-payments-bundle'
  )

  const now = useMemo(() => new Date(), [])
  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'reconcile'

  // Revenue Timeframe Controls: 'DAY' | 'MONTH' | 'YEAR' | 'ALL'
  const [periodMode, setPeriodMode] = useState('MONTH')
  const [selectedDate, setSelectedDate] = useState(() => toDateInputValue(new Date()))
  const [selectedMonth, setSelectedMonth] = useState(() => toMonthInputValue(new Date()))
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear())

  const [historySearch, setHistorySearch] = useState('')
  const [planFilter, setPlanFilter] = useState('ALL')
  const [reconcileSearch, setReconcileSearch] = useState('')

  const [assigningTx, setAssigningTx] = useState(null)
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [assignNote, setAssignNote] = useState('')
  const [viewingPayloadTx, setViewingPayloadTx] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const overview = data?.overview
  const succeededTransactions = overview?.succeededTransactions ?? EMPTY_LIST
  const unmatchedTransactions = data?.unmatched?.transactions ?? EMPTY_LIST
  const rawReviewOrders = data?.unmatched?.reviewOrders ?? EMPTY_LIST
  const reviewOrders = useMemo(
    () => rawReviewOrders.filter((o) => o.status !== 'PAID'),
    [rawReviewOrders]
  )
  const unmatchedCount = overview?.unmatchedReviewCount ?? unmatchedTransactions.length

  const fallbackUserLabel = isVi ? 'Khách chưa xác định' : 'Unknown User'

  // Step/shift date, month, or year backward/forward
  const shiftPeriod = (delta) => {
    if (periodMode === 'DAY') {
      const [y, m, d] = selectedDate.split('-').map(Number)
      const next = new Date(y, (m || 1) - 1, (d || 1) + delta)
      setSelectedDate(toDateInputValue(next))
    } else if (periodMode === 'MONTH') {
      const [y, m] = selectedMonth.split('-').map(Number)
      const next = new Date(y, (m || 1) - 1 + delta, 1)
      setSelectedMonth(toMonthInputValue(next))
    } else if (periodMode === 'YEAR') {
      setSelectedYear((prev) => prev + delta)
    }
  }

  const jumpToCurrentPeriod = () => {
    const current = new Date()
    setSelectedDate(toDateInputValue(current))
    setSelectedMonth(toMonthInputValue(current))
    setSelectedYear(current.getFullYear())
  }

  // Filter transactions by selected periodMode (1 Day / 1 Month / 1 Year / All)
  const periodFilteredTransactions = useMemo(() => {
    if (periodMode === 'ALL') return succeededTransactions

    if (periodMode === 'DAY') {
      return succeededTransactions.filter((tx) => {
        const dt = parseTxDate(tx)
        return dt && toDateInputValue(dt) === selectedDate
      })
    }

    if (periodMode === 'MONTH') {
      return succeededTransactions.filter((tx) => {
        const dt = parseTxDate(tx)
        return dt && toMonthInputValue(dt) === selectedMonth
      })
    }

    if (periodMode === 'YEAR') {
      return succeededTransactions.filter((tx) => {
        const dt = parseTxDate(tx)
        return dt && dt.getFullYear() === Number(selectedYear)
      })
    }

    return succeededTransactions
  }, [succeededTransactions, periodMode, selectedDate, selectedMonth, selectedYear])

  // Compute dynamic KPIs + Chart Buckets + Plan Mix from periodFilteredTransactions
  const analytics = useMemo(() => {
    let totalVnd = 0
    let essentialsVnd = 0
    let plusVnd = 0
    let essentialsCount = 0
    let plusCount = 0

    for (const tx of periodFilteredTransactions) {
      const amt = Number(tx.amount || 0)
      totalVnd += amt
      const pid = String(tx.planId || '').toLowerCase()
      if (pid === 'plus') {
        plusVnd += amt
        plusCount += 1
      } else if (pid === 'essentials') {
        essentialsVnd += amt
        essentialsCount += 1
      }
    }

    const totalCount = periodFilteredTransactions.length
    const avgPerTx = totalCount > 0 ? Math.round(totalVnd / totalCount) : 0
    const essentialsPct = totalVnd > 0 ? Math.round((essentialsVnd / totalVnd) * 100) : 0
    const plusPct = totalVnd > 0 ? 100 - essentialsPct : 0

    // Build chart buckets based on periodMode
    let buckets

    if (periodMode === 'DAY') {
      buckets = Array.from({ length: 24 }, (_, hour) => ({
        key: `h-${hour}`,
        label: hour % 2 === 0 ? `${pad2(hour)}h` : '',
        fullLabel: `${pad2(hour)}:00 – ${pad2(hour)}:59`,
        essentials: 0,
        plus: 0,
        total: 0,
        count: 0,
      }))
      for (const tx of periodFilteredTransactions) {
        const dt = parseTxDate(tx)
        if (!dt) continue
        const h = dt.getHours()
        const amt = Number(tx.amount || 0)
        if (String(tx.planId || '').toLowerCase() === 'plus') buckets[h].plus += amt
        else buckets[h].essentials += amt
        buckets[h].total += amt
        buckets[h].count += 1
      }
    } else if (periodMode === 'MONTH') {
      const [y, m] = selectedMonth.split('-').map(Number)
      const daysInMonth = new Date(y || now.getFullYear(), m || now.getMonth() + 1, 0).getDate()
      buckets = Array.from({ length: daysInMonth }, (_, idx) => {
        const day = idx + 1
        const dateVal = `${y}-${pad2(m)}-${pad2(day)}`
        return {
          key: `d-${day}`,
          label: day === 1 || day % 3 === 0 || day === daysInMonth ? pad2(day) : '',
          fullLabel: `${pad2(day)}/${pad2(m)}/${y}`,
          drillDate: dateVal,
          essentials: 0,
          plus: 0,
          total: 0,
          count: 0,
        }
      })
      for (const tx of periodFilteredTransactions) {
        const dt = parseTxDate(tx)
        if (!dt) continue
        const idx = dt.getDate() - 1
        if (!buckets[idx]) continue
        const amt = Number(tx.amount || 0)
        if (String(tx.planId || '').toLowerCase() === 'plus') buckets[idx].plus += amt
        else buckets[idx].essentials += amt
        buckets[idx].total += amt
        buckets[idx].count += 1
      }
    } else if (periodMode === 'YEAR') {
      buckets = Array.from({ length: 12 }, (_, idx) => {
        const monthNum = idx + 1
        return {
          key: `m-${monthNum}`,
          label: isVi ? `T${monthNum}` : `M${monthNum}`,
          fullLabel: isVi ? `Tháng ${monthNum}/${selectedYear}` : `${pad2(monthNum)}/${selectedYear}`,
          drillMonth: `${selectedYear}-${pad2(monthNum)}`,
          essentials: 0,
          plus: 0,
          total: 0,
          count: 0,
        }
      })
      for (const tx of periodFilteredTransactions) {
        const dt = parseTxDate(tx)
        if (!dt) continue
        const idx = dt.getMonth()
        const amt = Number(tx.amount || 0)
        if (String(tx.planId || '').toLowerCase() === 'plus') buckets[idx].plus += amt
        else buckets[idx].essentials += amt
        buckets[idx].total += amt
        buckets[idx].count += 1
      }
    } else {
      // ALL: last 6 months up to current month (plus any month with transactions)
      const monthMap = new Map()
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const ym = toMonthInputValue(d)
        monthMap.set(ym, {
          key: ym,
          label: `${pad2(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)}`,
          fullLabel: isVi
            ? `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`
            : `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`,
          drillMonth: ym,
          essentials: 0,
          plus: 0,
          total: 0,
          count: 0,
        })
      }
      for (const tx of periodFilteredTransactions) {
        const dt = parseTxDate(tx)
        if (!dt) continue
        const ym = toMonthInputValue(dt)
        if (!monthMap.has(ym)) {
          monthMap.set(ym, {
            key: ym,
            label: `${pad2(dt.getMonth() + 1)}/${String(dt.getFullYear()).slice(-2)}`,
            fullLabel: isVi
              ? `Tháng ${dt.getMonth() + 1}/${dt.getFullYear()}`
              : `${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`,
            drillMonth: ym,
            essentials: 0,
            plus: 0,
            total: 0,
            count: 0,
          })
        }
        const entry = monthMap.get(ym)
        const amt = Number(tx.amount || 0)
        if (String(tx.planId || '').toLowerCase() === 'plus') entry.plus += amt
        else entry.essentials += amt
        entry.total += amt
        entry.count += 1
      }
      buckets = Array.from(monthMap.values()).sort((a, b) => a.key.localeCompare(b.key))
    }

    const maxBucketTotal = Math.max(0, ...buckets.map((b) => b.total))
    const peakBucket = buckets.reduce(
      (best, cur) => (cur.total > (best?.total || 0) ? cur : best),
      null
    )

    return {
      totalVnd,
      essentialsVnd,
      plusVnd,
      essentialsCount,
      plusCount,
      totalCount,
      avgPerTx,
      essentialsPct,
      plusPct,
      buckets,
      maxBucketTotal,
      peakBucket,
    }
  }, [periodFilteredTransactions, periodMode, selectedMonth, selectedYear, isVi, now])

  // Find latest date with at least 1 transaction (handy 1-click shortcut when viewing an empty day)
  const latestActiveDate = useMemo(() => {
    for (const tx of succeededTransactions) {
      const dt = parseTxDate(tx)
      if (dt) return toDateInputValue(dt)
    }
    return null
  }, [succeededTransactions])

  const periodSubtitle = useMemo(() => {
    if (periodMode === 'DAY') {
      const [y, m, d] = selectedDate.split('-')
      return isVi ? `Ngày ${d}/${m}/${y} (theo từng giờ 00h – 23h)` : `Date ${y}-${m}-${d} (hourly 00h – 23h)`
    }
    if (periodMode === 'MONTH') {
      const [y, m] = selectedMonth.split('-')
      return isVi ? `Tháng ${m}/${y} (theo từng ngày trong tháng)` : `Month ${m}/${y} (daily breakdown)`
    }
    if (periodMode === 'YEAR') {
      return isVi ? `Năm ${selectedYear} (theo 12 tháng T1 – T12)` : `Year ${selectedYear} (12-month breakdown)`
    }
    return isVi ? 'Toàn bộ thời gian hoạt động' : 'All-time cumulative revenue'
  }, [periodMode, selectedDate, selectedMonth, selectedYear, isVi])

  // Global Multi-Column Search on period-filtered transactions
  const filteredSucceededTransactions = useMemo(() => {
    const normQuery = normalizeSearchText(historySearch)
    return periodFilteredTransactions.filter((tx) => {
      if (planFilter !== 'ALL' && String(tx.planId || '').toLowerCase() !== planFilter) {
        return false
      }
      if (!normQuery) return true
      const planLabel = displayPlanName(tx.planId)
      const timeLabel = formatDateTime(tx.transactionDate || tx.createdAt, language)
      const amountFormatted = formatVnd(tx.amount, tx.currency)
      const matchText = getMatchLabel(tx.matchStatus, isVi)
      const userName = tx.userFullName || fallbackUserLabel
      return matchRowQuery(
        [
          tx.sepayId ? `#${tx.sepayId}` : '',
          tx.transactionId,
          tx.referenceCode,
          timeLabel,
          userName,
          tx.userEmail,
          planLabel,
          tx.planId,
          tx.billingCycle,
          tx.extractedPaymentCode,
          tx.amount,
          amountFormatted,
          tx.bankGateway || 'VietinBank',
          tx.accountNumber,
          tx.transferContent,
          matchText,
          tx.matchStatus,
          tx.status,
        ],
        normQuery
      )
    })
  }, [periodFilteredTransactions, historySearch, planFilter, language, isVi, fallbackUserLabel])

  const filteredUnmatchedTransactions = useMemo(() => {
    const normQuery = normalizeSearchText(reconcileSearch)
    if (!normQuery) return unmatchedTransactions
    return unmatchedTransactions.filter((tx) =>
      matchRowQuery(
        [
          tx.sepayId ? `#${tx.sepayId}` : '',
          tx.transactionId,
          tx.referenceCode,
          formatDateTime(tx.transactionDate || tx.createdAt, language),
          tx.userFullName,
          tx.userEmail,
          displayPlanName(tx.planId),
          tx.planId,
          tx.extractedPaymentCode,
          tx.amount,
          formatVnd(tx.amount, tx.currency),
          tx.bankGateway || 'VietinBank',
          tx.transferContent,
          tx.failureMessage,
          tx.matchStatus,
        ],
        normQuery
      )
    )
  }, [unmatchedTransactions, reconcileSearch, language])

  const filteredReviewOrders = useMemo(() => {
    const normQuery = normalizeSearchText(reconcileSearch)
    if (!normQuery) return reviewOrders
    return reviewOrders.filter((order) =>
      matchRowQuery(
        [
          order.paymentCode,
          order.orderId,
          order.userFullName || fallbackUserLabel,
          order.userEmail,
          displayPlanName(order.planId),
          order.planId,
          order.billingCycle,
          order.amount,
          formatVnd(order.amount, order.currency),
          order.status,
          order.reviewReason,
          formatDateTime(order.expiresAt, language),
        ],
        normQuery
      )
    )
  }, [reviewOrders, reconcileSearch, language, fallbackUserLabel])

  const openAssignModal = (tx) => {
    setAssigningTx(tx)
    setSelectedOrderId(tx.orderId || reviewOrders[0]?.orderId || '')
    setAssignNote(
      isVi
        ? `Gán thủ công giao dịch SePay #${tx.sepayId || tx.transactionId}`
        : `Manual reconciliation for SePay #${tx.sepayId || tx.transactionId}`
    )
    setMessage(null)
  }

  const handleConfirmAssign = async () => {
    if (!assigningTx || !selectedOrderId.trim()) return
    setBusy(true)
    setMessage(null)
    try {
      await assignUnmatchedPayment(assigningTx.transactionId, {
        orderId: selectedOrderId.trim(),
        note: assignNote.trim(),
      })
      setMessage({
        tone: 'success',
        text: isVi
          ? 'Đã gán giao dịch thành công và kích hoạt gói dịch vụ cho người dùng!'
          : 'Transaction assigned and user subscription activated!',
      })
      setAssigningTx(null)
      reload()
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err?.message || (isVi ? 'Không thể gán giao dịch.' : 'Failed to assign transaction.'),
      })
    } finally {
      setBusy(false)
    }
  }

  const handleBarClick = (bucket) => {
    if (bucket.drillDate) {
      setSelectedDate(bucket.drillDate)
      setPeriodMode('DAY')
    } else if (bucket.drillMonth) {
      setSelectedMonth(bucket.drillMonth)
      setPeriodMode('MONTH')
    }
  }

  const yMax = computeNiceYMax(analytics.maxBucketTotal)
  const yTicks = [
    { pct: 0, value: yMax },
    { pct: 25, value: Math.round(yMax * 0.75) },
    { pct: 50, value: Math.round(yMax * 0.5) },
    { pct: 75, value: Math.round(yMax * 0.25) },
    { pct: 100, value: 0 },
  ]

  return (
    <AdminLayout>
      <div className="page-head">
        <div>
          <h1 className="page-title">
            {isVi ? 'Thanh toán & Doanh thu SePay' : 'SePay Payments & Revenue'}
          </h1>
          <p className="page-text">
            {isVi
              ? 'Thống kê doanh thu chuyển khoản VietQR theo Ngày / Tháng / Năm, tra cứu đa cột theo tên khách hàng và đối soát giao dịch lệch.'
              : 'Analyze VietQR revenue by Day / Month / Year, search across all columns by customer name, and reconcile discrepant transfers.'}
          </p>
        </div>
        <Button variant="secondary" onClick={reload} disabled={busy}>
          {isVi ? 'Làm mới' : 'Refresh'}
        </Button>
      </div>

      {message && <FormAlert tone={message.tone}>{message.text}</FormAlert>}
      {status === 'loading' && (
        <LoadingState label={isVi ? 'Đang tải dữ liệu thanh toán SePay…' : 'Loading SePay payment data…'} />
      )}
      {status === 'error' && (
        <ErrorState
          message={error?.message || (isVi ? 'Lỗi tải dữ liệu thanh toán.' : 'Failed to load payment data.')}
          retryLabel={isVi ? 'Thử lại' : 'Retry'}
          onRetry={reload}
        />
      )}

      {status === 'ready' && activeTab === 'overview' && (
        <div style={{ display: 'grid', gap: '18px', marginTop: '16px' }}>
          {/* Top Timeframe Control Bar: 1 Day / 1 Month / 1 Year / All + Date/Month/Year Navigator */}
          <div className="revenue-toolbar">
            <div className="revenue-toolbar__title">
              <span className="revenue-toolbar__icon" aria-hidden="true">
                <BarChart3 size={20} strokeWidth={2.1} />
              </span>
              <div>
                <h2 className="revenue-toolbar__heading">
                  {isVi ? 'Báo cáo Doanh thu theo Kỳ' : 'Revenue Analytics by Period'}
                </h2>
                <p className="revenue-toolbar__sub">{periodSubtitle}</p>
              </div>
            </div>

            <div className="revenue-toolbar__controls">
              <div className="revenue-period-pills" role="group" aria-label="Revenue Period">
                {[
                  ['DAY', isVi ? '1 Ngày' : '1 Day'],
                  ['MONTH', isVi ? '1 Tháng' : '1 Month'],
                  ['YEAR', isVi ? '1 Năm' : '1 Year'],
                  ['ALL', isVi ? 'Tất cả' : 'All Time'],
                ].map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`revenue-period-pill${periodMode === mode ? ' is-active' : ''}`}
                    onClick={() => setPeriodMode(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {periodMode !== 'ALL' && (
                <>
                  <div className="revenue-date-nav">
                    <button
                      type="button"
                      className="revenue-date-nav__btn"
                      onClick={() => shiftPeriod(-1)}
                      aria-label={isVi ? 'Kỳ trước' : 'Previous period'}
                      title={isVi ? 'Kỳ trước' : 'Previous period'}
                    >
                      <ChevronLeft size={16} />
                    </button>

                    {periodMode === 'DAY' && (
                      <input
                        type="date"
                        className="revenue-date-nav__input"
                        value={selectedDate}
                        onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                      />
                    )}

                    {periodMode === 'MONTH' && (
                      <input
                        type="month"
                        className="revenue-date-nav__input"
                        value={selectedMonth}
                        onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                      />
                    )}

                    {periodMode === 'YEAR' && (
                      <span className="revenue-date-nav__year">
                        {isVi ? `Năm ${selectedYear}` : selectedYear}
                      </span>
                    )}

                    <button
                      type="button"
                      className="revenue-date-nav__btn"
                      onClick={() => shiftPeriod(1)}
                      aria-label={isVi ? 'Kỳ tiếp theo' : 'Next period'}
                      title={isVi ? 'Kỳ tiếp theo' : 'Next period'}
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="revenue-date-nav__today"
                    onClick={jumpToCurrentPeriod}
                  >
                    {periodMode === 'DAY'
                      ? (isVi ? 'Hôm nay' : 'Today')
                      : periodMode === 'MONTH'
                        ? (isVi ? 'Tháng này' : 'This Month')
                        : (isVi ? 'Năm nay' : 'This Year')}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 4 FinTech KPI Cards synchronized with selected period */}
          <div className="revenue-kpi-grid">
            <article className="revenue-kpi-card revenue-kpi-card--hero">
              <div className="revenue-kpi-card__top">
                <span className="revenue-kpi-card__label">
                  {isVi ? 'Tổng doanh thu trong kỳ' : 'Period Revenue'}
                </span>
                <span className="revenue-kpi-card__badge" aria-hidden="true">
                  <Wallet size={18} />
                </span>
              </div>
              <p className="revenue-kpi-card__value">{formatVnd(analytics.totalVnd, 'VND')}</p>
              <p className="revenue-kpi-card__meta">
                {analytics.totalCount > 0
                  ? (isVi
                    ? `Trung bình ${formatVnd(analytics.avgPerTx)} / giao dịch`
                    : `Avg ${formatVnd(analytics.avgPerTx)} / transaction`)
                  : (isVi ? 'Chưa phát sinh giao dịch trong kỳ này' : 'No transactions in this period')}
              </p>
            </article>

            <article className="revenue-kpi-card">
              <div className="revenue-kpi-card__top">
                <span className="revenue-kpi-card__label">
                  {isVi ? 'Giao dịch thành công' : 'Successful Transfers'}
                </span>
                <span className="revenue-kpi-card__badge" aria-hidden="true">
                  <CheckCircle2 size={18} />
                </span>
              </div>
              <p className="revenue-kpi-card__value">{analytics.totalCount}</p>
              <p className="revenue-kpi-card__meta">
                {isVi
                  ? `Toàn hệ thống: ${overview?.totalSucceededCount ?? succeededTransactions.length} GD (${formatVnd(overview?.totalRevenueVnd ?? 0)})`
                  : `All-time: ${overview?.totalSucceededCount ?? succeededTransactions.length} tx (${formatVnd(overview?.totalRevenueVnd ?? 0)})`}
              </p>
            </article>

            <article className="revenue-kpi-card">
              <div className="revenue-kpi-card__top">
                <span className="revenue-kpi-card__label">
                  {isVi ? 'Doanh thu Essentials' : 'Essentials Revenue'}
                </span>
                <span className="revenue-kpi-card__badge" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
              </div>
              <p className="revenue-kpi-card__value">{formatVnd(analytics.essentialsVnd, 'VND')}</p>
              <p className="revenue-kpi-card__meta">
                {isVi
                  ? `${analytics.essentialsCount} lượt mua · Chiếm ${analytics.essentialsPct}%`
                  : `${analytics.essentialsCount} orders · ${analytics.essentialsPct}% share`}
              </p>
            </article>

            <article className="revenue-kpi-card">
              <div className="revenue-kpi-card__top">
                <span className="revenue-kpi-card__label">
                  {isVi ? 'Doanh thu Yearly Plan' : 'Yearly Plan Revenue'}
                </span>
                <span className="revenue-kpi-card__badge revenue-kpi-card__badge--indigo" aria-hidden="true">
                  <Crown size={18} />
                </span>
              </div>
              <p className="revenue-kpi-card__value">{formatVnd(analytics.plusVnd, 'VND')}</p>
              <p className="revenue-kpi-card__meta">
                {isVi
                  ? `${analytics.plusCount} lượt mua · Chiếm ${analytics.plusPct}%`
                  : `${analytics.plusCount} orders · ${analytics.plusPct}% share`}
              </p>
            </article>
          </div>

          {/* Interactive Bar Chart + Plan Mix Breakdown */}
          <div className="revenue-visual-grid">
            <section className="revenue-chart-card" aria-label="Revenue Chart">
              <div className="revenue-chart-head">
                <div>
                  <h3 className="section-title" style={{ margin: 0, fontSize: '15.5px' }}>
                    {periodMode === 'DAY'
                      ? (isVi ? 'Biểu đồ doanh thu theo khung giờ (24h)' : 'Hourly Revenue Breakdown (24h)')
                      : periodMode === 'MONTH'
                        ? (isVi ? 'Biểu đồ doanh thu theo từng ngày trong tháng' : 'Daily Revenue Breakdown')
                        : periodMode === 'YEAR'
                          ? (isVi ? `Biểu đồ doanh thu 12 tháng năm ${selectedYear}` : `Monthly Revenue (${selectedYear})`)
                          : (isVi ? 'Xu hướng doanh thu theo tháng' : 'Monthly Revenue Trend')}
                  </h3>
                  <small className="admin-muted" style={{ marginTop: 2 }}>
                    {periodMode === 'MONTH' || periodMode === 'YEAR' || periodMode === 'ALL'
                      ? (isVi
                        ? 'Mẹo: Di chuột vào cột để xem chi tiết, hoặc bấm vào cột để phóng to kỳ đó.'
                        : 'Tip: Hover a bar for details, or click a bar to drill down.')
                      : (isVi
                        ? 'Di chuột vào từng cột giờ để xem doanh thu và số lượng giao dịch.'
                        : 'Hover over any hourly bar to inspect exact revenue and count.')}
                  </small>
                </div>

                <div className="revenue-chart-legend">
                  <span>
                    <i className="revenue-legend-dot" style={{ background: '#0f6b52' }} />
                    Essentials
                  </span>
                  <span>
                    <i className="revenue-legend-dot" style={{ background: '#4f46e5' }} />
                    Yearly Plan
                  </span>
                </div>
              </div>

              <div className="revenue-chart-stage">
                <div className="revenue-chart-yaxis" aria-hidden="true">
                  {yTicks.map((tick) => (
                    <span
                      key={tick.pct}
                      className="revenue-chart-yaxis__tick"
                      style={{ top: `${tick.pct}%` }}
                    >
                      {formatCompactVnd(tick.value)}
                    </span>
                  ))}
                </div>

                <div className="revenue-bars-scroll">
                  <div
                    className="revenue-bars"
                    style={{ '--bucket-count': analytics.buckets.length }}
                  >
                    <div className="revenue-bars-gridlines" aria-hidden="true">
                      {yTicks.map((tick) => (
                        <span
                          key={tick.pct}
                          className={`revenue-bars-gridline${tick.pct === 100 ? ' revenue-bars-gridline--base' : ''}`}
                          style={{ top: `${tick.pct}%` }}
                        />
                      ))}
                    </div>

                    {analytics.buckets.map((bucket, idx) => {
                      const totalPx =
                        bucket.total > 0
                          ? Math.max(3, Math.round((bucket.total / yMax) * PLOT_HEIGHT_PX))
                          : 0
                      const essHeightPx =
                        bucket.total > 0
                          ? Math.round((bucket.essentials / bucket.total) * totalPx)
                          : 0
                      const plusHeightPx =
                        bucket.total > 0 ? Math.max(0, totalPx - essHeightPx) : 0
                      const clickable = Boolean(bucket.drillDate || bucket.drillMonth)
                      const totalBuckets = analytics.buckets.length
                      const alignMod =
                        idx <= 1
                          ? ' revenue-bar-tooltip--start'
                          : idx >= totalBuckets - 2
                            ? ' revenue-bar-tooltip--end'
                            : ''
                      const tooltipBottomPx = Math.min(
                        PLOT_HEIGHT_PX + 6,
                        bucket.total > 0 ? totalPx + 6 : 8
                      )

                      return (
                        <button
                          key={bucket.key}
                          type="button"
                          className={`revenue-bar-col${bucket.total > 0 ? ' has-value' : ''}${clickable ? ' revenue-bar-col--clickable' : ''}`}
                          onClick={() => clickable && handleBarClick(bucket)}
                          aria-label={`${bucket.fullLabel}: ${formatVnd(bucket.total)}`}
                        >
                          <span className="revenue-bar-plot-cell">
                            <span
                              className={`revenue-bar-tooltip${alignMod}`}
                              style={{ bottom: `${tooltipBottomPx}px` }}
                            >
                              <span>
                                {bucket.fullLabel}: {formatVnd(bucket.total)}
                              </span>
                              <span className="revenue-bar-tooltip__sub">
                                {isVi
                                  ? `${bucket.count} giao dịch · Essentials ${formatVnd(bucket.essentials)} · Yearly ${formatVnd(bucket.plus)}`
                                  : `${bucket.count} tx · Essentials ${formatVnd(bucket.essentials)} · Yearly ${formatVnd(bucket.plus)}`}
                              </span>
                            </span>
                            <span
                              className="revenue-bar-stack"
                              style={{
                                height: bucket.total > 0 ? `${totalPx}px` : '2px',
                              }}
                            >
                              {essHeightPx > 0 && (
                                <span
                                  className="revenue-bar-seg--essentials"
                                  style={{ height: `${essHeightPx}px` }}
                                />
                              )}
                              {plusHeightPx > 0 && (
                                <span
                                  className="revenue-bar-seg--plus"
                                  style={{ height: `${plusHeightPx}px` }}
                                />
                              )}
                            </span>
                          </span>
                          <span className="revenue-bar-label">{bucket.label || '\u00A0'}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {periodMode === 'DAY' && analytics.totalCount === 0 && latestActiveDate && latestActiveDate !== selectedDate && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <small className="admin-muted">
                    {isVi
                      ? `Ngày đang chọn chưa có giao dịch. Ngày gần nhất có doanh thu là ${latestActiveDate.split('-').reverse().join('/')}.`
                      : `No transfers on selected date. Latest active date is ${latestActiveDate}.`}
                  </small>
                  <button
                    type="button"
                    className="revenue-date-nav__today"
                    onClick={() => setSelectedDate(latestActiveDate)}
                  >
                    {isVi
                      ? `Xem ngày ${latestActiveDate.split('-').reverse().join('/')}`
                      : `Jump to ${latestActiveDate}`}
                  </button>
                </div>
              )}
            </section>

            <aside className="revenue-mix-card" aria-label="Plan Revenue Share">
              <div>
                <h3 className="section-title" style={{ margin: 0, fontSize: '15.5px' }}>
                  {isVi ? 'Cơ cấu Doanh thu theo Gói' : 'Revenue Mix by Plan'}
                </h3>
                <small className="admin-muted" style={{ marginTop: 2 }}>
                  {isVi ? 'Tỷ trọng đóng góp trong kỳ đang chọn' : 'Contribution share in selected period'}
                </small>
              </div>

              <div className="revenue-mix-track" aria-hidden="true">
                <div
                  className="revenue-mix-fill--essentials"
                  style={{ width: `${analytics.essentialsPct}%` }}
                />
                <div
                  className="revenue-mix-fill--plus"
                  style={{ width: `${analytics.plusPct}%` }}
                />
              </div>

              <ul className="revenue-mix-list">
                <li className="revenue-mix-item">
                  <div className="revenue-mix-item__left">
                    <span className="revenue-legend-dot" style={{ background: '#0f6b52', margin: 0 }} />
                    <div>
                      <strong>Essentials</strong>
                      <small className="admin-muted">
                        {isVi ? `${analytics.essentialsCount} giao dịch` : `${analytics.essentialsCount} transfers`}
                      </small>
                    </div>
                  </div>
                  <div className="revenue-mix-item__right">
                    <strong>{formatVnd(analytics.essentialsVnd)}</strong>
                    <small className="admin-muted">{analytics.essentialsPct}%</small>
                  </div>
                </li>

                <li className="revenue-mix-item">
                  <div className="revenue-mix-item__left">
                    <span className="revenue-legend-dot" style={{ background: '#4f46e5', margin: 0 }} />
                    <div>
                      <strong>Yearly Plan</strong>
                      <small className="admin-muted">
                        {isVi ? `${analytics.plusCount} giao dịch` : `${analytics.plusCount} transfers`}
                      </small>
                    </div>
                  </div>
                  <div className="revenue-mix-item__right">
                    <strong>{formatVnd(analytics.plusVnd)}</strong>
                    <small className="admin-muted">{analytics.plusPct}%</small>
                  </div>
                </li>
              </ul>

              <div className="revenue-peak-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: 'var(--color-heading)' }}>
                  <TrendingUp size={15} />
                  <span>{isVi ? 'Điểm cao nhất trong kỳ' : 'Peak Point in Period'}</span>
                </div>
                <p style={{ margin: '4px 0 0', color: 'var(--color-text)' }}>
                  {analytics.peakBucket && analytics.peakBucket.total > 0
                    ? (isVi
                      ? `${analytics.peakBucket.fullLabel} đạt ${formatVnd(analytics.peakBucket.total)} (${analytics.peakBucket.count} giao dịch)`
                      : `${analytics.peakBucket.fullLabel} reached ${formatVnd(analytics.peakBucket.total)} (${analytics.peakBucket.count} tx)`)
                    : (isVi ? 'Chưa có dữ liệu cao điểm trong kỳ này.' : 'No peak activity recorded in this period.')}
                </p>
              </div>
            </aside>
          </div>

          {/* Global Multi-Column Search + Plan Filter */}
          <form
            className="card revenue-search-bar"
            onSubmit={(e) => e.preventDefault()}
            aria-label="Transaction history search"
          >
            <label className="admin-filter">
              <span>
                {isVi
                  ? 'Tìm kiếm toàn bảng (Họ tên, Email, Mã LV..., SePay ID, Gói, Số tiền, Nội dung CK...)'
                  : 'Global Search (Full Name, Email, Code LV..., SePay ID, Plan, Amount, Content...)'}
              </span>
              <input
                className="field__input"
                type="search"
                placeholder={
                  isVi
                    ? 'Nhập bất kỳ thông tin nào (hỗ trợ tìm không dấu)…'
                    : 'Type anything to filter across all columns…'
                }
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </label>
            <label className="admin-filter">
              <span>{isVi ? 'Lọc theo gói' : 'Filter by Plan'}</span>
              <select
                className="field__input"
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
              >
                <option value="ALL">{isVi ? 'Tất cả gói' : 'All plans'}</option>
                <option value="essentials">Essentials</option>
                <option value="plus">Yearly Plan</option>
              </select>
            </label>
            <button
              type="button"
              className="revenue-clear-btn"
              onClick={() => {
                setHistorySearch('')
                setPlanFilter('ALL')
              }}
            >
              {isVi ? 'Xóa bộ lọc' : 'Clear'}
            </button>
          </form>

          <section className="card handover-panel">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h2 className="section-title" style={{ margin: 0 }}>
                {isVi
                  ? `Lịch sử giao dịch trong kỳ (${filteredSucceededTransactions.length})`
                  : `Period Transaction History (${filteredSucceededTransactions.length})`}
              </h2>
              <span className="badge">{periodSubtitle}</span>
            </div>

            {filteredSucceededTransactions.length === 0 ? (
              <p className="page-text" style={{ marginTop: 12 }}>
                {periodFilteredTransactions.length === 0
                  ? (isVi ? 'Không có giao dịch thành công nào trong kỳ thời gian đang chọn.' : 'No successful transactions in the selected period.')
                  : (isVi ? 'Không tìm thấy giao dịch nào khớp từ khóa tìm kiếm.' : 'No transactions match your search query.')}
              </p>
            ) : (
              <div className="admin-table-wrap" style={{ marginTop: 14 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>SePay ID</th>
                      <th>{isVi ? 'Thời gian' : 'Time'}</th>
                      <th>{isVi ? 'Khách hàng' : 'Customer'}</th>
                      <th>{isVi ? 'Gói dịch vụ' : 'Plan'}</th>
                      <th>{isVi ? 'Mã thanh toán' : 'Payment Code'}</th>
                      <th>{isVi ? 'Số tiền' : 'Amount'}</th>
                      <th>{isVi ? 'Ngân hàng & Nội dung CK' : 'Bank & Transfer Content'}</th>
                      <th>{isVi ? 'Trạng thái' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSucceededTransactions.map((tx) => (
                      <tr key={tx.transactionId}>
                        <td className="admin-table__nowrap">
                          <strong>#{tx.sepayId ?? tx.transactionId.slice(0, 8)}</strong>
                          {tx.referenceCode && (
                            <small className="admin-muted">{tx.referenceCode}</small>
                          )}
                        </td>
                        <td className="admin-table__nowrap">
                          {formatDateTime(tx.transactionDate || tx.createdAt, language)}
                        </td>
                        <td>
                          <strong>{tx.userFullName || fallbackUserLabel}</strong>
                          <small className="admin-muted">{tx.userEmail || '—'}</small>
                        </td>
                        <td className="admin-table__nowrap">
                          <strong>{displayPlanName(tx.planId)}</strong>
                          {tx.billingCycle && (
                            <small className="admin-muted">{tx.billingCycle}</small>
                          )}
                        </td>
                        <td className="admin-table__nowrap">
                          {tx.extractedPaymentCode ? (
                            <code><strong>{tx.extractedPaymentCode}</strong></code>
                          ) : (
                            <span className="admin-muted">—</span>
                          )}
                        </td>
                        <td className="admin-table__nowrap">
                          <strong>{formatVnd(tx.amount, tx.currency)}</strong>
                        </td>
                        <td className="admin-table__details">
                          <div><strong>{tx.bankGateway || 'VietinBank'}</strong></div>
                          <small className="admin-muted">{tx.transferContent || '—'}</small>
                        </td>
                        <td className="admin-table__nowrap">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span className="handover-status handover-status--success">
                              <span className="handover-status__dot" aria-hidden="true" />
                              {getMatchLabel(tx.matchStatus, isVi)}
                            </span>
                            {/* {tx.rawPayload && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setViewingPayloadTx(tx)}
                              >
                                JSON
                              </Button>
                            )} */}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {status === 'ready' && activeTab === 'reconcile' && (
        <div style={{ display: 'grid', gap: '24px', marginTop: '16px' }}>
          <form
            className="card revenue-search-bar revenue-search-bar--reconcile"
            onSubmit={(e) => e.preventDefault()}
            aria-label="Reconciliation global search"
          >
            <label className="admin-filter">
              <span>
                {isVi
                  ? 'Tìm kiếm toàn bảng đối soát (Họ tên, Email, Mã LV..., SePay ID, Trạng thái, Số tiền...)'
                  : 'Global Reconciliation Search (Full Name, Email, Code LV..., SePay ID, Status, Amount...)'}
              </span>
              <input
                className="field__input"
                type="search"
                placeholder={
                  isVi
                    ? 'Nhập họ tên, email, mã đơn LV... hoặc nội dung chuyển khoản…'
                    : 'Search across unmatched webhooks and pending/review orders…'
                }
                value={reconcileSearch}
                onChange={(e) => setReconcileSearch(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="revenue-clear-btn"
              onClick={() => setReconcileSearch('')}
            >
              {isVi ? 'Xóa bộ lọc' : 'Clear'}
            </button>
          </form>

          <section className="card handover-panel">
            <h2 className="section-title">
              {isVi
                ? `Giao dịch Webhook cần đối soát (${filteredUnmatchedTransactions.length})`
                : `Unmatched / Review Webhook Transactions (${filteredUnmatchedTransactions.length})`}
            </h2>

            {filteredUnmatchedTransactions.length === 0 ? (
              <p className="page-text" style={{ marginTop: 12 }}>
                {isVi
                  ? 'Không có giao dịch nào bị lệch hoặc chưa khớp đơn.'
                  : 'No unmatched or discrepant transactions found.'}
              </p>
            ) : (
              <div className="admin-table-wrap" style={{ marginTop: 14 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>SePay ID</th>
                      <th>{isVi ? 'Thời gian' : 'Time'}</th>
                      <th>{isVi ? 'Khách hàng' : 'Customer'}</th>
                      <th>{isVi ? 'Ngân hàng' : 'Bank'}</th>
                      <th>{isVi ? 'Số tiền' : 'Amount'}</th>
                      <th>{isVi ? 'Nội dung CK' : 'Content'}</th>
                      <th>{isVi ? 'Mã tách được' : 'Extracted Code'}</th>
                      <th>{isVi ? 'Trạng thái khớp' : 'Match Status'}</th>
                      <th>{isVi ? 'Thao tác' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUnmatchedTransactions.map((tx) => (
                      <tr key={tx.transactionId}>
                        <td className="admin-table__nowrap">
                          <strong>#{tx.sepayId ?? tx.transactionId.slice(0, 8)}</strong>
                        </td>
                        <td className="admin-table__nowrap">
                          {formatDateTime(tx.transactionDate || tx.createdAt, language)}
                        </td>
                        <td>
                          {tx.userFullName ? (
                            <>
                              <strong>{tx.userFullName}</strong>
                              <small className="admin-muted">{tx.userEmail || '—'}</small>
                            </>
                          ) : (
                            <span className="admin-muted">—</span>
                          )}
                        </td>
                        <td>{tx.bankGateway || 'VietinBank'}</td>
                        <td className="admin-table__nowrap">
                          <strong>{formatVnd(tx.amount, tx.currency)}</strong>
                        </td>
                        <td className="admin-table__details">
                          <div>{tx.transferContent || '—'}</div>
                          {tx.failureMessage && (
                            <small className="admin-muted">{tx.failureMessage}</small>
                          )}
                        </td>
                        <td>
                          {tx.extractedPaymentCode ? (
                            <code>{tx.extractedPaymentCode}</code>
                          ) : (
                            <span className="admin-muted">—</span>
                          )}
                        </td>
                        <td>
                          <span className="handover-status handover-status--warning">
                            <span className="handover-status__dot" aria-hidden="true" />
                            {tx.matchStatus}
                          </span>
                        </td>
                        <td className="admin-table__nowrap">
                          <div style={{ display: 'flex', gap: 8 }}>
                            <Button size="sm" onClick={() => openAssignModal(tx)}>
                              {isVi ? 'Gán đơn & Kích hoạt' : 'Assign & Activate'}
                            </Button>
                            {tx.rawPayload && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setViewingPayloadTx(tx)}
                              >
                                JSON
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card handover-panel">
            <h2 className="section-title">
              {isVi
                ? `Đơn thanh toán đang chờ hoặc cần review (${filteredReviewOrders.length})`
                : `Orders Pending or Needing Review (${filteredReviewOrders.length})`}
            </h2>

            {filteredReviewOrders.length === 0 ? (
              <p className="page-text" style={{ marginTop: 12 }}>
                {isVi ? 'Không có đơn thanh toán nào đang chờ xử lý.' : 'No orders currently awaiting review.'}
              </p>
            ) : (
              <div className="admin-table-wrap" style={{ marginTop: 14 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>{isVi ? 'Mã thanh toán' : 'Payment Code'}</th>
                      <th>{isVi ? 'Khách hàng' : 'Customer'}</th>
                      <th>{isVi ? 'Gói / Chu kỳ' : 'Plan / Cycle'}</th>
                      <th>{isVi ? 'Số tiền đơn' : 'Order Amount'}</th>
                      <th>{isVi ? 'Trạng thái' : 'Status'}</th>
                      <th>{isVi ? 'Lý do Review' : 'Review Reason'}</th>
                      <th>{isVi ? 'Hết hạn lúc' : 'Expires At'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReviewOrders.map((order) => (
                      <tr key={order.orderId}>
                        <td>
                          <code><strong>{order.paymentCode}</strong></code>
                        </td>
                        <td>
                          <strong>{order.userFullName || fallbackUserLabel}</strong>
                          <small className="admin-muted">{order.userEmail || '—'}</small>
                        </td>
                        <td>
                          <strong>{displayPlanName(order.planId)}</strong>
                          <small className="admin-muted">{order.billingCycle}</small>
                        </td>
                        <td className="admin-table__nowrap">
                          <strong>{formatVnd(order.amount, order.currency)}</strong>
                        </td>
                        <td>
                          <span
                            className={`handover-status handover-status--${order.status === 'NEEDS_REVIEW' ? 'danger' : 'info'
                              }`}
                          >
                            <span className="handover-status__dot" aria-hidden="true" />
                            {order.status}
                          </span>
                        </td>
                        <td>{order.reviewReason || '—'}</td>
                        <td className="admin-table__nowrap">
                          {formatDateTime(order.expiresAt, language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {assigningTx && (
        <ConfirmDialog
          title={
            isVi
              ? `Gán giao dịch SePay #${assigningTx.sepayId || assigningTx.transactionId.slice(0, 8)}`
              : `Assign SePay Transaction #${assigningTx.sepayId || assigningTx.transactionId.slice(0, 8)}`
          }
          busy={busy}
          onClose={() => setAssigningTx(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setAssigningTx(null)} disabled={busy}>
                {isVi ? 'Hủy' : 'Cancel'}
              </Button>
              <Button
                onClick={handleConfirmAssign}
                disabled={busy || !selectedOrderId.trim()}
              >
                {busy
                  ? (isVi ? 'Đang xử lý…' : 'Assigning…')
                  : (isVi ? 'Xác nhận Gán & Kích hoạt gói' : 'Confirm & Activate Plan')}
              </Button>
            </>
          }
        >
          <div style={{ display: 'grid', gap: 14 }}>
            <p className="page-text">
              {isVi ? 'Số tiền nhận được: ' : 'Received Amount: '}
              <strong>{formatVnd(assigningTx.amount, assigningTx.currency)}</strong>
              {' · '}
              {isVi ? 'Nội dung: ' : 'Content: '}
              <code>{assigningTx.transferContent || '—'}</code>
            </p>

            <label className="form-field">
              <span className="form-label">
                {isVi ? 'Chọn đơn thanh toán (hoặc nhập Order ID)' : 'Select Target Order (or enter Order ID)'}
              </span>
              {reviewOrders.length > 0 ? (
                <select
                  className="input"
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                >
                  <option value="">{isVi ? '-- Chọn đơn cần gán --' : '-- Choose an order --'}</option>
                  {reviewOrders.map((order) => (
                    <option key={order.orderId} value={order.orderId}>
                      {order.paymentCode} — {order.userFullName || order.userEmail || order.userId} — {displayPlanName(order.planId)} — {formatVnd(order.amount)} [{order.status}]
                    </option>
                  ))}
                </select>
              ) : null}
              <input
                className="input"
                style={{ marginTop: 8 }}
                placeholder={isVi ? 'Nhập Order ID thủ công...' : 'Or paste Order ID...'}
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
              />
            </label>

            <label className="form-field">
              <span className="form-label">{isVi ? 'Ghi chú đối soát (lưu vào Audit Log)' : 'Reconciliation Note (recorded in Audit Log)'}</span>
              <input
                className="input"
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
              />
            </label>
          </div>
        </ConfirmDialog>
      )}

      {viewingPayloadTx && (
        <ConfirmDialog
          title={`Raw Webhook Payload (#${viewingPayloadTx.sepayId || viewingPayloadTx.transactionId})`}
          onClose={() => setViewingPayloadTx(null)}
          actions={
            <Button variant="secondary" onClick={() => setViewingPayloadTx(null)}>
              {isVi ? 'Đóng' : 'Close'}
            </Button>
          }
        >
          <pre
            style={{
              maxHeight: 320,
              overflow: 'auto',
              padding: 12,
              borderRadius: 8,
              background: 'var(--color-surface-muted)',
              fontSize: 12,
            }}
          >
            {viewingPayloadTx.rawPayload}
          </pre>
        </ConfirmDialog>
      )}
    </AdminLayout>
  )
}
