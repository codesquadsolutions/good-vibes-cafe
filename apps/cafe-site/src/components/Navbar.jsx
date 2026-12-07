import { useEffect, useState } from 'react';
import { CalendarCheck, MapPin, Phone } from 'lucide-react';
import { CAFE_INFO } from '../data/cafeData';
import { trackEvent } from '../lib/tracking';

export default function Navbar({ onBookClick }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`nav ${scrolled ? 'scrolled' : ''}`}>
      <a href="#top" className="nav-brand" aria-label="Good Vibes Cafe home">
        <img
          className="brand-seal"
          src="/media/brand/logo-256.webp"
          alt=""
          width="42"
          height="42"
        />
        <span className="brand-text">
          <strong>Good Vibes</strong>
          <span>Bhogadi · Mysuru</span>
        </span>
      </a>

      <nav className="nav-links" aria-label="Primary">
        <a href="#reels">Reels</a>
        <a href="#spaces">The Spaces</a>
        <a href="#gallery">Photos</a>
        <a href="#food">Food & Menu</a>
        <a href="#celebrate">Celebrations & Events</a>
        <a href="#visit">Visit</a>
      </nav>

      <div className="nav-actions">
        <a
          href={CAFE_INFO.mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="btn btn-ghost-light nav-directions"
          onClick={() => trackEvent('DirectionsClick', { placement: 'navbar' })}
        >
          <MapPin size={15} />
          Directions
        </a>
        <a
          href={`tel:${CAFE_INFO.phoneTel}`}
          className="btn btn-saffron nav-call-mobile"
          onClick={() => trackEvent('CallClick', { placement: 'navbar' })}
        >
          <Phone size={15} />
          <span>Call to Book</span>
        </a>
        <button type="button" className="btn btn-saffron nav-book-desktop" onClick={() => onBookClick()}>
          <CalendarCheck size={15} />
          <span className="nav-label">Book Now</span>
        </button>
      </div>
    </header>
  );
}
