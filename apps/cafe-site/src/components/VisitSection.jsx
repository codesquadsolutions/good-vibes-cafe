import { Clock, Mail, MapPin, Phone, Star } from 'lucide-react';
import { CAFE_INFO, GUEST_REVIEWS } from '../data/cafeData';
import { trackEvent } from '../lib/tracking';

export default function VisitSection() {
  return (
    <>
      <section id="visit" className="section">
        <div className="wrap">
          <div className="section-head">
            <div>
              <p className="kicker">Loved across Mysuru</p>
              <h2 className="serif section-title">Why guests stay longer than planned</h2>
            </div>
            <p className="section-sub">
              Easy to find on the first floor of 972, Bhogadi Main Road, opposite Nirmithi Kendra
              Road. Walk in any day between 12 PM and 10 PM.
            </p>
          </div>

          <div className="reviews-grid">
            {GUEST_REVIEWS.map((review) => (
              <article className="review-card" key={review.author}>
                <div>
                  <div className="review-stars" aria-label="5 out of 5 stars">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} size={15} fill="currentColor" />
                    ))}
                  </div>
                  <blockquote style={{ marginTop: '0.85rem' }}>“{review.quote}”</blockquote>
                </div>
                <div className="review-author">
                  <strong>{review.author}</strong>
                  <span>{review.tag}</span>
                </div>
              </article>
            ))}
          </div>

          <div className="visit-grid">
            <div className="visit-card">
              <div>
                <p className="kicker kicker-light">Find Us Tonight</p>
                <h3 className="serif" style={{ fontSize: 'clamp(1.7rem, 2.8vw, 2.3rem)', margin: '0 0 1.4rem' }}>
                  Good Vibes Cafe, Bhogadi
                </h3>

                <div style={{ display: 'grid', gap: '1rem' }}>
                  <div className="visit-row">
                    <MapPin size={19} />
                    <div>
                      {CAFE_INFO.addressLines.map((line) => (
                        <div key={line}>{line}</div>
                      ))}
                    </div>
                  </div>

                  <div className="visit-row">
                    <Clock size={19} />
                    <div>{CAFE_INFO.hoursLabel}</div>
                  </div>

                  <div className="visit-row">
                    <Phone size={19} />
                    <a
                      href={`tel:${CAFE_INFO.phoneTel}`}
                      onClick={() => trackEvent('CallClick', { placement: 'visit' })}
                    >
                      {CAFE_INFO.phoneLabel}
                    </a>
                  </div>

                  <div className="visit-row">
                    <Mail size={19} />
                    <a href={`mailto:${CAFE_INFO.email}`}>{CAFE_INFO.email}</a>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <a
                  href={CAFE_INFO.mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-saffron"
                  onClick={() => trackEvent('DirectionsClick', { placement: 'visit' })}
                >
                  <MapPin size={17} /> Open in Google Maps
                </a>
                <a
                  href={`tel:${CAFE_INFO.phoneTel}`}
                  className="btn btn-ghost-light"
                  onClick={() => trackEvent('CallClick', { placement: 'visit_btn' })}
                >
                  <Phone size={17} /> Call Cafe
                </a>
              </div>
            </div>

            <div className="visit-map">
              <iframe
                title="Good Vibes Cafe Mysuru location on Google Maps"
                src={CAFE_INFO.mapsEmbed}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="wrap footer-inner">
          <div>
            <img
              src="/media/brand/logo-256.webp"
              alt=""
              width="34"
              height="34"
              style={{ borderRadius: '50%', verticalAlign: 'middle', marginRight: '0.6rem' }}
            />
            <strong style={{ color: '#f7f2e8' }}>{CAFE_INFO.name}</strong> · {CAFE_INFO.tagline}
          </div>
          <div>© {new Date().getFullYear()} Good Vibes Cafe, Mysuru · 100% Vegetarian</div>
        </div>
      </footer>
    </>
  );
}
