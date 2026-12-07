import { useEffect, useRef, useState } from 'react';
import { gsap, useGSAP } from '../lib/gsap';
import { CAFE_INFO, INSTAGRAM_REELS } from '../data/cafeData';
import { trackEvent } from '../lib/tracking';
import '../styles/instagram-reels.css';

function ReelFrame({ reel, eager }) {
  const [shouldLoad, setShouldLoad] = useState(Boolean(eager));
  const frameRef = useRef(null);

  useEffect(() => {
    if (shouldLoad || !frameRef.current) return undefined;

    const node = frameRef.current;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [shouldLoad]);

  return (
    <figure className="reel-frame" ref={frameRef}>
      <div className="reel-crop">
        {shouldLoad ? (
          <iframe
            title={reel.title}
            src={reel.embedUrl}
            loading={eager ? 'eager' : 'lazy'}
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
            allowFullScreen
            scrolling="no"
            tabIndex={0}
          />
        ) : (
          <div className="reel-skeleton" aria-hidden="true" />
        )}
      </div>
    </figure>
  );
}

export default function InstagramReels() {
  const root = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.reel-frame', {
          y: 36,
          autoAlpha: 0,
          duration: 0.75,
          stagger: 0.1,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: root.current,
            start: 'top 82%',
            once: true,
          },
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="reels" className="section section-dark reels-section" ref={root}>
      <div className="wrap">
        <div className="section-head reels-head">
          <div>
            <p className="kicker kicker-light">From Instagram</p>
            <h2 className="serif section-title">Watch the cafe come alive</h2>
          </div>
          <div className="reels-head-actions">
            <p className="section-sub">
              Real clips from the yellow hall, the terrace, and nights on Bhogadi Main Road. Tap a
              video to play.
            </p>
            <a
              className="btn btn-saffron reels-profile-btn"
              href={CAFE_INFO.instagramUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackEvent('InstagramProfileClick', { placement: 'reels' })}
            >
              View profile
            </a>
          </div>
        </div>
      </div>

      <div className="reels-rail" role="list" aria-label="Instagram reels from Good Vibes Cafe">
        {INSTAGRAM_REELS.map((reel, index) => (
          <div key={reel.id} role="listitem">
            <ReelFrame reel={reel} eager={index === 0} />
          </div>
        ))}
      </div>
    </section>
  );
}
