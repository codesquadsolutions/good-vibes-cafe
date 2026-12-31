const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4100').replace(/\/$/, '');
const TOKEN_KEY = 'gv_admin_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setToken('');
    throw new Error(body.error || 'Session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
}

export const adminApi = {
  login: (email, password) =>
    request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request('/api/admin/me'),
  users: () => request('/api/admin/users'),
  createUser: (data) =>
    request('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateUser: (id, data) =>
    request(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteUser: (id) => request(`/api/admin/users/${id}`, { method: 'DELETE' }),
  stats: () => request('/api/admin/stats'),
  bookings: (params = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) q.set(k, v);
    });
    const qs = q.toString();
    return request(`/api/admin/bookings${qs ? `?${qs}` : ''}`);
  },
  createBooking: (data) =>
    request('/api/admin/bookings', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateBooking: (id, data) =>
    request(`/api/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  spaces: () => request('/api/admin/spaces'),
  createSpace: (data) =>
    request('/api/admin/spaces', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateSpace: (id, data) =>
    request(`/api/admin/spaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteSpace: (id) => request(`/api/admin/spaces/${id}`, { method: 'DELETE' }),
  tables: () => request('/api/admin/tables'),
  createTable: (data) =>
    request('/api/admin/tables', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateTable: (id, data) =>
    request(`/api/admin/tables/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteTable: (id) => request(`/api/admin/tables/${id}`, { method: 'DELETE' }),
  blockedSlots: () => request('/api/admin/blocked-slots'),
  createBlockedSlot: (data) =>
    request('/api/admin/blocked-slots', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  deleteBlockedSlot: (id) =>
    request(`/api/admin/blocked-slots/${id}`, { method: 'DELETE' }),
  offers: () => request('/api/admin/offers'),
  createOffer: (data) =>
    request('/api/admin/offers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateOffer: (id, data) =>
    request(`/api/admin/offers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  redeemOffer: (id) =>
    request(`/api/admin/offers/${id}/redeem`, { method: 'POST' }),
  menuCategories: () => request('/api/admin/menu/categories'),
  setCafePick: (id, cafePick) => request(`/api/admin/menu/items/${id}/cafe-pick`, {
    method: 'PUT', body: JSON.stringify({ cafePick }),
  }),
  createMenuCategory: (data) =>
    request('/api/admin/menu/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateMenuCategory: (id, data) =>
    request(`/api/admin/menu/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteMenuCategory: (id) =>
    request(`/api/admin/menu/categories/${id}`, { method: 'DELETE' }),
  createMenuItem: (data) =>
    request('/api/admin/menu/items', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateMenuItem: (id, data) =>
    request(`/api/admin/menu/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteMenuItem: (id) => request(`/api/admin/menu/items/${id}`, { method: 'DELETE' }),
  uploadMenuItemImage: (id, blob) =>
    request(`/api/admin/menu/items/${id}/image`, {
      method: 'PUT',
      headers: { 'Content-Type': blob.type || 'image/jpeg' },
      body: blob,
    }),
  removeMenuItemImage: (id) => request(`/api/admin/menu/items/${id}/image`, { method: 'DELETE' }),
  kitchenOrders: () => request('/api/admin/orders/kitchen'),
  orderStats: () => request('/api/admin/orders/stats'),
  foodOrders: (params = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, v);
    });
    const qs = q.toString();
    return request(`/api/admin/orders${qs ? `?${qs}` : ''}`);
  },
  updateFoodOrder: (id, data) =>
    request(`/api/admin/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteFoodOrderItem: (orderId, itemId) =>
    request(`/api/admin/orders/${orderId}/items/${itemId}`, { method: 'DELETE' }),
  catalogHolds: () => request('/api/admin/catalog-holds'),
  setCatalogHold: (key, data) =>
    request(`/api/admin/catalog-holds/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  tableSessions: (params = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, v);
    });
    const qs = q.toString();
    return request(`/api/admin/sessions${qs ? `?${qs}` : ''}`);
  },
  updateTableSession: (id, data) =>
    request(`/api/admin/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  billingShop: () => request('/api/admin/billing/shop'),
  qrOrdering: () => request('/api/admin/billing/ordering'),
  setQrOrdering: (enabled) =>
    request('/api/admin/billing/ordering', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }),
  setQrSchedule: (schedule) =>
    request('/api/admin/billing/ordering/schedule', {
      method: 'PUT',
      body: JSON.stringify(schedule),
    }),
  billingMenu: () => request('/api/admin/billing/menu'),
  billingOpenTabs: () => request('/api/admin/billing/open-tabs'),
  billingFloor: () => request('/api/admin/billing/floor'),
  billingOpenTab: (data) =>
    request('/api/admin/billing/open-tab', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingAddItems: (id, data) =>
    request(`/api/admin/billing/sessions/${id}/items`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingTakeaway: (data) =>
    request('/api/admin/billing/takeaway', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingSettle: (id, data) =>
    request(`/api/admin/billing/sessions/${id}/settle`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingCancelSession: (id, data) =>
    request(`/api/admin/billing/sessions/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify(data || {}),
    }),
  billingMergeSessions: (data) =>
    request('/api/admin/billing/sessions/merge', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingVoid: (id, data) =>
    request(`/api/admin/billing/sessions/${id}/void`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  billingChangePayment: (id, data) =>
    request(`/api/admin/billing/sessions/${id}/payment`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  billingToday: (from, to) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to || from);
    const q = params.toString();
    return request(`/api/admin/billing/today${q ? `?${q}` : ''}`);
  },
  billingBill: (id) => request(`/api/admin/billing/sessions/${id}/bill`),

  waiterCalls: () => request('/api/admin/waiter-calls'),
  attendWaiterCall: (id) => request(`/api/admin/waiter-calls/${id}/attend`, { method: 'POST' }),

  menuItemHistory: (id) => request(`/api/admin/menu/items/${id}/history`),

  happyHours: () => request('/api/admin/happy-hours'),
  banners: () => request('/api/order-banners'),
  publishBanner: (slot, alt, blob) =>
    request(`/api/admin/order-banners/${slot}?alt=${encodeURIComponent(alt)}`, {
      method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob,
    }),
  removeBanner: slot => request(`/api/admin/order-banners/${slot}`, { method: 'DELETE' }),
  createHappyHour: (data) =>
    request('/api/admin/happy-hours', { method: 'POST', body: JSON.stringify(data) }),
  updateHappyHour: (id, data) =>
    request(`/api/admin/happy-hours/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteHappyHour: (id) => request(`/api/admin/happy-hours/${id}`, { method: 'DELETE' }),

  inventory: () => request('/api/admin/inventory'),
  inventoryOptions: () => request('/api/admin/inventory/options'),
  createStockItem: (data) =>
    request('/api/admin/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateStockItem: (id, data) =>
    request(`/api/admin/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteStockItem: (id) => request(`/api/admin/inventory/${id}`, { method: 'DELETE' }),
  adjustStock: (id, data) =>
    request(`/api/admin/inventory/${id}/adjust`, { method: 'POST', body: JSON.stringify(data) }),
  stockMovements: (id) => request(`/api/admin/inventory/${id}/movements`),

  reports: (from, to) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return request(`/api/admin/reports?${params.toString()}`);
  },
  insights: (from, to) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return request(`/api/admin/insights?${params.toString()}`);
  },
  gstPack: (year, month) => request(`/api/admin/gst/pack?year=${year}&month=${month}`),
  downloadGstFile: async (year, month, name) => {
    const token = getToken();
    const res = await fetch(
      `${API_BASE}/api/admin/gst/pack/file?year=${year}&month=${month}&name=${encodeURIComponent(name)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
    );
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gst-${year}-${String(month).padStart(2, '0')}-${name}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

export { API_BASE };
