import {
  mockAdminGetPermissions,
  mockAdminGetPolicies,
  mockAdminListIntegrations,
  mockAdminListUsers,
  mockAdminResetDemo,
  mockAdminSavePolicies,
  mockAdminSetIntegration,
  mockAdminSetPermission,
  mockAdminSetUserRole,
  mockAdminSetUserStatus,
} from '../mocks/mockAdminStore.js'
import { IS_DEMO_MODE, apiFetch } from './apiClient.js'

export { IS_DEMO_MODE }

// 1. GET /admin/dashboard
export async function getAdminDashboardApi(user) {
  if (IS_DEMO_MODE) {
    const users = await mockAdminListUsers(user)
    return {
      metrics: {
        total_users: users.length,
        pending_requests: 3,
        notifications_sent: 156,
        audit_events: 1247,
      },
      users: users.map((u) => ({
        id: u.id,
        user_id: u.id,
        fullName: u.fullName || u.name,
        name: u.fullName || u.name,
        identifier: u.email || u.identifier,
        email: u.email || u.identifier,
        role: u.role,
        status: u.status,
      })),
      access_requests: [
        {
          request_id: 'req-001',
          user_name: 'Anthony Walker',
          requested_role: 'DIGITAL_EXECUTOR',
          case_id: 'LV-1042',
          requested_date: '24 Sep 2026',
          status: 'PENDING',
        },
      ],
      roles_summary: [],
      system_settings: [],
    }
  }

  const data = await apiFetch('/admin/dashboard')
  const rawUsers = data.user_management_preview || data.users || []
  return {
    ...data,
    metrics: data.metrics || {
      total_users: data.kpi_metrics?.total_users ?? rawUsers.length,
      pending_requests: data.kpi_metrics?.pending_requests ?? 0,
      notifications_sent: data.kpi_metrics?.notifications_sent ?? 0,
      audit_events: data.kpi_metrics?.audit_events ?? 0,
    },
    users: rawUsers.map((u, i) => ({
      id: u.user_id || u.id || `u-${i + 1}`,
      user_id: u.user_id || u.id || `u-${i + 1}`,
      fullName: u.name || u.fullName || 'User',
      name: u.name || u.fullName || 'User',
      identifier:
        u.email ||
        u.identifier ||
        `${(u.name || 'user').toLowerCase().replace(/[^a-z0-9]/g, '.')}@legacyvault.demo`,
      email: u.email || u.identifier,
      role: u.role?.toUpperCase() || 'VAULT_OWNER',
      status: u.status?.toUpperCase() || 'ACTIVE',
      created_date_formatted: u.created_date_formatted,
    })),
    access_requests: (data.access_requests_queue || data.access_requests || []).map((request) => ({
      ...request,
      request_id: request.request_id || request.requestId,
      user_name: request.requester_name || request.user_name || request.userName || 'User',
      requested_role: request.requested_role_or_purpose || request.requested_role || request.requestedRole || '',
      status: request.status || 'PENDING',
    })),
    roles_summary: data.roles_and_permissions_summary || data.roles_summary || [],
    system_settings: data.system_settings_modules || data.system_settings || [],
  }
}

// 2. POST /admin/access-requests/{requestId}/approve
export async function approveAccessRequestApi(requestId) {
  if (IS_DEMO_MODE) {
    return { success: true, request_id: requestId, status: 'APPROVED' }
  }
  return apiFetch(`/admin/access-requests/${encodeURIComponent(requestId)}/approve`, {
    method: 'POST',
  })
}

// 3. POST /admin/access-requests/{requestId}/reject
export async function rejectAccessRequestApi(requestId) {
  if (IS_DEMO_MODE) {
    return { success: true, request_id: requestId, status: 'REJECTED' }
  }
  return apiFetch(`/admin/access-requests/${encodeURIComponent(requestId)}/reject`, {
    method: 'POST',
  })
}

// ---------------- Existing Page Wrapper Methods ----------------

function normalizeAdminUser(user) {
  return {
    id: String(user.id || user.user_id || ''),
    user_id: String(user.id || user.user_id || ''),
    fullName: user.fullName || user.full_name || user.name || 'User',
    name: user.fullName || user.full_name || user.name || 'User',
    identifier: user.identifier || user.email || '',
    email: user.email || user.identifier || '',
    role: String(user.role || 'VAULT_OWNER').toUpperCase(),
    status: String(user.status || 'ACTIVE').toUpperCase(),
    createdAt: user.createdAt || user.created_at || null,
    created_date_formatted: user.createdAt || user.created_at || null,
  }
}

