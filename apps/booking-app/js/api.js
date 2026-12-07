/* ------------------------------------------------------------------
   Good Vibes Cafe - booking-app API client
------------------------------------------------------------------- */
(function () {
  'use strict';

  const DEFAULT_BASE = 'http://localhost:4100';
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get('api');
  const fromWindow = typeof window.GVC_API_URL === 'string' ? window.GVC_API_URL : '';
  const API_BASE = String(fromQuery || fromWindow || DEFAULT_BASE).replace(/\/$/, '');

  async function request(path, options) {
    const res = await fetch(API_BASE + path, {
      headers: { 'Content-Type': 'application/json', ...(options && options.headers) },
      ...options,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.error || 'Request failed (' + res.status + ')');
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }

  window.GVC_API = {
    base: API_BASE,
    soldOut: () => request('/api/sold-out'),
    createOrder: (payload) =>
      request('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
    getOrder: (idOrNumber) => request('/api/orders/' + encodeURIComponent(idOrNumber)),
    cancelOrder: (idOrNumber) =>
      request('/api/orders/' + encodeURIComponent(idOrNumber) + '/cancel', { method: 'POST' }),
  };
})();
