import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, History, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { adminApi } from './lib/api';
import { useLiveRefresh } from './lib/realtime';

const EMPTY_FORM = { name: '', unit: 'pcs', onHand: '', reorderLevel: '', active: true };

const REASONS = [
  { value: 'restock', label: 'Restock', hint: 'Delivery received — adds to stock' },
  { value: 'wastage', label: 'Wastage', hint: 'Spilt, spoilt or expired — removes from stock' },
  { value: 'count', label: 'Stock count', hint: 'Set on hand to what you counted' },
  { value: 'adjust', label: 'Adjust ±', hint: 'Positive adds, negative removes' },
];

const REASON_LABELS = {
  opening: 'Opening stock',
  sale: 'Sold',
  sale_reversal: 'Order cancelled',
  restock: 'Restock',
  wastage: 'Wastage',
  count: 'Stock count',
  adjust: 'Adjustment',
};

function qty(n) {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
}

function when(iso) {
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function InventoryPanel({ onError, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adjusting, setAdjusting] = useState(null);
  const [adjust, setAdjust] = useState({ reason: 'restock', amount: '', note: '' });
  const [movementsFor, setMovementsFor] = useState(null);
  const [movements, setMovements] = useState([]);

  const load = useCallback(
    async ({ silent } = {}) => {
      try {
        if (!silent) setLoading(true);
        const res = await adminApi.inventory();
        setItems(res.items || []);
      } catch (err) {
        if (!silent) onError?.(err instanceof Error ? err.message : 'Could not load inventory');
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  useLiveRefresh(() => load({ silent: true }), {
    types: ['order.created', 'order.updated', 'session.updated', 'stock.low', 'menu.updated'],
    fastMs: 30000,
    slowMs: 120000,
  });

  const lowCount = items.filter((i) => i.low).length;
  const outCount = items.filter((i) => i.out).length;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'low' && !item.low) return false;
      if (filter === 'inactive' && item.active) return false;
      if (!q) return true;
      return `${item.name} ${item.menuItems.map((m) => m.name).join(' ')}`.toLowerCase().includes(q);
    });
  }, [items, search, filter]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (item) => {
    setEditingId(item.id);
    setForm({
      name: item.name,
      unit: item.unit,
      onHand: String(item.onHand),
      reorderLevel: String(item.reorderLevel),
      active: item.active,
    });
    setShowForm(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        unit: form.unit.trim() || 'pcs',
        reorderLevel: Number(form.reorderLevel) || 0,
        active: form.active,
      };
      if (editingId) {
        await adminApi.updateStockItem(editingId, payload);
      } else {
        await adminApi.createStockItem({ ...payload, onHand: Number(form.onHand) || 0 });
      }
      setShowForm(false);
      await load({ silent: true });
      onChanged?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not save stock item');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item) => {
    const linked = item.menuItems.length
      ? `\n\n${item.menuItems.length} menu item(s) will stop tracking stock.`
      : '';
    if (!window.confirm(`Delete "${item.name}" and its stock history?${linked}`)) return;
    try {
      await adminApi.deleteStockItem(item.id);
      await load({ silent: true });
      onChanged?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not delete stock item');
    }
  };

  const openAdjust = (item, reason = 'restock') => {
    setAdjusting(item);
    setAdjust({ reason, amount: reason === 'count' ? String(item.onHand) : '', note: '' });
  };

  const submitAdjust = async (e) => {
    e.preventDefault();
    if (!adjusting) return;
    const amount = Number(adjust.amount);
    if (!Number.isFinite(amount) || (adjust.reason !== 'count' && amount === 0)) {
      onError?.('Enter a quantity');
      return;
    }
    setSaving(true);
    try {
      await adminApi.adjustStock(adjusting.id, {
        reason: adjust.reason,
        amount,
        note: adjust.note.trim() || null,
      });
      setAdjusting(null);
      await load({ silent: true });
      onChanged?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not adjust stock');
    } finally {
      setSaving(false);
    }
  };

  const openMovements = async (item) => {
    setMovementsFor(item);
    setMovements([]);
    try {
      const res = await adminApi.stockMovements(item.id);
      setMovements(res.movements || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load stock history');
    }
  };

  const adjustPreview = (() => {
    if (!adjusting) return null;
    const amount = Number(adjust.amount) || 0;
    if (adjust.reason === 'count') return amount;
    if (adjust.reason === 'wastage') return adjusting.onHand - Math.abs(amount);
    if (adjust.reason === 'restock') return adjusting.onHand + Math.abs(amount);
    return adjusting.onHand + amount;
  })();

  return (
    <section className="page-section inventory-page">
      <div className="stage-top">
        <div>
          <p className="kicker">Back of house</p>
          <h2 style={{ margin: '4px 0 0' }}>Inventory</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Link stock to menu items and it is drawn down automatically when orders go in. Items that run out are
            hidden from the QR menu and the POS.
          </p>
        </div>
        <button type="button" className="btn btn-dark" onClick={openCreate}>
          <Plus size={16} /> Add stock item
        </button>
      </div>

      <div className="today-summary-grid inv-summary">
        <article className="panel today-tile">
          <span className="kicker">Tracked items</span>
          <strong>{items.filter((i) => i.active).length}</strong>
        </article>
        <button type="button" className={`panel today-tile inv-tile-btn ${lowCount ? 'warn' : ''}`} onClick={() => setFilter('low')}>
          <span className="kicker">Low / reorder</span>
          <strong>{lowCount}</strong>
        </button>
        <article className={`panel today-tile ${outCount ? 'danger' : ''}`}>
          <span className="kicker">Out of stock</span>
          <strong>{outCount}</strong>
        </article>
      </div>

      {showForm && (
        <div className="panel form-panel">
          <div className="panel-head">
            <div>
              <h3>{editingId ? 'Edit stock item' : 'New stock item'}</h3>
              <p>{editingId ? 'Use Restock / Count to change the quantity.' : 'Opening quantity is logged as the first movement.'}</p>
            </div>
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowForm(false)} aria-label="Close form">
              <X size={16} />
            </button>
          </div>
          <form className="form-stack" onSubmit={save}>
            <div className="field-grid">
              <label className="field field-span-2">
                <span>Name</span>
                <input
                  className="input"
                  placeholder="e.g. Milk, Pizza base, Coffee beans"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </label>
              <label className="field">
                <span>Unit</span>
                <input
                  className="input"
                  list="inv-units"
                  value={form.unit}
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                />
                <datalist id="inv-units">
                  {['pcs', 'L', 'ml', 'kg', 'g', 'portions', 'packs'].map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </label>
              {!editingId && (
                <label className="field">
                  <span>Opening quantity</span>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    value={form.onHand}
                    onChange={(e) => setForm((f) => ({ ...f, onHand: e.target.value }))}
                  />
                </label>
              )}
              <label className="field">
                <span>Reorder at</span>
                <input
                  className="input"
                  type="number"
                  step="any"
                  min="0"
                  value={form.reorderLevel}
                  onChange={(e) => setForm((f) => ({ ...f, reorderLevel: e.target.value }))}
                />
              </label>
            </div>
            <div className="check-row">
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                />
                Tracking on
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn btn-dark" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="panel">
        <div className="inv-toolbar">
          <label className="inv-search">
            <Search size={15} />
            <input
              className="input"
              placeholder="Search stock or linked menu items"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <div className="seg-control">
            {[
              ['all', 'All'],
              ['low', `Low (${lowCount})`],
              ['inactive', 'Paused'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={filter === key ? 'active' : ''}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="muted">Loading stock…</p>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <Boxes size={28} />
            <h3>{items.length ? 'Nothing matches' : 'No stock items yet'}</h3>
            <p>
              {items.length
                ? 'Try another filter.'
                : 'Add items like milk or pizza bases, then link them from Menu → edit item → Linked stock.'}
            </p>
          </div>
        ) : (
          <ul className="inv-list">
            {visible.map((item) => {
              const pct = item.reorderLevel > 0 ? Math.min(100, (item.onHand / (item.reorderLevel * 3)) * 100) : item.onHand > 0 ? 100 : 0;
              return (
                <li key={item.id} className={`inv-row ${item.out ? 'is-out' : item.low ? 'is-low' : ''} ${item.active ? '' : 'is-paused'}`}>
                  <div className="inv-main">
                    <div className="inv-title">
                      <strong className="serif">{item.name}</strong>
                      {item.out ? (
                        <span className="badge badge-CANCELLED">Out</span>
                      ) : item.low ? (
                        <span className="badge badge-PENDING">
                          <AlertTriangle size={11} /> Reorder
                        </span>
                      ) : null}
                      {!item.active && <span className="badge">Paused</span>}
                    </div>
                    <div className="inv-meter" aria-hidden="true">
                      <span style={{ width: `${Math.max(2, pct)}%` }} />
                    </div>
                    <div className="inv-meta">
                      <span>
                        <b>{qty(item.onHand)}</b> {item.unit} on hand
                      </span>
                      <span>reorder at {qty(item.reorderLevel)}</span>
                      {item.menuItems.length > 0 && (
                        <span title={item.menuItems.map((m) => `${m.name} (${qty(m.stockPerUnit)} each)`).join(', ')}>
                          used by {item.menuItems.map((m) => m.name).slice(0, 3).join(', ')}
                          {item.menuItems.length > 3 ? ` +${item.menuItems.length - 3}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="inv-actions">
                    <button type="button" className="btn btn-bamboo" onClick={() => openAdjust(item, 'restock')}>
                      <Plus size={14} /> Restock
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => openAdjust(item, 'wastage')}>
                      <Minus size={14} /> Waste
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => openAdjust(item, 'count')}>
                      Count
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon" title="Stock history" onClick={() => openMovements(item)}>
                      <History size={15} />
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon" title="Edit" onClick={() => openEdit(item)}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="btn btn-danger btn-icon" title="Delete" onClick={() => remove(item)}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {adjusting && (
        <div className="history-scrim" onClick={() => setAdjusting(null)} role="presentation">
          <form className="inv-adjust panel" onClick={(e) => e.stopPropagation()} onSubmit={submitAdjust}>
            <div className="panel-head">
              <div>
                <h3>{adjusting.name}</h3>
                <p>
                  {qty(adjusting.onHand)} {adjusting.unit} on hand now
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setAdjusting(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="seg-control seg-wrap">
              {REASONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  className={adjust.reason === r.value ? 'active' : ''}
                  onClick={() =>
                    setAdjust((a) => ({
                      ...a,
                      reason: r.value,
                      amount: r.value === 'count' ? String(adjusting.onHand) : '',
                    }))
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
            <p className="muted inv-hint">{REASONS.find((r) => r.value === adjust.reason)?.hint}</p>
            <label className="field">
              <span>{adjust.reason === 'count' ? `Counted (${adjusting.unit})` : `Quantity (${adjusting.unit})`}</span>
              <input
                className="input"
                type="number"
                step="any"
                autoFocus
                value={adjust.amount}
                onChange={(e) => setAdjust((a) => ({ ...a, amount: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Note (optional)</span>
              <input
                className="input"
                placeholder="e.g. Invoice #241, milk turned sour"
                value={adjust.note}
                onChange={(e) => setAdjust((a) => ({ ...a, note: e.target.value }))}
              />
            </label>
            <p className="inv-preview">
              New on hand: <strong>{qty(adjustPreview)} {adjusting.unit}</strong>
            </p>
            <div className="form-actions">
              <button type="submit" className="btn btn-dark" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setAdjusting(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {movementsFor && (
        <div className="history-scrim" onClick={() => setMovementsFor(null)} role="presentation">
          <aside className="history-drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Stock history for ${movementsFor.name}`}>
            <header className="history-head">
              <div>
                <span className="kicker">
                  <History size={13} /> Stock history
                </span>
                <h3>{movementsFor.name}</h3>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setMovementsFor(null)} aria-label="Close">
                <X size={16} />
              </button>
            </header>
            {movements.length === 0 ? (
              <p className="muted">No movements yet.</p>
            ) : (
              <ol className="history-list">
                {movements.map((m) => (
                  <li key={m.id} className="history-entry">
                    <div className="history-entry-top">
                      <strong>{REASON_LABELS[m.reason] || m.reason}</strong>
                      <span className={m.delta < 0 ? 'inv-delta neg' : 'inv-delta pos'}>
                        {m.delta > 0 ? '+' : ''}
                        {qty(m.delta)} {movementsFor.unit}
                      </span>
                    </div>
                    <span className="history-who">
                      {when(m.createdAt)}
                      {m.createdBy ? ` · ${m.createdBy}` : ''}
                    </span>
                    {m.note && <em className="history-who">“{m.note}”</em>}
                  </li>
                ))}
              </ol>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
