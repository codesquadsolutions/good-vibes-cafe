/* ------------------------------------------------------------------
   Good Vibes Cafe - QR table ordering app
   Pages (hash routes):  #/menu  #/build[/preset]  #/cart  #/order/:no  #/tab/:code  #/account
------------------------------------------------------------------- */
(function () {
  'use strict';

  const C = window.CAFE, P = window.PIZZA, MENU = window.MENU, CATS = window.CATEGORIES, ADDON = window.SIZE_ADDON;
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
    counter: 356,
    sessionId: null,
    sessionCode: null,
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
  const API = window.GVC_API;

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
      if (S.mode === 'dine') S.mode = 'pickup';
      save();
    } else if (S.table) {
      S.tableLocked = true;
      save();
    }
  })();

  function tableChipHtml() {
    if (S.tableLocked && S.table) {
      return `<span class="table-chip locked" title="Table set by your table QR"><i></i>Table ${S.table}</span>`;
    }
    return `<span class="table-chip muted" title="Scan the QR on your table to dine in"><i></i>Scan table QR</span>`;
  }

  async function refreshSoldOut() {
    if (!API) return;
    try {
      const data = await API.soldOut();
      soldOut = new Set(data.keys || []);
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
  const cartTotal = () => S.cart.reduce((n, l) => n + l.qty * l.price, 0);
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
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>'
  };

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
    return !!(m && !isHeld(m.id) && !cartHasItem(m.id));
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
    return m.price + (m.sizes ? ADDON.M : 0);
  }

  function quickAddUpsellLine(m) {
    if (!upsellEligible(m)) return false;
    const size = m.sizes ? 'M' : '';
    addLine({
      key: m.id + (size ? '|' + size : ''),
      kind: 'item',
      itemId: m.id,
      name: m.name,
      desc: m.sizes ? 'Medium' : '',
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
    const price = upsellUnitPrice(m);
    const o = openSheet(
      `<div class="upsell">
        <p class="upsell-kicker">Goes well with</p>
        <div class="upsell-item">
          <div class="upsell-em">${m.emoji}</div>
          <div class="upsell-info">
            <div class="upsell-name">${esc(m.name)}${m.sizes ? '<span class="upsell-size"> · M</span>' : ''}</div>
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

  function upsellStripHtml(limit) {
    limit = limit || 2;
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
    if (!picks.length) return '';
    return `<div class="upsell-strip">
      <div class="label">Complete your order</div>
      <div class="upsell-chips">${picks.map((m) => {
        const price = upsellUnitPrice(m);
        return `<button class="upsell-chip" type="button" data-upsell="${m.id}">
          <span class="em">${m.emoji}</span>
          <span class="meta"><b>${esc(m.name)}</b><span>${money(price)}</span></span>
          <span class="plus" aria-hidden="true">${I.plus}</span>
        </button>`;
      }).join('')}</div>
    </div>`;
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
  const MODE_LABEL = { pickup: 'Pick up', dine: 'Dine in', delivery: 'Delivery' };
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
  /** Pickup / delivery tickets still in flight (not dine-in rounds). */
  function ongoingTickets() {
    return S.orders
      .filter((o) => o.mode !== 'dine' && isActiveOrder(o))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  function orderCardHtml(o) {
    const st = statusOf(o);
    const qty = (o.items || []).reduce((n, l) => n + l.qty, 0);
    return `<button class="ord-card" data-order="${o.no}" type="button"><span class="no">${o.no}</span><span class="mid"><b>${qty} items \u00B7 ${money(o.total)}</b><span>${clock(o.createdAt)} \u00B7 ${MODE_LABEL[o.mode] || o.mode}</span></span><span class="status ${st}">${STATUS_LABEL[st]}</span></button>`;
  }
  function navBadgeCount() {
    const tickets = ongoingTickets().length;
    const tabRounds = S.sessionCode
      ? S.orders.filter((o) => o.mode === 'dine' && (o.sessionCode === S.sessionCode || o.sessionId === S.sessionId) && isActiveOrder(o)).length
      : 0;
    if (cartCount()) return cartCount();
    if (tickets || S.sessionCode) return Math.max(1, tickets + (S.sessionCode ? Math.max(1, tabRounds) : 0));
    return 0;
  }

  /* ---------------- ui plumbing ---------------- */
  let cleanup = null, tick = null;

  function mount(html, dockHtml, opts) {
    opts = opts || {};
    if (cleanup) { cleanup(); cleanup = null; }
    tick = null;
    closeOverlay();
    // every page gets its own wrapper so listeners never leak between pages
    root.innerHTML = `<div class="page" style="display:contents"><div class="screen" id="screen">${html}</div>${dockHtml || ''}${opts.nav ? navHtml(opts.nav) : ''}</div>`;
    return $('#screen');
  }
  const pageEl = () => $('.page', root);

  function navHtml(active) {
    const n = navBadgeCount();
    const a = (id, href, icon, label, badge) => `<a href="${href}" class="${active === id ? 'on' : ''}">${icon}<span>${label}</span>${badge ? `<b class="badge" data-cart>${badge}</b>` : ''}</a>`;
    return `<nav class="nav">${a('menu', '#/menu', I.menu, 'Menu')}${a('order', '#/cart', I.order, 'Order', n)}${a('account', '#/account', I.user, 'Account')}</nav>`;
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
    return `<div class="topbar">${left || ''}<span class="grow"></span>${mid || ''}<span class="grow"></span>${right || ''}</div>`;
  }
  const backBtn = `<button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button>`;
  const bagBtn = () => `<button class="icon-btn" data-act="cart" aria-label="Your order">${I.bag}${cartCount() ? `<b class="badge" data-cart>${cartCount()}</b>` : ''}</button>`;
  const brand = `<span class="brand">${esc(C.name)}</span>`;

  /* =================================================================
     MENU
  ================================================================= */
  function pageMenu() {
    const cats = CATS.map((c, i) => `<button class="chip${i === 0 ? ' on' : ''}" data-cat="${c.id}">${c.name}</button>`).join('');
    const el = mount(
      `${topbar(`<span class="brand">${esc(C.name)}<small>${esc(C.tagline)}</small></span>`, '', tableChipHtml() + bagBtn())}
       <div class="menu-hero"><h1 class="title">What are you <em>craving?</em></h1></div>
       <label class="search">${I.search}<input id="q" type="search" placeholder="Search coffee, pizza, brownie\u2026" autocomplete="off"></label>
       <div class="chips" id="chips">${cats}</div>
       <div id="list"></div>
       <div style="height:${cartCount() ? 170 : 100}px"></div>`,
      cartCount() ? `<div class="dock with-nav">${cartBar()}</div>` : '',
      { nav: 'menu' }
    );

    const list = $('#list', el);
    function renderList(q) {
      q = (q || '').trim().toLowerCase();
      let html = '';
      CATS.forEach(c => {
        let items = '';
        if (c.id === 'pizza') {
          const showBuild = !q || 'build your own custom pizza'.includes(q);
          const pres = P.presets.filter(p => !q || (p.name + ' ' + p.desc + ' pizza').toLowerCase().includes(q));
          if (showBuild) {
            items += `<button class="build-card" data-build="">
              <div class="pz">${Pizza.svg({ mozzarella: 1, pepperoni: 1, olives: 1, basil: 1, tomato: 1 }, { baked: true })}</div>
              <div><h3>Build your <span class="accent" style="font-style:italic">pizza</span></h3><p>Pick your size, tap on toppings, watch it bake.</p>
              <span class="go">Start building ${I.arrow}</span></div></button><div style="height:10px"></div>`;
          }
          pres.forEach(p => {
            const price = pizzaPrice(p.size, p.toppings);
            items += itemHtml({ id: 'pz-' + p.id, name: p.name + ' pizza', desc: p.desc + ' \u00B7 Medium', emoji: p.emoji, price, veg: true, preset: p.id });
          });
        } else {
          MENU.filter(m => m.cat === c.id && (!q || (m.name + ' ' + m.desc).toLowerCase().includes(q))).forEach(m => {
            items += itemHtml(m);
          });
        }
        if (items) html += `<div class="section" data-sec="${c.id}"><h2 id="sec-${c.id}">${c.name}</h2>${items}</div>`;
      });
      list.innerHTML = html || `<div class="empty"><div class="big">\uD83E\uDD14</div>Nothing matches "${esc(q)}".<br>Try another word.</div>`;
    }
    renderList('');

    $('#q', el).addEventListener('input', e => renderList(e.target.value));

    el.parentNode.addEventListener('click', e => {
      const chip = e.target.closest('[data-cat]');
      if (chip) {
        $('#q', el).value = ''; renderList('');
        const h = $('#sec-' + chip.dataset.cat, el);
        if (h) el.scrollTo({ top: h.offsetTop - 112, behavior: 'smooth' });
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act) return handleAct(act.dataset.act);
      if (e.target.closest('[data-build]')) return go('/build');
      const qBtn = e.target.closest('[data-q][data-mid]');
      if (qBtn) { e.stopPropagation(); return adjustMenuQty(qBtn.dataset.mid, +qBtn.dataset.q); }
      const quick = e.target.closest('[data-quick]');
      if (quick) { e.stopPropagation(); return quickAdd(quick.dataset.quick); }
      // Row tap does not open a customize sheet — only Build your pizza uses #/build.
    });

    // scroll spy for chips
    const chipsEl = $('#chips', el);
    const spy = () => {
      let cur = CATS[0].id;
      CATS.forEach(c => { const h = $('#sec-' + c.id, el); if (h && h.offsetTop - 130 <= el.scrollTop) cur = c.id; });
      $$('.chip', chipsEl).forEach(ch => ch.classList.toggle('on', ch.dataset.cat === cur));
    };
    el.addEventListener('scroll', spy, { passive: true });
  }

  function lineKeyForMenuId(id) {
    if (String(id).startsWith('pz-')) {
      const p = P.presets.find(x => x.id === id.slice(3));
      if (!p) return id;
      return 'pizza|' + p.size + '|' + JSON.stringify(Object.keys(p.toppings).sort().map(i => [i, p.toppings[i]]));
    }
    const m = MENU.find(x => x.id === id);
    if (!m) return id;
    return m.sizes ? m.id + '|M' : m.id;
  }

  function cartQtyForMenuId(id) {
    const line = S.cart.find(l => l.key === lineKeyForMenuId(id));
    return line ? line.qty : 0;
  }

  function displayPrice(m) {
    if (m.preset) return m.price;
    return m.sizes ? m.price + ADDON.M : m.price;
  }

  function itemControlsHtml(m, held) {
    if (held) {
      return `<button class="add-btn" aria-label="Unavailable" disabled>—</button>`;
    }
    const qty = cartQtyForMenuId(m.id);
    if (qty > 0) {
      return `<div class="stepper item-stepper" role="group" aria-label="Quantity for ${esc(m.name)}">
        <button type="button" data-q="-1" data-mid="${m.id}" aria-label="Less ${esc(m.name)}">${I.minus}</button>
        <span>${qty}</span>
        <button type="button" data-q="1" data-mid="${m.id}" aria-label="More ${esc(m.name)}">${I.plus}</button>
      </div>`;
    }
    return `<button class="add-btn" data-quick="${m.id}" aria-label="Add ${esc(m.name)}">${I.plus}</button>`;
  }

  function itemHtml(m) {
    const held = isHeld(m.id) || (m.preset && isHeld(m.preset));
    return `<div class="item${held ? ' sold-out' : ''}" data-item="${m.id}" ${held ? 'data-held="1"' : ''}>
      <div class="em">${m.emoji}</div>
      <div class="info"><div class="name">${m.veg ? '<span class="veg"></span>' : ''}${esc(m.name)}${m.popular ? '<span class="tag">Popular</span>' : ''}${held ? '<span class="tag sold">86</span>' : ''}</div>
        <div class="desc">${held ? 'Sold out for now' : esc(m.desc)}</div><div class="price">${money(displayPrice(m))}</div></div>
      ${itemControlsHtml(m, held)}</div>`;
  }

  function cartBar() {
    return `<button class="cta live" data-act="cart"><span class="l"><span class="cnt">${cartCount()}</span>View order</span><span class="r">${money(cartTotal())}</span></button>`;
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
    offerUpsell({ id: p.id, cat: 'pizza', pairsWith: p.pairsWith });
  }

  function quickAdd(id) {
    if (String(id).startsWith('pz-')) return quickAddPreset(id.slice(3));
    if (isHeld(id)) return toast('That item is 86\'d right now');
    const m = MENU.find(x => x.id === id);
    if (!m) return;
    const size = m.sizes ? 'M' : '';
    addLine({
      key: lineKeyForMenuId(id),
      kind: 'item',
      itemId: id,
      name: m.name,
      desc: m.sizes ? 'Medium' : '',
      emoji: m.emoji,
      price: displayPrice(m),
      qty: 1,
    });
    toast(`${m.emoji} ${esc(m.name)} added`);
    refreshMenuDock();
    offerUpsell(m);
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
      else row.insertAdjacentHTML('beforeend', next);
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
    $$('.nav .badge').forEach(b => b.remove());
    const orderLink = $('.nav a[href="#/cart"]');
    if (orderLink && cartCount()) orderLink.insertAdjacentHTML('beforeend', `<b class="badge" data-cart>${cartCount()}</b>`);
    const top = $('.topbar [data-act="cart"]');
    if (top) {
      if (cartCount()) {
        $('.badge', top) ? $('.badge', top).textContent = cartCount() : top.insertAdjacentHTML('beforeend', `<b class="badge" data-cart>${cartCount()}</b>`);
      } else {
        const b = $('.badge', top);
        if (b) b.remove();
      }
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
    const B = { size: preset ? preset.size : 'M', t: preset ? Object.assign({}, preset.toppings) : {}, phase: 'edit', delta: 0, prev: {}, msg: '' };
    let timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); };

    const flames = Array.from({ length: 26 }, (_, i) => `<div class="fw" style="transform:rotate(${(i * 360 / 26).toFixed(1)}deg)"><i class="fl" style="height:${16 + ((i * 7) % 5) * 2.4}%;animation-delay:${(i * 0.07).toFixed(2)}s;animation-duration:${(0.3 + (i % 4) * 0.08).toFixed(2)}s"></i></div>`).join('');
    const embers = Array.from({ length: 16 }, (_, i) => `<i class="ember" style="left:${20 + (i * 37) % 60}%;bottom:${30 + (i * 13) % 30}%;animation-delay:${(i * 0.17).toFixed(2)}s;--dx:${((i % 5) - 2) * 16}px"></i>`).join('');

    const el = mount(
      `<div class="builder">
        ${topbar(backBtn, brand, `<button class="icon-btn" data-act="reset" aria-label="Start over">${I.reset}</button>${bagBtn()}`)}
        <div class="head"><h1 class="title">Build your <em>pizza</em></h1>
          <div class="size-toggle" id="sz">${['S', 'M', 'L'].map(s => `<button data-s="${s}">${s}</button>`).join('')}</div></div>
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
      `<div class="dock"><button class="cta" id="cta"></button></div>`
    );

    const stage = $('#stage', el), pz = $('#pz', el), hint = $('#hint', el), tops = $('#tops', el), cta = $('#cta');
    const sz = $('#sz', el);

    function refreshPizza() {
      pz.innerHTML = Pizza.svg(B.t, { prev: B.prev, baked: B.phase === 'done' || B.phase === 'added' });
      pz.style.transform = `scale(${P.sizes[B.size].scale})`;
      B.prev = Object.assign({}, B.t);
    }
    function refreshToppings() {
      const locked = B.phase !== 'edit';
      tops.classList.toggle('locked', locked);
      sz.classList.toggle('lock', locked);
      $$('button', sz).forEach(b => b.classList.toggle('on', b.dataset.s === B.size));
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
      const price = pizzaPrice(B.size, B.t), n = sum(B.t);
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
        cta.innerHTML = `${I.check}<span>Added to your order</span><span class="r">${money(cartTotal())}</span>`;
        cta.style.justifyContent = 'space-between';
      } else {
        cta.classList.add('live');
        cta.dataset.mode = 'view';
        cta.style.justifyContent = '';
        cta.innerHTML = `<span class="l"><span class="cnt">${cartCount()}</span>View order</span><span class="r">${money(cartTotal())}</span>`;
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
        const bagB = $('.topbar [data-act="cart"]');
        if (bagB && !$('.badge', bagB)) bagB.insertAdjacentHTML('beforeend', `<b class="badge pop" data-cart>${cartCount()}</b>`);
        refreshHint(); refreshCta();
        later(() => { B.phase = 'done'; refreshCta(); }, 1600);
        const upsellTrigger = pre
          ? { id: pre.id, cat: 'pizza', pairsWith: pre.pairsWith }
          : { id: 'pizza', cat: 'pizza' };
        later(() => offerUpsell(upsellTrigger), 400);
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
      const s = e.target.closest('[data-s]');
      if (s && sz.contains(s) && B.phase === 'edit') {
        B.size = s.dataset.s; B.delta = 0; refreshAll(); return;
      }
      const minus = e.target.closest('[data-minus]');
      if (minus && B.phase === 'edit') return change(minus.closest('.topping').dataset.id, -1);
      const top = e.target.closest('.topping');
      if (top && B.phase === 'edit') return change(top.dataset.id, 1);
      if (e.target.closest('#cta')) {
        if (B.phase === 'edit') bake();
        else if (B.phase === 'added' || B.phase === 'done') go('/cart');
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
    else if (!S.mode || S.mode === 'dine') S.mode = 'pickup';
    const el = mount(
      `${topbar(backBtn, '', '')}
       <div id="cartbody"></div>`,
      '', { nav: 'order' }
    );
    const body = $('#cartbody', el);
    let dock;

    function modeSegHtml() {
      if (S.tableLocked && S.table) {
        return `<div class="seg locked-mode"><button type="button" class="on" disabled>Dine in · Table ${S.table}</button></div>
          <p class="note" style="margin-top:8px">Table is set from the QR on your table. Ask staff if you need a different seat.</p>`;
      }
      return `<div class="seg" id="mode">${[['pickup', 'Pick up'], ['delivery', 'Delivery']].map(([k, v]) => `<button data-m="${k}" class="${S.mode === k ? 'on' : ''}">${v}</button>`).join('')}</div>
        <p class="note" style="margin-top:8px">For dine-in, scan the QR code on your table.</p>`;
    }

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
            ${tickets.length ? `<div class="label">Pickup &amp; delivery</div>${ticketList}` : ''}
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
          <div class="info"><div class="nm">${esc(l.name)}</div>${l.desc ? `<div class="ds">${esc(l.desc)}</div>` : ''}<div class="pr">${money(l.price * l.qty)}</div></div>
          <div class="stepper"><button data-q="-1" data-i="${i}" aria-label="Less">${I.minus}</button><span>${l.qty}</span><button data-q="1" data-i="${i}" aria-label="More">${I.plus}</button></div>
        </div>`).join('');
      body.innerHTML = `<div class="page-pad" style="padding-bottom:160px">
        <h1 class="title" style="margin-bottom:14px">Your <em>order</em></h1>
        ${lines}
        ${upsellStripHtml(2)}
        <div class="label">How would you like it?</div>
        ${modeSegHtml()}
        <div class="label">Your details</div>
        <div class="field"><label for="f-name">Name</label><input class="input" id="f-name" placeholder="Your name" autocomplete="name" value="${esc(S.name)}"></div>
        <div class="field"><label for="f-phone">Phone</label><input class="input" id="f-phone" type="tel" inputmode="tel" placeholder="10-digit mobile number" autocomplete="tel" value="${esc(S.phone)}"></div>
        ${S.mode === 'dine' && S.table ? `<div class="field"><label>Table</label><div class="input locked-input">Table ${S.table}</div></div>` : ''}
        ${S.mode === 'delivery' ? `<div class="field"><label for="f-addr">Delivery address</label><input class="input" id="f-addr" placeholder="House no., street, landmark" autocomplete="street-address" value="${esc(S.address)}"></div>` : ''}
        <p class="note">${S.mode === 'dine' ? 'We\'ll bring it to your table. Extra rounds stay on the same tab until you request the bill.' : S.mode === 'pickup' ? 'Collect it at the counter when it\'s ready.' : 'Pay on delivery. We\'ll call if we can\'t find you.'} Pay at the counter${S.mode === 'dine' ? ' when you close the tab' : S.mode === 'delivery' ? ' or on delivery' : ''}.</p>
        <div class="totals"><div><span>Items (${cartCount()})</span><span>${money(cartTotal())}</span></div><div class="tt"><span>Total</span><span>${money(cartTotal())}</span></div></div>
      </div>`;
      if (!dock) {
        dock = document.createElement('div');
        dock.className = 'dock with-nav sticky-cta';
        pageEl().appendChild(dock);
      } else {
        dock.className = 'dock with-nav sticky-cta';
      }
      dock.innerHTML = `<button class="cta live" id="place"><span>${S.mode === 'dine' ? 'Add to table tab' : 'Place order'}</span><span class="r">${money(cartTotal())}</span></button>`;
    }
    draw();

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
        S.mode = m.dataset.m;
        if (S.mode === 'dine' && !S.table) {
          toast('Scan the QR on your table to dine in');
          S.mode = 'pickup';
        }
        save();
        keep(draw);
        return;
      }
      if (e.target.closest('#place')) place();
    });
    el.addEventListener('input', e => {
      const id = e.target.id;
      e.target.classList.remove('err');
      if (id === 'f-name') S.name = e.target.value;
      if (id === 'f-phone') S.phone = e.target.value;
      if (id === 'f-addr') S.address = e.target.value;
      save();
    });
    function keep(fn) { const top = el.scrollTop; fn(); el.scrollTop = top; }

    async function place() {
      if (S.tableLocked && S.table) S.mode = 'dine';
      const bad = [];
      const name = S.name.trim();
      let digits = S.phone.replace(/\D/g, '');
      if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
      if (!name) bad.push('f-name');
      if (digits.length !== 10) bad.push('f-phone');
      if (S.mode === 'dine' && !S.table) {
        toast('Scan the QR on your table to dine in');
        return;
      }
      if (S.mode === 'delivery' && !S.address.trim()) bad.push('f-addr');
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

      const btn = $('#place', el);
      if (btn) { btn.disabled = true; btn.classList.add('busy'); }

      const payload = {
        mode: S.mode,
        customerName: name,
        customerPhone: digits,
        tableNumber: S.mode === 'dine' ? S.table : null,
        address: S.mode === 'delivery' ? S.address.trim() : null,
        items: S.cart.map((l) => ({
          name: l.name,
          description: l.desc || null,
          quantity: l.qty,
          unitPrice: l.price,
          kind: l.kind === 'pizza' ? 'pizza' : 'item',
          catalogKey: l.itemId || (l.meta && l.meta.presetId) || null,
          meta: {
            emoji: l.emoji || null,
            size: l.size || null,
            toppings: l.toppings || null,
            presetId: (l.meta && l.meta.presetId) || null,
            key: l.key,
          },
        })),
      };

      try {
        if (!API) throw new Error('Ordering API is not loaded');
        const data = await API.createOrder(payload);
        const order = mapServerOrder(data.order, {
          notify: false,
          readyNotified: false,
          items: S.cart.map((l) => Object.assign({}, l)),
        });
        if (data.session) rememberSession(data.session);
        S.counter = Math.max(S.counter, order.no);
        upsertLocalOrder(order);
        S.cart = [];
        save();
        if (navigator.vibrate) navigator.vibrate(40);
        if (order.mode === 'dine' && (S.sessionCode || order.sessionCode)) {
          go('/tab/' + (S.sessionCode || order.sessionCode), true);
        } else {
          go('/order/' + order.no, true);
        }
      } catch (err) {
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

    const modeLine = o.mode === 'pickup' ? 'Show this number at the counter' : o.mode === 'dine' ? `Table ${o.table} \u00B7 we'll bring it over` : 'Delivery \u00B7 ' + esc(o.address);
    const steps = ['sent', 'preparing', 'ready'];
    const receipt = o.items.map(l => `
      <div class="r"><span class="q">${l.qty}\u00D7</span><div style="flex:1;min-width:0"><div class="nm">${esc(l.name)}</div>${l.desc ? `<div class="ds">${esc(l.desc)}</div>` : ''}</div><span class="p">${money(l.price * l.qty)}</span></div>`).join('');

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
        <div class="cancelbox" id="t-cancel"></div>
        <div class="receipt">${receipt}<div class="foot"><span>Total</span><span>${money(o.total)}</span></div></div>
        <div class="meta"><span>${esc(o.name)}</span><span>+91 ${esc(o.phone)}</span><span>${{ pickup: 'Pick up', dine: 'Dine in', delivery: 'Delivery' }[o.mode]}</span></div>
      </div>`,
      '', { nav: 'order' }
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
          ready: live.mode === 'pickup' ? 'Your order is ready at the counter.' : live.mode === 'dine' ? `On its way to Table ${live.table}.` : 'Your order is out for delivery.',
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
          : st === 'cancelled' ? '<div class="cancelled-banner">This order was cancelled. You were not charged.</div>' : '';
        const nb = $('#t-notify', el);
        nb.style.display = (st === 'ready' || st === 'cancelled') ? 'none' : '';
        nb.className = 'notify' + (live.notify ? ' on' : '');
        nb.innerHTML = live.notify ? `${I.check}<span>We'll tell you when it's ready</span>` : `${I.bell}<span>Tell me when it's ready</span>`;
        const cb = $('#t-cancel', el);
        cb.style.display = (st === 'ready' || st === 'cancelled') ? 'none' : '';
        cb.innerHTML = st === 'sent'
          ? '<span>Free to cancel until the kitchen starts on it.</span><button class="pill-btn" data-act="cancel">Cancel order</button>'
          : '<span>The kitchen has started on your order, so it can\'t be cancelled now.</span>';
      }
      $('#t-when', el).textContent = `Sent ${clock(live.createdAt)} \u00B7 ${ago(live.createdAt)}`;
    }
    update();
    tick = refresh;

    el.parentNode.addEventListener('click', e => {
      const act = e.target.closest('[data-act]');
      if (act) {
        if (act.dataset.act === 'cancel') {
          return openSheet(`<h3>Cancel order No. ${live.no}?</h3><p>It's free to cancel right now. The kitchen hasn't started on it yet.</p>
            <div style="display:grid;gap:10px;margin-top:20px"><button class="cta live" data-yes>Yes, cancel it</button><button class="cta" style="justify-content:center;color:var(--text)" data-no>Keep my order</button></div>`, ov => {
            ov.addEventListener('click', async ev => {
              if (ev.target.closest('[data-no]')) closeOverlay();
              if (ev.target.closest('[data-yes]')) {
                try {
                  if (live.server && API) {
                    const data = await API.cancelOrder(live.id || live.no);
                    live = upsertLocalOrder(mapServerOrder(data.order, live));
                  } else if (statusOf(live) === 'sent') {
                    live.cancelledAt = Date.now();
                    live.status = 'cancelled';
                    upsertLocalOrder(live);
                  } else {
                    toast('Too late, the kitchen has started');
                    closeOverlay();
                    return;
                  }
                  toast('Order cancelled');
                } catch (err) {
                  toast(err && err.message ? err.message : 'Could not cancel');
                }
                closeOverlay(); lastStatus = null; update();
              }
            });
          });
        }
        return handleAct(act.dataset.act);
      }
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
        <div id="tab-banner"></div>
        <div class="receipt" id="tab-rounds"></div>
        <div class="meta" id="tab-meta"></div>
      </div>`,
      `<div class="dock with-nav" id="tab-dock" style="display:none">
         <button class="cta live" id="tab-bill"><span>Request bill</span><span class="r" id="tab-total"></span></button>
         <button class="cta" id="tab-more" style="justify-content:center;margin-top:8px">Order more</button>
       </div>`,
      { nav: 'account' }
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
    const otherOrders = S.orders.filter((o) => o.mode !== 'dine');
    const tabCard = S.sessionCode
      ? `<button class="ord-card tab-card" data-tab="${esc(S.sessionCode)}"><span class="no">TAB</span><span class="mid"><b>Table ${S.table || '?'} · open tab</b><span>${esc(S.sessionCode)} · request bill when done</span></span><span class="status sent">Open</span></button>`
      : '';

    const orders = otherOrders.map(orderCardHtml).join('');

    const el = mount(
      `${topbar(`<span class="brand">${esc(C.name)}</span>`, '', `<span style="margin-right:2px">${tableChipHtml()}</span>`)}
       <div class="page-pad" style="padding-bottom:110px">
         <h1 class="title" style="margin:6px 0 4px">Your <em>account</em></h1>
         <p class="note" style="margin:0 0 6px">${S.name ? 'Hi ' + esc(S.name.split(' ')[0]) + '! ' : ''}Live pickup and your open tab also show under <b>Order</b>.</p>
         ${tabCard ? `<div class="label">Table tab</div>${tabCard}` : ''}
         <div class="label">${tabCard ? 'Pickup & delivery' : 'Recent orders'}</div>
         ${orders || (!tabCard ? '<div class="empty" style="padding:24px 10px"><div class="big">\uD83E\uDDFE</div>No orders yet.</div>' : '<p class="note">No pickup/delivery tickets on this phone.</p>')}
         <button class="link-btn" data-act="clear">Clear my saved details and orders</button>
       </div>`, '', { nav: 'account' }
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
              const keep = { table: S.table, tableLocked: S.tableLocked, mode: S.tableLocked ? 'dine' : null };
              S = Object.assign({}, defaults, keep);
              save();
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
    if (a === 'cart') return go('/cart');
    if (a === 'menu') return go('/menu');
    if (a === 'account') return go('/account');
    if (a === 'tab') return go('/tab/' + (S.sessionCode || ''));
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
      refreshSoldOut().then(() => {
        if ((location.hash || '#/menu').startsWith('#/menu') || location.hash === '' || location.hash === '#/') {
          /* menu re-render happens on next navigation; soft refresh badges only */
        }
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
      default: pageMenu();
    }
  }

  window.addEventListener('hashchange', route);
  Pizza.ensureDefs();
  refreshSoldOut().finally(() => route());
})();
