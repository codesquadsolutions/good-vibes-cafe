import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import Wordmark from './Wordmark';
import { NAV, PHONE_TEL } from '../data/site';
import './wordmark.css';
import './button.css';
import './header.css';

export default function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header className={`header${scrolled ? ' is-scrolled' : ''}`}>
      <div className="header-bar">
        <a href="#hero" className="header-brand" onClick={close}>
          <Wordmark />
        </a>

        <nav className="header-nav" aria-label="Primary">
          {NAV.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>

        <div className="header-actions">
          <a className="btn btn-solid header-cta" href={`tel:${PHONE_TEL}`}>
            Order Now
          </a>
          <button
            className="header-toggle"
            type="button"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X /> : <Menu />}
            <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" className="mobile-nav" aria-label="Mobile">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} onClick={close}>
              {item.label}
            </a>
          ))}
          <a className="btn btn-solid" href={`tel:${PHONE_TEL}`} onClick={close}>
            Order Now
          </a>
        </nav>
      )}
    </header>
  );
}
