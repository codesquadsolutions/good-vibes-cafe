import { useRef } from 'react';
import { gsap, useGSAP, MOTION_OK } from '../lib/gsap';
import { CRAFT } from '../data/story';
import './ingredients.css';

export default function Ingredients() {
  const root = useRef(null);

  useGSAP(
    () => {
      if (!window.matchMedia(MOTION_OK).matches) return;

      gsap.utils.toArray('.craft-row').forEach((row) => {
        gsap.from(row.querySelector('.craft-figure img'), {
          y: 40,
          scale: 1.06,
          opacity: 0,
          duration: 1,
          immediateRender: false,
          scrollTrigger: { trigger: row, start: 'top 82%', toggleActions: 'play none none none' },
        });
        gsap.from(row.querySelector('.craft-text'), {
          y: 28,
          opacity: 0,
          duration: 0.9,
          delay: 0.08,
          immediateRender: false,
          scrollTrigger: { trigger: row, start: 'top 82%', toggleActions: 'play none none none' },
        });
      });

      gsap.from('.craft-feature img', {
        clipPath: 'inset(8% 8% 8% 8%)',
        scale: 1.06,
        duration: 1.1,
        immediateRender: false,
        scrollTrigger: { trigger: '.craft-feature', start: 'top 80%', toggleActions: 'play none none none' },
      });
    },
    { scope: root },
  );

  const rows = CRAFT.slice(0, 5);
  const closer = CRAFT[5];

  return (
    <section id="craft" className="craft" ref={root}>
      <div className="container craft-intro">
        <p className="eyebrow">Ingredients and craft</p>
        <h2 className="serif craft-title">
          <span className="line-mask">
            <span>A short list,</span>
          </span>
          <span className="line-mask">
            <span>treated well.</span>
          </span>
        </h2>
        <p className="craft-lead">
          Flour, tomatoes, cheese, basil and oil. The menu is wider than the pizza, but this is where every pie begins.
        </p>
      </div>

      <div className="container craft-list">
        {rows.map((item) => (
          <article className="craft-row" key={item.n}>
            <figure className="craft-figure">
              <img src={item.img} alt={item.alt} />
            </figure>
            <div className="craft-text">
              <span className="craft-index">{item.n}</span>
              <h3 className="serif">{item.name}</h3>
              <p>{item.text}</p>
            </div>
          </article>
        ))}
      </div>

      <figure className="craft-feature">
        <img
          src="/assets/ingredients/cheese-pull.webp"
          alt="A slice lifted from a pizza, with cheese pulling away"
        />
        <figcaption>
          <span className="craft-index">{closer.n}</span>
          <strong className="serif">{closer.name}</strong>
          <p>{closer.text}</p>
        </figcaption>
      </figure>
    </section>
  );
}
