import { useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { gsap, useGSAP, MOTION_OK } from '../lib/gsap';
import './hero.css';

export default function Hero() {
  const root = useRef(null);

  useGSAP(
    () => {
      const reduce = !window.matchMedia(MOTION_OK).matches;
      if (reduce) return;

      gsap.from('.line-mask > span', {
        yPercent: 115,
        duration: 1.15,
        stagger: 0.08,
        ease: 'power4.out',
      });
      gsap.from('.hero-fade', {
        y: 18,
        autoAlpha: 0,
        duration: 0.9,
        stagger: 0.08,
        delay: 0.35,
      });
      gsap.from('.hero-dough', { y: 36, autoAlpha: 0, duration: 1.2, delay: 0.15, ease: 'power3.out' });
      gsap.to('.hero-dough img', {
        y: -14,
        duration: 3.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      gsap.to('.hero-shadow', {
        scaleX: 0.86,
        opacity: 0.45,
        duration: 3.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      gsap.fromTo(
        '.scroll-line span',
        { yPercent: -120 },
        { yPercent: 120, duration: 1.6, repeat: -1, ease: 'power1.inOut' },
      );
    },
    { scope: root },
  );

  return (
    <section id="hero" className="hero" ref={root}>
      <div className="hero-layout">
        <div className="hero-copy">
          <p className="eyebrow hero-fade">Mysuru</p>
          <h1 className="serif hero-title">
            <span className="line-mask">
              <span>Good food</span>
            </span>
            <span className="line-mask">
              <span>starts here.</span>
            </span>
          </h1>
          <p className="hero-lead hero-fade">
            Thin-crust pizza, pasta, coffee and sweet endings. Made fresh every day on Bogadi Main Road.
          </p>
          <a className="btn btn-outline hero-fade" href="#story">
            Discover the craft
            <ArrowRight />
          </a>
        </div>

        <div className="hero-visual hero-dough">
          <img
            src="/assets/hero/dough-cutout-700.webp"
            srcSet="/assets/hero/dough-cutout-700.webp 700w, /assets/hero/dough-cutout.webp 1200w"
            sizes="(max-width: 760px) 78vw, 460px"
            alt="A flour-dusted ball of dough"
          />
          <span className="hero-shadow" aria-hidden="true" />
          <div className="badge" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <defs>
                <path id="badge-circle" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
              </defs>
              <text>
                <textPath href="#badge-circle">The Cafe Good Vibes · Mysuru ·&nbsp;</textPath>
              </text>
              <circle cx="60" cy="60" r="3" />
            </svg>
          </div>
        </div>
      </div>

      <a className="scroll-cue" href="#story">
        <span className="scroll-line" aria-hidden="true">
          <span />
        </span>
        Scroll
      </a>
    </section>
  );
}
