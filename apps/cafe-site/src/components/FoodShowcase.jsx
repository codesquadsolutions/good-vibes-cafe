import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { MENU_CATEGORIES, REAL_DISHES } from '../data/cafeData';
import { api } from '../lib/api';

function formatPrice(price) {
  if (price === null || price === undefined || price === '') return 'On display';
  return `₹${price}`;
}

function normalizeCategories(categories) {
  return (categories || [])
    .map((cat) => ({
      id: cat.slug || cat.id,
      name: cat.name,
      note: cat.note || '',
      items: (cat.items || []).map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        note: item.note || '',
      })),
    }))
    .filter((cat) => cat.items.length > 0 || cat.name);
}

export default function FoodShowcase() {
  const root = useRef(null);
  const [categories, setCategories] = useState(MENU_CATEGORIES);
  const [activeCatId, setActiveCatId] = useState(MENU_CATEGORIES[0]?.id || '');

  useEffect(() => {
    let cancelled = false;
    api
      .getMenu()
      .then((res) => {
        if (cancelled) return;
        const next = normalizeCategories(res.categories);
        if (!next.length) return;
        setCategories(next);
        setActiveCatId((prev) =>
          next.some((cat) => cat.id === prev) ? prev : next[0].id,
        );
      })
      .catch(() => {
        /* keep static flyer fallback */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeCategory = categories.find((c) => c.id === activeCatId) || categories[0];

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.dish-card', {
          y: 44,
          autoAlpha: 0,
          duration: 0.78,
          stagger: 0.09,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.food-grid',
            start: 'top 82%',
            once: true,
          },
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="food" className="section" ref={root}>
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="kicker">Straight from our kitchen</p>
            <h2 className="serif section-title">Real plates. Honest Mysuru prices.</h2>
          </div>
          <p className="section-sub">
            100% vegetarian kitchen. Thin-crust pizzas stretched to order, house sauces, patisserie
            cakes, and espressos from ₹59 — no mall markups.
          </p>
        </div>

        <div className="food-grid">
          {REAL_DISHES.map((dish) => (
            <article className="dish-card" key={dish.id}>
              <div className="dish-img-wrap">
                <img
                  src={dish.img}
                  srcSet={`${dish.small} 640w, ${dish.img} 1200w`}
                  sizes="(max-width: 600px) 100vw, (max-width: 960px) 50vw, 33vw"
                  alt={dish.alt}
                  loading="lazy"
                />
                <span className="dish-tag">{dish.tag}</span>
              </div>
              <div className="dish-body">
                <div className="dish-top">
                  <h3 className="serif">{dish.name}</h3>
                  <span className="dish-price">₹{dish.price}</span>
                </div>
                <p>{dish.note}</p>
              </div>
            </article>
          ))}
        </div>

        <div className="perks-band">
          <div className="perk-card perk-saffron">
            <div className="perk-icon">
              <Clock size={22} />
            </div>
            <div>
              <h4 className="serif">Daily Happy Hours at the Counter</h4>
              <p>
                Ask for our Happy Hours combo cards on pizzas, shakes, and patisserie slices when
                you walk in during afternoon slots.
              </p>
            </div>
          </div>
        </div>

        <div className="menu-board">
          <div className="section-head" style={{ marginBottom: '1.5rem' }}>
            <div>
              <p className="kicker">Full Cafe Menu</p>
              <h3 className="serif" style={{ fontSize: 'clamp(1.6rem, 2.8vw, 2.3rem)', margin: 0 }}>
                Everything we serve fresh daily
              </h3>
            </div>
            <p className="section-sub" style={{ fontSize: '0.86rem' }}>
              Prices exclude GST · Made to order (20 mins minimum) · Jain preparation available on
              request.
            </p>
          </div>

          <div className="menu-tabs" role="tablist" aria-label="Menu categories">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={cat.id === activeCatId}
                className={`menu-tab ${cat.id === activeCatId ? 'active' : ''}`}
                onClick={() => setActiveCatId(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {activeCategory?.note ? <p className="menu-note">{activeCategory.note}</p> : null}

          <div className="menu-list">
            {(activeCategory?.items || []).map((item) => (
              <div className="menu-row" key={item.id || item.name}>
                <div>
                  <h4>{item.name}</h4>
                  {item.note ? <p>{item.note}</p> : null}
                </div>
                <span>{formatPrice(item.price)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
