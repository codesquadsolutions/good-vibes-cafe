import { useRef } from 'react';
import { gsap, useGSAP, MOTION_OK } from '../lib/gsap';
import { CAFE } from '../data/story';
import { PHONE_TEL } from '../data/site';
import './experience.css';

export default function Experience() {
  const root = useRef(null);
  const lead = CAFE[0];
  const rest = CAFE.slice(1);

  useGSAP(
    () => {
      if (!window.matchMedia(MOTION_OK).matches) return;

      gsap.from('.experience-lead img', {
        scale: 1.12,
        scrollTrigger: {
          trigger: '.experience-lead',
          start: 'top bottom',
          end: 'bottom top',
          scrub: 0.8,
        },
      });
      gsap.from('.experience-copy > *', {
        y: 28,
        opacity: 0,
        stagger: 0.08,
        duration: 0.9,
        immediateRender: false,
        scrollTrigger: { trigger: '.experience-copy', start: 'top 82%', toggleActions: 'play none none none' },
      });
      gsap.from('.experience-card', {
        y: 36,
        opacity: 0,
        stagger: 0.1,
        duration: 0.9,
        immediateRender: false,
        scrollTrigger: { trigger: '.experience-grid', start: 'top 82%', toggleActions: 'play none none none' },
      });
    },
    { scope: root },
  );

  return (
    <section id="experience" className="experience" ref={root}>
      <figure className="experience-lead">
        <img
          src={lead.small}
          srcSet={`${lead.small} 800w, ${lead.src} 1400w`}
          sizes="100vw"
          alt={lead.alt}
        />
      </figure>

      <div className="container experience-copy">
        <p className="eyebrow">The cafe experience</p>
        <h2 className="serif">
          Warm light.
          <br />
          A table worth staying at.
        </h2>
        <p>
          A yellow hall, a brick terrace and a courtyard under fairy lights. Come for a pizza. The terrace can also be
          booked for birthdays and small gatherings.
        </p>
        <a className="btn btn-ghost" href={`tel:${PHONE_TEL}`}>
          Call to book
        </a>
      </div>

      <div className="container experience-grid">
        {rest.map((shot) => (
          <figure className="experience-card" key={shot.caption}>
            <img src={shot.small} srcSet={`${shot.small} 800w, ${shot.src} 1400w`} sizes="(max-width: 700px) 100vw, 30vw" alt={shot.alt} />
            <figcaption>{shot.caption}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
