/* ------------------------------------------------------------------
   Good Vibes Cafe - QR table ordering app
   Pages (hash routes):  #/menu  #/build[/preset]  #/cart  #/order/:no  #/tab/:code  #/account
------------------------------------------------------------------- */
(function () {
  'use strict';

  const C = window.CAFE, P = window.PIZZA, MENU = window.MENU, CATS = window.CATEGORIES;
  const PAIRS = window.PAIRS_BY_CAT || {};
  const root = document.getElementById('app');
  const SHARED_KEY = 'gvc.v1';

  /* ---------------- state ---------------- */
  const defaults = {
    cart: [],
    orders: [],
    table: null,
    tableLocked: false,
    mode: null,
    name: '',
    phone: '',
    address: '',
    customerNote: '',
    counter: 356,
    sessionId: null,
    sessionCode: null,
    waiterCall: null,
    visitTime: null,
    pendingPayment: null,
  };

  function storageKeyFor(table) {
    const n = Number(table);
    return n >= 1 && n <= 99 ? SHARED_KEY + '.t' + n : SHARED_KEY;
  }

  function loadState(key) {
    try {
      return Object.assign({}, defaults, JSON.parse(localStorage.getItem(key) || '{}'));
    } catch (e) {
      return Object.assign({}, defaults);
    }
  }

  function tableFromSessionCode(code) {
    const m = String(code || '').match(/^T(\d{1,2})-/i);
    if (!m) return null;
    const n = Number(m[1]);
    return n >= 1 && n <= 99 ? n : null;
  }

  const bootParams = new URLSearchParams(location.search);
  const bootTable = parseInt(bootParams.get('table'), 10);
  const qrTable = bootTable >= 1 && bootTable <= 99 ? bootTable : null;

  // Each QR table gets its own localStorage — scanning T2 must not show T1's tab
  let S = loadState(qrTable ? storageKeyFor(qrTable) : SHARED_KEY);

  // Carry name/phone from shared profile so guests don't retype when switching tables
  if (qrTable) {
    try {
      const shared = JSON.parse(localStorage.getItem(SHARED_KEY) || '{}');
      if (!S.name && shared.name) S.name = shared.name;
      if (!S.phone && shared.phone) S.phone = shared.phone;
    } catch (e) { /* ignore */ }
  }

  function save() {
    try {
      const key = storageKeyFor(S.tableLocked && S.table ? S.table : null);
      localStorage.setItem(key, JSON.stringify(S));
      // Keep a shared profile for name/phone across tables
      const shared = loadState(SHARED_KEY);
      shared.name = S.name || shared.name;
      shared.phone = S.phone || shared.phone;
      localStorage.setItem(SHARED_KEY, JSON.stringify(shared));
    } catch (e) { /* ignore */ }
  }

  let soldOut = new Set();
  /** Staff can pause the order app from the admin Billing page. */
  let orderingOpen = true;
  const ORDERING_PAUSED_MSG = 'Online ordering is paused right now. Please order at the counter or ask our staff.';
  const API = window.GVC_API;
  const ADDONS = window.ADDONS_BY_CAT || {};

  /* ---------------- happy hour ---------------- */
  // Live rules from the API, biggest discount first. Cart lines keep the full price;
  // the discount is shown here and applied again by the server when the order is placed.
  let happyLive = [];
  let happySig = '';

  async function refreshHappyHour() {
    if (!API || !API.happyHour) return false;
    try {
      const data = await API.happyHour();
      happyLive = (data.live || []).slice().sort((a, b) => b.discountPercent - a.discountPercent);
    } catch (e) {
      return false;
    }
    const sig = happyLive.map((r) => r.id + ':' + r.discountPercent).join(',');
    const changed = sig !== happySig;
    happySig = sig;
    return changed;
  }

  function dbCatFor(cat) {
    const c = CATS.find((x) => x.id === cat);
    return (c && c.dbCat) || null;
  }

  function happyRuleFor(cat) {
    const slug = dbCatFor(cat);
    for (const rule of happyLive) {
      const cats = rule.categorySlugs || [];
      if (!cats.length || (slug && cats.indexOf(slug) >= 0)) return rule;
    }
    return null;
  }

  function happyPrice(price, cat) {
    const rule = happyRuleFor(cat);
    if (!rule || !(price > 0)) return price;
    return Math.round(price * (1 - rule.discountPercent / 100));
  }

  function lineCat(l) {
    if (l.cat) return l.cat;
    if (l.kind === 'pizza') return 'pizza';
    const m = MENU.find((x) => x.id === l.itemId);
    return m ? m.cat : null;
  }

  const linePrice = (l) => happyPrice(l.price, lineCat(l));

  // table from the QR / NFC sticker:  ?table=5&lock=1  (guests cannot change it)
  (function readTable() {
    if (qrTable) {
      S.table = qrTable;
      S.tableLocked = true;
      S.mode = 'dine';
      // Drop any open #/tab/T1-… hash when this scan is for a different table
      const hash = location.hash || '';
      const tabMatch = hash.match(/^#\/tab\/(T\d{1,2}-[A-Za-z0-9]+)/i);
      if (tabMatch) {
        const tabTable = tableFromSessionCode(tabMatch[1]);
        if (tabTable && tabTable !== qrTable) {
          S.sessionId = null;
          S.sessionCode = null;
          history.replaceState(null, '', location.pathname + location.search + '#/menu');
        }
      }
      // Never keep a session that belongs to another table
      const sessionTable = tableFromSessionCode(S.sessionCode);
      if (sessionTable && sessionTable !== qrTable) {
        S.sessionId = null;
        S.sessionCode = null;
        S.cart = [];
      }
      save();
      return;
    }
    // No sticker in the URL: keep table only while an open tab is on this phone
    if (!S.sessionCode) {
      S.table = null;
      S.tableLocked = false;
      save();
    } else if (S.table) {
      S.tableLocked = true;
      save();
    }
  })();

  // Without a table QR, dine in / pick up is asked once per browser visit, at the cart
  const MODE_PICKED_KEY = 'gvc.modePicked';
  function modePicked() {
    try { return sessionStorage.getItem(MODE_PICKED_KEY) === '1'; } catch (e) { return false; }
  }
  function markModePicked() {
    try { sessionStorage.setItem(MODE_PICKED_KEY, '1'); } catch (e) { /* ignore */ }
  }
  if (S.mode === 'delivery') { S.mode = null; save(); }
  function modeChosen() {
    return !!(S.tableLocked && S.table) || (modePicked() && (S.mode === 'dine' || S.mode === 'pickup'));
  }
  /* ---------------- visit time: 'asap' or 'HH:MM' today ---------------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const hhmmOf = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  function dateOfHhmm(hhmm) {
    const [h, m] = String(hhmm).split(':').map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d;
  }
  const fmtHhmm = (hhmm) => dateOfHhmm(hhmm).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  function visitTimeLabel(t) {
    t = t === undefined ? S.visitTime : t;
    if (!t) return '';
    return t === 'asap' ? 'As soon as possible' : fmtHhmm(t);
  }
  /** Stale times (e.g. saved yesterday) must be picked again. */
  function visitTimeOk(t) {
    t = t === undefined ? S.visitTime : t;
    if (t === 'asap') return true;
    if (!/^\d{2}:\d{2}$/.test(t || '')) return false;
    return dateOfHhmm(t).getTime() >= Date.now() - 5 * 60000;
  }
  const needsVisitTime = () => !(S.tableLocked && S.table) && (S.mode === 'dine' || S.mode === 'pickup');
  function visitTimeNote() {
    if (!needsVisitTime() || !visitTimeOk()) return '';
    const when = S.visitTime === 'asap' ? 'ASAP' : fmtHhmm(S.visitTime);
    return S.mode === 'dine' ? `Dine in · arriving ${when}` : `Pick up · ${when}`;
  }

  function openTimeSheet(mode, onDone) {
    const slot = (mins) => {
      const d = new Date(Date.now() + mins * 60000);
      d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
      return hhmmOf(d);
    };
    const quick = [['asap', mode === 'dine' ? "I'm on my way" : 'As soon as possible', '~15 min'], [slot(30), 'In 30 min'], [slot(60), 'In 1 hour'], [slot(120), 'In 2 hours']];
    let sel = S.mode === mode && visitTimeOk() ? S.visitTime : null;
    const isQuick = (v) => quick.some((q) => q[0] === v);
    openSheet(`<h3>${mode === 'dine' ? 'When will you arrive?' : 'When will you pick it up?'}</h3>
      <p>${mode === 'dine' ? "We'll start cooking so it's fresh when you sit down." : "We'll have it ready at the counter by then."}</p>
      <div class="time-quick">${quick.map(([v, label, sub]) => `<button type="button" class="time-opt${sel === v ? ' on' : ''}" data-time="${v}"><b>${label}</b><span>${sub || fmtHhmm(v)}</span></button>`).join('')}</div>
      <label class="time-custom"><span>Or choose a time</span><input type="time" class="input" id="visit-time" min="${hhmmOf(new Date())}" value="${sel && sel !== 'asap' && !isQuick(sel) ? sel : ''}"></label>
      <button type="button" class="cta live" id="time-go" style="justify-content:center;margin-top:16px">Continue</button>`, (ov) => {
      const input = $('#visit-time', ov);
      const mark = () => $$('.time-opt', ov).forEach((b) => b.classList.toggle('on', b.dataset.time === sel));
      ov.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-time]');
        if (opt) { sel = opt.dataset.time; input.value = ''; mark(); return; }
        if (!e.target.closest('#time-go')) return;
        if (!sel) { toast('Pick a time to continue'); return; }
        if (!visitTimeOk(sel)) { input.classList.add('err'); toast('That time has already passed'); return; }
        S.mode = mode;
        S.visitTime = sel;
        save();
        closeOverlay();
        if (onDone) onDone();
      });
      input.addEventListener('input', () => { input.classList.remove('err'); sel = input.value || null; mark(); });
    });
  }

  /* ---------------- online prepay (Razorpay Checkout) ---------------- */
  // Pickup and pre-booked dine-in; the API refuses these without a verified payment
  const needsPrepay = () => needsVisitTime();
  const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js';
  let checkoutReady = null;

  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    if (!checkoutReady) {
      checkoutReady = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = CHECKOUT_JS;
        s.onload = resolve;
        s.onerror = () => { checkoutReady = null; reject(new Error('Could not load the payment page. Check your connection.')); };
        document.head.appendChild(s);
      });
    }
    return checkoutReady;
  }

  /** Resolves with Razorpay's success response, or null when the guest closes the modal without paying. */
  function openCheckout(rzp, prefill) {
    return new Promise((resolve, reject) => {
      let failure = null;
      const checkout = new window.Razorpay({
        key: rzp.key_id,
        order_id: rzp.order_id,
        amount: rzp.amount,
        currency: rzp.currency,
        name: C.name,
        description: 'Food order',
        image: new URL('img/logo.jpg', location.href).href,
        prefill,
        theme: { color: '#f5c400' },
        handler: resolve,
        // Failed attempts keep the modal open for a retry, so report the failure only once it's closed
        modal: { ondismiss: () => (failure ? reject(failure) : resolve(null)) },
      });
      checkout.on('payment.failed', (r) => {
        failure = new Error((r && r.error && r.error.description) || 'Payment failed. You were not charged.');
      });
      checkout.open();
    });
  }

  /** The guest has paid; keep the receipt until the API confirms so a dropped connection can be retried. */
  async function verifyPaid(resp) {
    S.pendingPayment = resp;
    save();
    const data = await API.verifyPayment(resp);
    S.pendingPayment = null;
    save();
    return data;
  }

  function acceptPlacedOrder(data, items) {
    const order = mapServerOrder(data.order, { notify: false, readyNotified: false, items: items || [] });
    if (data.session) rememberSession(data.session);
    S.counter = Math.max(S.counter, order.no);
    return upsertLocalOrder(order);
  }

  let resuming = false;
  async function resumePendingPayment() {
    if (!S.pendingPayment || resuming || !API) return;
    resuming = true;
    try {
      const data = await verifyPaid(S.pendingPayment);
      const order = acceptPlacedOrder(data, S.cart);
      S.cart = [];
      S.customerNote = '';
      save();
      toast(`Payment confirmed \u00B7 order No. ${order.no} sent <u>View</u>`, { href: '/order/' + order.no, ms: 7000 });
      if (location.hash.startsWith('#/cart')) go('/order/' + order.no, true);
    } catch (err) {
      if (err && (err.status === 400 || err.status === 404)) {
        const id = S.pendingPayment && S.pendingPayment.razorpay_payment_id;
        S.pendingPayment = null;
        save();
        if (location.hash.startsWith('#/cart')) route();
        toast(`We couldn't confirm your payment. Show this ID to staff: ${esc(id || '')}`, { ms: 12000 });
      }
    } finally {
      resuming = false;
    }
  }

  /* ---------------- phone OTP (before any order reaches the kitchen) ---------------- */
  const OTP = window.GVC_OTP;
  const RESEND_AFTER_S = 30;

  /** Runs onVerified once this browser is signed in with that number, texting an OTP first if needed. */
  async function verifyPhone(phone10, btn, onVerified) {
    if (!OTP) return toast('Phone verification is not available right now');
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    let confirmation = null;
    try {
      if (!(await OTP.verifiedToken(phone10))) confirmation = await OTP.send(phone10);
    } catch (err) {
      toast(OTP.message(err));
      return;
    } finally {
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
    }
    if (confirmation) openOtpSheet(phone10, confirmation, onVerified);
    else onVerified();
  }

  function openOtpSheet(phone10, confirmation, onVerified) {
    let resendAt = Date.now() + RESEND_AFTER_S * 1000;
    let timer = null;
    openSheet(`<h3>Verify your number</h3>
      <p>Enter the 6-digit code we sent to <b>+91 ${esc(phone10)}</b>. You only need to do this once on this phone.</p>
      <input class="input otp-input" id="otp-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" aria-label="6-digit code">
      <button type="button" class="cta live" id="otp-go" style="justify-content:center;margin-top:16px">${needsPrepay() ? 'Verify &amp; continue to pay' : 'Verify &amp; place order'}</button>
      <div class="otp-links"><button type="button" class="link-btn" id="otp-resend" disabled></button><button type="button" class="link-btn" id="otp-change">Change number</button></div>`, (ov) => {
      const input = $('#otp-code', ov);
      const go = $('#otp-go', ov);
      const resend = $('#otp-resend', ov);
      const paintResend = () => {
        if (!resend.isConnected) return clearInterval(timer);
        const left = Math.ceil((resendAt - Date.now()) / 1000);
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? `Resend code in ${left}s` : 'Resend code';
      };
      timer = setInterval(paintResend, 1000);
      paintResend();
      setTimeout(() => input.focus(), 50);

      async function submit() {
        if (go.disabled) return;
        const code = input.value.trim();
        if (code.length !== 6) { input.classList.add('err'); toast('Enter the 6-digit code'); return; }
        go.disabled = true;
        go.classList.add('busy');
        try {
          await OTP.confirm(confirmation, code);
        } catch (err) {
          go.disabled = false;
          go.classList.remove('busy');
          input.classList.add('err');
          toast(OTP.message(err));
          return;
        }
        clearInterval(timer);
        closeOverlay();
        toast('Number verified');
        onVerified();
      }

      input.addEventListener('input', () => {
        input.classList.remove('err');
        input.value = input.value.replace(/\D/g, '').slice(0, 6);
        if (input.value.length === 6) submit();
      });
      ov.addEventListener('click', async (e) => {
        if (e.target.closest('#otp-go')) return submit();
        if (e.target.closest('#otp-change')) {
          clearInterval(timer);
          closeOverlay();
          const f = $('#f-phone');
          if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.focus({ preventScroll: true }); }
          return;
        }
        if (e.target.closest('#otp-resend') && !resend.disabled) {
          resend.disabled = true;
          try {
            confirmation = await OTP.send(phone10);
            resendAt = Date.now() + RESEND_AFTER_S * 1000;
            toast('New code sent');
          } catch (err) {
            toast(OTP.message(err));
          }
          paintResend();
        }
      });
    });
  }

  function tableChipHtml() {
    if (S.tableLocked && S.table) {
      return `<span class="table-chip locked" title="Table set by your table QR"><i></i>Table ${S.table}</span>`;
    }
    if (!modeChosen()) return '';
    const label = MODE_LABEL[S.mode] || MODE_LABEL.pickup;
    const when = needsVisitTime() && visitTimeOk() ? ` · ${S.visitTime === 'asap' ? 'ASAP' : fmtHhmm(S.visitTime)}` : '';
    return `<button type="button" class="table-chip muted" data-act="start" title="Change how and when"><i></i>${label}${when} · change</button>`;
  }

  async function refreshSoldOut() {
    if (!API) return;
    try {
      const data = await API.soldOut();
      soldOut = new Set(data.keys || []);
    } catch (e) { /* keep last known */ }
  }

  async function refreshOrdering() {
    if (!API || !API.ordering) return;
    try {
      const data = await API.ordering();
      const was = orderingOpen;
      orderingOpen = data.enabled !== false;
      if (was !== orderingOpen) window.dispatchEvent(new CustomEvent('gvc:ordering'));
    } catch (e) { /* keep last known */ }
  }

  function isHeld(key) {
    return soldOut.has(key);
  }

  function mapServerOrder(remote, local) {
    const base = local || {};
    return Object.assign({}, base, {
      id: remote.id,
      no: remote.number,
      createdAt: Date.parse(remote.createdAt) || base.createdAt || Date.now(),
      items: (remote.items || []).map((line) => ({
        key: line.catalogKey || line.id,
        kind: line.kind || 'item',
        itemId: line.catalogKey || null,
        name: line.name,
        desc: line.description || '',
        emoji: (line.meta && line.meta.emoji) || base.items && (base.items.find((x) => x.name === line.name) || {}).emoji || '',
        price: line.unitPrice,
        qty: line.quantity,
        meta: line.meta || null,
      })),
      total: remote.total,
      mode: remote.mode,
      name: remote.customerName,
      phone: remote.customerPhone,
      table: remote.tableNumber,
      address: remote.address || '',
      customerNote: remote.customerNote || '',
      status: remote.status,
      cancelledAt: remote.cancelledAt ? Date.parse(remote.cancelledAt) : null,
      sessionId: remote.sessionId || (remote.session && remote.session.id) || null,
      sessionCode: remote.session && remote.session.code ? remote.session.code : base.sessionCode || null,
      round: remote.round || null,
      notify: base.notify || false,
      readyNotified: base.readyNotified || false,
      server: true,
    });
  }

  function rememberSession(session) {
    if (!session) return;
    const sessionTable = Number(session.tableNumber) || tableFromSessionCode(session.code);
    // Locked QR table must never adopt another table's tab
    if (S.tableLocked && S.table && sessionTable && sessionTable !== S.table) {
      return false;
    }
    S.sessionId = session.id;
    S.sessionCode = session.code;
    if (sessionTable) {
      S.table = sessionTable;
      S.tableLocked = true;
    }
    save();
    return true;
  }

  function mapServerSession(remote) {
    return {
      id: remote.id,
      code: remote.code,
      tableNumber: remote.tableNumber,
      status: remote.status,
      customerName: remote.customerName,
      customerPhone: remote.customerPhone,
      billTotal: remote.billTotal,
      roundCount: remote.roundCount,
      billRequestedAt: remote.billRequestedAt,
      createdAt: remote.createdAt,
      orders: (remote.orders || []).map((o) => mapServerOrder(o)),
    };
  }

  function upsertLocalOrder(order) {
    const idx = S.orders.findIndex((o) => String(o.no) === String(order.no) || (order.id && o.id === order.id));
    if (idx >= 0) S.orders[idx] = Object.assign({}, S.orders[idx], order);
    else S.orders.unshift(order);
    S.orders = S.orders.slice(0, 30);
    save();
    return S.orders.find((o) => String(o.no) === String(order.no)) || order;
  }

  async function syncOrderFromServer(order) {
    if (!API || !order || !(order.id || order.no)) return order;
    try {
      const data = await API.getOrder(order.id || order.no);
      return upsertLocalOrder(mapServerOrder(data.order, order));
    } catch (e) {
      return order;
    }
  }

  /* ---------------- helpers ---------------- */
  const money = n => C.currency + Math.round(n).toLocaleString('en-IN');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const cartCount = () => S.cart.reduce((n, l) => n + l.qty, 0);
  const cartTotal = () => S.cart.reduce((n, l) => n + l.qty * linePrice(l), 0);
  const cartFullTotal = () => S.cart.reduce((n, l) => n + l.qty * l.price, 0);
  /** GST added on top of pre-tax menu prices (5% unless the admin marked the item inclusive). */
  function lineGst(l) {
    const m = l.itemId ? MENU.find((x) => x.id === l.itemId) : null;
    if (m && m.gstIncl) return 0;
    const rate = m && m.gstRate != null ? m.gstRate : 5;
    return (l.qty * linePrice(l) * rate) / 100;
  }
  const cartGst = () => S.cart.reduce((n, l) => n + lineGst(l), 0);
  const cartPayable = () => cartTotal() + cartGst();

  /** Price with a struck-through original while a happy hour applies. */
  function priceHtml(full, cat, qty) {
    qty = qty || 1;
    const now = happyPrice(full, cat);
    if (now === full) return money(full * qty);
    return `<s class="was">${money(full * qty)}</s> <span class="hh-now">${money(now * qty)}</span>`;
  }

  function happyBannerHtml() {
    if (!happyLive.length) return '';
    const r = happyLive[0];
    const cats = (r.categorySlugs || [])
      .map((slug) => (CATS.find((c) => c.dbCat === slug) || {}).name)
      .filter(Boolean);
    const on = cats.length ? cats.join(', ') : 'the whole menu';
    const [h, m] = String(r.endTime).split(':').map(Number);
    const till = `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h >= 12 ? 'pm' : 'am'}`;
    return `<div class="hh-banner" role="status"><span class="hh-burst" aria-hidden="true">${r.discountPercent}%<small>off</small></span>
      <span class="hh-copy"><b>${esc(r.name || 'Happy hour')}</b><span>On ${esc(on)} till ${till}</span></span></div>`;
  }
  const toppingById = id => P.toppings.find(t => t.id === id);
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

  const I = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 016 0v2"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.7L3 8"/><path d="M3 3v5h5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 17V11a6 6 0 1112 0v6l1.5 2h-15L6 17z"/><path d="M10 21a2 2 0 004 0"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M17 21V3c-2.5 1-4 4-4 8h4"/></svg>',
    order: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
    theme: '<svg viewBox="0 0 24 24" aria-hidden="true"><mask id="gv-moon"><rect x="-6" y="-6" width="36" height="36" fill="#fff"/><circle class="bite" cx="15.75" cy="8.25" r="4.4" fill="#000"/></mask><circle class="core" cx="12" cy="12" r="5" fill="currentColor" mask="url(#gv-moon)"/><path class="rays" d="M12 1.5v2.2M12 20.3v2.2M1.5 12h2.2M20.3 12h2.2M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  /* ---------------- theme ---------------- */
  const THEME_KEY = 'gvc-theme';
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'light' ? '#ebe7df' : '#1e1c19';
  }
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* private mode */ }
    const html = document.documentElement;
    html.classList.add('theme-anim');
    applyTheme(next);
    clearTimeout(toggleTheme.t);
    toggleTheme.t = setTimeout(() => html.classList.remove('theme-anim'), 550);
  }
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  document.addEventListener('click', (e) => { if (e.target.closest('[data-theme-toggle]')) toggleTheme(); });

  /* ---------------- pizza maths ---------------- */
  function pizzaPrice(size, t) {
    const z = P.sizes[size];
    return z.base + Object.keys(t).reduce((n, id) => n + (t[id] || 0) * Math.round(toppingById(id).price * z.factor), 0);
  }
  function toppingPrice(size, id) { return Math.round(toppingById(id).price * P.sizes[size].factor); }
  function pizzaDesc(t) {
    const parts = P.toppings.filter(x => t[x.id]).map(x => {
      const n = x.name.toLowerCase();
      return t[x.id] > 1 ? `${n} \u00D7${t[x.id]}` : n;
    });
    if (!parts.length) return 'Plain';
    parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
    return parts.join(', ');
  }
  function presetFor(t) {
    const k = JSON.stringify(Object.keys(t).sort().map(i => [i, t[i]]));
    return P.presets.find(p => JSON.stringify(Object.keys(p.toppings).sort().map(i => [i, p.toppings[i]])) === k);
  }

  /* ---------------- cart ---------------- */
  function addLine(line) {
    const ex = S.cart.find(l => l.key === line.key);
    if (ex) ex.qty += line.qty; else S.cart.push(line);
    save();
    $$('.badge[data-cart]').forEach(b => { b.textContent = cartCount(); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); });
  }

  /* ---------------- upsell / complements ---------------- */
  const upsellDismissed = new Set();

  function cartHasItem(itemId) {
    return S.cart.some((l) => l.itemId === itemId || (l.key && String(l.key).split('|')[0] === itemId));
  }

  function upsellEligible(m) {
    return !!(m && !isHeld(m.id) && !cartHasItem(m.id) && !hasOptions(m));
  }

  /** Items with admin option groups (Steamed / Fried…) always go through the customise sheet. */
  function hasOptions(m) {
    return !!(m && Array.isArray(m.options) && m.options.length);
  }

  function canCustomiseItem(m) {
    return !!(m && !m.preset && (hasOptions(m) || (ADDONS[m.cat] || []).length > 0));
  }

  function pickFromIds(ids, limit, out, seen) {
    (ids || []).forEach((id) => {
      if (out.length >= limit || seen.has(id)) return;
      const m = MENU.find((x) => x.id === id);
      if (upsellEligible(m)) {
        seen.add(id);
        out.push(m);
      }
    });
  }

  function pickFromCats(cats, limit, out, seen) {
    (cats || []).forEach((cat) => {
      if (out.length >= limit) return;
      const pool = MENU.filter((m) => m.cat === cat && upsellEligible(m) && !seen.has(m.id));
      pool.sort((a, b) => (b.popular ? 1 : 0) - (a.popular ? 1 : 0));
      pool.forEach((m) => {
        if (out.length >= limit || seen.has(m.id)) return;
        seen.add(m.id);
        out.push(m);
      });
    });
  }

  /** Resolve trigger: menu item id, pizza preset id, or { id, cat, pairsWith }. */
  function resolveTrigger(trigger) {
    if (!trigger) return null;
    if (typeof trigger === 'object') return trigger;
    const menuItem = MENU.find((x) => x.id === trigger);
    if (menuItem) return menuItem;
    const preset = P.presets.find((p) => p.id === trigger);
    if (preset) return { id: preset.id, cat: 'pizza', pairsWith: preset.pairsWith };
    return { id: trigger, cat: trigger === 'pizza' ? 'pizza' : null, pairsWith: null };
  }

  function suggestFor(trigger, limit) {
    limit = limit || 1;
    const src = resolveTrigger(trigger);
    if (!src) return [];
    const out = [];
    const seen = new Set([src.id]);
    pickFromIds(src.pairsWith, limit, out, seen);
    if (out.length < limit && src.cat) pickFromCats(PAIRS[src.cat] || [], limit, out, seen);
    return out;
  }

  function upsellUnitPrice(m) {
    return m.price;
  }

  function quickAddUpsellLine(m) {
    if (!upsellEligible(m)) return false;
    addLine({
      key: m.id,
      kind: 'item',
      itemId: m.id,
      name: m.name,
      desc: '',
      emoji: m.emoji,
      price: upsellUnitPrice(m),
      qty: 1,
    });
    return true;
  }

  function offerUpsell(trigger, opts) {
    opts = opts || {};
    const src = resolveTrigger(trigger);
    if (!src || !src.id) {
      if (opts.afterDismiss) opts.afterDismiss();
      return false;
    }
    if (upsellDismissed.has(src.id)) {
      if (opts.afterDismiss) opts.afterDismiss();
      return false;
    }
    const picks = suggestFor(src, 1);
    if (!picks.length) {
      if (opts.afterDismiss) opts.afterDismiss();
      return false;
    }
    const m = picks[0];
    const price = happyPrice(upsellUnitPrice(m), m.cat);
    const o = openSheet(
      `<div class="upsell">
        <p class="upsell-kicker">Goes well with</p>
        <div class="upsell-item">
          <div class="upsell-em">${m.emoji}</div>
          <div class="upsell-info">
            <div class="upsell-name">${esc(m.name)}</div>
            <div class="upsell-desc">${esc(m.desc)}</div>
            <div class="upsell-price">${money(price)}</div>
          </div>
        </div>
        <button class="cta live" id="upsell-add" type="button"><span>Add ${esc(m.name)}</span><span class="r">${money(price)}</span></button>
        <button class="upsell-skip" id="upsell-skip" type="button">No thanks</button>
      </div>`
    );
    const sheet = $('.sheet', o);
    sheet.addEventListener('click', (e) => {
      if (e.target.closest('#upsell-add')) {
        upsellDismissed.add(src.id);
        quickAddUpsellLine(m);
        closeOverlay();
        toast(`${m.emoji} ${esc(m.name)} added`);
        refreshMenuDock();
        if (opts.afterAdd) opts.afterAdd(m);
        return;
      }
      if (e.target.closest('#upsell-skip')) {
        upsellDismissed.add(src.id);
        closeOverlay();
        if (opts.afterDismiss) opts.afterDismiss();
      }
    });
    o.addEventListener('click', (e) => {
      if (e.target === o) {
        upsellDismissed.add(src.id);
        if (opts.afterDismiss) opts.afterDismiss();
      }
    });
    return true;
  }

  function upsellTriggerForLine(l) {
    if (l.kind === 'pizza') {
      const pre = P.presets.find((p) => p.id === ((l.meta && l.meta.presetId) || l.itemId));
      return pre ? { id: pre.id, cat: 'pizza', pairsWith: pre.pairsWith } : { id: 'pizza', cat: 'pizza' };
    }
    return l.itemId || null;
  }

  /** Offer one complement (for the newest cart item not yet offered on) before showing the cart. */
  function openCart() {
    const toCart = () => {
      S.cart.forEach((l) => {
        const src = resolveTrigger(upsellTriggerForLine(l));
        if (src && src.id) upsellDismissed.add(src.id);
      });
      go('/cart');
    };
    if (location.hash.startsWith('#/cart')) return toCart();
    for (let i = S.cart.length - 1; i >= 0; i--) {
      const src = resolveTrigger(upsellTriggerForLine(S.cart[i]));
      if (!src || !src.id || upsellDismissed.has(src.id) || !suggestFor(src, 1).length) continue;
      if (offerUpsell(src, { afterAdd: toCart, afterDismiss: toCart })) return;
    }
    toCart();
  }

  function upsellStripHtml(limit) {
    limit = limit || 8;
    const triggers = [];
    const seenTrig = new Set();
    S.cart.forEach((l) => {
      const id = l.itemId || (l.kind === 'pizza' ? 'pizza' : null);
      if (!id || seenTrig.has(id)) return;
      seenTrig.add(id);
      if (l.kind === 'pizza') {
        const preset = P.presets.find((p) => p.id === id);
        triggers.push(preset ? { id: preset.id, cat: 'pizza', pairsWith: preset.pairsWith } : { id: 'pizza', cat: 'pizza' });
      } else {
        const m = MENU.find((x) => x.id === id);
        if (m) triggers.push(m);
      }
    });
    const picks = [];
    const seen = new Set();
    triggers.forEach((t) => {
      suggestFor(t, limit).forEach((m) => {
        if (picks.length >= limit || seen.has(m.id)) return;
        seen.add(m.id);
        picks.push(m);
      });
    });
    if (picks.length && picks.length < 4) {
      MENU.filter((m) => m.popular && upsellEligible(m) && !seen.has(m.id)).forEach((m) => {
        if (picks.length >= limit) return;
        seen.add(m.id);
        picks.push(m);
      });
    }
    if (!picks.length) return '';
    const card = (m, clone) => {
      const price = happyPrice(upsellUnitPrice(m), m.cat);
      const was = upsellUnitPrice(m);
      return `<button class="upsell-card" type="button" data-upsell="${m.id}"${clone ? ' data-clone aria-hidden="true" tabindex="-1"' : ` aria-label="Add ${esc(m.name)}"`}>
        <span class="upsell-img"><span class="upsell-emoji">${m.emoji}</span><span class="upsell-add">ADD <i>+</i></span></span>
        <span class="upsell-nm">${m.veg ? '<span class="veg"></span>' : ''}<span>${esc(m.name)}</span></span>
        <span class="upsell-pr">${money(price)}${price < was ? `<s>${money(was)}</s>` : ''}</span>
      </button>`;
    };
    const cards = picks.map((m) => card(m)).join('');
    const clones = picks.length >= 3 ? picks.map((m) => card(m, true)).join('') : '';
    return `<div class="upsell-strip">
      <div class="label">Complete your order</div>
      <div class="upsell-track">${cards}${clones}</div>
    </div>`;
  }

  let upsellRaf = 0;
  function startUpsellMarquee() {
    cancelAnimationFrame(upsellRaf);
    const track = $('.upsell-track');
    const firstClone = track && $('[data-clone]', track);
    if (!firstClone) return;
    const loop = firstClone.offsetLeft - track.firstElementChild.offsetLeft;
    if (loop <= track.clientWidth || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $$('[data-clone]', track).forEach((c) => c.remove());
      return;
    }
    const SPEED = 22; // px per second
    let pos = 0;
    let last = 0;
    let held = false;
    let resumeAt = 0;
    const hold = () => { held = true; };
    const release = () => { held = false; resumeAt = performance.now() + 2500; };
    track.addEventListener('pointerdown', hold);
    track.addEventListener('pointerenter', hold);
    track.addEventListener('pointerup', release);
    track.addEventListener('pointercancel', release);
    track.addEventListener('pointerleave', release);
    track.addEventListener('touchend', release, { passive: true });
    track.addEventListener('wheel', () => { resumeAt = performance.now() + 2500; }, { passive: true });
    const step = (t) => {
      if (!track.isConnected) return;
      const dt = last ? Math.min(t - last, 50) : 0;
      last = t;
      if (held || t < resumeAt) {
        pos = track.scrollLeft;
      } else {
        pos += (SPEED * dt) / 1000;
        if (pos >= loop) pos -= loop;
        track.scrollLeft = pos;
      }
      upsellRaf = requestAnimationFrame(step);
    };
    upsellRaf = requestAnimationFrame(step);
  }

  /* ---------------- orders ---------------- */
  function statusOf(o) {
    if (o.cancelledAt || o.status === 'cancelled') return 'cancelled';
    if (o.server && o.status) {
      if (o.status === 'served') return 'ready';
      return o.status;
    }
    // Offline fallback when the order never reached the kitchen API
    const t = (Date.now() - o.createdAt) / 1000;
    if (t >= C.readyAfter) return 'ready';
    if (t >= C.prepAfter) return 'preparing';
    return 'sent';
  }
  const STATUS_LABEL = { sent: 'Sent', preparing: 'Preparing', ready: 'Ready', cancelled: 'Cancelled' };
  const ACTIVE_STATUSES = { sent: 1, preparing: 1, ready: 1 };
  const MODE_LABEL = { pickup: 'Pick up yourself', dine: 'Dine in', delivery: 'Delivery' };
  /** Dine-in rounds on a table tab; dine-in booked ahead without a table behaves like a ticket. */
  const isTabOrder = (o) => o.mode === 'dine' && !!(o.sessionCode || o.sessionId || o.table);
  const clock = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  function ago(ts) {
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 10) return 'just now';
    if (s < 60) return s + 's ago';
    const m = Math.floor(s / 60);
    return m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago';
  }
  const findOrder = no => S.orders.find(o => String(o.no) === String(no));
  function isActiveOrder(o) {
    return !!ACTIVE_STATUSES[statusOf(o)];
  }
  /** Pick up tickets still in flight (not dine-in rounds). */
  function ongoingTickets() {
    return S.orders
      .filter((o) => !isTabOrder(o) && isActiveOrder(o))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  function orderCardHtml(o) {
    const st = statusOf(o);
    const qty = (o.items || []).reduce((n, l) => n + l.qty, 0);
    return `<button class="ord-card" data-order="${o.no}" type="button"><span class="no">${o.no}</span><span class="mid"><b>${qty} items \u00B7 ${money(o.total)}</b><span>${clock(o.createdAt)} \u00B7 ${MODE_LABEL[o.mode] || o.mode}</span></span><span class="status ${st}">${STATUS_LABEL[st]}</span></button>`;
  }
  function tabBadgeCount() {
    const tickets = ongoingTickets().length;
    const tabRounds = S.sessionCode
      ? S.orders.filter((o) => o.mode === 'dine' && (o.sessionCode === S.sessionCode || o.sessionId === S.sessionId) && isActiveOrder(o)).length
      : 0;
    if (tickets || S.sessionCode) return Math.max(1, tickets + (S.sessionCode ? Math.max(1, tabRounds) : 0));
    return 0;
  }

  /* ---------------- ui plumbing ---------------- */
  let cleanup = null, tick = null, menuRefresh = null;

  function mount(html, dockHtml, opts) {
    opts = opts || {};
    if (cleanup) { cleanup(); cleanup = null; }
    tick = null;
    menuRefresh = null;
    closeOverlay();
    // every page gets its own wrapper so listeners never leak between pages
    root.innerHTML = `<div class="page" style="display:contents"><div class="screen" id="screen">${html}</div>${dockHtml || ''}${opts.nav ? navHtml(opts.nav) : ''}</div>`;
    return $('#screen');
  }
  const pageEl = () => $('.page', root);

  function navHtml(active) {
    const a = (id, href, icon, label, badge) => `<a href="${href}" class="${active === id ? 'on' : ''}">${icon}<span>${label}</span>${badge || ''}</a>`;
    const cartBadge = cartCount() ? `<b class="badge" data-cart>${cartCount()}</b>` : '';
    const tabCount = tabBadgeCount();
    const tabBadge = tabCount ? `<b class="badge">${tabCount}</b>` : '';
    const tabHref = S.sessionCode ? '#/tab/' + S.sessionCode : '#/account';
    return `<nav class="nav" aria-label="Order navigation"><div class="nav-inner">${a('menu', '#/menu', I.menu, 'Menu')}${a('cart', '#/cart', I.bag, 'Cart', cartBadge)}${a('tab', tabHref, I.order, 'Tab', tabBadge)}</div></nav>`;
  }

  function go(path, replace) {
    if (replace) location.replace('#' + path); else location.hash = path;
  }

  let toastTimer;
  function toast(msg, opts) {
    opts = opts || {};
    $$('.toast').forEach(t => t.remove());
    const t = document.createElement('div');
    t.className = 'toast' + (opts.href ? ' link' : '');
    t.innerHTML = msg;
    if (opts.href) t.addEventListener('click', () => { go(opts.href); t.remove(); });
    root.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), opts.ms || 2200);
  }

  function openSheet(html, onMount) {
    closeOverlay();
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`;
    o.addEventListener('click', e => { if (e.target === o) closeOverlay(); });
    root.appendChild(o);
    if (onMount) onMount(o);
    return o;
  }
  function closeOverlay() { $$('.overlay').forEach(o => o.remove()); }

  function topbar(left, mid, right) {
    const themeBtn = `<button type="button" class="icon-btn theme-btn" data-theme-toggle aria-label="Switch light or dark mode" title="Light / dark mode">${I.theme}</button>`;
    return `<div class="topbar">${left || ''}<span class="grow"></span>${mid || ''}<span class="grow"></span>${right || ''}${themeBtn}</div>`;
  }
  const backBtn = `<button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button>`;
  const brand = `<span class="brand"><img class="brand-logo" src="img/logo.jpg" alt="${esc(C.name)}"></span>`;
  const callBtn = () =>
    !(S.tableLocked && S.table) ? '' :
    `<button class="icon-btn call-btn${pendingCall() ? ' pending' : ''}" data-act="call" type="button">${I.bell}<span>Call waiter</span></button>`;

  /* =================================================================
     CALL STAFF
  ================================================================= */
  const CALL_REASONS = ['Water please', 'Cutlery / napkins', 'Help with the menu', 'Ready to order'];
  const CALL_TTL_MS = 20 * 60 * 1000;

  function pendingCall() {
    const c = S.waiterCall;
    if (!c || c.status !== 'pending') return null;
    if (Date.now() - c.at > CALL_TTL_MS || (S.table && c.table && c.table !== S.table)) {
      S.waiterCall = null;
      save();
      return null;
    }
    return c;
  }

  function refreshCallButtons() {
    const pending = !!pendingCall();
    $$('[data-act="call"]').forEach((b) => b.classList.toggle('pending', pending));
  }

  function openCallStaff() {
    if (!(S.tableLocked && S.table)) return toast('Scan the QR on your table to call staff');
    if (pendingCall()) return showCallOverlay();
    let reason = '';
    const o = openSheet(`<div class="call-sheet">
        <h3>Call staff to Table ${S.table}?</h3>
        <p>Someone from the team will come over. Pick a reason if it helps.</p>
        <div class="call-reasons">${CALL_REASONS.map((r) => `<button type="button" class="call-reason" data-reason="${esc(r)}">${esc(r)}</button>`).join('')}</div>
        <button class="cta live" id="call-go" type="button" style="justify-content:center"><span class="call-go-ico">${I.bell}</span><span>Call staff</span></button>
      </div>`);
    const sheet = $('.sheet', o);
    sheet.addEventListener('click', (e) => {
      const r = e.target.closest('[data-reason]');
      if (r) {
        reason = reason === r.dataset.reason ? '' : r.dataset.reason;
        $$('.call-reason', sheet).forEach((b) => b.classList.toggle('on', b.dataset.reason === reason));
        return;
      }
      const go = e.target.closest('#call-go');
      if (go) sendCall(reason, go);
    });
  }

  async function sendCall(message, btn) {
    if (!API || !API.callWaiter) return toast('Please wave to a team member');
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    try {
      const data = await API.callWaiter({
        tableNumber: S.table,
        sessionCode: S.sessionCode || null,
        customerName: (S.name || '').trim() || null,
        message: message || null,
      });
      S.waiterCall = { id: data.call.id, status: 'pending', at: Date.now(), table: S.table };
      save();
      closeOverlay();
      if (navigator.vibrate) navigator.vibrate(30);
      showCallOverlay();
      refreshCallButtons();
    } catch (err) {
      toast(err && err.message ? err.message : 'Could not reach staff — please wave someone over');
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
    }
  }

  function showCallOverlay(state) {
    $$('.call-overlay').forEach((x) => x.remove());
    const done = state === 'attended';
    const ov = document.createElement('div');
    ov.className = 'call-overlay' + (done ? ' done' : '');
    ov.innerHTML = `<div class="call-card" role="status" aria-live="polite">
        <div class="call-rings" aria-hidden="true"><i></i><i></i><i></i><span class="call-bell">${done ? I.check : I.bell}</span></div>
        <h2>${done ? 'Staff on the <em>way</em>' : 'Calling <em>staff</em>\u2026'}</h2>
        <p>${done ? `Someone is heading to Table ${S.table} now.` : `We\u2019ve pinged the team. Someone will come to Table ${S.table} shortly.`}</p>
        ${done
          ? '<button class="cta live" data-call="close" type="button" style="justify-content:center">Great, thanks</button>'
          : '<button class="cta live" data-call="hide" type="button" style="justify-content:center">Keep browsing</button><button class="link-btn" data-call="cancel" type="button">Cancel call</button>'}
      </div>`;
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('[data-call]');
      if (!b) return;
      if (b.dataset.call === 'cancel') {
        const c = S.waiterCall;
        S.waiterCall = null;
        save();
        refreshCallButtons();
        if (c && API && API.cancelWaiterCall) API.cancelWaiterCall(c.id).catch(() => {});
        toast('Call cancelled');
      }
      ov.remove();
    });
    document.body.appendChild(ov);
    if (done) setTimeout(() => ov.remove(), 6000);
  }

  async function pollWaiterCall() {
    const c = pendingCall();
    if (!c || !API || !API.getWaiterCall) return;
    try {
      const data = await API.getWaiterCall(c.id);
      const st = data.call && data.call.status;
      if (st === 'attended') {
        S.waiterCall = null;
        save();
        refreshCallButtons();
        if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
        if ($('.call-overlay')) showCallOverlay('attended');
        else toast(`\uD83D\uDE4C Staff on the way to Table ${S.table}`, { ms: 5000 });
      } else if (st === 'cancelled') {
        S.waiterCall = null;
        save();
        refreshCallButtons();
      }
    } catch (e) {
      if (e && e.status === 404) {
        S.waiterCall = null;
        save();
        refreshCallButtons();
      }
    }
  }

  /* =================================================================
     MODE — dine in or pick up, then a time (only without a table QR)
  ================================================================= */
  function openModeSheet(onDone) {
    openSheet(`<h3>How are you eating today?</h3>
         <p>Pick one to place your order. You can change it later.</p>
         <div class="mode-pick" style="margin-top:16px">
           <button type="button" class="mode-card" data-pick="dine">
             <span class="ico" aria-hidden="true">\uD83C\uDF7D\uFE0F</span>
             <span class="txt"><b>Dine in</b><span>Eat at the cafe, food ready when you arrive</span></span>
             <span class="go" aria-hidden="true">${I.arrow}</span>
           </button>
           <button type="button" class="mode-card" data-pick="pickup">
             <span class="ico" aria-hidden="true">\uD83E\uDD61</span>
             <span class="txt"><b>Pick up yourself</b><span>Collect it at the counter</span></span>
             <span class="go" aria-hidden="true">${I.arrow}</span>
           </button>
         </div>`, (ov) => {
      ov.addEventListener('click', (e) => {
        const pick = e.target.closest('[data-pick]');
        if (!pick) return;
        openTimeSheet(pick.dataset.pick, () => {
          markModePicked();
          if (onDone) onDone();
        });
      });
    });
  }

  /* =================================================================
     MENU
  ================================================================= */
  const MENU_GROUPS = [
    { id: 'starters', name: 'Starters', cats: ['my-start-off', 'momos'] },
    { id: 'mains', name: 'Main Course', cats: ['pizza', 'thin-crust-pizzas', 'pasta', 'burgers', 'sandwich'] },
    { id: 'dessert', name: 'Desserts', cats: ['sweet-endings'] },
    { id: 'drinks', name: 'Beverages', cats: ['coffee', 'tea', 'iced-tea-coffee', 'thirst-quenchers', 'lemonades', 'ice-cream-shakes', 'thick-shakes-smoothies'] },
  ];

  /**
   * Admin categories folded into the menu's display groups. A category's admin group
   * ("Beverages") wins over MENU_GROUPS; ungrouped unknown categories get their own group at the end.
   */
  function menuGroups() {
    const groups = MENU_GROUPS.map((g) => ({ id: g.id, name: g.name, cats: [] }));
    const known = MENU_GROUPS.flatMap((g) => g.cats);
    const rank = (c) => { const i = known.indexOf(c.id); return i < 0 ? known.length : i; };
    const groupFor = (c) => {
      if (c.group) {
        const name = String(c.group).trim();
        let g = groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!g) groups.push(g = { id: 'g-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, cats: [] });
        return g;
      }
      const preset = MENU_GROUPS.find((x) => x.cats.includes(c.id));
      if (preset) return groups.find((x) => x.id === preset.id);
      const own = { id: c.id, name: c.name, cats: [] };
      groups.push(own);
      return own;
    };
    [...CATS].sort((a, b) => rank(a) - rank(b)).forEach((c) => groupFor(c).cats.push(c));
    return groups.filter((g) => g.cats.length);
  }

  const dishPhotos = new Map([
    ['oriental-magic', 6], ['double-decker-cheese-nachos', 1], ['cappuccino', 5],
    ['arrabbiata', 3], ['masala-fries', 4], ['mochaccino', 2], ['latte', 5],
  ]);

  function startOffers(el) {
    const track = $('.offer-track', el);
    const dots = $('.offer-dots', el);
    const toggle = $('.offer-toggle', el);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let paused = reduced;
    let timer;
    const index = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
    function move(i) {
      track.scrollTo({ left: i * track.clientWidth, behavior: reduced ? 'instant' : 'smooth' });
    }
    function schedule() {
      clearTimeout(timer);
      if (!paused && track.children.length > 1 && !document.hidden) {
        timer = setTimeout(() => move((index() + 1) % track.children.length), 5500);
      }
    }
    function update() {
      const active = index();
      Array.from(dots.children).forEach((dot, i) => dot.setAttribute('aria-current', String(i === active)));
      schedule();
    }
    function controls() {
      toggle.textContent = paused ? '▶' : 'Ⅱ';
      toggle.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
      toggle.parentElement.hidden = track.children.length < 2;
      dots.replaceChildren(...Array.from(track.children, (_, i) => {
        const dot = document.createElement('button');
        dot.setAttribute('aria-label', 'Show slide ' + (i + 1));
        dot.onclick = () => move(i);
        return dot;
      }));
      update();
    }
    toggle.onclick = () => { paused = !paused; controls(); };
    track.addEventListener('scroll', update, { passive: true });
    track.addEventListener('pointerdown', () => clearTimeout(timer));
    track.addEventListener('pointerup', schedule);
    track.addEventListener('pointercancel', schedule);
    document.addEventListener('visibilitychange', schedule);
    controls();
    cleanup = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
    API.banners().then(({ banners }) => {
      if (!track.isConnected || !banners?.length) return;
      const slides = banners.map(({ slot, version, alt }) => {
        const img = new Image();
        img.alt = alt;
        img.onerror = () => {
          if (!track.isConnected) return;
          img.remove();
          controls();
        };
        img.src = API.base + '/api/order-banners/' + slot + '?v=' + version;
        return img;
      });
      track.prepend(...slides);
      track.scrollLeft = 0;
      controls();
    }).catch(() => {}); // Built-in slides also work offline.
  }

  function pageMenu() {
    let filter = '';
    // Only the offline and legacy menus lack the admin selection field.
    const selected = MENU.some(m => typeof m.cafePick === 'boolean')
      ? MENU.filter(m => m.cafePick)
      : [...dishPhotos.keys()].map(id => MENU.find(m => m.id === id)).filter(Boolean).slice(0, 6);
    const picks = selected.filter(m => !isHeld(m.id));

    const chip = (key, name) => `<button data-filter="${esc(key)}" aria-pressed="${!key}">${esc(name)}</button>`;
    const groups = menuGroups();
    const categories = groups.flatMap(g => g.cats);
    const el = mount(
      `${topbar(brand, '', tableChipHtml() + callBtn())}
       <section class="offer-slider" aria-label="Café offers" aria-roledescription="carousel">
       <div class="offer-track">
       <button class="order-banner" data-build>
         <span>Make your<br><em>own pizza</em></span>
         <strong>Start building ${I.arrow}</strong>
       </button>
       ${picks.length ? `<button class="order-banner picks-banner" data-filter="@picks">
         <span>Explore<br><em>Café picks</em></span>
         <strong>See all ${I.arrow}</strong>
       </button>` : ''}
       </div>
       <div class="offer-controls"><div class="offer-dots"></div><button class="offer-toggle"></button></div>
       </section>
       <div id="hh-slot">${happyBannerHtml()}</div>
       <div class="menu-tools"><div class="search">${I.search}<input id="q" type="search" placeholder="Search coffee, pizza, brownie\u2026" autocomplete="off" aria-label="Search menu">
         <button data-menu-fab aria-label="Browse categories">${I.menu}</button></div>
         <div class="menu-chips">${chip('', 'All')}${picks.length ? chip('@picks', 'Café picks') : ''}
           ${categories.map(c => chip(c.id, c.name)).join('')}</div>
       </div>
       <div id="list"></div>
       <div style="height:${cartCount() ? 170 : 100}px"></div>`,
      cartCount() ? `<div class="dock with-nav">${cartBar()}</div>` : '',
      { nav: 'menu' }
    );

    const list = $('#list', el);
    startOffers(el);
    function renderList(q) {
      q = (q || '').trim().toLowerCase();
      let html = '';
      if (!q && picks.length && (!filter || filter === '@picks')) {
        html = `<section class="section"><h2>Café picks <button class="see-picks" data-filter="${filter ? '' : '@picks'}">${filter ? 'Full menu' : 'See all'} ${I.arrow}</button></h2>
          <div class="dish-rail${filter ? ' expanded' : ''}">${picks.map(itemHtml).join('')}</div></section>`;
      }
      if (q && 'make build your own custom pizza'.includes(q)) {
        html += '<div class="section"><button class="build-card" data-build>Make your own pizza</button></div>';
      }
      groups.forEach(g => {
        const subs = [];
        g.cats.forEach(c => {
          if (filter && filter !== c.id) return;
          let items = '';
          if (c.id === 'pizza') {
            const pres = P.presets.filter(p => !q || (p.name + ' ' + p.desc + ' pizza').toLowerCase().includes(q));
            pres.forEach(p => {
              const price = pizzaPrice(p.size, p.toppings);
              items += itemHtml({ id: 'pz-' + p.id, cat: 'pizza', name: p.name + ' pizza', desc: p.desc + ' \u00B7 Large', emoji: p.emoji, price, veg: true, preset: p.id });
            });
          } else {
            MENU.filter(m => m.cat === c.id && (!q || (m.name + ' ' + m.desc).toLowerCase().includes(q))).forEach(m => {
              items += itemHtml(m);
            });
          }
          if (items) subs.push({ c, items });
        });
        if (!subs.length) return;
        const body = subs.map(({ c, items }) => (g.cats.length > 1 ? `<h3 class="sub-head" id="cat-${c.id}">${esc(c.name)}</h3>` : '') + items).join('');
        html += `<div class="section" data-sec="${g.id}"><h2 id="sec-${g.id}">${esc(g.name)}</h2>${body}</div>`;
      });
      list.innerHTML = html || `<div class="empty"><div class="big">\uD83E\uDD14</div>Nothing matches "${esc(q)}".<br>Try another word.</div>`;
    }
    renderList('');
    menuRefresh = () => {
      $('#hh-slot', el).innerHTML = happyBannerHtml();
      renderList($('#q', el).value);
    };

    const chips = $('.menu-chips', el);
    function selectFilter(key, query = '') {
      filter = key;
      $('#q', el).value = query;
      for (const button of chips.children) {
        button.setAttribute('aria-pressed', String(button.dataset.filter === key));
      }
      if (!key) chips.scrollLeft = 0;
      renderList(query);
    }
    $('#q', el).addEventListener('input', e => selectFilter('', e.target.value));

    const catCount = (c) => (c.id === 'pizza' ? P.presets.length : MENU.filter((m) => m.cat === c.id).length);
    const jumpTo = (target) => {
      selectFilter('');
      const h = $(target, el);
      if (h) el.scrollTo({ top: h.offsetTop - $('.topbar', el).offsetHeight - $('.menu-tools', el).offsetHeight, behavior: 'smooth' });
    };
    function openCategorySheet() {
      const rows = groups.map((g) => `
        <div class="cat-sheet-group">
          <div class="label">${esc(g.name)}</div>
          ${g.cats.map((c) => `<button type="button" class="cat-sheet-row" data-jump="${g.cats.length > 1 ? '#cat-' + c.id : '#sec-' + g.id}">
            <span>${esc(c.name)}</span><b>${catCount(c)}</b></button>`).join('')}
        </div>`).join('');
      openSheet(`<h3>Menu</h3><div class="cat-sheet">${rows}</div>`, (ov) => {
        ov.addEventListener('click', (e) => {
          const row = e.target.closest('[data-jump]');
          if (!row) return;
          closeOverlay();
          jumpTo(row.dataset.jump);
        });
      });
    }

    el.parentNode.addEventListener('click', e => {
      const choice = e.target.closest('[data-filter]');
      if (choice) {
        selectFilter(choice.dataset.filter);
        el.scrollTo({top: $('#list', el).offsetTop - $('.topbar', el).offsetHeight - $('.menu-tools', el).offsetHeight, behavior: 'smooth'});
        return;
      }
      if (e.target.closest('[data-menu-fab]')) return openCategorySheet();
      const act = e.target.closest('[data-act]');
      if (act) return handleAct(act.dataset.act);
      if (e.target.closest('[data-build]')) return go('/build');
      const qBtn = e.target.closest('[data-q][data-mid]');
      if (qBtn) { e.stopPropagation(); return adjustMenuQty(qBtn.dataset.mid, +qBtn.dataset.q); }
      const quick = e.target.closest('[data-quick]');
      if (quick) { e.stopPropagation(); return quickAdd(quick.dataset.quick); }
      const custom = e.target.closest('[data-custom]');
      if (custom) return openCustomise(custom.dataset.custom);
      // Tapping the row opens add-ons when the item has any; pizzas use #/build instead.
      const row = e.target.closest('.item[data-item]');
      if (row && !row.dataset.held && !e.target.closest('.item-stepper, .add-btn')) {
        const m = MENU.find((x) => x.id === row.dataset.item);
        if (canCustomiseItem(m)) openCustomise(m.id);
      }
    });
  }

  function lineKeyForMenuId(id) {
    if (String(id).startsWith('pz-')) {
      const p = P.presets.find(x => x.id === id.slice(3));
      if (!p) return id;
      return 'pizza|' + p.size + '|' + JSON.stringify(Object.keys(p.toppings).sort().map(i => [i, p.toppings[i]]));
    }
    return id;
  }

  function cartQtyForMenuId(id) {
    const line = S.cart.find(l => l.key === lineKeyForMenuId(id));
    return line ? line.qty : 0;
  }

  function displayPrice(m) {
    if (m.preset) return m.price;
    return m.price;
  }

  function itemControlsHtml(m, held) {
    if (held) {
      return `<button class="add-btn" aria-label="Unavailable" disabled>Sold out</button>`;
    }
    if (hasOptions(m)) {
      return `<button class="add-btn" data-custom="${m.id}" aria-label="Add ${esc(m.name)}">ADD<i>+</i></button>`;
    }
    const qty = cartQtyForMenuId(m.id);
    if (qty > 0) {
      return `<div class="stepper item-stepper" role="group" aria-label="Quantity for ${esc(m.name)}">
        <button type="button" data-q="-1" data-mid="${m.id}" aria-label="Less ${esc(m.name)}">${I.minus}</button>
        <span aria-live="polite">${qty}</span>
        <button type="button" data-q="1" data-mid="${m.id}" aria-label="More ${esc(m.name)}">${I.plus}</button>
      </div>`;
    }
    return `<button class="add-btn" data-quick="${m.id}" aria-label="Add ${esc(m.name)}">ADD<i>+</i></button>`;
  }

  function itemHtml(m) {
    const held = isHeld(m.id) || (m.preset && isHeld(m.preset));
    const canCustomise = !held && canCustomiseItem(m);
    const customised = canCustomise ? customisedQty(m.id) : 0;
    const localPhoto = dishPhotos.get(m.id);
    const photo = m.imageUrl ? API.base + m.imageUrl : localPhoto ? `img/food-${localPhoto}-640.webp` : '';
    return `<div class="item${held ? ' sold-out' : ''}${canCustomise ? ' has-addons' : ''}" data-item="${m.id}" ${held ? 'data-held="1"' : ''}>
      <div class="dish-art">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : m.emoji}</div>
      <div class="info">
        <div class="badges">${m.veg ? '<span class="veg"></span>' : ''}${m.popular ? '<span class="tag">Bestseller</span>' : ''}${held ? '<span class="tag sold">Sold out</span>' : ''}</div>
        <div class="name">${esc(m.name)}</div>
        <div class="price">${priceHtml(displayPrice(m), m.cat)}</div>
        <div class="desc">${held ? 'Sold out for now' : esc(m.desc)}</div>
        ${canCustomise ? `<button type="button" class="custom-link" data-custom="${m.id}">Customise${customised ? ` · ${customised} in order` : ''}</button>` : ''}</div>
      <div class="media">${itemControlsHtml(m, held)}</div></div>`;
  }

  /** Chosen options ("Fried") then add-ons, for cart and order summaries. */
  function lineDesc(l) {
    return [l.optLabel, l.desc].filter(Boolean).join(' \u00B7 ');
  }

  function customisedQty(id) {
    return S.cart
      .filter((l) => l.kind === 'item' && l.itemId === id && l.key !== id)
      .reduce((n, l) => n + l.qty, 0);
  }

  /** Add-ons sheet: extra shot, oat milk, extra cheese… Each combination is its own cart line. */
  function openCustomise(id) {
    const m = MENU.find((x) => x.id === id);
    if (!m) return;
    if (isHeld(m.id)) return toast('That item is 86\'d right now');
    const addons = ADDONS[m.cat] || [];
    const groups = hasOptions(m) ? m.options : [];
    const picked = new Set();
    /** group index → Set of choice indexes */
    const optPicked = groups.map(() => new Set());
    let qty = 1;

    const chosenOpts = () => {
      const out = [];
      groups.forEach((g, gi) => g.choices.forEach((c, ci) => {
        if (optPicked[gi].has(ci)) out.push({ group: g.name, choice: c.name, price: c.price || 0 });
      }));
      return out;
    };
    const missingGroup = () => groups.find((g, gi) => g.required && !optPicked[gi].size);
    const unitFull = () => m.price
      + chosenOpts().reduce((n, o) => n + o.price, 0)
      + addons.filter((a) => picked.has(a.id)).reduce((n, a) => n + a.price, 0);
    const ctaHtml = () => {
      const missing = missingGroup();
      if (missing) return `<span>Choose ${esc(missing.name.toLowerCase())}</span>`;
      const full = unitFull() * qty;
      const now = happyPrice(unitFull(), m.cat) * qty;
      return `<span>Add ${qty > 1 ? qty + ' \u00D7 ' : ''}${esc(m.name)}</span><span class="r">${now !== full ? `<s class="was">${money(full)}</s> ` : ''}${money(now)}</span>`;
    };
    const groupsHtml = groups.map((g, gi) => `
        <div class="label">${esc(g.name)}${g.required ? ' <span class="opt-req">Required</span>' : ''}${g.multi ? ' <span class="opt-hint">Pick any</span>' : ''}</div>
        <div class="addon-list">${g.choices.map((c, ci) => `
          <label class="addon">
            <input type="${g.multi ? 'checkbox' : 'radio'}" name="opt-${gi}" data-g="${gi}" value="${ci}">
            <span class="addon-box${g.multi ? '' : ' radio'}" aria-hidden="true">${I.check}</span>
            <span class="addon-name">${esc(c.name)}</span>
            <span class="addon-price">${c.price ? '+' + money(c.price) : ''}</span>
          </label>`).join('')}</div>`).join('');

    const o = openSheet(`
      <div class="custom-sheet">
        <div class="custom-head">
          <div class="custom-em">${m.emoji}</div>
          <div><h3>${esc(m.name)}</h3><p>${esc(m.desc)}</p><div class="price">${priceHtml(m.price, m.cat)}</div></div>
        </div>
        ${groupsHtml}
        ${addons.length ? '<div class="label">Make it yours</div>' : ''}
        <div class="addon-list">${addons.map((a) => `
          <label class="addon">
            <input type="checkbox" value="${a.id}">
            <span class="addon-box" aria-hidden="true">${I.check}</span>
            <span class="addon-name">${esc(a.name)}</span>
            <span class="addon-price">${a.price ? '+' + money(a.price) : 'Free'}</span>
          </label>`).join('')}</div>
        <div class="custom-qty">
          <span>Quantity</span>
          <div class="stepper"><button type="button" data-cq="-1" aria-label="Less">${I.minus}</button><span id="cq">1</span><button type="button" data-cq="1" aria-label="More">${I.plus}</button></div>
        </div>
        <button class="cta live" id="custom-add" type="button">${ctaHtml()}</button>
      </div>`);
    const sheet = $('.sheet', o);
    const cta = $('#custom-add', sheet);
    const syncCta = () => {
      cta.innerHTML = ctaHtml();
      cta.classList.toggle('live', !missingGroup());
    };
    syncCta();
    sheet.addEventListener('change', (e) => {
      const input = e.target.closest('input[type="checkbox"], input[type="radio"]');
      if (!input) return;
      if (input.dataset.g != null) {
        const set = optPicked[Number(input.dataset.g)];
        if (input.type === 'radio') set.clear();
        if (input.checked) set.add(Number(input.value)); else set.delete(Number(input.value));
      } else if (input.checked) picked.add(input.value);
      else picked.delete(input.value);
      syncCta();
    });
    sheet.addEventListener('click', (e) => {
      const step = e.target.closest('[data-cq]');
      if (step) {
        qty = Math.max(1, Math.min(20, qty + Number(step.dataset.cq)));
        $('#cq', sheet).textContent = qty;
        syncCta();
        return;
      }
      if (!e.target.closest('#custom-add')) return;
      const missing = missingGroup();
      if (missing) return toast(`Choose ${esc(missing.name.toLowerCase())} first`);
      const chosen = addons.filter((a) => picked.has(a.id));
      const ids = chosen.map((a) => a.id).sort();
      const opts = chosenOpts();
      const optKey = opts.map((o) => o.group + ':' + o.choice).join('+');
      const keyParts = [optKey && 'o:' + optKey, ids.join('+')].filter(Boolean);
      addLine({
        key: keyParts.length ? m.id + '|' + keyParts.join('|') : lineKeyForMenuId(m.id),
        kind: 'item',
        itemId: m.id,
        cat: m.cat,
        name: m.name,
        optLabel: opts.map((o) => o.choice).join(', '),
        opts: opts.length ? opts.map((o) => ({ group: o.group, choice: o.choice })) : undefined,
        desc: chosen.map((a) => a.name).join(', '),
        emoji: m.emoji,
        price: unitFull(),
        qty,
        meta: ids.length ? { addons: chosen.map((a) => ({ id: a.id, name: a.name, price: a.price })) } : undefined,
      });
      closeOverlay();
      toast(`${m.emoji} ${esc(m.name)} added`);
      refreshMenuDock();
      for (const row of $$(`.item[data-item="${m.id}"] .custom-link`)) {
        const n = customisedQty(m.id);
        row.textContent = 'Customise' + (n ? ` · ${n} in order` : '');
      }
    });
  }

  function cartBar() {
    return `<button class="cta live" data-act="cart"><span class="l"><span class="cnt">${cartCount()}</span>View order</span><span class="r">${money(cartPayable())}</span></button>`;
  }

  function quickAddPreset(presetId) {
    if (isHeld(presetId)) return toast('That pizza is 86\'d right now');
    const p = P.presets.find(x => x.id === presetId);
    if (!p) return;
    const label = P.sizes[p.size].label;
    addLine({
      key: lineKeyForMenuId('pz-' + p.id),
      kind: 'pizza',
      itemId: p.id,
      name: `${label} ${p.name}`,
      size: p.size,
      toppings: Object.assign({}, p.toppings),
      desc: pizzaDesc(p.toppings),
      emoji: p.emoji,
      price: pizzaPrice(p.size, p.toppings),
      qty: 1,
      meta: { presetId: p.id },
    });
    toast(`${p.emoji} ${esc(p.name)} pizza added`);
    refreshMenuDock();
  }

  function quickAdd(id) {
    if (String(id).startsWith('pz-')) return quickAddPreset(id.slice(3));
    if (isHeld(id)) return toast('That item is 86\'d right now');
    const m = MENU.find(x => x.id === id);
    if (!m) return;
    if (hasOptions(m)) return openCustomise(id);
    addLine({
      key: lineKeyForMenuId(id),
      kind: 'item',
      itemId: id,
      name: m.name,
      desc: '',
      emoji: m.emoji,
      price: displayPrice(m),
      qty: 1,
    });
    toast(`${m.emoji} ${esc(m.name)} added`);
    refreshMenuDock();
  }

  function adjustMenuQty(id, delta) {
    const key = lineKeyForMenuId(id);
    const line = S.cart.find(l => l.key === key);
    if (!line) {
      if (delta > 0) return quickAdd(id);
      return;
    }
    line.qty = Math.max(0, Math.min(20, line.qty + delta));
    if (line.qty <= 0) S.cart = S.cart.filter(l => l.key !== key);
    save();
    refreshMenuDock();
  }

  function refreshItemControls() {
    $$('.item[data-item]').forEach((row) => {
      const id = row.dataset.item;
      const held = !!row.dataset.held;
      let m;
      if (String(id).startsWith('pz-')) {
        const p = P.presets.find(x => x.id === id.slice(3));
        if (!p) return;
        m = { id, name: p.name + ' pizza', emoji: p.emoji, preset: p.id };
      } else {
        m = MENU.find(x => x.id === id);
      }
      if (!m) return;
      const next = itemControlsHtml(m, held);
      const cur = row.querySelector('.add-btn, .item-stepper');
      if (cur) cur.outerHTML = next;
      else (row.querySelector('.media') || row).insertAdjacentHTML('beforeend', next);
    });
  }

  function refreshMenuDock() {
    const dock = $('.dock');
    if (cartCount()) {
      if (dock) dock.innerHTML = cartBar();
      else { const d = document.createElement('div'); d.className = 'dock with-nav'; d.innerHTML = cartBar(); pageEl().appendChild(d); }
    } else if (dock) {
      dock.remove();
    }
    const cartLink = $('.nav a[href="#/cart"]');
    if (cartLink) {
      const b = $('.badge', cartLink);
      if (b) b.remove();
      if (cartCount()) cartLink.insertAdjacentHTML('beforeend', `<b class="badge" data-cart>${cartCount()}</b>`);
    }
    refreshItemControls();
  }

  /* =================================================================
     PIZZA BUILDER
  ================================================================= */
  function toppingIcon(id) {
    return Pizza.icon(id);
  }

  function pageBuild(presetId) {
    const preset = P.presets.find(p => p.id === presetId);
    const B = { size: 'L', t: preset ? Object.assign({}, preset.toppings) : {}, phase: 'edit', delta: 0, prev: {}, msg: '' };
    let timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };

    const flames = Array.from({ length: 26 }, (_, i) => `<div class="fw" style="transform:rotate(${(i * 360 / 26).toFixed(1)}deg)"><i class="fl" style="height:${16 + ((i * 7) % 5) * 2.4}%;animation-delay:${(i * 0.07).toFixed(2)}s;animation-duration:${(0.3 + (i % 4) * 0.08).toFixed(2)}s"></i></div>`).join('');
    const embers = Array.from({ length: 16 }, (_, i) => `<i class="ember" style="left:${20 + (i * 37) % 60}%;bottom:${30 + (i * 13) % 30}%;animation-delay:${(i * 0.17).toFixed(2)}s;--dx:${((i % 5) - 2) * 16}px"></i>`).join('');

    const el = mount(
      `<div class="builder">
        ${topbar(backBtn, brand, `<button class="icon-btn" data-act="reset" aria-label="Start over">${I.reset}</button>`)}
        <div class="head"><h1 class="title">Make your <em>own pizza</em></h1></div>
        <div class="stage" id="stage">
          <div class="fire"><div class="glow"></div><div class="flames">${flames}</div>${embers}</div>
          <div class="plate"></div><div class="pizza-wrap" id="pz"></div>
        </div>
        <div class="hint" id="hint"></div>
        <div class="toppings" id="tops">${P.toppings.map(t => `
          <div class="topping" data-id="${t.id}">
            <button class="minus" data-minus aria-label="Remove ${t.name}">${I.minus}</button>
            <button class="ic" aria-label="Add ${t.name}">${toppingIcon(t.id)}<span class="cnt" hidden></span></button>
            <span class="nm">${t.name}</span></div>`).join('')}</div>
      </div>`,
      `<div class="dock sticky-cta"><button class="cta" id="cta"></button></div>`,
      { nav: 'menu' }
    );

    const stage = $('#stage', el), pz = $('#pz', el), hint = $('#hint', el), tops = $('#tops', el), cta = $('#cta');

    function refreshPizza() {
      pz.innerHTML = Pizza.svg(B.t, { prev: B.prev, baked: B.phase === 'done' || B.phase === 'added' });
      pz.style.transform = `scale(${P.sizes[B.size].scale})`;
      B.prev = Object.assign({}, B.t);
    }
    function refreshToppings() {
      const locked = B.phase !== 'edit';
      tops.classList.toggle('locked', locked);
      $$('.topping', tops).forEach(n => {
        const id = n.dataset.id, c = B.t[id] || 0, cnt = $('.cnt', n);
        n.classList.toggle('on', c > 0);
        n.classList.toggle('max', c >= P.maxPerTopping);
        cnt.hidden = !c;
        cnt.innerHTML = c > 1 ? '\u00D7' + c : I.check;
      });
    }
    function refreshHint() {
      if (B.phase === 'baking') hint.innerHTML = '<span class="fire-t">Wood fire, 90 seconds</span>';
      else if (B.phase === 'added' || B.phase === 'done') hint.innerHTML = 'Made by fire <b data-act="another">Make another</b>';
      else hint.textContent = B.msg || (sum(B.t) ? 'Tap again for extra \u00B7 tap \u2212 to remove' : 'Tap a topping to add it');
    }
    function refreshCta() {
      const price = happyPrice(pizzaPrice(B.size, B.t), 'pizza'), n = sum(B.t);
      cta.className = 'cta';
      if (B.phase === 'edit') {
        const delta = B.delta ? `<span class="delta">${B.delta > 0 ? '+' : '\u2212'}${money(Math.abs(B.delta))}</span>` : '';
        cta.classList.toggle('live', n > 0);
        cta.dataset.mode = 'add';
        cta.innerHTML = `<span>Add to order</span><span class="r">${delta}<span>${money(price)}</span></span>`;
      } else if (B.phase === 'baking') {
        cta.classList.add('live', 'busy');
        cta.innerHTML = `<span>Baking\u2026</span><span class="r">${money(price)}</span>`;
      } else if (B.phase === 'added') {
        cta.classList.add('go');
        cta.dataset.mode = 'view';
        cta.innerHTML = `${I.check}<span>Added to your order</span><span class="r">${money(cartPayable())}</span>`;
        cta.style.justifyContent = 'space-between';
      } else {
        cta.classList.add('live');
        cta.dataset.mode = 'view';
        cta.style.justifyContent = '';
        cta.innerHTML = `<span class="l"><span class="cnt">${cartCount()}</span>View order</span><span class="r">${money(cartPayable())}</span>`;
      }
    }
    function refreshAll() { refreshPizza(); refreshToppings(); refreshHint(); refreshCta(); }

    function change(id, d) {
      const c = (B.t[id] || 0) + d;
      if (c > P.maxPerTopping) { B.msg = `Max ${P.maxPerTopping} of each topping`; refreshHint(); return; }
      if (c < 0) return;
      B.msg = (d > 0 && c > 1) ? `Extra ${toppingById(id).name.toLowerCase()}` : '';
      if (c === 0) delete B.t[id]; else B.t[id] = c;
      B.delta = d * toppingPrice(B.size, id);
      refreshAll();
    }

    function bake() {
      if (!sum(B.t)) { toast('Pick at least one topping first'); return; }
      B.phase = 'baking'; B.delta = 0;
      stage.classList.add('baking');
      refreshToppings(); refreshHint(); refreshCta();
      const svg = $('.pizza-svg', pz);
      requestAnimationFrame(() => requestAnimationFrame(() => svg && svg.classList.add('baked')));
      if (navigator.vibrate) navigator.vibrate(30);
      later(() => {
        const pre = presetFor(B.t);
        const label = P.sizes[B.size].label;
        addLine({
          key: 'pizza|' + B.size + '|' + JSON.stringify(Object.keys(B.t).sort().map(i => [i, B.t[i]])),
          kind: 'pizza',
          itemId: pre ? pre.id : null,
          name: pre ? `${label} ${pre.name}` : `${label} pizza`,
          size: B.size,
          toppings: Object.assign({}, B.t),
          desc: pizzaDesc(B.t),
          emoji: pre ? pre.emoji : '\uD83C\uDF55',
          price: pizzaPrice(B.size, B.t),
          qty: 1,
          meta: { presetId: pre ? pre.id : null },
        });
        stage.classList.remove('baking');
        B.phase = 'added';
        refreshHint(); refreshCta();
        later(() => { B.phase = 'done'; refreshCta(); }, 1600);
      }, 3200);
    }

    function another() {
      B.t = {}; B.prev = {}; B.phase = 'edit'; B.delta = 0; B.msg = '';
      cta.style.justifyContent = '';
      refreshAll();
    }

    refreshAll();
    $$('.pi.drop', pz).forEach(p => p.classList.remove('drop')); // no drop animation on first paint

    el.parentNode.addEventListener('click', e => {
      const act = e.target.closest('[data-act]');
      if (act) {
        if (act.dataset.act === 'reset') { if (B.phase === 'baking') return; return another(); }
        if (act.dataset.act === 'another') return another();
        return handleAct(act.dataset.act);
      }
      const minus = e.target.closest('[data-minus]');
      if (minus && B.phase === 'edit') return change(minus.closest('.topping').dataset.id, -1);
      const top = e.target.closest('.topping');
      if (top && B.phase === 'edit') return change(top.dataset.id, 1);
      if (e.target.closest('#cta')) {
        if (B.phase === 'edit') bake();
        else if (B.phase === 'added' || B.phase === 'done') openCart();
      }
    });

    cleanup = () => timers.forEach(clearTimeout);
  }

  /* =================================================================
     CART / CHECKOUT
  ================================================================= */
  function dropForeignSession() {
    const sessionTable = tableFromSessionCode(S.sessionCode);
    if (S.tableLocked && S.table && sessionTable && sessionTable !== S.table) {
      S.sessionId = null;
      S.sessionCode = null;
      save();
      return true;
    }
    return false;
  }

  function pageCart() {
    dropForeignSession();
    if (S.tableLocked && S.table) S.mode = 'dine';
    const el = mount(
      `${topbar(backBtn, '', callBtn())}
       <div id="cartbody"></div>`,
      '', { nav: 'cart' }
    );
    const body = $('#cartbody', el);
    let dock;

    function modeSegHtml() {
      if (S.tableLocked && S.table) {
        return `<div class="seg locked-mode"><button type="button" class="on" disabled>Dine in · Table ${S.table}</button></div>
          <p class="note" style="margin-top:8px">Table is set from the QR on your table. Ask staff if you need a different seat.</p>`;
      }
      const chosen = modeChosen();
      const timeRow = chosen && needsVisitTime()
        ? `<button type="button" class="time-row${visitTimeOk() ? '' : ' empty'}" data-time-change>
            <span class="ico" aria-hidden="true">\uD83D\uDD52</span>
            <span class="t"><small>${S.mode === 'dine' ? 'Arriving' : 'Pick up time'}</small><b>${visitTimeOk() ? visitTimeLabel() : 'Choose a time'}</b></span>
            <span class="chg">${visitTimeOk() ? 'Change' : 'Choose'}</span>
          </button>`
        : '';
      return `<div class="seg" id="mode">${[['dine', 'Dine in'], ['pickup', 'Pick up']].map(([k, v]) => `<button data-m="${k}" class="${chosen && S.mode === k ? 'on' : ''}">${v}</button>`).join('')}</div>${timeRow}`;
    }

    const noteOpen = new Set();
    const lineKey = (l, i) => l.key || 'i' + i;
    const sugBtnHtml = (i) => `<button type="button" class="sug-btn" data-note-open="${i}">${I.plus}<span>Add instructions</span></button>`;
    const sugInputHtml = (l, i) => `<input class="input sug-input" data-note="${i}" maxlength="140" enterkeyhint="done" placeholder="e.g. less sugar, extra hot, no onion" aria-label="Instructions for ${esc(l.name)}" value="${esc(l.note || '')}">`;

    function placeCtaHtml() {
      return orderingOpen
        ? `<button class="cta live" id="place"><span>${S.mode === 'dine' && S.table ? 'Add to table tab' : modeChosen() && needsPrepay() ? 'Pay & place order' : 'Place order'}</span><span class="r">${money(cartPayable())}</span></button>`
        : `<button class="cta" id="place"><span>Ordering paused · order at the counter</span></button>`;
    }

    function onOrderingChange() {
      if (!el.isConnected) return window.removeEventListener('gvc:ordering', onOrderingChange);
      const btn = dock && $('#place', dock);
      if (btn) btn.outerHTML = placeCtaHtml();
    }
    window.addEventListener('gvc:ordering', onOrderingChange);

    function draw() {
      if (!S.cart.length) {
        const tickets = ongoingTickets();
        const ticketList = tickets.map(orderCardHtml).join('');

        if (S.sessionCode) {
          const dineRounds = S.orders
            .filter((o) => o.mode === 'dine' && (o.sessionCode === S.sessionCode || o.sessionId === S.sessionId) && statusOf(o) !== 'cancelled')
            .sort((a, b) => (a.round || 0) - (b.round || 0) || (a.createdAt || 0) - (b.createdAt || 0));
          const tabTotal = dineRounds.reduce((n, o) => n + (o.total || 0), 0);
          const roundLines = dineRounds.length
            ? dineRounds.map((o, i) => {
                const st = statusOf(o);
                // Guest-facing round = position among active rounds (skips cancelled / prior gaps)
                return `<button class="ord-card" data-round="${o.no}" type="button"><span class="no">R${i + 1}</span><span class="mid"><b>${o.items.reduce((n, l) => n + l.qty, 0)} items \u00B7 ${money(o.total)}</b><span>Ticket #${o.no} \u00B7 ${STATUS_LABEL[st]}</span></span><span class="status ${st}">${STATUS_LABEL[st]}</span></button>`;
              }).join('')
            : '<p class="note">Rounds will show here after you add to the tab.</p>';
          body.innerHTML = `<div class="page-pad" style="padding-bottom:160px">
            <h1 class="title">Your <em>orders</em></h1>
            <p class="note" style="margin:0 0 12px">Open tab and anything still cooking show here.</p>
            <div class="label">Table tab · ${esc(S.sessionCode)}</div>
            <button class="ord-card tab-card" data-act="tab" type="button"><span class="no">TAB</span><span class="mid"><b>Table ${S.table || '?'} · open</b><span>${dineRounds.length || 0} round${dineRounds.length === 1 ? '' : 's'} \u00B7 ${money(tabTotal)}</span></span><span class="status sent">Open</span></button>
            <div class="label">Rounds on this bill</div>
            ${roundLines}
            <div class="totals" style="margin-top:14px"><div class="tt"><span>Tab total</span><span>${money(tabTotal)}</span></div></div>
            ${tickets.length ? `<div class="label">Pick up orders</div>${ticketList}` : ''}
          </div>`;
          if (!dock) { dock = document.createElement('div'); dock.className = 'dock with-nav sticky-cta'; pageEl().appendChild(dock); }
          else dock.className = 'dock with-nav sticky-cta';
          dock.innerHTML = `<button class="cta live" data-act="tab"><span>Open tab / request bill</span><span class="r">${money(tabTotal)}</span></button>
            <button class="cta" data-act="menu" style="justify-content:center;margin-top:8px">Order more</button>`;
          return;
        }

        if (tickets.length) {
          body.innerHTML = `<div class="page-pad" style="padding-bottom:110px">
            <h1 class="title">Your <em>orders</em></h1>
            <p class="note" style="margin:0 0 12px">Orders still in the kitchen or ready to collect.</p>
            <div class="label">Ongoing</div>
            ${ticketList}
            <button class="cta" data-act="menu" style="justify-content:center;margin-top:16px">Order more</button>
            ${S.orders.some((o) => !isActiveOrder(o)) ? '<button class="link-btn" data-act="account">See past orders</button>' : ''}
          </div>`;
          if (dock) dock.remove(); dock = null;
          return;
        }

        body.innerHTML = `<div class="page-pad"><h1 class="title">Your <em>order</em></h1><div class="empty"><div class="big">\uD83E\uDDFA</div>Nothing here yet.<br>Add something tasty from the menu.</div>
          <button class="cta live" style="justify-content:center;margin-top:8px" data-act="menu">Browse the menu</button>
          ${S.orders.length ? '<button class="link-btn" data-act="account">See my previous orders</button>' : ''}</div>`;
        if (dock) dock.remove(); dock = null;
        return;
      }
      const lines = S.cart.map((l, i) => `
        <div class="line">
          <div class="thumb${l.kind === 'pizza' ? '' : ' sq'}">${l.kind === 'pizza' ? Pizza.svg(l.toppings, { baked: true }) : l.emoji}</div>
          <div class="info"><div class="nm">${esc(l.name)}</div>${lineDesc(l) ? `<div class="ds">${esc(lineDesc(l))}</div>` : ''}<div class="pr">${priceHtml(l.price, lineCat(l), l.qty)}</div></div>
          <div class="stepper"><button data-q="-1" data-i="${i}" aria-label="Less">${I.minus}</button><span>${l.qty}</span><button data-q="1" data-i="${i}" aria-label="More">${I.plus}</button></div>
          <div class="line-sug">${l.note || noteOpen.has(lineKey(l, i)) ? sugInputHtml(l, i) : sugBtnHtml(i)}</div>
        </div>`).join('');
      body.innerHTML = `<div class="page-pad" style="padding-bottom:160px">
        <h1 class="title" style="margin-bottom:14px">Your <em>order</em></h1>
        ${lines}
        ${upsellStripHtml()}
        <div class="label">How would you like it?</div>
        ${modeSegHtml()}
        <div class="label">Your details</div>
        <div class="field"><label for="f-name">Name</label><input class="input" id="f-name" placeholder="Your name" autocomplete="name" value="${esc(S.name)}"></div>
        <div class="field"><label for="f-phone">Phone</label><input class="input" id="f-phone" type="tel" inputmode="tel" placeholder="10-digit mobile number" autocomplete="tel" value="${esc(S.phone)}"></div>
        ${S.mode === 'dine' && S.table ? `<div class="field"><label>Table</label><div class="input locked-input">Table ${S.table}</div></div>` : ''}
        <div class="field"><label for="f-note">Note / special instructions <span class="opt">(optional)</span></label><textarea class="input area" id="f-note" rows="2" maxlength="400" placeholder="e.g. less spicy, no onion, extra napkins">${esc(S.customerNote || '')}</textarea></div>
        ${modeChosen() ? `<p class="note">${S.mode === 'dine' && S.table ? 'We\'ll bring it to your table. Extra rounds stay on the same tab until you request the bill.' : S.mode === 'dine' ? 'Come in at your time and we\'ll seat you and serve it fresh.' : 'Collect it at the counter at your pick up time.'} ${needsPrepay() ? 'Pay online (UPI, card or netbanking) to confirm your order.' : `Pay at the counter${S.mode === 'dine' && S.table ? ' when you close the tab' : ''}.`}</p>` : ''}
        <div class="totals"><div><span>Items (${cartCount()})</span><span>${money(cartFullTotal())}</span></div>${cartFullTotal() > cartTotal() ? `<div class="hh-save"><span>Happy hour savings</span><span>\u2212${money(cartFullTotal() - cartTotal())}</span></div>` : ''}${cartGst() > 0 ? `<div><span>GST (5%)</span><span>${money(cartGst())}</span></div>` : ''}<div class="tt"><span>Total</span><span>${money(cartPayable())}</span></div></div>
      </div>`;
      if (!dock) {
        dock = document.createElement('div');
        dock.className = 'dock with-nav sticky-cta';
        pageEl().appendChild(dock);
      } else {
        dock.className = 'dock with-nav sticky-cta';
      }
      dock.innerHTML = placeCtaHtml();
      startUpsellMarquee();
      if (modeChosen() && needsPrepay()) {
        if (OTP) OTP.load().catch(() => {});
        loadCheckout().catch(() => {});
      }
    }
    draw();
    if (S.cart.length && !modeChosen()) openModeSheet(() => keep(draw));

    el.parentNode.addEventListener('click', e => {
      const act = e.target.closest('[data-act]');
      if (act) return handleAct(act.dataset.act);
      const round = e.target.closest('[data-round]');
      if (round && !S.cart.length && S.sessionCode) return go('/tab/' + S.sessionCode);
      const ord = e.target.closest('[data-order]');
      if (ord && !S.cart.length) return go('/order/' + ord.dataset.order);
      const q = e.target.closest('[data-q]');
      if (q) {
        const l = S.cart[+q.dataset.i];
        l.qty += +q.dataset.q;
        if (l.qty <= 0) S.cart.splice(+q.dataset.i, 1);
        if (l.qty > 20) l.qty = 20;
        save(); keep(draw); return;
      }
      const sug = e.target.closest('[data-note-open]');
      if (sug) {
        const i = +sug.dataset.noteOpen;
        noteOpen.add(lineKey(S.cart[i], i));
        sug.parentNode.innerHTML = sugInputHtml(S.cart[i], i);
        $(`[data-note="${i}"]`, el).focus();
        return;
      }
      const upsellBtn = e.target.closest('[data-upsell]');
      if (upsellBtn) {
        const item = MENU.find((x) => x.id === upsellBtn.dataset.upsell);
        if (item && quickAddUpsellLine(item)) {
          toast(`${item.emoji} ${esc(item.name)} added`);
          keep(draw);
        }
        return;
      }
      const m = e.target.closest('[data-m]');
      if (m && !(S.tableLocked && S.table)) {
        const next = m.dataset.m;
        if (!modeChosen() || !visitTimeOk()) return openTimeSheet(next, () => { markModePicked(); keep(draw); });
        S.mode = next;
        save();
        keep(draw);
        return;
      }
      if (e.target.closest('[data-time-change]')) return openTimeSheet(S.mode, () => keep(draw));
      if (e.target.closest('#place')) place();
    });
    el.addEventListener('focusout', (e) => {
      const ni = e.target.dataset && e.target.dataset.note;
      if (ni == null || e.target.value.trim()) return;
      const l = S.cart[+ni];
      if (l) { delete l.note; noteOpen.delete(lineKey(l, +ni)); save(); }
      e.target.parentNode.innerHTML = sugBtnHtml(+ni);
    });
    el.addEventListener('keydown', (e) => {
      if (e.target.dataset && e.target.dataset.note != null && (e.key === 'Enter' || e.key === 'Escape')) e.target.blur();
    });
    el.addEventListener('input', e => {
      const ni = e.target.dataset && e.target.dataset.note;
      if (ni != null) {
        const l = S.cart[+ni];
        if (l) { l.note = e.target.value; save(); }
        return;
      }
      const id = e.target.id;
      e.target.classList.remove('err');
      if (id === 'f-name') S.name = e.target.value;
      if (id === 'f-phone') S.phone = e.target.value;
      if (id === 'f-note') S.customerNote = e.target.value;
      save();
    });
    function keep(fn) { const top = el.scrollTop; fn(); el.scrollTop = top; }

    async function place() {
      if (!orderingOpen) {
        await refreshOrdering();
        if (!orderingOpen) { toast(ORDERING_PAUSED_MSG, { ms: 4000 }); return; }
        keep(draw);
      }
      if (S.tableLocked && S.table) S.mode = 'dine';
      if (!modeChosen()) return openModeSheet(() => { keep(draw); place(); });
      const bad = [];
      const name = S.name.trim();
      let digits = S.phone.replace(/\D/g, '');
      if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
      if (!name) bad.push('f-name');
      if (digits.length !== 10) bad.push('f-phone');
      if (needsVisitTime() && !visitTimeOk()) {
        toast(S.visitTime ? 'That time has passed, pick a new one' : 'Pick a time first');
        openTimeSheet(S.mode, () => keep(draw));
        return;
      }
      if (bad.length) {
        bad.forEach(id => { const f = $('#' + id, el); if (f) { f.classList.remove('err'); void f.offsetWidth; f.classList.add('err'); } });
        const first = $('#' + bad[0], el); if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); first.focus({ preventScroll: true }); }
        toast(bad[0] === 'f-phone' ? 'Enter a valid 10-digit phone number' : 'Please fill in the highlighted details');
        return;
      }

      const heldLine = S.cart.find((l) => {
        const key = l.itemId || (l.meta && l.meta.presetId) || null;
        return key && isHeld(key);
      });
      if (heldLine) {
        toast(`${heldLine.name} is 86'd — remove it to continue`);
        return;
      }

      if (S.pendingPayment) {
        toast('Confirming your last payment, one moment\u2026');
        return resumePendingPayment();
      }
      const btn = $('#place', el);
      const prepay = needsPrepay();
      const phoneToken = OTP ? await OTP.verifiedToken(digits).catch(() => null) : null;
      if (!phoneToken) return verifyPhone(digits, btn, () => place());

      if (btn) { btn.disabled = true; btn.classList.add('busy'); }

      const payload = {
        mode: S.mode,
        customerName: name,
        customerPhone: digits,
        tableNumber: S.mode === 'dine' ? S.table : null,
        address: null,
        customerNote: [visitTimeNote(), (S.customerNote || '').trim()].filter(Boolean).join('\n').slice(0, 400) || null,
        items: S.cart.map((l) => ({
          name: l.name,
          description: [l.desc, (l.note || '').trim() ? `Note: ${l.note.trim()}` : null].filter(Boolean).join(' · ').slice(0, 400) || null,
          quantity: l.qty,
          unitPrice: l.price,
          kind: l.kind === 'pizza' ? 'pizza' : 'item',
          catalogKey: l.itemId || (l.meta && l.meta.presetId) || null,
          category: dbCatFor(lineCat(l)),
          options: l.opts || null,
          meta: {
            emoji: l.emoji || null,
            size: l.size || null,
            toppings: l.toppings || null,
            presetId: (l.meta && l.meta.presetId) || null,
            addons: (l.meta && l.meta.addons) || null,
            note: (l.note || '').trim() || null,
            key: l.key,
          },
        })),
      };

      try {
        if (!API) throw new Error('Ordering API is not loaded');
        let data;
        if (prepay) {
          const [rzp] = await Promise.all([API.createPayment(payload, phoneToken), loadCheckout()]);
          const resp = await openCheckout(rzp, { name, contact: '+91' + digits });
          if (!resp) {
            toast('Payment cancelled. Your order was not placed.');
            if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
            return;
          }
          data = await verifyPaid(resp);
        } else {
          data = await API.createOrder(payload, phoneToken);
        }
        const order = acceptPlacedOrder(data, S.cart.map((l) => Object.assign({}, l)));
        S.cart = [];
        S.customerNote = '';
        save();
        if (navigator.vibrate) navigator.vibrate(40);
        if (order.mode === 'dine' && (S.sessionCode || order.sessionCode)) {
          go('/tab/' + (S.sessionCode || order.sessionCode), true);
        } else {
          go('/order/' + order.no, true);
        }
      } catch (err) {
        if (S.pendingPayment) {
          // Paid but not confirmed yet (e.g. connection dropped); the background retry places the order
          toast('Payment received. Confirming your order\u2026', { ms: 5000 });
          return;
        }
        if (err && err.body && err.body.otpRequired && OTP) {
          if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
          await OTP.signOut();
          toast('Please verify your number again');
          return verifyPhone(digits, btn, () => place());
        }
        if (err && err.body && err.body.orderingPaused) {
          orderingOpen = false;
          toast(ORDERING_PAUSED_MSG, { ms: 4000 });
          keep(draw);
          return;
        }
        if (err && err.status === 409 && err.body && err.body.soldOut) {
          err.body.soldOut.forEach((k) => soldOut.add(k));
          toast(err.message || 'Something in your cart is sold out');
        } else {
          toast(err && err.message ? err.message : 'Could not place order — try again');
        }
        if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
      }
    }
  }

  /* =================================================================
     ORDER TRACKER
  ================================================================= */
  function pageTrack(no) {
    const o = findOrder(no);
    if (!o) { go('/menu', true); return; }

    const modeLine = o.mode === 'pickup' ? 'Show this number at the counter' : o.mode === 'dine' ? (o.table ? `Table ${o.table} \u00B7 we'll bring it over` : 'Dine in \u00B7 show this number when you arrive') : 'Delivery \u00B7 ' + esc(o.address);
    const steps = ['sent', 'preparing', 'ready'];
    const receipt = o.items.map(l => `
      <div class="r"><span class="q">${l.qty}\u00D7</span><div style="flex:1;min-width:0"><div class="nm">${esc(l.name)}</div>${lineDesc(l) ? `<div class="ds">${esc(lineDesc(l))}</div>` : ''}${l.note && l.note.trim() ? `<div class="ds">Note: ${esc(l.note.trim())}</div>` : ''}</div><span class="p">${money(l.price * l.qty)}</span></div>`).join('');
    const itemsSum = o.items.reduce((n, l) => n + l.price * l.qty, 0);
    const gstLine = o.total > itemsSum
      ? `<div class="r"><span class="q"></span><div style="flex:1;min-width:0"><div class="nm">GST</div></div><span class="p">${money(o.total - itemsSum)}</span></div>`
      : '';
    const noteBlock = o.customerNote
      ? `<div class="receipt-note"><span>Note</span><p>${esc(o.customerNote)}</p></div>`
      : '';

    const el = mount(
      `<div class="track">
        <button class="icon-btn close" data-act="menu" aria-label="Close">${I.close}</button>
        <div class="order-no">No. ${o.no}</div>
        <div class="order-sub">${modeLine}${o.sessionCode || S.sessionCode ? ` · <button class="link-btn" data-act="tab" style="display:inline;padding:0;margin:0">Open table tab</button>` : ''}</div>
        <h1 class="title" id="t-title"></h1>
        <p class="lead" id="t-lead"></p>
        <div class="when" id="t-when"></div>
        <div id="t-banner"></div>
        <div class="steps" id="t-steps">${steps.map(s => `<div class="s" data-s="${s}"><div class="bar"></div>${STATUS_LABEL[s]}</div>`).join('')}</div>
        <button class="notify" id="t-notify"></button>
        <div class="receipt">${receipt}${gstLine}${noteBlock}<div class="foot"><span>Total</span><span>${money(o.total)}</span></div></div>
        <div class="meta"><span>${esc(o.name)}</span><span>+91 ${esc(o.phone)}</span><span>${MODE_LABEL[o.mode] || o.mode}</span></div>
      </div>`,
      '', { nav: 'tab' }
    );

    let lastStatus = null;
    let live = o;
    async function refresh() {
      live = await syncOrderFromServer(live);
      update();
    }
    function update() {
      const st = statusOf(live);
      if (st !== lastStatus) {
        lastStatus = st;
        const titles = { sent: 'Order sent', preparing: 'Preparing', ready: 'Ready!', cancelled: 'Cancelled' };
        const leads = {
          sent: 'The kitchen will confirm it in a moment.',
          preparing: 'The kitchen is on it. Hang tight.',
          ready: live.mode === 'pickup' ? 'Your order is ready at the counter.' : live.mode === 'dine' ? (live.table ? `On its way to Table ${live.table}.` : 'Your food is ready. Show your number at the counter.') : 'Your order is out for delivery.',
          cancelled: 'This order was cancelled.'
        };
        $('#t-title', el).textContent = titles[st];
        $('#t-lead', el).textContent = leads[st];
        const idx = steps.indexOf(st);
        $$('.steps .s', el).forEach((n, i) => {
          n.classList.toggle('done', st !== 'cancelled' && (i < idx || (st === 'ready' && i === idx)));
          n.classList.toggle('now', st !== 'cancelled' && i === idx && st !== 'ready');
        });
        $('#t-banner', el).innerHTML = st === 'ready' ? `<div class="ready-banner show">\uD83C\uDF89<div>Your order is ready!<span>${live.mode === 'pickup' ? 'Show No. ' + live.no + ' at the counter.' : live.mode === 'dine' ? 'Enjoy your meal.' : 'Keep your phone nearby.'}</span></div></div>`
          : st === 'cancelled' ? '<div class="cancelled-banner">This order was cancelled. If you paid online, please speak to the cafe about your refund.</div>' : '';
        const nb = $('#t-notify', el);
        nb.style.display = (st === 'ready' || st === 'cancelled') ? 'none' : '';
        nb.className = 'notify' + (live.notify ? ' on' : '');
        nb.innerHTML = live.notify ? `${I.check}<span>We'll tell you when it's ready</span>` : `${I.bell}<span>Tell me when it's ready</span>`;
      }
      $('#t-when', el).textContent = `Sent ${clock(live.createdAt)} \u00B7 ${ago(live.createdAt)}`;
    }
    update();
    tick = refresh;

    el.parentNode.addEventListener('click', e => {
      const act = e.target.closest('[data-act]');
      if (act) return handleAct(act.dataset.act);
      if (e.target.closest('#t-notify')) {
        live.notify = true; upsertLocalOrder(live); lastStatus = null; update();
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
        toast('Okay, we\'ll let you know \uD83D\uDD14');
      }
    });
  }

  /* =================================================================
     TABLE TAB (dine-in session)
  ================================================================= */
  function pageTab(code) {
    const key = code || S.sessionCode;
    if (!key) { go('/account', true); return; }

    const tabTable = tableFromSessionCode(key);
    if (S.tableLocked && S.table && tabTable && tabTable !== S.table) {
      S.sessionId = null;
      S.sessionCode = null;
      save();
      toast('That tab belongs to another table — scan this table’s QR to order');
      go('/menu', true);
      return;
    }

    const el = mount(
      `<div class="track tab-page">
        <button class="icon-btn close" data-act="menu" aria-label="Close">${I.close}</button>
        <div class="order-no" id="tab-code">…</div>
        <div class="order-sub" id="tab-sub">Loading your table tab…</div>
        <h1 class="title" id="tab-title">Your <em>table tab</em></h1>
        <p class="lead" id="tab-lead"></p>
        <div class="when" id="tab-when"></div>
        <button class="call-pill${pendingCall() ? ' pending' : ''}" data-act="call" type="button">${I.bell}<span>Call staff</span></button>
        <div id="tab-banner"></div>
        <div class="receipt" id="tab-rounds"></div>
        <div class="meta" id="tab-meta"></div>
      </div>`,
      `<div class="dock with-nav" id="tab-dock" style="display:none">
         <button class="cta live" id="tab-bill"><span>Request bill</span><span class="r" id="tab-total"></span></button>
         <button class="cta" id="tab-more" style="justify-content:center;margin-top:8px">Order more</button>
       </div>`,
      { nav: 'tab' }
    );

    let session = null;
    let lastStamp = '';

    function render() {
      if (!session) return;
      rememberSession(session);
      const active = (session.orders || []).filter((o) => statusOf(o) !== 'cancelled');
      const bill = session.billTotal != null ? session.billTotal : active.reduce((n, o) => n + o.total, 0);
      const billRequested = session.status === 'bill_requested';
      const closed = session.status === 'paid' || session.status === 'closed';

      $('#tab-code', el).textContent = session.code;
      $('#tab-sub', el).textContent = `Table ${session.tableNumber} · ${active.length} round${active.length === 1 ? '' : 's'}`;
      $('#tab-title', el).innerHTML = closed
        ? 'Tab <em>closed</em>'
        : billRequested
          ? 'Bill <em>requested</em>'
          : 'Your <em>table tab</em>';
      $('#tab-lead', el).textContent = closed
        ? 'Thanks — pay at the counter if you haven’t already.'
        : billRequested
          ? 'Staff will bring your bill. You can still order more if you change your mind.'
          : 'Kitchen gets each round as a ticket. One bill when you’re done.';
      $('#tab-when', el).textContent = `Opened ${clock(Date.parse(session.createdAt))} · running total ${money(bill)}`;
      $('#tab-banner', el).innerHTML = billRequested
        ? '<div class="ready-banner show">🧾<div>Bill requested<span>Show this tab at the counter.</span></div></div>'
        : closed
          ? '<div class="ready-banner show">✅<div>Tab closed<span>See you next time.</span></div></div>'
          : '';

      const roundsSorted = active.slice().sort((a, b) => (a.round || 0) - (b.round || 0) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
      $('#tab-rounds', el).innerHTML = roundsSorted.length
        ? roundsSorted.map((o, i) => {
            const st = statusOf(o);
            const lines = o.items.map((l) => `${l.qty}× ${esc(l.name)}`).join(', ');
            return `<button class="r round-row" data-order="${o.no}" type="button">
              <span class="q">R${i + 1}</span>
              <div style="flex:1;min-width:0"><div class="nm">Ticket #${o.no} · ${STATUS_LABEL[st] || st}</div>
              <div class="ds">${lines}</div></div>
              <span class="p">${money(o.total)}</span>
            </button>`;
          }).join('') + `<div class="foot"><span>Tab total</span><span>${money(bill)}</span></div>`
        : '<div class="empty" style="padding:18px 8px">No rounds yet.</div>';

      $('#tab-meta', el).innerHTML = `<span>${esc(session.customerName || S.name || '')}</span><span>+91 ${esc(session.customerPhone || S.phone || '')}</span><span>Table ${session.tableNumber}</span>`;

      const dock = $('#tab-dock');
      const billBtn = $('#tab-bill');
      const moreBtn = $('#tab-more');
      if (dock) dock.style.display = closed && !active.length ? 'none' : '';
      if (billBtn) {
        billBtn.style.display = closed || !active.length ? 'none' : '';
        billBtn.disabled = billRequested;
        billBtn.innerHTML = billRequested
          ? `<span>${I.check} Bill requested</span><span class="r">${money(bill)}</span>`
          : `<span>Request bill</span><span class="r">${money(bill)}</span>`;
      }
      if (moreBtn) moreBtn.style.display = closed ? 'none' : '';
      lastStamp = session.updatedAt || session.createdAt || '';
    }

    async function refresh() {
      if (!API) return;
      try {
        const data = await API.getSession(key);
        session = mapServerSession(data.session);
        if (S.tableLocked && S.table && session.tableNumber && session.tableNumber !== S.table) {
          S.sessionId = null;
          S.sessionCode = null;
          save();
          toast('That tab belongs to another table');
          go('/menu', true);
          return;
        }
        if (!rememberSession(session)) {
          go('/menu', true);
          return;
        }
        (session.orders || []).forEach((o) => {
          if (!S.tableLocked || !S.table || o.table === S.table) upsertLocalOrder(o);
        });
        render();
      } catch (err) {
        $('#tab-lead', el).textContent = err && err.message ? err.message : 'Could not load tab';
      }
    }

    refresh();
    tick = refresh;

    el.parentNode.addEventListener('click', async (e) => {
      const ord = e.target.closest('[data-order]');
      if (ord) return go('/order/' + ord.dataset.order);
      if (e.target.closest('#tab-more') || e.target.closest('[data-act="menu"]')) return handleAct('menu');
      if (e.target.closest('#tab-bill') && session && session.status !== 'bill_requested') {
        try {
          const data = await API.requestBill(session.id || session.code);
          session = mapServerSession(data.session);
          rememberSession(session);
          render();
          toast('Bill requested — staff will bring it');
          if (navigator.vibrate) navigator.vibrate(40);
        } catch (err) {
          toast(err && err.message ? err.message : 'Could not request bill');
        }
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act) return handleAct(act.dataset.act);
    });
  }

  /* =================================================================
     ACCOUNT
  ================================================================= */
  function pageAccount() {
    dropForeignSession();
    // Dine-in always lives on the table tab — never list as separate tickets
    const otherOrders = S.orders.filter((o) => !isTabOrder(o));
    const tabCard = S.sessionCode
      ? `<button class="ord-card tab-card" data-tab="${esc(S.sessionCode)}"><span class="no">TAB</span><span class="mid"><b>Table ${S.table || '?'} · open tab</b><span>${esc(S.sessionCode)} · request bill when done</span></span><span class="status sent">Open</span></button>`
      : '';

    const orders = otherOrders.map(orderCardHtml).join('');

    const el = mount(
      `${topbar(brand, '', `<span style="margin-right:2px">${tableChipHtml()}</span>`)}
       <div class="page-pad" style="padding-bottom:110px">
         <h1 class="title" style="margin:6px 0 4px">Your <em>account</em></h1>
         <p class="note" style="margin:0 0 6px">${S.name ? 'Hi ' + esc(S.name.split(' ')[0]) + '! ' : ''}Live pickup and your open tab also show under <b>Order</b>.</p>
         ${tabCard ? `<div class="label">Table tab</div>${tabCard}` : ''}
         <div class="label">${tabCard ? 'Pick up orders' : 'Recent orders'}</div>
         ${orders || (!tabCard ? '<div class="empty" style="padding:24px 10px"><div class="big">\uD83E\uDDFE</div>No orders yet.</div>' : '<p class="note">No pick up orders on this phone.</p>')}
         <button class="link-btn" data-act="clear">Clear my saved details and orders</button>
       </div>`, '', { nav: 'tab' }
    );
    el.parentNode.addEventListener('click', e => {
      const tab = e.target.closest('[data-tab]');
      if (tab) return go('/tab/' + tab.dataset.tab);
      const o = e.target.closest('[data-order]');
      if (o) {
        const local = findOrder(o.dataset.order);
        if (local && local.mode === 'dine' && (local.sessionCode || S.sessionCode)) {
          return go('/tab/' + (local.sessionCode || S.sessionCode));
        }
        return go('/order/' + o.dataset.order);
      }
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act !== 'clear') return handleAct(act.dataset.act);
      if (act && act.dataset.act === 'clear') {
        openSheet(`<h3>Clear everything?</h3><p>This removes your saved name, phone, cart and order history from this phone.</p>
          <div style="display:grid;gap:10px;margin-top:20px"><button class="cta live" data-yes>Clear</button><button class="cta" style="justify-content:center;color:var(--text)" data-no>Cancel</button></div>`, ov => {
          ov.addEventListener('click', ev => {
            if (ev.target.closest('[data-no]')) closeOverlay();
            if (ev.target.closest('[data-yes]')) {
              const keep = { table: S.table, tableLocked: S.tableLocked, mode: S.tableLocked ? 'dine' : null, pendingPayment: S.pendingPayment };
              S = Object.assign({}, defaults, keep);
              save();
              if (OTP) OTP.signOut();
              closeOverlay();
              route();
              toast('Cleared');
            }
          });
        });
      }
    });
    tick = null;
  }

  /* ---------------- shared actions ---------------- */
  function handleAct(a) {
    if (a === 'back') return go('/menu');
    if (a === 'cart') return openCart();
    if (a === 'menu') return go('/menu');
    if (a === 'account') return go('/account');
    if (a === 'tab') return go('/tab/' + (S.sessionCode || ''));
    if (a === 'start') return openModeSheet(() => route());
    if (a === 'call') return openCallStaff();
  }
  /* ---------------- ready notifications ---------------- */
  let tickCount = 0;
  function globalTick() {
    tickCount += 1;
    S.orders.forEach(o => {
      const st = statusOf(o);
      if (st === 'ready' && !o.readyNotified) {
        o.readyNotified = true; save();
        const fresh = o.server || (Date.now() - o.createdAt) / 1000 < C.readyAfter + 90;
        if (!fresh) return;
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        const tabHref = o.sessionCode || S.sessionCode;
        const href = o.mode === 'dine' && tabHref ? '/tab/' + tabHref : '/order/' + o.no;
        const onPage = location.hash === '#' + href || location.hash === '#/order/' + o.no;
        if (!onPage) toast(`\uD83C\uDF89 Order No. ${o.no} is ready! <u>View</u>`, { href, ms: 7000 });
        if (o.notify && 'Notification' in window && Notification.permission === 'granted') {
          try { new Notification(C.name + ' \u2013 order ready', { body: `Order No. ${o.no} is ready!` }); } catch (e) { /* ignore */ }
        }
      }
    });
    // Poll kitchen status / sold-out every ~3s
    if (tickCount % 3 === 0) {
      if (tick) tick();
      refreshOrdering();
      refreshSoldOut().then(() => {
        if ((location.hash || '#/menu').startsWith('#/menu') || location.hash === '' || location.hash === '#/') {
          /* menu re-render happens on next navigation; soft refresh badges only */
        }
      });
      pollWaiterCall();
    }
    if (tickCount % 10 === 0) resumePendingPayment();
    // Happy hour windows open and close on the clock, so re-check once a minute
    if (tickCount % 60 === 0) {
      refreshHappyHour().then((changed) => {
        if (!changed) return;
        if (menuRefresh) menuRefresh();
        else if (location.hash.startsWith('#/cart') && cartCount()) route();
      });
    }
  }
  setInterval(globalTick, 1000);

  /* ---------------- router ---------------- */
  function route() {
    const h = (location.hash || '#/menu').replace(/^#/, '');
    const seg = h.split('?')[0].split('/').filter(Boolean);
    switch (seg[0]) {
      case 'build': pageBuild(seg[1]); break;
      case 'cart': pageCart(); break;
      case 'order': pageTrack(seg[1]); break;
      case 'tab': pageTab(seg[1]); break;
      case 'account': pageAccount(); break;
      case 'start': go('/menu', true); break;
      default:
        pageMenu();
    }
  }

  root.addEventListener('click', (e) => {
    if (!e.target.closest('.nav a[href="#/cart"]')) return;
    e.preventDefault();
    openCart();
  });
  window.addEventListener('hashchange', route);
  Pizza.ensureDefs();
  Promise.all([window.GVC_MENU_READY, refreshSoldOut(), refreshOrdering(), refreshHappyHour()]).finally(() => {
    route();
    resumePendingPayment();
  });
})();