export async function listUsers(user, filters = {}) {
  if (IS_DEMO_MODE) return mockAdminListUsers(user)

  const params = new URLSearchParams({
    search: filters.search || '',
    role: filters.role || 'ALL',
    status: filters.status || 'ALL',
    page: '0',
    size: '100',
  })
  const firstPage = await apiFetch(`/admin/users?${params}`)
  const users = firstPage.users || []
  const totalPages = firstPage.pagination?.totalPages ?? firstPage.pagination?.total_pages ?? 1

  if (totalPages > 1) {
    const remainingPages = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) => {
        params.set('page', String(index + 1))
        return apiFetch(`/admin/users?${params}`)
      }),
    )
    users.push(...remainingPages.flatMap((page) => page.users || []))
  }

  return users.map(normalizeAdminUser)
}

export async function setUserStatus(user, userId, status) {
  if (IS_DEMO_MODE) return mockAdminSetUserStatus(user, userId, status)
  return apiFetch(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    body: { status },
  })
}

export async function setUserRole(user, userId, role) {
  if (IS_DEMO_MODE) return mockAdminSetUserRole(user, userId, role)
  return apiFetch(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: { role },
  })
}

function normalizePermissionMatrix(matrix = {}) {
  const adminPerms = matrix.ADMIN || matrix.SYSTEM_ADMIN || []
  const executorPerms = matrix.EXECUTOR || matrix.DIGITAL_EXECUTOR || []
  return {
    ...matrix,
    ADMIN: adminPerms,
    SYSTEM_ADMIN: adminPerms,
    EXECUTOR: executorPerms,
    DIGITAL_EXECUTOR: executorPerms,
  }
}

export async function getPermissions(user) {
  if (IS_DEMO_MODE) return mockAdminGetPermissions(user)
  const data = await apiFetch('/admin/permissions')
  return {
    ...data,
    matrix: normalizePermissionMatrix(data?.matrix),
    locked: normalizePermissionMatrix(data?.locked),
  }
}

export async function setPermission(user, role, permission, granted) {
  if (IS_DEMO_MODE) return mockAdminSetPermission(user, role, permission, granted)
  const matrix = await apiFetch('/admin/permissions', {
    method: 'PATCH',
    body: { role, permission, granted },
  })
  return normalizePermissionMatrix(matrix)
}

export async function getPolicies(user) {
  if (IS_DEMO_MODE) return mockAdminGetPolicies(user)
  return apiFetch('/admin/policies')
}

export async function savePolicies(user, policies) {
  if (IS_DEMO_MODE) return mockAdminSavePolicies(user, policies)
  return apiFetch('/admin/policies', {
    method: 'PUT',
    body: policies,
  })
}

export async function listIntegrations(user) {
  if (IS_DEMO_MODE) return mockAdminListIntegrations(user)
  return apiFetch('/admin/integrations')
}

