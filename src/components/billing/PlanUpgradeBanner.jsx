import { Lock, Sparkles, CheckCircle2 } from 'lucide-react'
import Button from '../Button.jsx'
import { useLanguage } from '../../i18n/LanguageContext.jsx'
import { ownerPaths } from '../../vault/paths.js'

export default function PlanUpgradeBanner({ feature = 'assignments', hasExistingData = false }) {
  const { language } = useLanguage()
  const isVi = language === 'vi'
  const isDms = feature === 'dms'

  const title = isDms
    ? (isVi
        ? "Mở khóa Công tắc sinh tử (Dead Man's Switch)"
        : "Unlock Dead Man's Switch")
    : (isVi
        ? 'Mở khóa Phân bổ di sản (Assignments)'
        : 'Unlock Asset Assignments')

  const description = hasExistingData
    ? (isDms
        ? (isVi
            ? 'Tài khoản của bạn hiện đang ở gói Miễn phí nên bộ đếm Dead Man’s Switch đang được tạm dừng và dữ liệu cũ được bảo lưu ở chế độ Chỉ xem. Hãy nâng cấp lên gói Essentials hoặc Yearly Plan để kích hoạt lại bộ đếm tự động.'
            : 'Your account is currently on the Free plan. Your previous Dead Man’s Switch settings and history are safely preserved in Read-only / Paused mode. Upgrade to Essentials or Yearly Plan to resume monitoring.')
        : (isVi
            ? 'Tài khoản của bạn hiện đang ở gói Miễn phí. Các cấu hình bàn giao bạn đã tạo trước đây vẫn được bảo lưu an toàn ở chế độ Chỉ xem. Hãy nâng cấp lên gói Essentials hoặc Yearly Plan để tạo mới hoặc chỉnh sửa phân bổ.'
            : 'Your account is currently on the Free plan. Your previously configured assignments are safely preserved in Read-only mode. Upgrade to Essentials or Yearly Plan to create or modify assignments.'))
    : (isDms
        ? (isVi
            ? 'Tính năng tự động giám sát định kỳ và kích hoạt quy trình bàn giao di sản khi mất liên lạc chỉ dành cho gói trả phí (Essentials hoặc Yearly Plan).'
            : 'Automated check-in monitoring and legacy handover triggering are exclusive to the Essentials and Yearly Plan subscriptions.')
        : (isVi
            ? 'Tính năng chỉ định Người thụ hưởng (Beneficiaries) và Người thi hành di chúc (Executor) cho từng tài sản số chỉ dành cho gói trả phí (Essentials hoặc Yearly Plan).'
            : 'Assigning designated Beneficiaries and Executors to your digital assets is exclusive to the Essentials and Yearly Plan subscriptions.'))

  const benefits = isVi
    ? [
        'Phân bổ tài sản cho Người thụ hưởng & Người thi hành đã xác thực',
        "Tự động giám sát an toàn qua Công tắc sinh tử (Dead Man's Switch)",
        'Kích hoạt quy trình thẩm định pháp lý & giải phóng tài sản mã hóa',
      ]
    : [
        'Assign assets to verified Beneficiaries & Digital Executors',
        "Automated safety check-ins with Dead Man's Switch",
        'Trigger legal verification & encrypted asset handover',
      ]

  return (
    <section
      className="card"
      style={{
        padding: '28px',
        marginBottom: '20px',
        border: '1px solid var(--color-border-accent, rgba(15, 107, 82, 0.28))',
        background:
          'linear-gradient(135deg, var(--color-highlight-bg, rgba(15, 107, 82, 0.06)) 0%, var(--color-surface) 100%)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '20px',
        }}
      >
        <div style={{ flex: '1 1 420px', minWidth: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'var(--color-primary-soft, rgba(15, 107, 82, 0.12))',
              color: 'var(--color-primary)',
              fontSize: '0.75rem',
              fontWeight: 700,
              marginBottom: '12px',
            }}
          >
            <Lock size={13} />
            <span>{isVi ? 'TÍNH NĂNG GÓI TRẢ PHÍ · ESSENTIALS / YEARLY PLAN' : 'PAID PLAN FEATURE · ESSENTIALS / YEARLY PLAN'}</span>
          </div>

          <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem', color: 'var(--color-heading)' }}>
            {title}
          </h2>
          <p style={{ margin: '0 0 16px', color: 'var(--color-muted)', fontSize: '0.9rem', lineHeight: 1.6 }}>
            {description}
          </p>

          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
            {benefits.map((line) => (
              <li
                key={line}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.85rem',
                  color: 'var(--color-text)',
                }}
              >
                <CheckCircle2 size={16} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'center',
            gap: '10px',
            alignSelf: 'center',
          }}
        >
          <Button to={`${ownerPaths.billing}?step=plans`} size="lg">
            <Sparkles size={16} />
            {isVi ? 'Nâng cấp gói ngay' : 'Upgrade Plan Now'}
          </Button>
          <small style={{ color: 'var(--color-muted)', fontSize: '0.78rem' }}>
            {isVi
              ? 'Thanh toán tự động trong 3–5 giây qua VietQR SePay'
              : 'Instant activation in 3–5s via SePay VietQR'}
          </small>
        </div>
      </div>
    </section>
  )
}
