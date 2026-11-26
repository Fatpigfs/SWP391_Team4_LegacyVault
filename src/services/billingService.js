import { createDemoStorage } from '../mocks/demoStorage.js'
import { apiFetch, IS_DEMO_MODE } from './apiClient.js'
import { fetchPlans } from './pricingService.js'

const demoStorage = createDemoStorage('legacyvault-demo-billing')

function makeId(prefix) {
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
  return `${prefix}-${random}`
}

function makeDemoState() {
  const now = new Date()
  const periodEnd = new Date(now)
  periodEnd.setMonth(periodEnd.getMonth() + 1)

  return {
    subscription: {
      planId: 'essentials',
      billingCycle: 'MONTHLY',
      status: 'ACTIVE',
      startedAt: now.toISOString(),
      currentPeriodEndsAt: periodEnd.toISOString(),
      gracePeriodEndsAt: null,
      autoRenew: true,
    },
    methods: [{
      paymentMethodId: 'demo-method-4242',
      cardholderName: 'Demo Vault Owner',
      brand: 'VISA',
      lastFour: '4242',
      expiryMonth: 12,
      expiryYear: now.getFullYear() + 2,
      billingAddress: null,
      isDefault: true,
      createdAt: now.toISOString(),
      providerPaymentMethodToken: 'pm_mock_demo_success',
    }],
    transactions: [{
      transactionId: 'demo-transaction-initial',
      planId: 'essentials',
      billingCycle: 'MONTHLY',
      amount: 4.99,
      currency: 'USD',
      status: 'SUCCEEDED',
      providerReference: 'demo-provider-reference',
      failureCode: null,
      failureMessage: null,
      paymentMethodBrand: 'VISA',
      paymentMethodLastFour: '4242',
      createdAt: now.toISOString(),
    }],
    orders: [],
  }
}

function getDemoState() {
  const state = demoStorage.get() || makeDemoState()
  demoStorage.set(state)
  return state
}

function saveDemoState(state) {
  demoStorage.set(state)
  return state
}

function publicPaymentMethod(method) {
  const result = { ...method }
  delete result.providerPaymentMethodToken
  return result
}

export function getSubscription() {
  if (IS_DEMO_MODE) return Promise.resolve({ ...getDemoState().subscription })
  return apiFetch('/billing/subscription')
}

export function listPaymentMethods() {
  if (IS_DEMO_MODE) {
    return Promise.resolve(getDemoState().methods.map(publicPaymentMethod))
  }
  return apiFetch('/billing/payment-methods')
}

export function addPaymentMethod(data) {
  if (IS_DEMO_MODE) {
    const state = getDemoState()
    const makeDefault = Boolean(data.makeDefault) || state.methods.length === 0
    if (makeDefault) state.methods = state.methods.map((method) => ({ ...method, isDefault: false }))
    const method = {
      paymentMethodId: makeId('demo-method'),
      cardholderName: data.cardholderName.trim(),
      brand: data.brand.toUpperCase(),
      lastFour: data.lastFour,
      expiryMonth: Number(data.expiryMonth),
      expiryYear: Number(data.expiryYear),
      billingAddress: data.billingAddress || null,
      isDefault: makeDefault,
      createdAt: new Date().toISOString(),
      providerPaymentMethodToken: data.providerPaymentMethodToken,
    }
    state.methods.unshift(method)
    saveDemoState(state)
    return Promise.resolve(publicPaymentMethod(method))
  }
  return apiFetch('/billing/payment-methods', { method: 'POST', body: data })
}

export function setDefaultPaymentMethod(paymentMethodId) {
  if (IS_DEMO_MODE) {
    const state = getDemoState()
    const selected = state.methods.find((method) => method.paymentMethodId === paymentMethodId)
    if (!selected) return Promise.reject(new Error('Payment method not found.'))

    state.methods = state.methods.map((method) => ({
      ...method,
      isDefault: method.paymentMethodId === paymentMethodId,
    }))
    saveDemoState(state)
    return Promise.resolve(publicPaymentMethod(state.methods.find((method) => method.paymentMethodId === paymentMethodId)))
  }
  return apiFetch(`/billing/payment-methods/${encodeURIComponent(paymentMethodId)}/default`, { method: 'PUT' })
}

export function updatePaymentMethod(paymentMethodId, data) {
  if (IS_DEMO_MODE) {
    const state = getDemoState()
    const currentMethod = state.methods.find((method) => method.paymentMethodId === paymentMethodId)
    if (!currentMethod) return Promise.reject(new Error('Payment method not found.'))

    const updatedMethod = {
      ...currentMethod,
      expiryMonth: Number(data.expiryMonth),
      expiryYear: Number(data.expiryYear),
      billingAddress: data.billingAddress || currentMethod.billingAddress,
    }
    state.methods = state.methods.map((method) => (
      method.paymentMethodId === paymentMethodId ? updatedMethod : method
    ))
    saveDemoState(state)
    return Promise.resolve(publicPaymentMethod(updatedMethod))
  }
  return apiFetch(`/billing/payment-methods/${encodeURIComponent(paymentMethodId)}`, {
    method: 'PATCH',
    body: data,
  })
}

