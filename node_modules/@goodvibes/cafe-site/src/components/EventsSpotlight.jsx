import { useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { CELEBRATION_SLIDES, EVENT_PACKAGES } from '../data/cafeData';
import PhotoSlider from './PhotoSlider';

export default function EventsSpotlight({ onSelectEvent }) {
  const root = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.events-photo-frame', {
          x: -28,
          autoAlpha: 0,
          duration: 0.85,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: root.current,
            start: 'top 78%',
            once: true,
          },
        });
        gsap.from('.event-card', {
          y: 28,
          autoAlpha: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.events-cards',
            start: 'top 80%',
            once: true,
          },
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="celebrate" className="section section-warm" ref={root}>
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="kicker">Private Hall & Group Bookings</p>
            <h2 className="serif section-title">Celebrate, meet, or book the whole hall</h2>
          </div>
          <p className="section-sub">
            Skip expensive hotel banquet halls. Host birthdays, kitty parties, team offsites, or
            shoots in our bright yellow celebration hall with fresh wood-style benches and custom
            cakes.
          </p>
        </div>

        <div className="events-grid">
          <div className="events-photo-frame">
            <PhotoSlider slides={CELEBRATION_SLIDES} interval={2000} />
            <div className="events-photo-badge">
              <strong>Real Celebration Setup · Bhogadi</strong>
              <p>
                Dedicated celebration table, custom patisserie cakes, group pizza & mocktail
                platters, and instant slot confirmation from our manager.
              </p>
            </div>
          </div>

          <div className="events-cards">
            {EVENT_PACKAGES.map((pkg) => (
              <article className="event-card" key={pkg.id}>
                <div>
                  <span className="event-guests">{pkg.guests}</span>
                  <h3 className="serif">{pkg.title}</h3>
                  <p>{pkg.detail}</p>
                </div>
                <button
                  type="button"
                  className="event-card-cta"
                  onClick={() =>
                    onSelectEvent({
                      type: pkg.type,
                      spaceSlug: pkg.spaceSlug,
                      addons: pkg.addons,
                      occasionNotes: pkg.title,
                    })
                  }
                >
                  Reserve for this occasion <ArrowRight size={15} />
                </button>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
