import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import PizzaScene from './PizzaScene';
import { story } from './store';
import { MENU } from './menu-data';

gsap.registerPlugin(ScrollTrigger);

// Scroll progress where each story phase starts (must be ascending).
const PHASE_STARTS = [0, 0.12, 0.26, 0.36, 0.44, 0.62, 0.74, 0.86];

const PHASES: { eyebrow: string; title: string; body: string }[] = [
  {
    eyebrow: 'Good Vibes Cafe, Mysuru',
    title: 'Good Vibes. Fresh from the oven.',
    body: 'Hand-tossed, 100% vegetarian pizza, pasta, coffee and patisserie on Bogadi Main Road.',
  },
  {
    eyebrow: 'Step 1',
    title: 'Dough, stretched by hand.',
    body: 'We start with a fresh dough ball, flattened into a thin crust for every order.',
  },
  {
    eyebrow: 'Step 2',
    title: 'Tomato sauce, spread edge to edge.',
    body: 'A fresh tomato base, spread by hand.',
  },
  {
    eyebrow: 'Step 3',
    title: 'Mozzarella and fresh basil.',
    body: 'A rich cheese blend goes on top, finished with fresh basil leaves.',
  },
  {
    eyebrow: 'Step 4',
    title: 'Ready for the oven.',
    body: 'Layered by hand, then straight into our stone oven.',
  },
  {
    eyebrow: 'Step 5',
    title: 'Baked golden.',
    body: 'Straight from the oven, hot and ready to share.',
  },
  {
    eyebrow: 'Into the oven',
    title: 'Stone-baked and bubbling.',
    body: 'Hot, blistered crust straight from the stone.',
  },
  {
    eyebrow: 'Your next great pizza',
    title: 'Ready when you are.',
    body: 'Stone-baked, 100% vegetarian, and made to order.',
  },
];

const GALLERY = [
  { src: '/img/space-1.png', caption: 'Yellow hall, wooden tables' },
  { src: '/img/space-2.png', caption: 'Counter and sweet display' },
  { src: '/img/space-3.png', caption: 'Wooden terrace' },
  { src: '/img/space-4.png', caption: 'Covered garden terrace' },
  { src: '/img/space-5.png', caption: 'Brick corner and tyre planter' },
  { src: '/img/space-6.png', caption: 'Fairy-light ceiling' },
  { src: '/img/space-7.png', caption: 'Garden courtyard' },
  { src: '/img/space-8.png', caption: 'Celebration table' },
  { src: '/img/space-9.png', caption: 'Lamp-lit brick terrace' },
  { src: '/img/space-10.png', caption: 'Evening terrace and dessert counter' },
];

