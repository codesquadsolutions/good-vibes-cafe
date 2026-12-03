import { useRef } from 'react';
import { ArrowRight, CalendarCheck, Gift, MapPin, Sparkles, Utensils } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { CAFE_INFO, CELEBRATION_SLIDES, isCafeOpenNow } from '../data/cafeData';
import { trackEvent } from '../lib/tracking';
import PhotoSlider from './PhotoSlider';

export default function HeroStage({ onBookClick }) {
  const root = useRef(null);
  const openNow = isCafeOpenNow();

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.hero-line > span', {
          yPercent: 112,
          duration: 1.05,
          stagger: 0.1,
          ease: 'power4.out',
        });

        gsap.from('.hero-reveal', {
          y: 22,
          autoAlpha: 0,
          duration: 0.85,
          stagger: 0.08,
          delay: 0.28,
          ease: 'power3.out',
        });

        gsap.to('.hero-bg img', {
          scale: 1.12,
          yPercent: 8,
          ease: 'none',
          scrollTrigger: {
            trigger: root.current,
            start: 'top top',
            end: 'bottom top',
            scrub: true,
          },
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="top" className="hero" ref={root}>
      <div className="hero-bg" aria-hidden="true">
        <img
          src="/media/real/real-1-1600.webp"
          srcSet="/media/real/real-1-800.webp 800w, /media/real/real-1-1600.webp 1600w"
          sizes="100vw"
          alt="Good Vibes Cafe at night in Bhogadi, Mysuru, with neon signs and the lit-up balcony"
        />
      </div>
      <div className="hero-scrim" aria-hidden="true" />

      <div className="wrap">
        <div className="hero-grid">
          <div>
            <img
              className="hero-mobile-logo hero-reveal"
              src="/media/brand/logo-256.webp"
              alt="Good Vibes Cafe"
              width="76"
              height="76"
            />

            <div className="open-pill hero-reveal">
              <span className={`open-dot ${openNow ? '' : 'closed'}`} />
              <span>
                {openNow ? 'Open now' : 'Opens at 12:00 PM'} · {CAFE_INFO.hoursLabel}
              </span>
            </div>

            <h1 className="serif hero-title">
              <span className="hero-line">
                <span>Come hungry.</span>
              </span>
              <span className="hero-line">
                <span>
                  Leave <em>glowing.</em>
                </span>
              </span>
            </h1>

            <p className="hero-lead hero-reveal">
              100% veg pizzas, cakes, coffee &amp; a private celebration hall — Bhogadi Main Road, Mysuru.
            </p>

            <div className="hero-ctas hero-reveal">
              <button
                type="button"
                className="btn btn-saffron"
                onClick={() => onBookClick({ type: 'TABLE' })}
              >
                <CalendarCheck size={18} />
                Book a Table or Event
              </button>

              <a
                href={CAFE_INFO.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost-light hero-secondary-cta"
                onClick={() => trackEvent('DirectionsClick', { placement: 'hero' })}
              >
                <MapPin size={18} />
                Get Directions
              </a>

              <a href="#book" className="btn btn-ghost-light hero-secondary-cta">
                <Gift size={18} />
                Claim Counter Offer
              </a>
            </div>

            <div className="hero-meta-strip hero-reveal">
              <span>
                <Utensils size={15} /> 100% Vegetarian · Jain food available
              </span>
              <span>
                <Sparkles size={15} /> Private Celebration Room for 6–35 guests
              </span>
              <span>
                <MapPin size={15} /> Opposite Nirmithi Kendra Road, Bhogadi
              </span>
            </div>
          </div>

          <aside className="hero-card hero-reveal">
            <div className="hero-card-thumb">
              <PhotoSlider slides={CELEBRATION_SLIDES} />
            </div>
            <p className="hero-card-tag">Hosting a Birthday or Meetup?</p>
            <h3 className="serif">Reserve our Celebration Hall</h3>
            <p>
              Floral table setup, house patisserie cakes, and reserved long benches for birthdays,
              kitty parties, and team meetings.
            </p>
            <button
              type="button"
              className="btn btn-saffron"
              style={{ width: '100%' }}
              onClick={() =>
                onBookClick({ type: 'CELEBRATION', spaceSlug: 'celebration-room' })
              }
            >
              Book Celebration Space <ArrowRight size={16} />
            </button>
          </aside>
        </div>
      </div>
    </section>
  );
}
