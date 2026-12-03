import { ArrowUp } from 'lucide-react';
import { scrollTo } from '../lib/scrollTo';
import './floating-order.css';

export default function FloatingOrder() {
  return (
    <button
      type="button"
      className="floating-order"
      aria-label="Back to top"
      onClick={() => scrollTo(0)}
    >
      <ArrowUp />
    </button>
  );
}
