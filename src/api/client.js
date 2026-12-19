const TOKEN_KEY = 'pos_auth_token_v1';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  getSettings: () => request('/api/settings'),
  getAdminSettings: () => request('/api/admin/settings'),
  updateSettings: (settings) =>
    request('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  changeAdminPassword: (payload) =>
    request('/api/admin/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLicenseStatus: () => request('/api/license/status'),
  renewLicense: (licenseKey) =>
    request('/api/license/renew', {
      method: 'POST',
      body: JSON.stringify({ licenseKey }),
    }),
  downloadBackup: async () => {
    const token = getAuthToken();
    const res = await fetch('/api/admin/backup', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Backup download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adityas-pos-backup-${new Date().toISOString().slice(0, 10)}.db`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  verifyAdminPin: (pin) =>
    request('/api/auth/verify-admin-pin', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  getProducts: () => request('/api/products'),
  createProduct: (product) =>
    request('/api/products', { method: 'POST', body: JSON.stringify(product) }),
  updateProduct: (id, product) =>
    request(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(product) }),
  adjustStock: (id, delta) =>
    request(`/api/products/${id}/stock`, {
      method: 'PATCH',
      body: JSON.stringify({ delta }),
    }),
  deleteProduct: (id) => request(`/api/products/${id}`, { method: 'DELETE' }),

  getAllSales: () => request('/api/sales'),
  getMySales: () => request('/api/sales/my'),
  getShiftSales: () => request('/api/sales/shift'),
  voidSale: (id) => request(`/api/sales/${id}/void`, { method: 'POST' }),
  returnSale: (id, returnItems = null) =>
    request(`/api/sales/${id}/return`, {
      method: 'POST',
      body: JSON.stringify({ returnItems }),
    }),

  getCurrentShift: () => request('/api/shifts/current'),
  openShift: (openingCash) =>
    request('/api/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ openingCash }),
    }),
  closeShift: (shiftId, closingCash) =>
    request('/api/shifts/close', {
      method: 'POST',
      body: JSON.stringify({ shiftId, closingCash }),
    }),

  getHeldBills: () => request('/api/held-bills'),
  holdBill: (payload) =>
    request('/api/held-bills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteHeldBill: (id) => request(`/api/held-bills/${id}`, { method: 'DELETE' }),

  getStaff: () => request('/api/admin/staff'),
  createStaff: (payload) =>
    request('/api/admin/staff', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  toggleStaffStatus: (id, isActive) =>
    request(`/api/admin/staff/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }),
  resetStaffPassword: (id, password) =>
    request(`/api/admin/staff/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  updateAdminPin: (pin) =>
    request('/api/admin/security-pin', {
      method: 'PUT',
      body: JSON.stringify({ pin }),
    }),
  getStaffReconciliation: (date = '') =>
    request(`/api/admin/reports/staff-reconciliation${date ? `?date=${encodeURIComponent(date)}` : ''}`),

  searchCustomers: (filtersOrQuery = '') => {
    const params = new URLSearchParams();
    if (typeof filtersOrQuery === 'string') {
      if (filtersOrQuery) params.set('q', filtersOrQuery);
    } else if (filtersOrQuery && typeof filtersOrQuery === 'object') {
      Object.entries(filtersOrQuery).forEach(([key, val]) => {
        if (val !== undefined && val !== null && String(val) !== '') {
          params.set(key, String(val));
        }
      });
    }
    const qs = params.toString();
    return request(`/api/customers${qs ? `?${qs}` : ''}`);
  },
  createCustomer: (payload) =>
    request('/api/customers', { method: 'POST', body: JSON.stringify(payload) }),

  getPaymentCapabilities: () => request('/api/payments/capabilities'),
  getTransactions: () => request('/api/payments'),
  payCash: (payload, idempotencyKey) =>
    request('/api/payments/cash', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({ ...payload, idempotencyKey }),
    }),
  initiateUpi: (payload, idempotencyKey) =>
    request('/api/payments/upi/initiate', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({ ...payload, idempotencyKey }),
    }),
  initiateCard: (payload, idempotencyKey) =>
    request('/api/payments/card/initiate', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      body: JSON.stringify({ ...payload, idempotencyKey }),
    }),
  verifyCard: (payload) =>
    request('/api/payments/card/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPaymentStatus: (transactionId) =>
    request(`/api/payments/${encodeURIComponent(transactionId)}/status`),
  cancelPayment: (transactionId) =>
    request(`/api/payments/${encodeURIComponent(transactionId)}/cancel`, {
      method: 'POST',
    }),

  resetDemo: () => request('/api/admin/reset', { method: 'POST' }),
};
