import { useCallback, useEffect, useState } from 'react';
import { Pause, Pencil, Percent, Play, Plus, Trash2, X } from 'lucide-react';
import { adminApi } from './lib/api';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EMPTY_FORM = {
  name: '',
  daysOfWeek: [1, 2, 3, 4, 5],
  startTime: '15:00',
  endTime: '18:00',
  discountPercent: 15,
  categorySlugs: [],
  active: true,
};

function to12h(hm) {
  const [h, m] = String(hm).split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`;
}

function daysLabel(days) {
  if (!days.length || days.length === 7) return 'Every day';
  const sorted = [...days].sort();
  if (sorted.join() === '1,2,3,4,5') return 'Weekdays';
  if (sorted.join() === '0,6') return 'Weekends';
  return sorted.map((d) => DAYS[d]).join(', ');
}

export default function HappyHourPanel({ onError }) {
  const [rules, setRules] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminApi.happyHours();
      setRules(res.rules || []);
      setCategories(res.categories || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load happy hours');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  const categoryName = (slug) => categories.find((c) => c.slug === slug)?.name || slug;

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (rule) => {
    setEditingId(rule.id);
    setForm({
      name: rule.name,
      daysOfWeek: rule.daysOfWeek,
      startTime: rule.startTime,
      endTime: rule.endTime,
      discountPercent: rule.discountPercent,
      categorySlugs: rule.categorySlugs,
      active: rule.active,
    });
    setShowForm(true);
  };

  const toggleDay = (d) =>
    setForm((f) => ({
      ...f,
      daysOfWeek: f.daysOfWeek.includes(d) ? f.daysOfWeek.filter((x) => x !== d) : [...f.daysOfWeek, d].sort(),
    }));

  const toggleCategory = (slug) =>
    setForm((f) => ({
      ...f,
      categorySlugs: f.categorySlugs.includes(slug)
        ? f.categorySlugs.filter((x) => x !== slug)
        : [...f.categorySlugs, slug],
    }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, name: form.name.trim(), discountPercent: Number(form.discountPercent) };
      if (editingId) await adminApi.updateHappyHour(editingId, payload);
      else await adminApi.createHappyHour(payload);
      setShowForm(false);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not save happy hour');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (rule) => {
    try {
      await adminApi.updateHappyHour(rule.id, { active: !rule.active });
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update happy hour');
    }
  };

  const remove = async (rule) => {
    if (!window.confirm(`Delete "${rule.name}"?`)) return;
    try {
      await adminApi.deleteHappyHour(rule.id);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not delete happy hour');
    }
  };

  const liveRules = rules.filter((r) => r.live);

  return (
    <section className="page-section">
      <div className="stage-top">
        <div>
          <p className="kicker">Pricing</p>
          <h2 style={{ margin: '4px 0 0' }}>Happy hour</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Timed discounts applied automatically on the QR menu and the POS. Times are cafe time (IST). If two rules
            overlap, the bigger discount wins.
          </p>
        </div>
        <button type="button" className="btn btn-dark" onClick={openCreate}>
          <Plus size={16} /> New rule
        </button>
      </div>

      <div className={`hh-now panel ${liveRules.length ? 'is-live' : ''}`}>
        <span className="hh-now-icon" aria-hidden="true">
          <Percent size={18} />
        </span>
        {liveRules.length ? (
          <div>
            <strong>Live now: {liveRules.map((r) => `${r.name} (−${r.discountPercent}%)`).join(', ')}</strong>
            <span className="muted">Guests see struck-through prices on the QR menu.</span>
          </div>
        ) : (
          <div>
            <strong>No happy hour running right now</strong>
            <span className="muted">Menu prices are normal.</span>
          </div>
        )}
      </div>

      {showForm && (
        <div className="panel form-panel">
          <div className="panel-head">
            <div>
              <h3>{editingId ? 'Edit rule' : 'New happy hour'}</h3>
              <p>Leave categories empty to discount the whole menu.</p>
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
                  placeholder="e.g. Afternoon coffee break"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </label>
              <label className="field">
                <span>Starts</span>
                <input
                  className="input"
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                  required
                />
              </label>
              <label className="field">
                <span>Ends</span>
                <input
                  className="input"
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                  required
                />
              </label>
              <label className="field">
                <span>Discount %</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="90"
                  value={form.discountPercent}
                  onChange={(e) => setForm((f) => ({ ...f, discountPercent: e.target.value }))}
                  required
                />
              </label>
            </div>
            <div className="field">
              <span>Days (none selected = every day)</span>
              <div className="check-row">
                {DAYS.map((label, d) => (
                  <label key={label} className="check-pill">
                    <input type="checkbox" checked={form.daysOfWeek.includes(d)} onChange={() => toggleDay(d)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <span>Categories</span>
              <div className="check-row">
                {categories.map((cat) => (
                  <label key={cat.slug} className="check-pill">
                    <input
                      type="checkbox"
                      checked={form.categorySlugs.includes(cat.slug)}
                      onChange={() => toggleCategory(cat.slug)}
                    />
                    {cat.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="check-row">
              <label className="check-pill">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                />
                Enabled
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn btn-dark" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create rule'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <div className="empty-state panel">Loading…</div>
      ) : rules.length === 0 ? (
        <div className="empty-state panel">
          <Percent size={28} />
          <h3>No happy hours yet</h3>
          <p>Create one to automatically discount drinks or snacks during quiet hours.</p>
        </div>
      ) : (
        <div className="hh-grid">
          {rules.map((rule) => (
            <article key={rule.id} className={`panel hh-card ${rule.live ? 'is-live' : ''} ${rule.active ? '' : 'is-paused'}`}>
              <div className="hh-card-top">
                <span className="hh-pct">−{rule.discountPercent}%</span>
                {rule.live ? (
                  <span className="badge badge-CONFIRMED">Live now</span>
                ) : !rule.active ? (
                  <span className="badge badge-CANCELLED">Paused</span>
                ) : null}
              </div>
              <h3 className="serif">{rule.name}</h3>
              <p className="hh-when">
                {to12h(rule.startTime)} – {to12h(rule.endTime)} · {daysLabel(rule.daysOfWeek)}
              </p>
              <p className="muted hh-cats">
                {rule.categorySlugs.length ? rule.categorySlugs.map(categoryName).join(', ') : 'Whole menu'}
              </p>
              <div className="hh-actions">
                <button type="button" className="btn btn-outline btn-icon" title="Edit" onClick={() => openEdit(rule)}>
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-icon"
                  title={rule.active ? 'Pause' : 'Enable'}
                  onClick={() => toggleActive(rule)}
                >
                  {rule.active ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button type="button" className="btn btn-danger btn-icon" title="Delete" onClick={() => remove(rule)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
