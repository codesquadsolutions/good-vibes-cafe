import { useEffect, useMemo, useState } from 'react';
import { Ban } from 'lucide-react';
import { adminApi } from './lib/api';

export default function EightySixPanel({ onError }) {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [q, setQ] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const res = await adminApi.menuCategories();
      setCategories(res.categories || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load 86 board');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const items = useMemo(() => {
    const rows = [];
    for (const cat of categories) {
      for (const item of cat.items || []) {
        if (item.active === false) continue;
        rows.push({
          ...item,
          categoryName: cat.name,
          categoryId: cat.id,
        });
      }
    }
    return rows;
  }, [categories]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => {
      const hay = `${item.name || ''} ${item.categoryName || ''} ${item.note || ''}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [items, q]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of filtered) {
      const key = item.categoryId || 'other';
      if (!map.has(key)) {
        map.set(key, { id: key, name: item.categoryName || 'Menu', items: [] });
      }
      map.get(key).items.push(item);
    }
    return [...map.values()];
  }, [filtered]);

  const heldCount = useMemo(
    () => items.filter((item) => item.available === false).length,
    [items],
  );

  const toggleAvailable = async (item) => {
    const nextAvailable = item.available === false;
    setSavingId(item.id);
    try {
      const res = await adminApi.updateMenuItem(item.id, { available: nextAvailable });
      setCategories((prev) =>
        prev.map((cat) => ({
          ...cat,
          items: (cat.items || []).map((row) =>
            row.id === item.id ? { ...row, ...res.item, available: res.item.available } : row,
          ),
        })),
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update 86 status');
    } finally {
      setSavingId('');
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
          <p>Mark sold-out menu items so they hide on billing and QR ordering.</p>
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
            <strong>{items.length - heldCount}</strong>
            <span>Available</span>
          </div>
        </div>
        <div className="stat-card">
          <div>
            <strong>{items.length}</strong>
            <span>Menu items</span>
          </div>
        </div>
      </div>

      <div className="eighty-six-board eighty-six-page-board">
        <header className="eighty-six-board-head">
          <div>
            <h2>All menu items</h2>
            <p>Tap an item to mark it sold out or available again.</p>
          </div>
          <input
            type="search"
            className="eighty-six-search"
            placeholder="Search menu…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search menu items"
          />
        </header>

        {loading ? (
          <div className="empty-state">Loading 86 board…</div>
        ) : !items.length ? (
          <div className="empty-state">No active menu items yet. Add items under Menu.</div>
        ) : !filtered.length ? (
          <div className="empty-state">No items match “{q.trim()}”.</div>
        ) : (
          <div className="eighty-six-groups">
            {grouped.map((group) => (
              <section key={group.id} className="eighty-six-group">
                <h3>{group.name}</h3>
                <div className="eighty-six-list">
                  {group.items.map((item) => {
                    const held = item.available === false;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`eighty-six-item ${held ? 'held' : ''}`}
                        disabled={savingId === item.id}
                        onClick={() => toggleAvailable(item)}
                      >
                        <span>
                          {item.name}
                          {item.price != null ? (
                            <em className="eighty-six-price">
                              ₹{Number(item.price).toLocaleString('en-IN')}
                            </em>
                          ) : null}
                        </span>
                        <strong>{held ? '86’d' : 'Available'}</strong>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