export async function setIntegration(user, id, enabled) {
  if (IS_DEMO_MODE) return mockAdminSetIntegration(user, id, enabled)
  return apiFetch(`/admin/integrations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { enabled },
  })
}

export const resetAllDemoData = (user) => mockAdminResetDemo(user)

let demoUnmatchedState = {
  transactions: [
    {
      transactionId: 'demo-sepay-tx-101',
      sepayId: 904512,
      orderId: null,
      userId: null,
      planId: null,
      billingCycle: null,
      amount: 199000,
      currency: 'VND',
      status: 'PENDING_REVIEW',
      matchStatus: 'UNMATCHED',
      extractedPaymentCode: null,
      bankGateway: 'VietinBank',
      accountNumber: '101234567890',
      transferContent: 'NGUYEN VAN A chuyen tien nang cap goi plus',
      referenceCode: 'FT2632891021',
      transactionDate: new Date().toISOString(),
      rawPayload: JSON.stringify({
        id: 904512,
        gateway: 'VietinBank',
        transferType: 'in',
        transferAmount: 199000,
        content: 'NGUYEN VAN A chuyen tien nang cap goi plus',
      }, null, 2),
      failureCode: 'NO_PAYMENT_CODE',
      failureMessage: 'No payment code found in transfer content.',
      createdAt: new Date().toISOString(),
    },
    {
      transactionId: 'demo-sepay-tx-102',
      sepayId: 904513,
      orderId: 'demo-order-review-1',
      userId: 'user-owner-1',
      planId: 'essentials',
      billingCycle: 'MONTHLY',
      amount: 90000,
      currency: 'VND',
      status: 'PENDING_REVIEW',
      matchStatus: 'AMOUNT_MISMATCH',
      extractedPaymentCode: 'LV8K9P2M4X',
      bankGateway: 'VietinBank',
      accountNumber: '101234567890',
      transferContent: 'LV8K9P2M4X chuyen khoan',
      referenceCode: 'FT2632891055',
      transactionDate: new Date().toISOString(),
      rawPayload: JSON.stringify({
        id: 904513,
        gateway: 'VietinBank',
        transferType: 'in',
        transferAmount: 90000,
        content: 'LV8K9P2M4X chuyen khoan',
      }, null, 2),
      failureCode: 'AMOUNT_MISMATCH',
      failureMessage: 'Expected 99000 VND but received 90000 VND.',
      createdAt: new Date().toISOString(),
    },
  ],
  reviewOrders: [
    {
      orderId: 'demo-order-review-1',
      userId: 'user-owner-1',
      planId: 'essentials',
      billingCycle: 'MONTHLY',
      amount: 99000,
      currency: 'VND',
      paymentCode: 'LV8K9P2M4X',
      status: 'NEEDS_REVIEW',
      reviewReason: 'AMOUNT_MISMATCH',
      bankName: 'VietinBank',
      accountNumber: '101234567890',
      accountName: 'LEGACY VAULT',
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      createdAt: new Date().toISOString(),
    },
  ],
}

export async function getAdminPaymentOverview() {
  if (IS_DEMO_MODE) {
    return {
      totalRevenueVnd: 12000,
      essentialsRevenueVnd: 2000,
      yearlyPlanRevenueVnd: 10000,
      totalSucceededCount: 2,
      unmatchedReviewCount: demoUnmatchedState.transactions.length,
      succeededTransactions: [
        {
          transactionId: 'demo-sepay-paid-1',
          sepayId: 904600,
          orderId: 'demo-order-paid-1',
          userId: 'user-owner-1',
          userFullName: 'Lê Lâm Sinh',
          userEmail: 'sinhleed12@gmail.com',
          planId: 'plus',
          billingCycle: 'YEARLY',
          amount: 10000,
          currency: 'VND',
          status: 'SUCCEEDED',
          matchStatus: 'MATCHED',
          extractedPaymentCode: 'LVPKVUVD86',
          bankGateway: 'VietinBank',
          accountNumber: '109888879602',
          transferContent: 'SEVQR LVPKVUVD86',
          referenceCode: 'FT26330001',
          transactionDate: new Date().toISOString(),
          rawPayload: null,
          createdAt: new Date().toISOString(),
        },
        {
          transactionId: 'demo-sepay-paid-2',
          sepayId: 904599,
          orderId: 'demo-order-paid-2',
          userId: 'user-owner-2',
          userFullName: 'Nguyễn Minh Anh',
          userEmail: 'minhanh@example.com',
          planId: 'essentials',
          billingCycle: 'MONTHLY',
          amount: 2000,
          currency: 'VND',
          status: 'SUCCEEDED',
          matchStatus: 'MATCHED',
          extractedPaymentCode: 'LV43K2TYH8',
          bankGateway: 'VietinBank',
          accountNumber: '109888879602',
          transferContent: 'SEVQR LV43K2TYH8',
          referenceCode: 'FT26330000',
          transactionDate: new Date().toISOString(),
          rawPayload: null,
          createdAt: new Date().toISOString(),
        },
      ],
    }
  }
  return apiFetch('/admin/payments/overview')
}

export async function listUnmatchedPayments({ page = 0, size = 20 } = {}) {
  if (IS_DEMO_MODE) {
    return {
      transactions: [...demoUnmatchedState.transactions],
      reviewOrders: [...demoUnmatchedState.reviewOrders],
      page,
      size,
      totalTransactions: demoUnmatchedState.transactions.length,
      totalReviewOrders: demoUnmatchedState.reviewOrders.length,
    }
  }
  const params = new URLSearchParams({ page: String(page), size: String(size) })
  return apiFetch(`/admin/payments/unmatched?${params}`)
}

export async function assignUnmatchedPayment(transactionId, { orderId, note }) {
  if (IS_DEMO_MODE) {
    demoUnmatchedState = {
      transactions: demoUnmatchedState.transactions.filter((tx) => tx.transactionId !== transactionId),
      reviewOrders: demoUnmatchedState.reviewOrders.map((o) =>
        o.orderId === orderId ? { ...o, status: 'PAID', paidAt: new Date().toISOString() } : o
      ),
    }
    return { orderId, status: 'PAID', note }
  }
  return apiFetch(`/admin/payments/${encodeURIComponent(transactionId)}/assign`, {
    method: 'POST',
    body: { orderId, note },
  })
}
