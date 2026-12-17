import { useEffect, useState } from 'react';
import { ScrollTrigger } from './lib/gsap';
import { captureUtmParams, initAdTracking } from './lib/tracking';
import Navbar from './components/Navbar';
import HeroStage from './components/HeroStage';
import InstagramReels from './components/InstagramReels';
import SpaceWalkthrough from './components/SpaceWalkthrough';
import RealPhotoGallery from './components/RealPhotoGallery';
import FoodShowcase from './components/FoodShowcase';
import EventsSpotlight from './components/EventsSpotlight';
import BookingSection from './components/BookingSection';
import VisitSection from './components/VisitSection';
import StickyMobileBar from './components/StickyMobileBar';

const TICKER_ITEMS = [
  '100% Vegetarian Kitchen',
  'Thin-Crust Pizzas from ₹149',
  'ORBIT · Private celebrations (6–35 guests)',
  'COSMO · Come On, Stay, Make Occasions',
  'Daily Happy Hours',
  'Jain Food Available',
  'Bhogadi Main Road, Mysuru · Open 12 PM – 10 PM',
];

export default function App() {
  const [bookingPreset, setBookingPreset] = useState(null);

  useEffect(() => {
    captureUtmParams();
    initAdTracking();

    const params = new URLSearchParams(window.location.search);
    const presetType = params.get('type');
    const presetSpace = params.get('space');
    if (presetType || presetSpace) {
      setBookingPreset({
        type: presetType ? presetType.toUpperCase() : undefined,
        spaceSlug: presetSpace || undefined,
      });
    }

    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);
    document.fonts?.ready.then(refresh);
    return () => window.removeEventListener('load', refresh);
  }, []);

  const jumpToBooking = (preset = {}) => {
    setBookingPreset({ ...preset, _ts: Date.now() });
    const el = document.getElementById('book');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <Navbar onBookClick={jumpToBooking} />
      <main>
        <HeroStage onBookClick={jumpToBooking} />

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
              <span key={idx}>✦ {item}</span>
            ))}
          </div>
        </div>

        <InstagramReels />
        <SpaceWalkthrough onSelectSpace={jumpToBooking} />
        <RealPhotoGallery />
        <FoodShowcase />
        <EventsSpotlight onSelectEvent={jumpToBooking} />
        <BookingSection preset={bookingPreset} />
        <VisitSection />
      </main>
      <StickyMobileBar />
    </>
  );
}
