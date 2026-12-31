/* ------------------------------------------------------------------
   Good Vibes Cafe - booking-app API client
------------------------------------------------------------------- */
(function () {
  'use strict';

  const host = location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1';
  const DEFAULT_BASE = isLocal ? 'http://localhost:4100' : 'https://api.cafegoodvibes.in';
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get('api');
  const fromWindow = typeof window.GVC_API_URL === 'string' ? window.GVC_API_URL : '';
  const API_BASE = String(fromQuery || fromWindow || DEFAULT_BASE).replace(/\/$/, '');

  async function request(path, options) {
    const res = await fetch(API_BASE + path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options && options.headers) },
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
    menu: () => request('/api/menu'),
    banners: () => request('/api/order-banners'),
    soldOut: () => request('/api/sold-out'),
    ordering: () => request('/api/ordering'),
    createOrder: (payload, phoneToken) =>
      request('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { Authorization: 'Bearer ' + phoneToken },
      }),
    /** Razorpay order for a prepay cart; the API prices it, the browser never sends an amount. */
    createPayment: (payload, phoneToken) =>
      request('/api/create-order', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: { Authorization: 'Bearer ' + phoneToken },
      }),
    verifyPayment: (resp) =>
      request('/api/verify-payment', {
        method: 'POST',
        body: JSON.stringify({
          razorpay_order_id: resp.razorpay_order_id,
          razorpay_payment_id: resp.razorpay_payment_id,
          razorpay_signature: resp.razorpay_signature,
        }),
      }),
    getOrder: (idOrNumber) => request('/api/orders/' + encodeURIComponent(idOrNumber)),
    cancelOrder: (idOrNumber) =>
      request('/api/orders/' + encodeURIComponent(idOrNumber) + '/cancel', { method: 'POST' }),
    getSession: (idOrCode) => request('/api/sessions/' + encodeURIComponent(idOrCode)),
    getSessionByTable: (tableNumber, phone) => {
      const q = phone ? '?phone=' + encodeURIComponent(phone) : '';
      return request('/api/sessions/table/' + encodeURIComponent(tableNumber) + q);
    },
    requestBill: (idOrCode) =>
      request('/api/sessions/' + encodeURIComponent(idOrCode) + '/request-bill', {
        method: 'POST',
      }),
    happyHour: () => request('/api/happy-hour'),
    callWaiter: (payload) =>
      request('/api/waiter-calls', { method: 'POST', body: JSON.stringify(payload) }),
    getWaiterCall: (id) => request('/api/waiter-calls/' + encodeURIComponent(id)),
    cancelWaiterCall: (id) =>
      request('/api/waiter-calls/' + encodeURIComponent(id) + '/cancel', { method: 'POST' }),
  };
})();
