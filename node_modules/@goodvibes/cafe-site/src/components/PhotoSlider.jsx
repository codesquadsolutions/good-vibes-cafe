import { useEffect, useState } from 'react';

export default function PhotoSlider({ slides, interval = 2000, className = '', slideClassName = '' }) {
  const [index, setIndex] = useState(0);
  const count = slides.length;

  useEffect(() => {
    if (count < 2) return undefined;
    const id = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, interval);
    return () => window.clearInterval(id);
  }, [count, interval]);

  return (
    <div className={`photo-slider ${className}`.trim()}>
      {slides.map((slide, i) => (
        <img
          key={slide.src}
          src={slide.src}
          alt={i === index ? slide.alt : ''}
          aria-hidden={i !== index}
          className={`photo-slide ${slideClassName} ${i === index ? 'is-active' : ''}`.trim()}
          loading={i === 0 ? 'eager' : 'lazy'}
        />
      ))}

      <div className="photo-slider-dots" role="group" aria-label="Choose photo">
        {slides.map((slide, i) => (
          <button
            key={slide.src}
            type="button"
            aria-label={`Show photo ${i + 1}`}
            aria-current={i === index}
            className={i === index ? 'is-on' : ''}
            onClick={() => setIndex(i)}
          />
        ))}
      </div>
    </div>
  );
}
