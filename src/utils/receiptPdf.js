/**
 * Shared receipt formatting helpers and PDF receipt generator for billing flows.
 */

export function readableCardBrand(brand = '') {
  const normalized = String(brand).toLowerCase()
  if (normalized === 'amex') return 'American Express'
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Card'
}

export function formatPaymentMethodLabel(method, copy, isVietnamese) {
  if (!method) return copy.noPaymentRequired
  if (method.kind === 'SEPAY_QR') {
    return isVietnamese ? 'Chuyển khoản SePay VietQR' : 'SePay VietQR'
  }
  return `${readableCardBrand(method.brand)} •••• ${method.lastFour}`
}

export function formatReceiptAmount(transaction, fallbackPrice, language) {
  if (transaction?.amount == null) return fallbackPrice
  const currency = transaction.currency || 'USD'
  return `${new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
    style: 'currency',
    currency,
  }).format(Number(transaction.amount))} ${currency}`
}

export function formatReceiptTransactionId(transactionId) {
  if (!transactionId) return '—'
  return `LV-${String(transactionId).replace(/[^a-zA-Z0-9]/g, '').slice(-12).toUpperCase()}`
}

export function formatReceiptDate(createdAt, language) {
  const date = createdAt ? new Date(createdAt) : new Date()
  return new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'long',
  }).format(Number.isNaN(date.getTime()) ? new Date() : date)
}

function appendRow(parent, label, value, highlight = false) {
  const row = document.createElement('div')
  row.style.display = 'flex'
  row.style.justifyContent = 'space-between'
  row.style.alignItems = 'center'
  row.style.gap = '16px'
  row.style.padding = '12px 0'
  row.style.borderBottom = '1px solid #e5e7eb'

  const dt = document.createElement('span')
  dt.textContent = label
  dt.style.color = '#5d6c82'
  dt.style.fontSize = '13px'

  const dd = document.createElement('strong')
  dd.textContent = value
  dd.style.color = highlight ? '#0f6e66' : '#0f1d35'
  dd.style.fontSize = highlight ? '18px' : '13px'
  dd.style.fontWeight = highlight ? '700' : '600'
  dd.style.textAlign = 'right'

  row.append(dt, dd)
  parent.appendChild(row)
}

/**
 * Generates and downloads a styled PDF payment receipt for the completed transaction.
 */
export async function downloadReceiptPdf({
  language,
  copy,
  planName,
  billingCycle,
  transaction,
  method,
  fallbackPrice,
}) {
  const isVi = language === 'vi'
  const txCode = formatReceiptTransactionId(transaction?.transactionId)
  const amountText = formatReceiptAmount(transaction, fallbackPrice, language)
  const paymentText = formatPaymentMethodLabel(method, copy, isVi)
  const dateText = formatReceiptDate(transaction?.createdAt, language)
  const cycleText = billingCycle === 'YEARLY' ? copy.yearly : copy.monthly

  const container = document.createElement('div')
  container.style.position = 'fixed'
  container.style.left = '-99999px'
  container.style.top = '0'
  container.style.width = '560px'
  container.style.padding = '40px'
  container.style.background = '#ffffff'
  container.style.fontFamily = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
  container.style.color = '#0f1d35'
  container.style.boxSizing = 'border-box'

  const header = document.createElement('div')
  header.style.display = 'flex'
  header.style.justifyContent = 'space-between'
  header.style.alignItems = 'center'
  header.style.marginBottom = '24px'

  const brand = document.createElement('div')
  brand.textContent = 'LegacyVault'
  brand.style.fontSize = '22px'
  brand.style.fontWeight = '800'
  brand.style.color = '#0f6e66'

  const badge = document.createElement('span')
  badge.textContent = isVi ? 'ĐÃ THANH TOÁN' : 'PAID'
  badge.style.padding = '4px 12px'
  badge.style.borderRadius = '999px'
  badge.style.background = '#e5f1ef'
  badge.style.color = '#0f6e66'
  badge.style.fontSize = '11px'
  badge.style.fontWeight = '700'

  header.append(brand, badge)

  const title = document.createElement('h1')
  title.textContent = isVi ? 'Biên nhận thanh toán' : 'Payment Receipt'
  title.style.margin = '0 0 6px'
  title.style.fontSize = '20px'
  title.style.fontWeight = '700'

  const subtitle = document.createElement('p')
  subtitle.textContent = isVi
    ? 'Cảm ơn bạn đã tin tưởng và bảo vệ di sản số cùng LegacyVault.'
    : 'Thank you for keeping your digital legacy protected with LegacyVault.'
  subtitle.style.margin = '0 0 24px'
  subtitle.style.fontSize = '13px'
  subtitle.style.color = '#5d6c82'

  const card = document.createElement('div')
  card.style.border = '1px solid #e2e7ed'
  card.style.borderRadius = '12px'
  card.style.padding = '8px 20px'
  card.style.background = '#fbfcfd'

  appendRow(card, copy.amountPaid, amountText, true)
  appendRow(card, copy.plan, planName)
  appendRow(card, copy.billingCycle, cycleText)
  appendRow(card, copy.paymentMethod, paymentText)
  appendRow(card, copy.transactionId, txCode)
  appendRow(card, copy.date, dateText)
  if (card.lastElementChild) {
    card.lastElementChild.style.borderBottom = 'none'
  }

  const footer = document.createElement('p')
  footer.textContent = isVi
    ? 'Biên nhận được tạo tự động từ hệ thống LegacyVault.'
    : 'This receipt was generated automatically by LegacyVault.'
  footer.style.margin = '24px 0 0'
  footer.style.fontSize = '11px'
  footer.style.color = '#8a97a8'
  footer.style.textAlign = 'center'

  container.append(header, title, subtitle, card, footer)
  document.body.appendChild(container)

  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ])
    const canvas = await html2canvas(container, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
    })
    const imgData = canvas.toDataURL('image/png')
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const margin = 16
    const renderWidth = pageWidth - margin * 2
    const renderHeight = (canvas.height * renderWidth) / canvas.width
    pdf.addImage(imgData, 'PNG', margin, 18, renderWidth, renderHeight)

    const safeTx = txCode === '—' ? 'receipt' : txCode.toLowerCase()
    pdf.save(`legacyvault-${safeTx}.pdf`)
  } finally {
    container.remove()
  }
}
