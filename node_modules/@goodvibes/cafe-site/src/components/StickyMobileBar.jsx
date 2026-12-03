import { CalendarCheck, MapPin, Phone } from 'lucide-react';
import { CAFE_INFO } from '../data/cafeData';
import { trackEvent } from '../lib/tracking';

export default function StickyMobileBar() {
  return (
    <nav className="mobile-bar" aria-label="Quick actions">
      <a
        href={CAFE_INFO.mapsUrl}
        target="_blank"
        rel="noreferrer"
        onClick={() => trackEvent('DirectionsClick', { placement: 'mobile_bar' })}
      >
        <MapPin size={15} /> Maps
      </a>
      <a
        href={`tel:${CAFE_INFO.phoneTel}`}
        onClick={() => trackEvent('CallClick', { placement: 'mobile_bar' })}
      >
        <Phone size={15} /> Call
      </a>
      <a href="#book" className="mobile-bar-primary">
        <CalendarCheck size={15} /> Book
      </a>
    </nav>
  );
}
