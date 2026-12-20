/* ------------------------------------------------------------------
   Procedural pizza renderer (SVG).
   Each topping has a fixed, well-spread list of piece positions, so
   adding a topping reveals the next pieces and removing hides the last.
------------------------------------------------------------------- */
(function () {
  const PER_COUNT = { mozzarella: 40, zucchini: 8, mushroom: 8, olives: 10, basil: 6, peppers: 10, onion: 8, tomato: 8, paneer: 8, babycorn: 7, corn: 14, jalapeno: 9 };
  const DRAW_ORDER = ['mozzarella', 'tomato', 'zucchini', 'paneer', 'mushroom', 'onion', 'babycorn', 'peppers', 'corn', 'jalapeno', 'olives', 'basil'];
  const MAX = 3;

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Mitchell's best-candidate: every prefix of the list is evenly spread
  function layout(id, seed) {
    const r = rng(seed);
    const total = PER_COUNT[id] * MAX;
    const pts = [];
    const R = id === 'mozzarella' ? 108 : 96;
    for (let i = 0; i < total; i++) {
      let best = null, bestD = -1;
      const tries = 10;
      for (let k = 0; k < tries; k++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * R;
        const p = { x: Math.cos(a) * d, y: Math.sin(a) * d, rot: r() * 360, s: 0.85 + r() * 0.3, v: r() };
        let min = Infinity;
        for (const q of pts) {
          const dd = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
          if (dd < min) min = dd;
        }
        if (min > bestD) { bestD = min; best = p; }
      }
      pts.push(best);
    }
    return pts;
  }

  const LAYOUT = {};
  DRAW_ORDER.forEach((id, i) => { LAYOUT[id] = layout(id, 1000 + i * 77); });

  const SHAPES = {
    mozzarella: p => `<rect x="-8" y="-1.6" width="16" height="3.2" rx="1.6" fill="${p.v > 0.5 ? '#fff7e2' : '#f4e7c3'}" stroke="rgba(150,110,40,.25)" stroke-width=".5"/>`,
    zucchini: () => `<circle r="12" fill="#2f6b2a" stroke="#1f4d1c" stroke-width="1"/><circle r="10" fill="#e3ecb0"/><circle r="6.5" fill="#d2df93" opacity=".8"/><circle cx="-3" cy="-2.5" r="1.1" fill="#b9c873"/><circle cx="3" cy="-2" r="1.1" fill="#b9c873"/><circle cx="0" cy="3.4" r="1.1" fill="#b9c873"/>`,
    mushroom: () => `<path d="M-12 3 C-13 -10 13 -10 12 3 L5.5 3 L5.5 11 C5.5 12.5 -5.5 12.5 -5.5 11 L-5.5 3 Z" fill="#f1e8d7" stroke="#c9b995" stroke-width="1.2"/><path d="M-9 -1 C-6 -6 6 -6 9 -1" fill="none" stroke="#d9cbae" stroke-width="1.2"/>`,
    olives: () => `<circle r="6.4" fill="none" stroke="#3a3343" stroke-width="4.6"/><path d="M-6.4 -1.5 A6.4 6.4 0 0 1 -1.5 -6.4" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.3" stroke-linecap="round"/><circle r="9" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="1"/>`,
    basil: () => `<path d="M0 -15 C11 -10 13 7 0 15 C-13 7 -11 -10 0 -15 Z" fill="#3f9140" stroke="#2c6b2e" stroke-width="1"/><path d="M0 -12 L0 14" stroke="#7ac26d" stroke-width="1.3"/><path d="M0 -3 L6 -8 M0 3 L-6 -2 M0 -3 L-6 -8 M0 3 L6 -2" stroke="#6bb25f" stroke-width=".9" fill="none"/>`,
    peppers: () => `<path d="M-13 3 Q0 -12 13 3" fill="none" stroke="#4e9b36" stroke-width="5.4" stroke-linecap="round"/><path d="M-13 3 Q0 -12 13 3" fill="none" stroke="#86cf63" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`,
    onion: () => `<circle r="11" fill="none" stroke="#b64c8e" stroke-width="3.2" opacity=".95"/><circle r="6.2" fill="none" stroke="#e4a5cf" stroke-width="2"/><circle r="11" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1" transform="scale(.8)"/>`,
    tomato: () => `<circle r="11.5" fill="#d93a25" stroke="#f0694b" stroke-width="2"/><path d="M-5 -1 Q0 -6 5 -1 Q0 4 -5 -1Z" fill="#f48a6e" opacity=".55"/><circle cx="-4" cy="5" r="1.5" fill="#f7c9a8"/><circle cx="5" cy="4" r="1.3" fill="#f7c9a8"/>`,
    corn: () => `<path d="M-4.2 -4.6 Q0 -7 4.2 -4.6 L3.5 4.2 Q0 6.4 -3.5 4.2 Z" fill="#f9cf3f" stroke="#c98a0c" stroke-width="1"/><ellipse cx="-1.3" cy="-2" rx="1.2" ry="2" fill="#fff3b0" opacity=".85"/>`,
    babycorn: () => `<ellipse rx="13" ry="5.2" fill="#f0d474" stroke="#b8902a" stroke-width="1"/>${[-9, -5.4, -1.8, 1.8, 5.4, 9].map(x => `<circle cx="${x}" cy="-1.9" r="1.3" fill="#e2bb4a"/><circle cx="${x}" cy="1.9" r="1.3" fill="#e2bb4a"/>`).join('')}`,
    paneer: () => `<rect x="-8" y="-8" width="16" height="16" rx="3" fill="#fbf6ea" stroke="#d6c7a4" stroke-width="1"/><path d="M-6 -1 L1 -7 M-6 6 L6 -5 M0 7 L7 1" stroke="#b9742f" stroke-width="1.7" stroke-linecap="round" opacity=".6"/>`,
    jalapeno: () => `<circle r="9" fill="#4f9f2c" stroke="#2f6e17" stroke-width="1.6"/><circle r="6" fill="#cfe7a2"/><ellipse cx="0" cy="-2.6" rx="1.2" ry="1.7" fill="#fffbe6"/><ellipse cx="2.3" cy="1.4" rx="1.2" ry="1.7" fill="#fffbe6" transform="rotate(120 2.3 1.4)"/><ellipse cx="-2.3" cy="1.4" rx="1.2" ry="1.7" fill="#fffbe6" transform="rotate(240 -2.3 1.4)"/>`
  };

  function spiral() {
    let d = '';
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      const a = t * Math.PI * 9;
      const r = 6 + t * 98;
      d += (i ? 'L' : 'M') + (Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r).toFixed(1);
    }
    return d;
  }
  const SPIRAL = spiral();

  // 24 char spots round the crust, 18 across the cheese
  const charR = rng(4242);
  let CHAR = '';
  for (let i = 0; i < 34; i++) {
    const a = charR() * Math.PI * 2, d = 116 + charR() * 22;
    CHAR += `<ellipse cx="${(Math.cos(a) * d).toFixed(1)}" cy="${(Math.sin(a) * d).toFixed(1)}" rx="${(3 + charR() * 5).toFixed(1)}" ry="${(2 + charR() * 4).toFixed(1)}" fill="#4a230a" opacity="${(0.35 + charR() * 0.4).toFixed(2)}" transform="rotate(${(charR() * 180).toFixed(0)} ${(Math.cos(a) * d).toFixed(1)} ${(Math.sin(a) * d).toFixed(1)})"/>`;
  }
  let MELT = '';
  for (let i = 0; i < 26; i++) {
    const a = charR() * Math.PI * 2, d = Math.sqrt(charR()) * 104;
    MELT += `<circle cx="${(Math.cos(a) * d).toFixed(1)}" cy="${(Math.sin(a) * d).toFixed(1)}" r="${(6 + charR() * 12).toFixed(1)}" fill="#d9822a" opacity="${(0.12 + charR() * 0.18).toFixed(2)}"/>`;
  }

  const DEFS = `
    <svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <defs>
        <radialGradient id="pz-crust" cx="50%" cy="45%" r="55%">
          <stop offset="70%" stop-color="#f6dba7"/><stop offset="100%" stop-color="#d8a05a"/>
        </radialGradient>
        <radialGradient id="pz-sauce" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stop-color="#e2452a"/><stop offset="100%" stop-color="#bb2b15"/>
        </radialGradient>
        <radialGradient id="pz-bake" cx="50%" cy="50%" r="50%">
          <stop offset="72%" stop-color="#7a3a10" stop-opacity="0"/><stop offset="90%" stop-color="#8a4413" stop-opacity=".5"/><stop offset="100%" stop-color="#3b1b07" stop-opacity=".78"/>
        </radialGradient>
        <filter id="pz-wobble" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="9"/>
        </filter>
      </defs>
    </svg>`;

  function ensureDefs() {
    if (document.getElementById('pz-defs')) return;
    const d = document.createElement('div');
    d.id = 'pz-defs';
    d.innerHTML = DEFS;
    document.body.prepend(d);
  }

  function pieces(id, count, fromIndex) {
    const n = Math.min(count, MAX) * PER_COUNT[id];
    const pts = LAYOUT[id];
    let out = '';
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const drop = i >= fromIndex ? ' drop' : '';
      const delay = i >= fromIndex ? ` style="animation-delay:${((i - fromIndex) % 12) * 22}ms"` : '';
      out += `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.rot.toFixed(0)}) scale(${p.s.toFixed(2)})"><g class="pi${drop}"${delay}>${SHAPES[id](p)}</g></g>`;
    }
    return out;
  }

  /**
   * Build the SVG markup.
   * toppings: { id: count }
   * prev: previous toppings (to animate only newly added pieces) - optional
   */
  function svg(toppings, opts) {
    opts = opts || {};
    const prev = opts.prev || {};
    let body = '';
    DRAW_ORDER.forEach(id => {
      const c = toppings[id] || 0;
      if (!c) return;
      const from = (prev[id] || 0) * PER_COUNT[id];
      body += `<g class="layer layer-${id}">${pieces(id, c, from)}</g>`;
    });
    return `<svg class="pizza-svg${opts.baked ? ' baked' : ''}" viewBox="-150 -150 300 300" role="img" aria-label="Pizza">
      <g filter="url(#pz-wobble)"><circle r="140" fill="url(#pz-crust)"/></g>
      <circle r="132" fill="none" stroke="#fff3d2" stroke-opacity=".35" stroke-width="2"/>
      <circle r="115" fill="url(#pz-sauce)"/>
      <path d="${SPIRAL}" fill="none" stroke="#f0633f" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/>
      <path d="${SPIRAL}" fill="none" stroke="#9c2210" stroke-opacity=".35" stroke-width="2" stroke-linecap="round" transform="rotate(14)"/>
      ${body}
      <g class="bake-layer"><circle r="141" fill="url(#pz-bake)"/>${CHAR}${MELT}</g>
    </svg>`;
  }

  // Small icon for the topping buttons
  function icon(id) {
    let inner;
    if (id === 'mozzarella') {
      inner = [[-4, -6, 25], [3, -1, -20], [-5, 4, -10], [5, 7, 35], [0, 0, 70]]
        .map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(1.15)">${SHAPES.mozzarella({ v: x > 0 ? 0.9 : 0.1 })}</g>`).join('');
    } else if (id === 'mushroom') {
      inner = `<g transform="scale(1.1)">${SHAPES.mushroom({})}</g>`;
    } else if (id === 'olives') {
      inner = `<g transform="translate(-5 -4) scale(1.05)">${SHAPES.olives({})}</g><g transform="translate(6 6) scale(.9)">${SHAPES.olives({})}</g>`;
    } else if (id === 'peppers') {
      inner = `<g transform="translate(0 -5) scale(1.05)">${SHAPES.peppers({})}</g><g transform="translate(0 6) scale(1.05)">${SHAPES.peppers({})}</g>`;
    } else if (id === 'onion') {
      inner = `<g transform="scale(1.2)">${SHAPES.onion({})}</g>`;
    } else if (id === 'basil') {
      inner = `<g transform="rotate(-25) scale(1.05)">${SHAPES.basil({})}</g>`;
    } else if (id === 'corn') {
      inner = [[-6, -6, -15], [5, -7, 20], [0, 1, 0], [-7, 7, 10], [7, 6, -20]]
        .map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(.95)">${SHAPES.corn({})}</g>`).join('');
    } else if (id === 'babycorn') {
      inner = `<g transform="translate(-1 -5) rotate(-30) scale(1.05)">${SHAPES.babycorn({})}</g><g transform="translate(3 6) rotate(-30) scale(.9)">${SHAPES.babycorn({})}</g>`;
    } else if (id === 'paneer') {
      inner = `<g transform="translate(-5 -4) rotate(-10) scale(.85)">${SHAPES.paneer({})}</g><g transform="translate(6 6) rotate(15) scale(.75)">${SHAPES.paneer({})}</g>`;
    } else if (id === 'jalapeno') {
      inner = `<g transform="translate(-5 -4) scale(1.05)">${SHAPES.jalapeno({})}</g><g transform="translate(6 6) scale(.9)">${SHAPES.jalapeno({})}</g>`;
    } else {
      inner = `<g transform="scale(1.2)">${SHAPES[id]({})}</g>`;
    }
    return `<svg viewBox="-17 -17 34 34" aria-hidden="true">${inner}</svg>`;
  }

  window.Pizza = { svg, icon, ensureDefs, MAX };
})();
