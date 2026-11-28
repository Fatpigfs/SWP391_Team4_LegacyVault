// All text shown on the pricing page, one block per language.
// Prices and limits come from src/services/pricingService.js; the functions below
// turn those numbers into sentences. `plans` keys match the plan `id` from the API.

const enFullFeatures = [
  { label: 'Store digital asset information', supported: true },
  { label: 'Add trusted contacts', supported: true },
  { label: 'Store and attach encrypted documents', supported: true },
  { label: 'Assignments', supported: true },
  { label: "Dead Man's Switch", supported: true },
]

const viFullFeatures = [
  { label: 'Lưu thông tin tài sản số', supported: true },
  { label: 'Thêm những người liên hệ', supported: true },
  { label: 'Lưu trữ và đính kèm tài liệu được mã hóa', supported: true },
  { label: 'Assignments', supported: true },
  { label: "Dead Man's Switch", supported: true },
]

const en = {
  title: 'Compare plans',
  description: 'Start free. Upgrade to access more features.',
  controls: {
    badge: 'Plan controls',
    text: 'Choose monthly or yearly pricing.',
    monthly: 'Monthly',
    yearly: 'Yearly',
  },
  loading: 'Loading plans…',
  error: 'We could not load the plans. Please try again.',
  retry: 'Try again',
  free: 'Free',
  includedInPlan: 'Included in your plan',
  renewCta: (name) => `Renew ${name}`,
  stackCta: (name) => `Add ${name}`,
  recommended: 'Most balanced',
  perMonth: '/month',
  perYear: '/year',
  billedMonthly: 'billed monthly',
  billedYearly: (monthlyEquivalent) => `≈ ${monthlyEquivalent}/month billed annually`,
  features: {
    collections: (n) => `${n} vault ${n === 1 ? 'collection' : 'collections'}`,
    records: (n) => `Store up to ${n} passwords, documents, and instructions`,
    trustedContacts: (n) => `${n} trusted ${n === 1 ? 'contact' : 'contacts'}`,
    attachmentsPerRecord: (n) => `Attach up to ${n} encrypted documents to each record`,
  },
  plans: {
    free: {
      name: 'Free',
      headline: 'Start by creating your digital assets and adding trusted contacts.',
      cta: 'Start free',
      features: [
        { label: 'Store digital asset information', supported: true },
        { label: 'Add trusted contacts', supported: true },
        { label: 'Store and attach encrypted documents', supported: true },
        { label: 'Assignments', supported: false },
        { label: "Dead Man's Switch", supported: false },
      ],
    },
    essentials: {
      name: 'Essentials',
      headline: "Unlock Assignments and Dead Man's Switch.",
      cta: 'Start Essentials',
      testNote: 'Presentation: 3 minutes for 2,000 VND',
      features: enFullFeatures,
    },
    plus: {
      name: 'Yearly Plan',
      badge: 'Best value · Save 20%',
      headline: 'All Essentials features for a full year.',
      cta: 'Start Yearly Plan',
      billingNote: 'billed annually',
      testNote: 'Presentation: 5 minutes for 10,000 VND',
      features: enFullFeatures,
    },
  },
}

const vi = {
  title: 'So sánh các gói',
  description:
    'Bắt đầu miễn phí. Nâng cấp để sử dụng nhiều chức năng hơn.',
  controls: {
    badge: 'Tùy chọn gói',
    text: 'Chọn thanh toán theo tháng hoặc theo năm.',
    monthly: 'Theo tháng',
    yearly: 'Theo năm',
  },
  loading: 'Đang tải các gói…',
  error: 'Không thể tải các gói. Vui lòng thử lại.',
  retry: 'Thử lại',
  free: 'Miễn phí',
  includedInPlan: 'Đã bao gồm trong gói hiện tại',
  renewCta: (name) => `Gia hạn ${name}`,
  stackCta: (name) => `Mua cộng dồn ${name}`,
  recommended: 'Cân bằng nhất',
  perMonth: '/tháng',
  perYear: '/năm',
  billedMonthly: 'thanh toán hằng tháng',
  billedYearly: (monthlyEquivalent) => `≈ ${monthlyEquivalent}/tháng, thanh toán hằng năm`,
  features: {
    collections: (n) => `${n} bộ sưu tập trong kho`,
    records: (n) => `Lưu tối đa ${n} mật khẩu, tài liệu và chỉ dẫn`,
    trustedContacts: (n) => `${n} người liên hệ tin cậy`,
    attachmentsPerRecord: (n) => `Đính kèm tối đa ${n} tài liệu được mã hóa cho mỗi hồ sơ`,
  },
  plans: {
    free: {
      name: 'Miễn phí',
      headline: 'Hãy bắt đầu bằng việc tạo các tài sản kỹ thuật số của bạn và thêm những người liên hệ.',
      cta: 'Bắt đầu miễn phí',
      features: [
        { label: 'Lưu thông tin tài sản số', supported: true },
        { label: 'Thêm những người liên hệ', supported: true },
        { label: 'Lưu trữ và đính kèm tài liệu được mã hóa', supported: true },
        { label: 'Chưa hỗ trợ Assignments', supported: false },
        { label: "Chưa hỗ trợ Dead Man's Switch", supported: false },
      ],
    },
    essentials: {
      name: 'Essentials',
      headline: "Mở khóa tính năng Assignments và Dead Man's Switch.",
      cta: 'Chọn gói Essentials',
      testNote: 'Presentation: 3 phút với giá 2000 đồng',
      features: viFullFeatures,
    },
    plus: {
      name: 'Yearly Plan',
      badge: 'Best value · Save 20%',
      headline: 'Đầy đủ tính năng gói Essentials trong trọn 1 năm.',
      cta: 'Chọn gói Yearly Plan',
      billingNote: 'thanh toán hằng năm',
      testNote: 'Presentation: 5 phút với giá 10000 đồng',
      features: viFullFeatures,
    },
  },
}

export const pricingContent = { en, vi }
