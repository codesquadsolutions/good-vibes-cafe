import { useRef } from 'react';
import { gsap, useGSAP, MOTION_OK } from '../lib/gsap';
import './next-vibe.css';

export default function NextVibe() {
  const root = useRef(null);

  useGSAP(
    () => {
      if (!window.matchMedia(MOTION_OK).matches) return;

      gsap.from('.next-photo img', {
        yPercent: 8,
        scale: 1.06,
        scrollTrigger: {
          trigger: '.next-photo',
          start: 'top bottom',
          end: 'bottom top',
          scrub: 0.6,
        },
      });
      gsap.from('.next-copy .line-mask > span', {
        yPercent: 110,
        stagger: 0.08,
        duration: 1,
        immediateRender: false,
        scrollTrigger: { trigger: '.next-copy', start: 'top 78%', toggleActions: 'play none none none' },
      });
      gsap.from('.next-fade', {
        y: 18,
        opacity: 0,
        stagger: 0.1,
        duration: 0.8,
        immediateRender: false,
        scrollTrigger: { trigger: '.next-copy', start: 'top 78%', toggleActions: 'play none none none' },
      });
    },
    { scope: root },
  );

  return (
    <section id="next" className="next" ref={root}>
      <figure className="next-photo">
        <img
          src="/assets/pizza/oven-margherita-960.webp"
          srcSet="/assets/pizza/oven-margherita-960.webp 960w, /assets/pizza/oven-margherita.webp 1672w"
          sizes="100vw"
          alt="A pizza on a peel, with the glow of an oven behind it"
        />
      </figure>
      <div className="next-copy">
        <p className="eyebrow next-fade">When you are ready</p>
        <h2 className="serif">
          <span className="line-mask">
            <span>Your next</span>
          </span>
          <span className="line-mask">
            <span>good vibe.</span>
          </span>
        </h2>
        <p className="next-fade">Hot, thin-crust and made to order. Call the cafe, or come and sit down on Bogadi Main Road.</p>
        <a className="btn btn-solid next-fade" href="#menu">
          See the menu
        </a>
      </div>
    </section>
  );
}
