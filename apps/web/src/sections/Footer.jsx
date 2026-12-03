import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import Wordmark from '../components/Wordmark';
import { ADDRESS, EMAIL, HOURS, NAV, PHONE_LABEL, PHONE_TEL } from '../data/site';
import '../components/wordmark.css';
import './footer.css';

export default function Footer() {
  return (
    <footer id="visit" className="footer">
      <div className="container footer-grid">
        <div>
          <a href="#hero" className="footer-brand">
            <Wordmark />
          </a>
          <p>Thin-crust pizza, pasta, coffee and a table on Bogadi Main Road.</p>
        </div>

        <nav aria-label="Footer">
          <p className="footer-label">Explore</p>
          <a href="#hero">Our food story</a>
          <a href="#craft">{NAV[0].label}</a>
          <a href="#experience">The cafe</a>
          <a href="#menu">{NAV[1].label}</a>
        </nav>

        <div>
          <p className="footer-label">Visit</p>
          <p className="footer-line">
            <MapPin />
            <a href={ADDRESS.maps} target="_blank" rel="noreferrer">
              {ADDRESS.lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </a>
          </p>
          <p className="footer-line">
            <Clock />
            <span>
              {HOURS.label}
              <span>{HOURS.value}</span>
            </span>
          </p>
        </div>

        <div>
          <p className="footer-label">Contact</p>
          <p className="footer-line">
            <Phone />
            <a href={`tel:${PHONE_TEL}`}>{PHONE_LABEL}</a>
          </p>
          <p className="footer-line">
            <Mail />
            <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
          </p>
        </div>
      </div>
      <div className="container footer-base">
        <p>© {new Date().getFullYear()} The Cafe Good Vibes, Mysuru.</p>
      </div>
    </footer>
  );
}
