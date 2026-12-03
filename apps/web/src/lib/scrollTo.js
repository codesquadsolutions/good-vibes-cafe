let scroller = null;

export function bindScroller(instance) {
  scroller = instance;
}

export function scrollTo(target) {
  if (scroller) {
    scroller.scrollTo(target, { duration: 1.15 });
    return;
  }
  const top = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top, behavior: 'smooth' });
}
