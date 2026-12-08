import { useEffect, useMemo, useState } from 'react';
import { Ban, RefreshCw } from 'lucide-react';
import { adminApi } from './lib/api';

/** Mirrors booking-app catalog keys for 86 board */
const CATALOG = [
  { key: 'espresso', name: 'Espresso' },
  { key: 'cappuccino', name: 'Cappuccino' },
  { key: 'latte', name: 'Café Latte' },
  { key: 'filter', name: 'Filter Coffee' },
  { key: 'mocha', name: 'Mocha' },
  { key: 'coldcoffee', name: 'Cold Coffee' },
  { key: 'lemonade', name: 'Fresh Lemonade' },
  { key: 'mojito', name: 'Mint Mojito' },
  { key: 'icedtea', name: 'Peach Iced Tea' },
  { key: 'smoothie', name: 'Berry Smoothie' },
  { key: 'mango', name: 'Mango Shake' },
  { key: 'sandwich', name: 'Grilled Veg Sandwich' },
  { key: 'maggi', name: 'Cheese Maggi' },
  { key: 'fries', name: 'Peri Peri Fries' },
  { key: 'burger', name: 'Crispy Veg Burger' },
  { key: 'wrap', name: 'Paneer Tikka Wrap' },
  { key: 'garlic', name: 'Cheesy Garlic Bread' },
  { key: 'brownie', name: 'Walnut Brownie' },
  { key: 'cheesecake', name: 'Blueberry Cheesecake' },
  { key: 'margherita', name: 'Margherita pizza' },
  { key: 'garden', name: 'Garden Fresh pizza' },
  { key: 'loaded', name: 'Loaded Pepperoni pizza' },
];

export default function EightySixPanel({ onError }) {
  const [holds, setHolds] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingHold, setSavingHold] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const holdsRes = await adminApi.catalogHolds();
      const map = {};
      (holdsRes.holds || []).forEach((h) => {
        map[h.key] = h;
      });
      setHolds(map);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load 86 board');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const heldCount = useMemo(
    () => CATALOG.filter((item) => holds[item.key]?.held).length,
    [holds],
  );

  const toggleHold = async (item) => {
    const currentlyHeld = Boolean(holds[item.key]?.held);
    setSavingHold(item.key);
    try {
      const res = await adminApi.setCatalogHold(item.key, {
        key: item.key,
        name: item.name,
        held: !currentlyHeld,
      });
      setHolds((prev) => ({ ...prev, [item.key]: res.hold }));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update 86 status');
    } finally {
      setSavingHold('');
    }
  };

  return (
    <section className="page-section eightysix-page">
      <div className="stage-top eightysix-top">
        <div className="greeting">
          <h1 className="page-title">
            <Ban size={18} className="orders-title-icon" aria-hidden="true" />
            86 Board
          </h1>
          <p>Mark sold-out items so they hide on the QR ordering app.</p>
        </div>
        <div className="stage-actions orders-top-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon orders-refresh-btn"
            onClick={load}
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="orders-stats eightysix-stats">
        <div className="stat-card">
          <div>
            <strong>{heldCount}</strong>
            <span>Items 86’d</span>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <strong>{CATALOG.length - heldCount}</strong>
            <span>Available</span>
          </div>
        </div>
      </div>

      <div className="eighty-six-board eighty-six-page-board">
        <header>
          <h2>QR menu items</h2>
          <p>Tap an item to mark it sold out or available again.</p>
        </header>
        {loading ? (
          <div className="empty-state">Loading 86 board…</div>
        ) : (
          <div className="eighty-six-list">
            {CATALOG.map((item) => {
              const held = Boolean(holds[item.key]?.held);
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`eighty-six-item ${held ? 'held' : ''}`}
                  disabled={savingHold === item.key}
                  onClick={() => toggleHold(item)}
                >
                  <span>{item.name}</span>
                  <strong>{held ? '86’d' : 'Available'}</strong>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
