import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import { adminApi } from './lib/api';

const FIELD_LABELS = {
  name: 'Name',
  code: 'Item no.',
  price: 'Price',
  note: 'Note',
  categoryId: 'Category',
  active: 'Active on site',
  available: 'Available',
  catalogKey: 'QR key',
  gstRate: 'GST %',
  priceIncludesGst: 'Price includes GST',
  hsn: 'HSN',
  stockItemId: 'Linked stock',
  stockPerUnit: 'Uses per serving',
  sortOrder: 'Sort order',
};

const ACTION_LABELS = {
  created: 'Created',
  updated: 'Edited',
  deleted: 'Deleted',
  sold_out: 'Marked out of stock',
  restocked: 'Marked back in stock',
  image_updated: 'Photo uploaded',
  image_removed: 'Photo removed',
};

function formatValue(field, value, lookups) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field === 'price') return `₹${value}`;
  if (field === 'categoryId') return lookups.categories.get(value) || 'Another category';
  if (field === 'stockItemId') return lookups.stock.get(value) || 'Stock item';
  return String(value);
}

function formatWhen(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MenuItemHistory({ item, categories = [], stockOptions = [], onClose }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    adminApi
      .menuItemHistory(item.id)
      .then((res) => alive && setEntries(res.history || []))
      .catch((err) => alive && setError(err instanceof Error ? err.message : 'Could not load history'));
    return () => {
      alive = false;
    };
  }, [item.id]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const lookups = {
    categories: new Map(categories.map((c) => [c.id, c.name])),
    stock: new Map(stockOptions.map((s) => [s.id, s.name])),
  };

  return createPortal(
    <div className="history-scrim" onClick={onClose} role="presentation">
      <aside
        className="history-drawer"
        role="dialog"
        aria-label={`Edit history for ${item.name}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="history-head">
          <div>
            <span className="kicker">
              <History size={13} /> Edit history
            </span>
            <h3>{item.name}</h3>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        {error ? (
          <p className="error-box">{error}</p>
        ) : entries === null ? (
          <p className="muted">Loading…</p>
        ) : entries.length === 0 ? (
          <p className="muted">No changes recorded yet. Edits made from now on will show up here.</p>
        ) : (
          <ol className="history-list">
            {entries.map((entry) => {
              const changes = entry.meta?.changes || {};
              const keys = Object.keys(changes);
              return (
                <li key={entry.id} className={`history-entry history-${entry.action}`}>
                  <div className="history-entry-top">
                    <strong>{ACTION_LABELS[entry.action] || entry.action}</strong>
                    <span>{formatWhen(entry.createdAt)}</span>
                  </div>
                  <span className="history-who">by {entry.userName || 'Unknown'}</span>
                  {keys.length > 0 && (
                    <ul className="history-changes">
                      {keys.map((field) => (
                        <li key={field}>
                          <span className="history-field">{FIELD_LABELS[field] || field}</span>
                          <span className="history-from">{formatValue(field, changes[field].from, lookups)}</span>
                          <span aria-hidden="true">→</span>
                          <span className="history-to">{formatValue(field, changes[field].to, lookups)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {entry.action === 'created' && entry.meta?.price != null && (
                    <span className="history-who">Added at ₹{entry.meta.price}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </aside>
    </div>,
    document.body,
  );
}
