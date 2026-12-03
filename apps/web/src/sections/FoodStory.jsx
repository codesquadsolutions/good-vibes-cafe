import { useRef } from 'react';
import { gsap, useGSAP, MOTION_OK, DESKTOP } from '../lib/gsap';
import { NOTES } from '../data/story';
import './food-story.css';

export default function FoodStory() {
  const root = useRef(null);

  useGSAP(
    () => {
      if (!window.matchMedia(MOTION_OK).matches) return undefined;

      const mm = gsap.matchMedia();

      mm.add(DESKTOP, () => {
        gsap.from('.story-copy .line-mask > span', {
          yPercent: 110,
          duration: 1,
          stagger: 0.08,
          immediateRender: false,
          scrollTrigger: { trigger: root.current, start: 'top 75%', toggleActions: 'play none none none' },
        });
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root.current,
            start: 'top top',
            end: '+=120%',
            pin: true,
            scrub: 0.7,
          },
        });
        tl.from('.story-pizza', { scale: 0.92, duration: 0.5, immediateRender: false }, 0)
          .from('.story-rule', { scaleX: 0, stagger: 0.08, duration: 0.35, immediateRender: false }, 0.15)
          .from('.story-label', { opacity: 0, y: 12, stagger: 0.08, immediateRender: false }, 0.2);
      });

      mm.add('(max-width: 899px)', () => {
        gsap.from('.story-copy, .story-pizza, .story-note', {
          opacity: 0,
          y: 24,
          stagger: 0.06,
          duration: 0.8,
          immediateRender: false,
          scrollTrigger: { trigger: root.current, start: 'top 80%', toggleActions: 'play none none none' },
        });
      });

      return () => mm.revert();
    },
    { scope: root },
  );

  const left = NOTES.filter((note) => note.side === 'left');
  const right = NOTES.filter((note) => note.side === 'right');

  return (
    <section id="story" className="story" ref={root}>
      <div className="story-copy">
        <p className="eyebrow">Our food story</p>
        <h2 className="serif story-title">
          <span className="line-mask">
            <span>Made of</span>
          </span>
          <span className="line-mask">
            <span>good things.</span>
          </span>
        </h2>
        <p className="story-lead">
          A short list, handled with patience. Fresh dough, sauce spread by hand, cheese melted until it pools.
        </p>
      </div>

      <div className="story-stage">
        <ul className="story-notes story-notes-left">
          {left.map((note) => (
            <li key={note.label} className="story-note">
              <span className="story-label">
                <strong>{note.label}</strong>
                <em>{note.detail}</em>
              </span>
              <i className="story-rule" />
            </li>
          ))}
        </ul>

        <img
          className="story-pizza"
          src="/assets/pizza/margherita-top-cutout-700.webp"
          srcSet="/assets/pizza/margherita-top-cutout-700.webp 700w, /assets/pizza/margherita-top-cutout.webp 1200w"
          sizes="(max-width: 760px) 78vw, 460px"
          alt="Margherita pizza from above, with tomato, mozzarella and basil"
        />

        <ul className="story-notes story-notes-right">
          {right.map((note) => (
            <li key={note.label} className="story-note">
              <i className="story-rule" />
              <span className="story-label">
                <strong>{note.label}</strong>
                <em>{note.detail}</em>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
