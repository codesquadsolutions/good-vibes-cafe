import { REAL_PHOTOS } from '../data/cafeData';
import '../styles/real-gallery.css';

export default function RealPhotoGallery() {
  return (
    <section id="gallery" className="section real-gallery-section">
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="kicker">As it really looks</p>
            <h2 className="serif section-title">Straight from our floor</h2>
          </div>
          <p className="section-sub">
            No filters, no stock photos. Here is the yellow hall, the patisserie counter, and the
            doorway you will walk through when you visit us in Bhogadi.
          </p>
        </div>

        <div className="real-gallery">
          {REAL_PHOTOS.map((photo) => (
            <figure
              key={photo.src}
              className={`real-photo ${photo.featured ? 'real-photo-featured' : ''}`.trim()}
            >
              <img
                src={photo.src}
                srcSet={`${photo.srcSmall} 800w, ${photo.src} 1600w`}
                sizes={
                  photo.featured
                    ? '(max-width: 720px) 100vw, 60vw'
                    : '(max-width: 720px) 100vw, 30vw'
                }
                alt={photo.alt}
                loading="lazy"
              />
              <figcaption>{photo.caption}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
