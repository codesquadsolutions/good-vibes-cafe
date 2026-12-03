import { useMemo, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { gsap, ScrollTrigger, useGSAP, MOTION_OK, DESKTOP } from '../lib/gsap';
import { scrollTo } from '../lib/scrollTo';
import { PHONE_TEL, rupee } from '../data/site';
import '../components/button.css';
import './scroll-film.css';

// Generate a smooth Archimedean spiral path inside a 500x500 viewBox
function makeSpiralPath() {
  const cx = 250;
  const cy = 250;
  const steps = 150;
  const maxTheta = Math.PI * 5.4;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = t * maxTheta;
    const r = 4 + t * 144;
    const x = cx + Math.cos(theta - Math.PI / 2) * r;
    const y = cy + Math.sin(theta - Math.PI / 2) * r;
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

const MOZZARELLA = [
  { x: 35, y: 27, s: 17, r: -18, img: '/assets/pizza/mozzarella-1.webp' },
  { x: 64, y: 28, s: 16, r: 22, img: '/assets/pizza/mozzarella-2.webp' },
  { x: 74, y: 50, s: 18, r: 65, img: '/assets/pizza/mozzarella-1.webp' },
  { x: 61, y: 71, s: 17, r: 120, img: '/assets/pizza/mozzarella-2.webp' },
  { x: 37, y: 71, s: 16, r: -130, img: '/assets/pizza/mozzarella-1.webp' },
  { x: 26, y: 49, s: 17, r: -72, img: '/assets/pizza/mozzarella-2.webp' },
  { x: 49, y: 46, s: 15, r: 14, img: '/assets/pizza/mozzarella-1.webp' },
];

const BASIL = [
  { x: 40, y: 31, s: 15, r: -34 },
  { x: 66, y: 35, s: 14, r: 28 },
  { x: 66, y: 61, s: 15, r: 112 },
  { x: 44, y: 68, s: 14, r: -145 },
  { x: 30, y: 55, s: 15, r: -88 },
  { x: 52, y: 49, s: 13, r: 18 },
];

const CALLOUTS_LEFT = [
  {
    title: 'Hand-stretched crust',
    detail: 'Thin-rolled, airy rim',
    y: 22,
    line: 'M 260,114 L 185,114 L 135,148',
    dot: [260, 114],
  },
  {
    title: 'House tomato sauce',
    detail: 'Swirled edge to edge',
    y: 48,
    line: 'M 248,250 L 145,250',
    dot: [248, 250],
  },
  {
    title: 'Slow-rested dough',
    detail: 'Made fresh every day',
    y: 76,
    line: 'M 285,378 L 195,396 L 135,396',
    dot: [285, 378],
  },
];

const CALLOUTS_RIGHT = [
  {
    title: 'Fresh mozzarella',
    detail: 'Melted in soft pools',
    y: 22,
    line: 'M 738,118 L 812,118 L 865,148',
    dot: [738, 118],
  },
  {
    title: 'Sweet basil leaves',
    detail: 'Laid on fresh',
    y: 50,
    line: 'M 752,256 L 865,256',
    dot: [752, 256],
  },
  {
    title: 'Olive oil finish',
    detail: 'Light & aromatic',
    y: 76,
    line: 'M 716,374 L 806,396 L 865,396',
    dot: [716, 374],
  },
];

export default function ScrollFilm() {
  const root = useRef(null);
  const spiralPath = useMemo(makeSpiralPath, []);

  useGSAP(
    () => {
      if (!window.matchMedia(MOTION_OK).matches) return undefined;

      const stage = root.current.querySelector('.film-stage');
      const ribbon = root.current.querySelector('.film-ribbon');
      const storyBand = root.current.querySelector('.band-story');
      const assemblyBand = root.current.querySelector('.story-assembly-band');
      const ovenBand = root.current.querySelector('.band-oven');
      const finaleBand = root.current.querySelector('.band-finale');
      const doughActor = root.current.querySelector('.dough-actor');
      const doughImg = root.current.querySelector('.dough-ball-img');
      const doughShadow = root.current.querySelector('.dough-floor-shadow');
      const pizzaActor = root.current.querySelector('.pizza-actor');
      const spiralEl = root.current.querySelector('.sauce-spiral-stroke');
      const spiralSoftEl = root.current.querySelector('.sauce-spiral-soft');
      const loopArrow = root.current.querySelector('.story-loop-path');
      const calloutPaths = gsap.utils.toArray('.callout-line');

      // Initial entrance animations on load
      gsap.from('.hero-copy .line-mask > span', {
        yPercent: 115,
        duration: 1.05,
        stagger: 0.08,
        ease: 'power4.out',
      });
      gsap.from('.hero-fade', { y: 16, autoAlpha: 0, duration: 0.8, stagger: 0.08, delay: 0.25 });

      const prepStroke = (el) => {
        if (!el) return 0;
        const len = el.getTotalLength();
        gsap.set(el, { strokeDasharray: len, strokeDashoffset: len });
        return len;
      };

      const mm = gsap.matchMedia();

      const build = (isDesktop) => {
        const scrollVh = isDesktop ? 5.8 : 4.6;
        const vh = () => stage.clientHeight;
        const vw = () => stage.clientWidth;
        const yInRibbon = (el) => {
          let y = 0;
          let node = el;
          while (node && node !== ribbon) {
            y += node.offsetTop;
            node = node.offsetParent;
          }
          return y;
        };

        // Hero dough resting position (right column on desktop, upper center on mobile)
        const heroX = () => (isDesktop ? vw() * 0.69 : vw() * 0.5);
        const heroY = () => (isDesktop ? vh() * 0.58 : vh() * 0.34);
        const heroFloatOffset = isDesktop ? -92 : -52;

        // Terracotta center position for pizza assembly
        const centerX = () => vw() * 0.5;
        const storyDropY = () => (isDesktop ? vh() * 0.72 : vh() * 0.66);
        const assemblyY = () => (isDesktop ? vh() * 0.55 : vh() * 0.54);

        // Prepare SVG stroke draws
        prepStroke(spiralEl);
        prepStroke(spiralSoftEl);
        prepStroke(loopArrow);
        calloutPaths.forEach(prepStroke);

        // Set deterministic start states for every animated actor
        gsap.set(ribbon, { y: 0 });
        gsap.set(doughActor, {
          xPercent: -50,
          yPercent: -50,
          x: heroX,
          y: () => heroY() + heroFloatOffset,
          scale: 1,
          autoAlpha: 1,
        });
        gsap.set(doughImg, { scaleX: 1, scaleY: 1, rotation: 0 });
        gsap.set(doughShadow, {
          xPercent: -50,
          x: heroX,
          y: () => heroY() + (isDesktop ? 132 : 84),
          scaleX: 1.25,
          opacity: 0.24,
        });
        gsap.set(pizzaActor, {
          xPercent: -50,
          yPercent: -50,
          x: centerX,
          y: storyDropY,
          scale: 0.78,
          rotationX: 56,
          autoAlpha: 0,
        });
        gsap.set('.mozz-piece', {
          xPercent: -50,
          yPercent: -50,
          rotation: (_, el) => Number(el.dataset.rot || 0),
          autoAlpha: 0,
          scale: 1.45,
          y: -26,
        });
        gsap.set('.basil-piece', {
          xPercent: -50,
          yPercent: -50,
          rotation: (_, el) => Number(el.dataset.rot || 0),
          autoAlpha: 0,
          scale: 1.35,
          y: -22,
        });
        gsap.set(pizzaActor, { clipPath: 'inset(0% 0% 0% 0%)' });
        gsap.set('.callout-label, .callout-dot', { autoAlpha: 0 });
        gsap.set('.story-loop-label', { autoAlpha: 0 });
        gsap.set('.hero-dot', { opacity: 0.3, scale: 1 });
        gsap.set('.hero-dot-1', { opacity: 1, scale: 1.2 });
        gsap.set('.oven-glow-overlay', { opacity: 0.25 });
        gsap.set('.finale-pizza', { y: -36, scale: 0.84, autoAlpha: 0 });
        gsap.set('.finale-card', { y: 64, autoAlpha: 0 });

        const tl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            id: 'film',
            trigger: root.current,
            start: 'top top',
            end: () => `+=${Math.round(window.innerHeight * scrollVh)}`,
            pin: true,
            scrub: 0.75,
            invalidateOnRefresh: true,
            anticipatePin: 1,
          },
        });

        // ============================================================
        // BEAT 1 (0.0 -> 1.3): HERO — DOUGH DROPS & SQUISHES TO TABLE
        // ============================================================
        tl.to(
          doughActor,
          { y: heroY, duration: 1.05, ease: 'power2.in' },
          0,
        );
        tl.to(
          doughImg,
          { scaleX: 1.13, scaleY: 0.82, duration: 0.35, ease: 'power2.out' },
          0.95,
        );
        tl.to(
          doughShadow,
          { scaleX: 0.86, opacity: 0.68, duration: 1.05, ease: 'power2.in' },
          0,
        );
        tl.to('.hero-dot-1', { opacity: 0.3, scale: 1, duration: 0.2 }, 0.55);
        tl.to('.hero-dot-2', { opacity: 1, scale: 1.25, duration: 0.2 }, 0.55);

        // ============================================================
        // BEAT 2 (1.3 -> 3.0): SCROLL INTO TERRACOTTA + DOUGH DIVES & FLATTENS
        // ============================================================
        // Hero band scrolls UP naturally; Terracotta band rises underneath!
        tl.to(
          ribbon,
          { y: () => -yInRibbon(storyBand), duration: 1.35, ease: 'power1.inOut' },
          1.3,
        );
        tl.to(doughShadow, { autoAlpha: 0, duration: 0.35 }, 1.32);

        // Dough ball rebounds slightly, crosses the ivory/terracotta seam, and dives to bottom-center
        tl.to(
          doughImg,
          { scaleX: 1, scaleY: 1, rotation: -6, duration: 0.45, ease: 'power1.out' },
          1.35,
        );
        tl.to(
          doughActor,
          {
            x: centerX,
            y: storyDropY,
            scale: isDesktop ? 1.08 : 0.96,
            duration: 1.15,
            ease: 'power2.inOut',
          },
          1.45,
        );

        // Curved loop SVG annotation draws next to "Made of good things."
        tl.to(loopArrow, { strokeDashoffset: 0, duration: 0.75, ease: 'power2.out' }, 1.9);
        tl.to('.story-loop-label', { autoAlpha: 1, duration: 0.35 }, 2.15);

        // Dough squashes flat sideways (Frame 10) and morphs into the circular stretched dough base!
        tl.to(
          doughImg,
          { scaleX: 1.34, scaleY: 0.34, rotation: 0, duration: 0.45, ease: 'power2.inOut' },
          2.45,
        );
        tl.to(doughActor, { autoAlpha: 0, duration: 0.28 }, 2.82);

        tl.to(
          pizzaActor,
          {
            autoAlpha: 1,
            y: assemblyY,
            scale: 1,
            rotationX: 0,
            duration: 0.75,
            ease: 'power2.out',
          },
          2.75,
        );

        // ============================================================
        // BEAT 3 (3.0 -> 6.2): PIZZA ASSEMBLY ON TERRACOTTA
        // Heading scrolls up -> Sauce spirals -> Mozzarella -> Basil -> Callouts
        // ============================================================
        // Slide "Made of good things." smoothly off top while keeping subtitle + callout canvas centered
        tl.to(
          ribbon,
          { y: () => -yInRibbon(assemblyBand), duration: 1.0, ease: 'power1.inOut' },
          2.9,
        );

        // 3A. Glossy red tomato sauce spirals outward from center!
        tl.to(
          [spiralEl, spiralSoftEl],
          { strokeDashoffset: 0, duration: 1.2, ease: 'power1.inOut' },
          3.35,
        );

        // 3B. Fresh mozzarella slices drop in around the spiral
        tl.to(
          '.mozz-piece',
          {
            autoAlpha: 1,
            scale: 1,
            y: 0,
            stagger: 0.08,
            duration: 0.38,
            ease: 'back.out(1.4)',
          },
          4.35,
        );

        // 3C. Fresh green basil leaves float down & settle
        tl.to(
          '.basil-piece',
          {
            autoAlpha: 1,
            scale: 1,
            y: 0,
            stagger: 0.07,
            duration: 0.36,
            ease: 'power2.out',
          },
          4.95,
        );

        // 3D. 6 Architectural elbow callout lines draw out + labels fade in (all 6 visible together!)
        tl.to(
          calloutPaths,
          { strokeDashoffset: 0, stagger: 0.04, duration: 0.38, ease: 'power2.out' },
          5.1,
        );
        tl.to(
          '.callout-dot',
          { autoAlpha: 1, stagger: 0.035, duration: 0.18 },
          5.1,
        );
        tl.to(
          '.callout-label',
          { autoAlpha: 1, y: 0, stagger: 0.04, duration: 0.3, ease: 'power2.out' },
          5.25,
        );

        // ============================================================
        // BEAT 4 (6.2 -> 8.1): PIZZA DROPS INTO THE OVEN + CHARCOAL RISES
        // ============================================================
        tl.to('.callout-label, .callout-dot', { autoAlpha: 0, duration: 0.25 }, 6.2);
        tl.to(calloutPaths, { autoAlpha: 0, duration: 0.25 }, 6.2);

        // Ribbon scrolls up to frame the terracotta edge + recessed oven mouth + dark charcoal below
        tl.to(
          ribbon,
          { y: () => -(yInRibbon(ovenBand) - Math.round(vh() * 0.34)), duration: 1.35, ease: 'power1.inOut' },
          6.3,
        );

        // Simultaneously the assembled raw pizza slides right into the oven's upper steel lip & clips cleanly inside
        tl.to(
          pizzaActor,
          {
            y: () => vh() * 0.26,
            scale: 0.76,
            clipPath: 'inset(0% 0% 62% 0%)',
            duration: 1.05,
            ease: 'power2.inOut',
          },
          6.35,
        );
        tl.to(pizzaActor, { autoAlpha: 0, duration: 0.25 }, 7.25);
        tl.to('.oven-glow-overlay', { opacity: 0.92, duration: 0.65, ease: 'power2.out' }, 6.9);

        // ============================================================
        // BEAT 5 (8.1 -> 10.0): FINALE — BAKED MARGHERITA + ORDER CARD OVER IVORY STRIP
        // ============================================================
        tl.to(
          ribbon,
          { y: () => -yInRibbon(finaleBand), duration: 1.15, ease: 'power2.inOut' },
          8.0,
        );
        tl.to(
          '.finale-pizza',
          { y: 0, scale: 1, autoAlpha: 1, duration: 0.85, ease: 'power3.out' },
          8.55,
        );
        tl.to(
          '.finale-card',
          { y: 0, autoAlpha: 1, duration: 0.75, ease: 'power3.out' },
          8.75,
        );
        // Short resting hold at the end of the film before unpinning into the rest of the site
        tl.to({}, { duration: 0.55 }, 9.45);
      };

      mm.add(DESKTOP, () => build(true));
      mm.add('(max-width: 899px)', () => build(false));

      return () => mm.revert();
    },
    { scope: root },
  );

  const jumpToCraft = () => {
    const film = ScrollTrigger.getById('film');
    if (!film) return;
    scrollTo(film.start + (film.end - film.start) * 0.52);
  };

  return (
    <section id="hero" className="film" ref={root}>
      <div className="film-stage">
        {/* Continuous scrolling page ribbon (Hero -> Terracotta -> Oven + Dark -> Finale) */}
        <div className="film-ribbon">
          {/* BAND 1: WARM IVORY HERO */}
          <div className="band band-hero">
            <div className="hero-inner">
              <div className="hero-copy">
                <p className="eyebrow hero-eyebrow hero-fade">Mysuru · Bogadi Main Road</p>
                <h1 className="serif hero-title">
                  <span className="line-mask">
                    <span>Good food</span>
                  </span>
                  <span className="line-mask">
                    <span>starts here.</span>
                  </span>
                </h1>
                <p className="hero-sub hero-fade">
                  Slow-fermented dough. Nothing rushed.
                </p>
                <button type="button" className="hero-link hero-fade" onClick={jumpToCraft}>
                  <span>Discover the craft</span>
                  <ArrowRight />
                </button>
              </div>
              <div className="hero-dough-space" aria-hidden="true" />
            </div>

            <div className="hero-dots" aria-hidden="true">
              <span className="hero-dot hero-dot-1" />
              <span className="hero-dot hero-dot-2" />
              <span className="hero-dot hero-dot-3" />
            </div>
          </div>

          {/* BAND 2: BURNT TERRACOTTA "MADE OF GOOD THINGS." */}
          <div className="band band-story">
            <div className="story-header">
              <div className="story-heading-col">
                <p className="eyebrow story-eyebrow">Our Craft</p>
                <h2 className="serif story-h2">
                  Made of
                  <br />
                  good things.
                </h2>
                <p className="story-sub">
                  Hand-stretched dough. Crushed tomatoes. Fresh mozzarella &amp; basil.
                </p>
              </div>

              <div className="story-loop-wrap" aria-hidden="true">
                <span className="story-loop-label">Stretched fresh daily</span>
                <svg className="story-loop-svg" viewBox="0 0 260 140" fill="none">
                  <path
                    className="story-loop-path"
                    d="M 248,18 L 154,18 L 96,74 C 78,92 104,108 112,92 C 118,80 96,68 74,80 C 52,92 34,110 14,122"
                    stroke="rgba(245, 240, 229, 0.72)"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                  />
                  <circle cx="14" cy="122" r="2.8" fill="rgba(245, 240, 229, 0.85)" />
                </svg>
              </div>
            </div>

            <div className="story-assembly-band">
              <p className="story-top-caption">
                Crushed tomatoes. Fresh mozzarella. Sweet basil.
              </p>

              {/* Desktop SVG elbow callout diagram */}
              <div className="callouts-stage">
                <svg className="callouts-svg" viewBox="0 0 1000 500" fill="none" aria-hidden="true">
                  {[...CALLOUTS_LEFT, ...CALLOUTS_RIGHT].map((c) => (
                    <g key={c.title}>
                      <path
                        className="callout-line"
                        d={c.line}
                        stroke="rgba(245, 240, 229, 0.62)"
                        strokeWidth="1.15"
                      />
                      <circle
                        className="callout-dot"
                        cx={c.dot[0]}
                        cy={c.dot[1]}
                        r="3"
                        fill="#F5F0E5"
                      />
                    </g>
                  ))}
                </svg>

                <ul className="callouts-col callouts-col-left">
                  {CALLOUTS_LEFT.map((c) => (
                    <li key={c.title} className="callout-label" style={{ top: `${c.y}%` }}>
                      <strong>{c.title}</strong>
                      <span>{c.detail}</span>
                    </li>
                  ))}
                </ul>

                <ul className="callouts-col callouts-col-right">
                  {CALLOUTS_RIGHT.map((c) => (
                    <li key={c.title} className="callout-label" style={{ top: `${c.y}%` }}>
                      <strong>{c.title}</strong>
                      <span>{c.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* BAND 3: RECESSED PIZZA OVEN SEAM + CHARCOAL "YOUR NEXT GOOD VIBE." */}
          <div className="band band-oven">
            <div className="oven-hearth">
              <div className="oven-bezel">
                <div className="oven-window">
                  <img
                    src="/assets/pizza/oven-slot.webp"
                    alt="Wood-fired stone oven baking a Margherita pizza"
                  />
                  <div className="oven-glow-overlay" aria-hidden="true" />
                </div>
              </div>
            </div>

            <div className="oven-copy">
              <h2 className="serif">Your next good vibe.</h2>
              <p>Stone-baked. Ready when you are.</p>
              <a className="btn btn-light" href="#menu">
                Order Your Margherita
              </a>
            </div>
          </div>

          {/* BAND 4: FINALE — DARK CHARCOAL + IVORY BOTTOM STRIP + FLOATING ORDER CARD */}
          <div className="band band-finale">
            <svg className="finale-flourish" viewBox="0 0 1200 320" fill="none" aria-hidden="true">
              <path
                d="M120,240 C220,60 390,60 440,180 C480,275 370,285 360,210 C350,145 480,100 590,175 M630,175 C730,90 880,100 915,195 C945,275 820,280 825,205 C830,130 980,90 1090,220"
                stroke="rgba(245,240,229,0.04)"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>

            <div className="finale-top">
              <h2 className="serif">Your next good vibe.</h2>
              <p>Stone-baked. Ready when you are.</p>
            </div>

            <div className="finale-showcase">
              <img
                className="finale-pizza"
                src="/assets/pizza/margherita-angle-cutout-800.webp"
                srcSet="/assets/pizza/margherita-angle-cutout-800.webp 800w, /assets/pizza/margherita-angle-cutout.webp 1400w"
                sizes="(max-width: 760px) 84vw, 520px"
                alt="Hot blistered thin-crust Margherita pizza"
              />

              <article className="finale-card">
                <p className="finale-card-title">Order Your Margherita</p>
                <p className="finale-card-meta">
                  Thin crust · House tomato, cheese &amp; basil · {rupee(129)}
                </p>
                <a className="btn finale-card-btn" href={`tel:${PHONE_TEL}`}>
                  Order Your Margherita
                </a>
              </article>
            </div>

            <div className="finale-ivory-strip" aria-hidden="true" />
          </div>
        </div>

        {/* FLOATING ACTORS THAT TRAVEL SEAMLESSLY ACROSS THE SECTION SEAMS */}
        <span className="dough-floor-shadow" aria-hidden="true" />

        <div className="dough-actor" aria-hidden="true">
          <img
            className="dough-ball-img"
            src="/assets/hero/dough-cutout-700.webp"
            srcSet="/assets/hero/dough-cutout-700.webp 700w, /assets/hero/dough-cutout.webp 1200w"
            sizes="(max-width: 760px) 62vw, 390px"
            alt=""
          />
        </div>

        {/* LAYERED REAL-PHOTO PIZZA ASSEMBLY ACTOR */}
        <div className="pizza-actor" aria-hidden="true">
          <img
            className="pizza-base-img"
            src="/assets/pizza/raw-dough-base.webp"
            alt=""
          />

          {/* Animated SVG spiral mask revealing REAL glossy tomato sauce photography */}
          <svg className="pizza-sauce-svg" viewBox="0 0 500 500">
            <defs>
              <filter id="sauce-soft-blur" filterUnits="userSpaceOnUse" x="0" y="0" width="500" height="500">
                <feGaussianBlur stdDeviation="5" />
              </filter>
              <mask id="sauce-spiral-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="500" height="500">
                <path
                  className="sauce-spiral-soft"
                  d={spiralPath}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity="0.65"
                  strokeWidth="74"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#sauce-soft-blur)"
                />
                <path
                  className="sauce-spiral-stroke"
                  d={spiralPath}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="56"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </mask>
            </defs>
            <image
              href="/assets/pizza/sauce-texture.webp"
              x="0"
              y="0"
              width="500"
              height="500"
              preserveAspectRatio="xMidYMid slice"
              mask="url(#sauce-spiral-mask)"
            />
          </svg>

          {/* 7 Real Mozzarella Pieces */}
          {MOZZARELLA.map((m, i) => (
            <img
              key={i}
              className="mozz-piece"
              src={m.img}
              data-rot={m.r}
              alt=""
              style={{
                left: `${m.x}%`,
                top: `${m.y}%`,
                width: `${m.s}%`,
              }}
            />
          ))}

          {/* 6 Real Fresh Basil Leaves */}
          {BASIL.map((b, i) => (
            <img
              key={i}
              className="basil-piece"
              src="/assets/pizza/basil-leaf.webp"
              data-rot={b.r}
              alt=""
              style={{
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: `${b.s}%`,
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
