import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { gsap, useGSAP } from '../lib/gsap';
import { REAL_PHOTOS, SPACES } from '../data/cafeData';
import { api } from '../lib/api';
import PhotoSlider from './PhotoSlider';

function capacityLabel(space) {
  const min = Number(space.minGuests) || 1;
  return min > 1 ? `${min} to ${space.capacity} guests` : `Up to ${space.capacity} guests`;
}

/** Admin spaces (DB) + curated photos/copy from cafeData for slugs we have assets for. */
function toDisplaySpaces(apiSpaces) {
  return apiSpaces.map((space, i) => {
    const curated = SPACES.find((s) => s.slug === space.slug);
    const index = String(i + 1).padStart(2, '0');

    if (curated) {
      return {
        ...curated,
        index,
        name: space.name || curated.name,
        mood: space.tagline || curated.mood,
        capacity: capacityLabel(space),
      };
    }

    const photo = REAL_PHOTOS[i % REAL_PHOTOS.length];
    const inset = REAL_PHOTOS[(i + 1) % REAL_PHOTOS.length];
    const tableCount = space.tables?.length || 0;

    return {
      slug: space.slug,
      index,
      name: space.name,
      mood: space.tagline,
      capacity: capacityLabel(space),
      description: `A space for up to ${space.capacity} guests at Good Vibes Cafe, Bhogadi${
        tableCount ? `, with ${tableCount} table${tableCount === 1 ? '' : 's'} ready to reserve` : ''
      }. Pick a slot and we'll have it set up for you.`,
      mainImg: photo.src,
      mainImgSmall: photo.srcSmall,
      secondaryImg: inset.srcSmall,
      alt: `${space.name} at Good Vibes Cafe`,
      secondaryAlt: inset.alt,
      bestFor: space.bookableForEvents
        ? 'Tables, celebrations, meetings & events'
        : 'Table reservations',
      defaultType: 'TABLE',
    };
  });
}

export default function SpaceWalkthrough({ onSelectSpace }) {
  const sectionRef = useRef(null);
  const pinnedRef = useRef(null);
  const trackRef = useRef(null);
  const progressRef = useRef(null);
  const [spaces, setSpaces] = useState(SPACES);

  useEffect(() => {
    api
      .getSpaces()
      .then((res) => {
        if (Array.isArray(res?.spaces) && res.spaces.length > 0) {
          setSpaces(toDisplaySpaces(res.spaces));
        }
      })
      .catch(() => {
        // keep static SPACES fallback
      });
  }, []);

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
    { scope: sectionRef, dependencies: [spaces], revertOnUpdate: true },
  );

  return (
    <section id="spaces" className="spaces-stage" ref={sectionRef}>
      <div className="spaces-pinned" ref={pinnedRef}>
        <div className="wrap spaces-header">
          <div>
            <p className="kicker kicker-light">
              Step inside · {spaces.length} real {spaces.length === 1 ? 'space' : 'spaces'}
            </p>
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
            {spaces.map((space) => (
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