export default function App() {
  const [phase, setPhase] = useState(0);
  const [tab, setTab] = useState(MENU[0].id);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const storyRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let lenis: Lenis | undefined;
    if (!reduceMotion) {
      lenis = new Lenis({ duration: 1.1 });
      lenis.on('scroll', ScrollTrigger.update);
    }
    const tick = (time: number) => lenis?.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const setMobile = () => {
      story.mobile = window.innerWidth < 800;
    };
    setMobile();
    window.addEventListener('resize', setMobile);

    const trigger = ScrollTrigger.create({
      trigger: storyRef.current!,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.6,
      onUpdate: (self) => {
        story.p = self.progress;
        let idx = 0;
        PHASE_STARTS.forEach((s, i) => {
          if (self.progress >= s) idx = i;
        });
        setPhase(idx);
      },
    });

    return () => {
      trigger.kill();
      gsap.ticker.remove(tick);
      lenis?.destroy();
      window.removeEventListener('resize', setMobile);
    };
  }, []);

  const activeCat = MENU.find((c) => c.id === tab) ?? MENU[0];
  const dark = phase >= 6;

  return (
    <>
      <nav className="nav">
        <a href="#top" className="brand">
          Good <span>Vibes</span>
        </a>
        <div className="nav-links">
          <a href="#menu">Menu</a>
          <a href="#space">The Space</a>
          <a href="#celebrate">Celebrate</a>
          <a href="#visit">Visit</a>
        </div>
        <a href="#visit" className="btn btn-small">
          Order Now
        </a>
      </nav>

      {/* ---------- Scroll story: one sticky stage, the pizza lives here ---------- */}
      <section className="story" ref={storyRef} id="top">
        <div className={`stage ${dark ? 'is-dark' : ''}`}>
          <div className="stage-bg cream" />
          <div className="stage-bg charcoal" />

          <div className="canvas-wrap">
            <PizzaScene />
          </div>

          <div className="copy-wrap">
            {PHASES.map((ph, i) => (
              <div key={i} className={`copy ${phase === i ? 'on' : ''}`}>
                <p className="eyebrow">{ph.eyebrow}</p>
                {i === 0 ? <h1>{ph.title}</h1> : <h2>{ph.title}</h2>}
                <p className="lead">{ph.body}</p>
                {i === 0 && (
                  <div className="cta-row">
                    <a href="#menu" className="btn">
                      View Menu
                    </a>
                    <a href="#visit" className="btn btn-ghost">
                      Order Online
                    </a>
                  </div>
                )}
                {i === 5 && <span className="price-tag">100% vegetarian · Made to order</span>}
                {i === 7 && (
                  <div className="cta-row">
                    <a href="#menu" className="btn">
                      See the menu
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className={`callouts ${phase === 5 ? 'on' : ''}`} aria-hidden={phase !== 5}>
            <div className="callout c1">
              <span>Hand-stretched crust</span>
            </div>
            <div className="callout c2">
              <span>Four melted cheeses</span>
            </div>
            <div className="callout c3">
              <span>Golden browned spots</span>
            </div>
            <div className="callout c4">
              <span>100% vegetarian</span>
            </div>
          </div>

          <div className="dots">
            {PHASES.map((_, i) => (
              <span key={i} className={phase === i ? 'on' : ''} />
            ))}
          </div>
          <div className="scroll-hint">Scroll to build your pizza</div>
        </div>
      </section>

      {/* ---------- Menu ---------- */}
      <section id="menu" className="section menu-section">
        <div className="wrap">
          <p className="eyebrow">Chalkboard menu</p>
          <h2 className="section-title">Our menu</h2>

          <div className="tabs" role="tablist">
            {MENU.map((c) => (
              <button
                key={c.id}
                role="tab"
                aria-selected={tab === c.id}
                className={`tab ${tab === c.id ? 'on' : ''}`}
                onClick={() => setTab(c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>

          {activeCat.intro && <p className="cat-intro">{activeCat.intro}</p>}

          <div className="menu-grid">
            {activeCat.items.map((it) => (
              <div className="menu-item" key={it.name}>
                <div>
                  <h4>{it.name}</h4>
                  {it.note && <p>{it.note}</p>}
                </div>
                <span className="price">₹{it.price}</span>
              </div>
            ))}
          </div>

          {activeCat.addOns && (
            <p className="addons">
              Add-ons:{' '}
              {activeCat.addOns.map((a) => `${a.name} ₹${a.price}`).join('  ·  ')}
            </p>
          )}

          <p className="fine">
            Prices exclude GST. Food is made to order and takes at least 20 minutes. Jain food
            available.
          </p>
        </div>
      </section>

      {/* ---------- The Space (gallery) ---------- */}
      <section id="space" className="section space-section">
        <div className="wrap">
          <p className="eyebrow">Inside Good Vibes</p>
          <h2 className="section-title">The Space</h2>
          <p className="lead">Yellow walls, brick terraces, fairy lights and a garden courtyard.</p>

          <div className="gallery">
            {GALLERY.map((g, i) => (
              <figure key={g.src} onClick={() => setLightbox(i)} tabIndex={0}>
                <img src={g.src} alt={g.caption} loading="lazy" />
                <figcaption>{g.caption}</figcaption>
              </figure>
            ))}
          </div>
        </div>

        {lightbox !== null && (
          <div className="lightbox" onClick={() => setLightbox(null)} role="dialog">
            <img src={GALLERY[lightbox].src} alt={GALLERY[lightbox].caption} />
            <p>{GALLERY[lightbox].caption}</p>
          </div>
        )}
      </section>

      {/* ---------- Celebrations ---------- */}
      <section id="celebrate" className="section celebrate-section">
        <div className="wrap split">
          <div>
            <p className="eyebrow">Private celebration space</p>
            <h2 className="section-title">Celebrate with us</h2>
            <p className="lead">
              Book our private space for the moments that matter.
            </p>
            <ul className="pill-list">
              <li>Birthday</li>
              <li>Anniversary</li>
              <li>Kitty party</li>
              <li>Get-together</li>
              <li>Meetings</li>
              <li>Events</li>
              <li>Pre-wedding shoot</li>
              <li>Short film shoot</li>
            </ul>
            <a href="tel:+918212978124" className="btn">
              Call to book
            </a>
          </div>
          <div className="celebrate-photo">
            <img src="/img/space-8.png" alt="Celebration table at Good Vibes" loading="lazy" />
          </div>
        </div>
      </section>

      {/* ---------- Visit and order ---------- */}
      <section id="visit" className="section visit-section">
        <div className="wrap split">
          <div>
            <p className="eyebrow">Visit and order</p>
            <h2 className="section-title">Come hungry</h2>
            <p className="lead">
              First floor, 972, Bogadi Main Rd, opposite Nirmithi Kendra Road, Bogadi 2nd Stage North,
              Bhogadi, Mysuru, Karnataka 570006.
            </p>

            <table className="hours">
              <tbody>
                <tr>
                  <th>Open daily</th>
                  <td>12:00 PM to 10:00 PM</td>
                </tr>
                <tr>
                  <th>Phone</th>
                  <td>
                    <a href="tel:+918212978124">0821-2978124</a>
                  </td>
                </tr>
                <tr>
                  <th>Email</th>
                  <td>
                    <a href="mailto:goodvibescafe.mysore@gmail.com">goodvibescafe.mysore@gmail.com</a>
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="cta-row">
              <a
                className="btn"
                href="https://www.google.com/maps/search/?api=1&query=972+Bogadi+Main+Rd+opposite+Nirmithi+Kendra+Road+Bogadi+2nd+Stage+North+Bhogadi+Mysuru+Karnataka+570006"
                target="_blank"
                rel="noreferrer"
              >
                Get directions
              </a>
              <a className="btn btn-ghost" href="https://www.swiggy.com/" target="_blank" rel="noreferrer">
                Order on Swiggy
              </a>
              <a className="btn btn-ghost" href="https://www.zomato.com/" target="_blank" rel="noreferrer">
                Order on Zomato
              </a>
            </div>
          </div>

          <div className="map">
            <iframe
              title="Good Vibes Cafe location"
              src="https://www.google.com/maps?q=972+Bogadi+Main+Rd+opposite+Nirmithi+Kendra+Road+Bogadi+2nd+Stage+North+Bhogadi+Mysuru+570006&output=embed"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        </div>
      </section>

      <footer className="footer">
        <p>
          <strong>Good Vibes Cafe</strong> · Pizza · Patisserie · Meal
        </p>
        <p>100% vegetarian. Jain food available. Made to order.</p>
        <p>© {new Date().getFullYear()} Good Vibes Cafe, Mysuru</p>
      </footer>
    </>
  );
}
