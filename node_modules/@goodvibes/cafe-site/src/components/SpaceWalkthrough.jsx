import { useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { SPACES } from '../data/cafeData';
import PhotoSlider from './PhotoSlider';

export default function SpaceWalkthrough({ onSelectSpace }) {
  const sectionRef = useRef(null);
  const pinnedRef = useRef(null);
  const trackRef = useRef(null);
  const progressRef = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(min-width: 960px) and (prefers-reduced-motion: no-preference)', () => {
        const track = trackRef.current;
        if (!track) return;

        const getDistance = () => Math.max(0, track.scrollWidth - window.innerWidth + 48);

        const horizontalTween = gsap.to(track, {
          x: () => -getDistance(),
          ease: 'none',
          scrollTrigger: {
            trigger: pinnedRef.current,
            pin: true,
            scrub: 0.75,
            start: 'top top',
            end: () => `+=${Math.max(900, getDistance() * 1.05)}`,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              if (progressRef.current) {
                progressRef.current.style.transform = `scaleX(${Math.max(0.12, self.progress)})`;
              }
            },
          },
        });

        gsap.utils.toArray('.space-media-main').forEach((img) => {
          gsap.fromTo(
            img,
            { scale: 1.12, xPercent: -4 },
            {
              scale: 1.02,
              xPercent: 4,
              ease: 'none',
              scrollTrigger: {
                containerAnimation: horizontalTween,
                trigger: img.closest('.space-panel'),
                start: 'left right',
                end: 'right left',
                scrub: true,
              },
            },
          );
        });
      });

      mm.add('(max-width: 959px) and (prefers-reduced-motion: no-preference)', () => {
        gsap.utils.toArray('.space-panel').forEach((panel) => {
          gsap.from(panel, {
            y: 36,
            autoAlpha: 0,
            duration: 0.75,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: panel,
              start: 'top 84%',
              once: true,
            },
          });
        });
      });
    },
    { scope: sectionRef },
  );

  return (
    <section id="spaces" className="spaces-stage" ref={sectionRef}>
      <div className="spaces-pinned" ref={pinnedRef}>
        <div className="wrap spaces-header">
          <div>
            <p className="kicker kicker-light">Step inside · 4 real spaces</p>
            <h2 className="serif section-title">Pick your corner tonight</h2>
          </div>
          <div className="spaces-progress" aria-hidden="true">
            <span>Scroll to walk through</span>
            <div className="spaces-bar">
              <div className="spaces-bar-fill" ref={progressRef} />
            </div>
          </div>
        </div>

        <div className="spaces-viewport">
          <div className="spaces-track" ref={trackRef}>
            {SPACES.map((space) => (
              <article className="space-panel" key={space.slug}>
                <div className="space-media">
                  {space.slides ? (
                    <PhotoSlider slides={space.slides} slideClassName="space-media-main" />
                  ) : (
                    <img
                      className="space-media-main"
                      src={space.mainImg}
                      srcSet={`${space.mainImgSmall} 800w, ${space.mainImg} 1600w`}
                      sizes="(max-width: 959px) 100vw, 560px"
                      alt={space.alt}
                      loading="lazy"
                    />
                  )}
                  <img
                    className="space-media-inset"
                    src={space.secondaryImg}
                    alt={space.secondaryAlt}
                    loading="lazy"
                  />
                </div>

                <div className="space-body">
                  <div>
                    <span className="space-num">ZONE {space.index}</span>
                    <div>
                      <span className="space-mood">{space.mood}</span>
                    </div>
                    <h3 className="serif">{space.name}</h3>
                    <p>{space.description}</p>
                  </div>

                  <div>
                    <div className="space-facts">
                      <span>
                        <strong>Capacity:</strong> {space.capacity}
                      </span>
                      <span>
                        <strong>Best for:</strong> {space.bestFor}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-saffron"
                      style={{ marginTop: '1.1rem', width: '100%' }}
                      onClick={() =>
                        onSelectSpace({
                          spaceSlug: space.slug,
                          type: space.defaultType,
                        })
                      }
                    >
                      Book this space <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
