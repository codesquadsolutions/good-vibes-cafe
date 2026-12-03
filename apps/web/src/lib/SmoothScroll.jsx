import { useEffect } from 'react';
import Lenis from 'lenis';
import { gsap, ScrollTrigger } from './gsap';
import { bindScroller } from './scrollTo';

export default function SmoothScroll() {
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return undefined;

    const lenis = new Lenis({
      lerp: 0.09,
      smoothWheel: true,
      anchors: true,
      autoRaf: false,
    });

    bindScroller(lenis);
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      bindScroller(null);
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);

  return null;
}