export async function checkout(data) {
  if (!IS_DEMO_MODE) return apiFetch('/billing/checkout', { method: 'POST', body: data })

  const state = getDemoState()
  const now = new Date()
  if (data.planId === 'free') {
    state.subscription = {
      planId: 'free',
      billingCycle: data.billingCycle,
      status: 'ACTIVE',
      startedAt: now.toISOString(),
      currentPeriodEndsAt: null,
      gracePeriodEndsAt: null,
      autoRenew: false,
    }
    saveDemoState(state)
    return { result: 'FREE_PLAN_ACTIVATED', transaction: null, subscription: { ...state.subscription } }
  }

  if (!data.acceptRecurringBilling) throw new Error('Recurring-billing consent is required.')
  const method = state.methods.find((item) => item.paymentMethodId === data.paymentMethodId)
  if (!method) throw new Error('Choose a saved demo payment method first.')
  const plans = await fetchPlans()
  const plan = plans.find((item) => item.id === data.planId)
  if (!plan) throw new Error('The selected plan was not found.')

  const amount = Number(plan.price[data.billingCycle.toLowerCase()] || 0)
  const declined = method.providerPaymentMethodToken?.endsWith('_declined')
  const periodEnd = new Date(now)
  if (data.billingCycle === 'YEARLY') periodEnd.setFullYear(periodEnd.getFullYear() + 1)
  else periodEnd.setMonth(periodEnd.getMonth() + 1)

  const transaction = {
    transactionId: makeId('demo-transaction'),
    planId: plan.id,
    billingCycle: data.billingCycle,
    amount,
    currency: plan.currency,
    status: declined ? 'FAILED' : 'SUCCEEDED',
    providerReference: declined ? null : makeId('demo-provider'),
    failureCode: declined ? 'SIMULATED_DECLINE' : null,
    failureMessage: declined ? 'This demo payment was declined by the simulated gateway.' : null,
    paymentMethodBrand: method.brand,
    paymentMethodLastFour: method.lastFour,
    createdAt: now.toISOString(),
  }
  state.transactions.unshift(transaction)

  if (!declined) {
    state.subscription = {
      planId: plan.id,
      billingCycle: data.billingCycle,
      status: 'ACTIVE',
      startedAt: now.toISOString(),
      currentPeriodEndsAt: periodEnd.toISOString(),
      gracePeriodEndsAt: null,
      autoRenew: true,
    }
  }
  saveDemoState(state)
  return {
    result: declined ? 'FAILED' : 'SUCCEEDED',
    transaction: { ...transaction },
    subscription: { ...state.subscription },
  }
}

export function cancelSubscription() {
  if (IS_DEMO_MODE) {
    const state = getDemoState()
    state.subscription = { ...state.subscription, autoRenew: false }
    saveDemoState(state)
    return Promise.resolve({ ...state.subscription })
  }
  return apiFetch('/billing/subscription/cancel', { method: 'POST' })
}

export function setAutoRenew(autoRenew) {
  if (IS_DEMO_MODE) {
    const state = getDemoState()
    const subscription = state.subscription
    if (!subscription || subscription.planId === 'free') {
      return Promise.reject(new Error('Auto-renew is only available for a paid subscription.'))
    }
    if (autoRenew && subscription.status !== 'ACTIVE') {
      return Promise.reject(new Error('Only an active subscription can enable auto-renew.'))
    }
    if (!autoRenew && !['ACTIVE', 'PAST_DUE'].includes(subscription.status)) {
      return Promise.reject(new Error('This subscription cannot change auto-renew.'))
    }
    if (autoRenew && !state.methods.some((method) => method.isDefault)) {
      return Promise.reject(new Error('Set a default payment method before enabling auto-renew.'))
    }
    state.subscription = { ...subscription, autoRenew: Boolean(autoRenew) }
    saveDemoState(state)
    return Promise.resolve({ ...state.subscription })
  }
  return apiFetch('/billing/subscription/auto-renew', {
    method: 'PUT',
    body: { autoRenew: Boolean(autoRenew) },
  })
}

export function listTransactions({ page = 0, size = 20 } = {}) {
  if (IS_DEMO_MODE) {
    const transactions = getDemoState().transactions
    return Promise.resolve({
      transactions: transactions.slice(page * size, (page + 1) * size),
      page,
      size,
      totalElements: transactions.length,
    })
  }
  const params = new URLSearchParams({ page: String(page), size: String(size) })
  return apiFetch(`/billing/transactions?${params}`)
}

const DEMO_VND_PRICES = {
  essentials: { MONTHLY: 2000, YEARLY: 2000 },
  plus: { MONTHLY: 10000, YEARLY: 10000 },
}

const DEMO_DURATION_SECONDS = {
  essentials: 180,
  plus: 300,
}

function makeDemoPaymentCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  let suffix = ''
  for (let i = 0; i < 8; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return `LV${suffix}`
}

export function createPaymentOrder({ planId, billingCycle }) {
  if (!IS_DEMO_MODE) {
    return apiFetch('/billing/orders', {
      method: 'POST',
      body: { planId, billingCycle },
    })
  }

  const state = getDemoState()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 15 * 60 * 1000)
  const normalizedCycle = String(billingCycle || 'MONTHLY').toUpperCase()
  const amount = DEMO_VND_PRICES[planId]?.[normalizedCycle] || 99000
  const paymentCode = makeDemoPaymentCode()
  const bankName = 'VietinBank'
  const transferContent = `SEVQR ${paymentCode}`
  const accountNumber = '101234567890'
  const accountName = 'LEGACY VAULT'
  const qrCodeUrl = `https://qr.sepay.vn/img?acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(bankName)}&amount=${amount}&des=${encodeURIComponent(transferContent)}&template=compact`

  const order = {
    orderId: makeId('demo-order'),
    userId: 'demo-owner',
    planId,
    billingCycle: normalizedCycle,
    amount,
    currency: 'VND',
    paymentCode,
    transferContent,
    status: 'PENDING',
    reviewReason: null,
    bankName,
    accountNumber,
    accountName,
    qrCodeUrl,
    expiresAt: expiresAt.toISOString(),
    paidAt: null,
    createdAt: now.toISOString(),
    serverTime: now.toISOString(),
    subscription: { ...state.subscription },
  }
  state.orders = [order, ...(state.orders || [])]
  saveDemoState(state)
  return Promise.resolve({ ...order })
}

export function getPaymentOrderStatus(orderId) {
  if (!IS_DEMO_MODE) {
    return apiFetch(`/billing/orders/${encodeURIComponent(orderId)}/payment-status`)
  }

  const state = getDemoState()
  const orders = state.orders || []
  const order = orders.find((item) => item.orderId === orderId)
  if (!order) return Promise.reject(new Error('Payment order not found.'))

  const now = new Date()
  if (order.status === 'PENDING' && new Date(order.expiresAt) <= now) {
    order.status = 'EXPIRED'
    saveDemoState(state)
  }

  return Promise.resolve({
    ...order,
    serverTime: now.toISOString(),
    subscription: { ...state.subscription },
  })
}

export function cancelPaymentOrder(orderId) {
  if (!IS_DEMO_MODE) {
    return apiFetch(`/billing/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    })
  }

  const state = getDemoState()
  const order = (state.orders || []).find((item) => item.orderId === orderId)
  if (!order) return Promise.reject(new Error('Payment order not found.'))
  if (order.status === 'PENDING') {
    order.status = 'CANCELLED'
    saveDemoState(state)
  }
  return Promise.resolve({
    ...order,
    serverTime: new Date().toISOString(),
    subscription: { ...state.subscription },
  })
}

export function simulateDemoSepayWebhook(orderId) {
  const state = getDemoState()
  const order = (state.orders || []).find((item) => item.orderId === orderId)
  if (!order) return Promise.reject(new Error('Payment order not found.'))

  const now = new Date()
  const existing = state.subscription
  const existingEndMs = existing?.currentPeriodEndsAt ? new Date(existing.currentPeriodEndsAt).getTime() : 0
  const hasRemainingPaid = existing
    && ['essentials', 'plus'].includes(existing.planId)
    && existing.status === 'ACTIVE'
    && existingEndMs > now.getTime()

  const addedSeconds = DEMO_DURATION_SECONDS[order.planId] || 180
  const baseMs = hasRemainingPaid ? existingEndMs : now.getTime()
  const periodEnd = new Date(baseMs + addedSeconds * 1000)
  const becomesYearly = order.planId === 'plus' || (hasRemainingPaid && existing.planId === 'plus')

  order.status = 'PAID'
  order.paidAt = now.toISOString()

  state.subscription = {
    planId: becomesYearly ? 'plus' : 'essentials',
    billingCycle: becomesYearly ? 'YEARLY' : 'MONTHLY',
    status: 'ACTIVE',
    startedAt: hasRemainingPaid && existing.startedAt ? existing.startedAt : now.toISOString(),
    currentPeriodEndsAt: periodEnd.toISOString(),
    gracePeriodEndsAt: null,
    autoRenew: false,
  }

  state.transactions.unshift({
    transactionId: makeId('sepay-tx'),
    planId: order.planId,
    billingCycle: order.billingCycle,
    amount: order.amount,
    currency: order.currency,
    status: 'SUCCEEDED',
    providerReference: order.paymentCode,
    failureCode: null,
    failureMessage: null,
    paymentMethodBrand: order.bankName,
    paymentMethodLastFour: String(order.accountNumber).slice(-4),
    createdAt: now.toISOString(),
  })

  saveDemoState(state)
  return Promise.resolve({
    ...order,
    serverTime: now.toISOString(),
    subscription: { ...state.subscription },
  })
}
