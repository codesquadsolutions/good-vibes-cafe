/* ------------------------------------------------------------------
   Good Vibes Cafe - live menu
   Loads the admin menu from /api/menu and fills window.MENU / CATEGORIES /
   PAIRS_BY_CAT / ADDONS_BY_CAT in place (app.js holds references to them).
   Falls back to window.MENU_FALLBACK (menu-data.js) when the API is unreachable.
   Load after api.js and before app.js; app.js waits on window.GVC_MENU_READY.
------------------------------------------------------------------- */
(function () {
  'use strict';

  const EMOJI_BY_CAT = {
    burgers: '\uD83C\uDF54',
    sandwich: '\uD83E\uDD6A',
    momos: '\uD83E\uDD5F',
    'my-start-off': '\uD83C\uDF5F',
    'thin-crust-pizzas': '\uD83C\uDF55',
    pasta: '\uD83C\uDF5D',
    coffee: '\u2615',
    tea: '\uD83C\uDF75',
    'ice-cream-shakes': '\uD83C\uDF66',
    'iced-tea-coffee': '\uD83E\uDDCA',
    'thick-shakes-smoothies': '\uD83E\uDD64',
    lemonades: '\uD83C\uDF4B',
    'sweet-endings': '\uD83C\uDF70',
  };

  // First match wins; checked before the category emoji.
  const EMOJI_BY_WORD = [
    [/nacho/i, '\uD83C\uDF2E'],
    [/bread|toast|bruschetta/i, '\uD83E\uDD56'],
    [/cheese$|extra cheese/i, '\uD83E\uDDC0'],
    [/brownie|choco|mousse/i, '\uD83C\uDF6B'],
    [/cookie/i, '\uD83C\uDF6A'],
    [/hot chocolate/i, '\uD83C\uDF6B'],
    [/mojito|mint/i, '\uD83C\uDF3F'],
    [/smoothie/i, '\uD83E\uDD64'],
    [/strawberry/i, '\uD83C\uDF53'],
  ];

  // Category slug → categories to suggest alongside it (order matters).
  const PAIRS = {
    'thin-crust-pizzas': ['lemonades', 'iced-tea-coffee', 'sweet-endings'],
    pasta: ['lemonades', 'iced-tea-coffee', 'sweet-endings'],
    burgers: ['my-start-off', 'lemonades', 'thick-shakes-smoothies'],
    sandwich: ['iced-tea-coffee', 'lemonades', 'coffee'],
    momos: ['lemonades', 'tea'],
    'my-start-off': ['lemonades', 'thick-shakes-smoothies', 'iced-tea-coffee'],
    coffee: ['sweet-endings', 'my-start-off'],
    tea: ['sweet-endings', 'my-start-off'],
    'ice-cream-shakes': ['my-start-off', 'sweet-endings'],
    'iced-tea-coffee': ['sweet-endings', 'my-start-off'],
    'thick-shakes-smoothies': ['my-start-off', 'sweet-endings'],
    lemonades: ['my-start-off', 'burgers'],
    'sweet-endings': ['coffee', 'iced-tea-coffee'],
  };

  function emojiFor(name, catSlug) {
    for (const [re, em] of EMOJI_BY_WORD) if (re.test(name)) return em;
    return EMOJI_BY_CAT[catSlug] || '\uD83C\uDF7D\uFE0F';
  }

  function replaceArray(target, next) {
    target.length = 0;
    next.forEach((x) => target.push(x));
  }

  function replaceObject(target, next) {
    Object.keys(target).forEach((k) => delete target[k]);
    Object.assign(target, next);
  }

  /** categories: /api/menu shape — [{ slug, name, items: [{ id, name, price, note, available, catalogKey }] }] */
  function apply(categories) {
    const cats = [];
    const items = [];
    (categories || []).forEach((c) => {
      const slug = c.slug || c.id;
      const rows = (c.items || []).filter(
        // Unpriced "on display" items can't be ordered; unavailable items without a
        // catalogKey can't be flagged 86'd by /api/sold-out, so hide them instead.
        (i) => i.price > 0 && (i.available !== false || i.catalogKey),
      );
      if (!slug || !rows.length) return;
      cats.push({ id: slug, name: c.name, dbCat: slug, group: c.groupName || null });
      rows.forEach((i) => {
        items.push({
          id: i.catalogKey || i.id,
          cat: slug,
          cafePick: i.cafePick,
          imageUrl: i.imageUrl || '',
          name: i.name,
          emoji: emojiFor(i.name, slug),
          desc: i.note || '',
          price: i.price,
          gstRate: i.gstRate != null ? i.gstRate : 5,
          gstIncl: i.priceIncludesGst === true,
          options: Array.isArray(i.options) ? i.options : [],
          veg: true,
          pairsWith: [],
        });
      });
    });
    if (!items.length) return false;

    const slugs = new Set(cats.map((c) => c.id));
    const pairs = {};
    cats.forEach((c) => {
      pairs[c.id] = (PAIRS[c.id] || []).filter((s) => slugs.has(s));
    });

    replaceArray(window.CATEGORIES, cats);
    replaceArray(window.MENU, items);
    replaceObject(window.PAIRS_BY_CAT, pairs);
    replaceObject(window.ADDONS_BY_CAT, {});
    return true;
  }

  // Carts saved by the old placeholder menu reference dishes and prices that no
  // longer exist; empty them once (orders, tabs and name/phone are kept).
  const MENU_VERSION_KEY = 'gvc.menuVersion';
  const MENU_VERSION = 'live-1';
  try {
    if (localStorage.getItem(MENU_VERSION_KEY) !== MENU_VERSION) {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !/^gvc\.v1(\.t\d+)?$/.test(key)) continue;
        const state = JSON.parse(localStorage.getItem(key) || '{}');
        if (Array.isArray(state.cart) && state.cart.length) {
          state.cart = [];
          localStorage.setItem(key, JSON.stringify(state));
        }
      }
      localStorage.setItem(MENU_VERSION_KEY, MENU_VERSION);
    }
  } catch (e) { /* storage unavailable */ }

  apply(window.MENU_FALLBACK);

  const API = window.GVC_API;
  window.GVC_MENU_READY = API && API.menu
    ? API.menu().then((res) => apply(res && res.categories)).catch(() => false)
    : Promise.resolve(false);
})();
