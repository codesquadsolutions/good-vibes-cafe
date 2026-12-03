import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { gsap, useGSAP, MOTION_OK } from '../lib/gsap';
import { MENU, MENU_ITEMS } from '../data/menu';
import { PHONE_TEL, rupee } from '../data/site';
import './menu.css';

export default function MenuShowcase() {
  const root = useRef(null);
  const track = useRef(null);
  const index = useRef(0);
  const [filter, setFilter] = useState('pizza');
  const [place, setPlace] = useState('1');

  const items = filter === 'all' ? MENU_ITEMS : MENU_ITEMS.filter((item) => item.categoryId === filter);
  const category = MENU.find((entry) => entry.id === filter);

  const { contextSafe } = useGSAP(
    () => {
      index.current = 0;
      if (track.current) gsap.set(track.current, { x: 0 });
      setPlace('1');

      if (!window.matchMedia(MOTION_OK).matches) return;
      gsap.to('.menu-float', {
        y: -16,
        rotation: -1.5,
        duration: 3.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    },
    { scope: root, dependencies: [filter], revertOnUpdate: true },
  );

  const step = contextSafe((direction) => {
    const el = track.current;
    if (!el) return;
    const card = el.querySelector('.menu-card');
    if (!card) return;
    const gap = parseFloat(getComputedStyle(el).columnGap || getComputedStyle(el).gap) || 0;
    const stride = card.getBoundingClientRect().width + gap;
    const viewport = el.parentElement.getBoundingClientRect().width;
    const visible = Math.max(1, Math.floor((viewport + gap) / stride));
    const max = Math.max(0, el.children.length - visible);
    const next = Math.min(max, Math.max(0, index.current + direction));
    index.current = next;
    setPlace(String(next + 1));
    gsap.to(el, { x: -next * stride, duration: 0.7, ease: 'power3.out' });
  });

  const onPointerUp = (event) => {
    const start = Number(event.currentTarget.dataset.x || 0);
    const delta = event.clientX - start;
    if (delta < -48) step(1);
    if (delta > 48) step(-1);
  };

  return (
    <section id="menu" className="menu" ref={root}>
      <div className="menu-hero">
        <p className="eyebrow">The menu</p>
        <h2 className="serif">
          Thin crust,
          <br />
          and everything around it.
        </h2>
        <img
          className="menu-float"
          src="/assets/pizza/margherita-angle-cutout-800.webp"
          srcSet="/assets/pizza/margherita-angle-cutout-800.webp 800w, /assets/pizza/margherita-angle-cutout.webp 1400w"
          sizes="(max-width: 700px) 86vw, 560px"
          alt="A thin-crust pizza with basil and blistered edges"
        />
      </div>

      <div className="menu-sheet">
        <div className="menu-toolbar">
          <div className="menu-filters" role="tablist" aria-label="Menu categories">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={filter === 'all' ? 'is-active' : ''}
              onClick={() => setFilter('all')}
            >
              All
            </button>
            {MENU.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={filter === entry.id}
                className={filter === entry.id ? 'is-active' : ''}
                onClick={() => setFilter(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>
          {category?.intro && <p className="menu-intro">{category.intro}</p>}
          {category?.note && <p className="menu-intro">{category.note}</p>}
        </div>

        <div
          className="menu-viewport"
          onPointerDown={(event) => {
            event.currentTarget.dataset.x = String(event.clientX);
          }}
          onPointerUp={onPointerUp}
        >
          <div className="menu-track" ref={track}>
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <article className="menu-card" key={item.id}>
                  <div className="menu-card-main">
                    {item.image ? (
                      <img src={item.image} alt={item.imageAlt} />
                    ) : (
                      <span className="menu-icon" aria-hidden="true">
                        <Icon />
                      </span>
                    )}
                    <div>
                      <p className="menu-cat">{item.category}</p>
                      <h3>{item.name}</h3>
                      {item.note && <p>{item.note}</p>}
                    </div>
                  </div>
                  <div className="menu-card-side">
                    <p className="menu-price">{rupee(item.price)}</p>
                    <a className="btn btn-solid" href={`tel:${PHONE_TEL}`}>
                      Order
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <div className="menu-controls">
          <p aria-live="polite">
            {place} <span>/ {items.length}</span>
          </p>
          <div>
            <button type="button" className="menu-arrow" onClick={() => step(-1)} aria-label="Previous dishes">
              <ChevronLeft />
            </button>
            <button type="button" className="menu-arrow" onClick={() => step(1)} aria-label="Next dishes">
              <ChevronRight />
            </button>
          </div>
        </div>
        <p className="menu-footnote">Prices in INR, exclusive of GST. Pizza photographs show the house style, not every topping.</p>
      </div>
    </section>
  );
}
