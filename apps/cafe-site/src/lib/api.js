const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4100').replace(/\/$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
}

export const api = {
  getSpaces: () => request('/api/spaces'),
  getMenu: () => request('/api/menu'),
  getAvailability: (date, spaceSlug, guestCount, type) => {
    const q = new URLSearchParams({ date });
    if (spaceSlug) q.set('spaceSlug', spaceSlug);
    if (guestCount) q.set('guestCount', String(guestCount));
    if (type) q.set('type', type);
    return request(`/api/availability?${q.toString()}`);
  },
  getActiveOffer: () => request('/api/offers/active'),
  createBooking: (payload) =>
    request('/api/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
