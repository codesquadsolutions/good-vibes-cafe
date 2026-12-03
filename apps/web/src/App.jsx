import { useEffect } from 'react';
import { ScrollTrigger } from './lib/gsap';
import SmoothScroll from './lib/SmoothScroll';
import Header from './components/Header';
import SideDots from './components/SideDots';
import FloatingOrder from './components/FloatingOrder';
import ScrollFilm from './sections/ScrollFilm';
import Ingredients from './sections/Ingredients';
import Experience from './sections/Experience';
import MenuShowcase from './sections/MenuShowcase';
import Footer from './sections/Footer';

export default function App() {
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh();
    window.addEventListener('load', refresh);
    document.fonts?.ready.then(refresh);
    return () => window.removeEventListener('load', refresh);
  }, []);

  return (
    <>
      <a className="skip-link" href="#craft">
        Skip to content
      </a>
      <SmoothScroll />
      <Header />
      <SideDots />
      <main>
        <ScrollFilm />
        <Ingredients />
        <Experience />
        <MenuShowcase />
      </main>
      <Footer />
      <FloatingOrder />
    </>
  );
}
