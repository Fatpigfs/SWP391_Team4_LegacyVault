import { useEffect, useState } from 'react'
import { getSubscription } from '../services/billingService.js'

const PAID_PLANS = new Set(['essentials', 'plus'])

export function isPaidSubscriptionActive(subscription) {
  if (!subscription) return false
  const planId = String(subscription.planId || 'free').trim().toLowerCase()
  if (!PAID_PLANS.has(planId)) return false

  const status = String(subscription.status || '').trim().toUpperCase()
  const nowMs = Date.now()

  if (status === 'ACTIVE') {
    if (!subscription.currentPeriodEndsAt) return true
    const endMs = new Date(subscription.currentPeriodEndsAt).getTime()
    return Number.isNaN(endMs) || endMs > nowMs
  }

  if (status === 'PAST_DUE') {
    if (!subscription.gracePeriodEndsAt) return false
    const graceMs = new Date(subscription.gracePeriodEndsAt).getTime()
    return !Number.isNaN(graceMs) && graceMs > nowMs
  }

  return false
}

export default function usePlanAccess() {
  const [subscription, setSubscription] = useState(null)
  const [loadingPlan, setLoadingPlan] = useState(true)

  const refreshPlan = async () => {
    setLoadingPlan(true)
    try {
      const sub = await getSubscription()
      setSubscription(sub)
    } catch {
      setSubscription({ planId: 'free', status: 'ACTIVE' })
    } finally {
      setLoadingPlan(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const load = () => {
      getSubscription()
        .then((sub) => {
          if (!cancelled) setSubscription(sub)
        })
        .catch(() => {
          if (!cancelled) setSubscription({ planId: 'free', status: 'ACTIVE' })
        })
        .finally(() => {
          if (!cancelled) setLoadingPlan(false)
        })
    }
    load()
    window.addEventListener('legacyvault:subscription-updated', load)
    return () => {
      cancelled = true
      window.removeEventListener('legacyvault:subscription-updated', load)
    }
  }, [])

  const isPaidPlan = isPaidSubscriptionActive(subscription)

  return {
    subscription,
    isPaidPlan,
    loadingPlan,
    refreshPlan,
  }
}
