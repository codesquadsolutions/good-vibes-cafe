import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Clock3, RotateCcw } from 'lucide-react';
import { adminApi } from './lib/api';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function istYmd(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function shiftYmd(ymd, days) {
  const d = new Date(`${ymd}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return istYmd(d);
}

function hourLabel(h) {
  const suffix = h >= 12 ? 'p' : 'a';
  return `${h % 12 || 12}${suffix}`;
}

function shortDate(ymd) {
  return new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function when(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const PRESETS = [
  { key: 'today', label: 'Today', range: (t) => [t, t] },
  { key: 'yesterday', label: 'Yesterday', range: (t) => [shiftYmd(t, -1), shiftYmd(t, -1)] },
  { key: '7d', label: 'Last 7 days', range: (t) => [shiftYmd(t, -6), t] },
  { key: '30d', label: 'Last 30 days', range: (t) => [shiftYmd(t, -29), t] },
  { key: 'month', label: 'This month', range: (t) => [`${t.slice(0, 7)}-01`, t] },
];

function BarChart({ rows, valueKey, labelFor, formatValue, emptyLabel }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey] || 0));
  if (!rows.some((r) => r[valueKey] > 0)) return <p className="muted">{emptyLabel}</p>;
  return (
    <div className="rep-bars" role="img" aria-label="Bar chart">
      {rows.map((row, i) => {
        const value = row[valueKey] || 0;
        return (
          <div key={i} className="rep-bar" title={`${labelFor(row)} · ${formatValue(value)}`}>
            <span className="rep-bar-fill" style={{ '--h': `${(value / max) * 100}%`, '--i': i }} />
            <span className="rep-bar-label">{labelFor(row)}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ReportsPanel({ onError }) {
  const today = istYmd();
  const [preset, setPreset] = useState('7d');
  const [from, setFrom] = useState(shiftYmd(today, -6));
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    adminApi
      .reports(from, to)
      .then((res) => alive && setData(res))
      .catch((err) => alive && onError?.(err instanceof Error ? err.message : 'Could not load reports'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const applyPreset = (key) => {
    const p = PRESETS.find((x) => x.key === key);
    if (!p) return;
    const [f, t] = p.range(today);
    setPreset(key);
    setFrom(f);
    setTo(t);
  };

  const s = data?.summary;
  const hours = useMemo(() => {
    const rows = data?.byHour || [];
    const active = rows.filter((r) => r.bills > 0).map((r) => r.hour);
    if (!active.length) return rows.slice(8, 23);
    const lo = Math.max(0, Math.min(...active) - 1);
    const hi = Math.min(23, Math.max(...active) + 1);
    return rows.slice(lo, hi + 1);
  }, [data]);

  const paymentRows = data
    ? [
        ['Cash', data.payments.cash],
        ['UPI', data.payments.upi],
        ['Card', data.payments.card],
        ['Other', data.payments.other],
      ].filter(([, v]) => v > 0)
    : [];
  const paymentTotal = paymentRows.reduce((sum, [, v]) => sum + v, 0) || 1;
  const topMax = Math.max(1, ...(data?.topItems || []).map((i) => i.qty));

  return (
    <section className="page-section reports-page">
      <div className="stage-top">
        <div>
          <p className="kicker">{from === to ? shortDate(from) : `${shortDate(from)} → ${shortDate(to)}`}</p>
          <h2 style={{ margin: '4px 0 0' }}>Reports</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Sales by hour and day, best sellers, payment mix, voids and kitchen speed.
          </p>
        </div>
        <div className="today-filters">
          <div className="seg-control rep-presets">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" className={preset === p.key ? 'active' : ''} onClick={() => applyPreset(p.key)}>
                {p.label}
              </button>
            ))}
          </div>
          <label className="field">
            <span>From</span>
            <input
              className="input"
              type="date"
              value={from}
              max={to}
              onChange={(e) => {
                setPreset('');
                setFrom(e.target.value || today);
              }}
            />
          </label>
          <label className="field">
            <span>To</span>
            <input
              className="input"
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(e) => {
                setPreset('');
                setTo(e.target.value || today);
              }}
            />
          </label>
        </div>
      </div>

      {loading && !data ? (
        <div className="empty-state panel">Crunching numbers…</div>
      ) : !data ? null : (
        <div className={`rep-body ${loading ? 'is-loading' : ''}`}>
          <div className="today-summary-grid">
            <article className="panel today-tile">
              <span className="kicker">Revenue</span>
              <strong>{money(s.revenue)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Bills</span>
              <strong>{s.bills}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Avg bill</span>
              <strong>{money(s.avgBill)}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Peak hour</span>
              <strong>{s.peakHour == null ? '—' : `${hourLabel(s.peakHour)}–${hourLabel((s.peakHour + 1) % 24)}`}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Avg prep</span>
              <strong>{s.avgPrepMinutes == null ? '—' : `${s.avgPrepMinutes} min`}</strong>
            </article>
            <article className="panel today-tile">
              <span className="kicker">Happy hour given</span>
              <strong>{money(s.happyHourSavings)}</strong>
            </article>
          </div>

          <div className="rep-grid">
            <article className="panel rep-card rep-wide">
              <header>
                <h3>
                  <Clock3 size={16} /> Sales by hour
                </h3>
                <span className="muted">Revenue by time of payment</span>
              </header>
              <BarChart
                rows={hours}
                valueKey="revenue"
                labelFor={(r) => hourLabel(r.hour)}
                formatValue={money}
                emptyLabel="No paid bills in this range."
              />
            </article>

            {data.byDay.length > 1 && (
              <article className="panel rep-card rep-wide">
                <header>
                  <h3>
                    <BarChart3 size={16} /> Sales by day
                  </h3>
                  <span className="muted">
                    {data.byDay.length} trading days · best {money(Math.max(...data.byDay.map((d) => d.revenue)))}
                  </span>
                </header>
                <BarChart
                  rows={data.byDay}
                  valueKey="revenue"
                  labelFor={(r) => shortDate(r.date)}
                  formatValue={money}
                  emptyLabel="No sales."
                />
              </article>
            )}

            <article className="panel rep-card">
              <header>
                <h3>Top items</h3>
                <span className="muted">By quantity sold</span>
              </header>
              {data.topItems.length === 0 ? (
                <p className="muted">Nothing sold yet.</p>
              ) : (
                <ol className="rep-top">
                  {data.topItems.map((item, i) => (
                    <li key={item.name}>
                      <span className="rep-top-rank">{i + 1}</span>
                      <span className="rep-top-name">
                        {item.name}
                        <span className="rep-top-bar" style={{ '--w': `${(item.qty / topMax) * 100}%` }} />
                      </span>
                      <span className="rep-top-qty">×{item.qty}</span>
                      <span className="rep-top-rev">{money(item.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {data.slowItems.length > 0 && (
                <p className="muted rep-slow">
                  Slow movers: {data.slowItems.map((i) => `${i.name} (×${i.qty})`).join(', ')}
                </p>
              )}
            </article>

            <article className="panel rep-card">
              <header>
                <h3>Payment mix</h3>
                <span className="muted">
                  Dine-in {money(s.dineIn)} · Takeaway {money(s.takeaway)}
                </span>
              </header>
              {paymentRows.length === 0 ? (
                <p className="muted">No payments.</p>
              ) : (
                <>
                  <div className="rep-stack" aria-hidden="true">
                    {paymentRows.map(([label, v]) => (
                      <span key={label} className={`rep-stack-${label.toLowerCase()}`} style={{ flexGrow: v }} />
                    ))}
                  </div>
                  <ul className="rep-legend">
                    {paymentRows.map(([label, v]) => (
                      <li key={label}>
                        <i className={`rep-stack-${label.toLowerCase()}`} />
                        {label} <strong>{money(v)}</strong>
                        <span className="muted">{Math.round((v / paymentTotal) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <dl className="rep-dl">
                <div>
                  <dt>Discounts</dt>
                  <dd>{money(s.discounts)}</dd>
                </div>
                <div>
                  <dt>Tips</dt>
                  <dd>{money(s.tips)}</dd>
                </div>
                <div>
                  <dt>Covers</dt>
                  <dd>{s.covers || '—'}</dd>
                </div>
              </dl>
            </article>

            <article className="panel rep-card">
              <header>
                <h3>
                  <RotateCcw size={16} /> Voids & cancellations
                </h3>
                <span className="muted">
                  {s.voids} void{s.voids === 1 ? '' : 's'} ({money(s.voidValue)}) · {s.cancelledOrders} cancelled order
                  {s.cancelledOrders === 1 ? '' : 's'} ({money(s.cancelledValue)})
                </span>
              </header>
              {data.voids.length === 0 && data.cancelled.length === 0 ? (
                <p className="muted">Clean — nothing voided or cancelled.</p>
              ) : (
                <ul className="rep-list">
                  {data.voids.slice(0, 8).map((v) => (
                    <li key={v.id}>
                      <strong>Bill {v.billNo}</strong>
                      <span>{money(v.amount)}</span>
                      <small className="muted">
                        {when(v.voidedAt)} · {v.reason || 'no reason'}
                      </small>
                    </li>
                  ))}
                  {data.cancelled.slice(0, 8).map((o) => (
                    <li key={o.id}>
                      <strong>Order #{o.number}</strong>
                      <span>{money(o.total)}</span>
                      <small className="muted">
                        {when(o.cancelledAt)}
                        {o.tableNumber ? ` · Table ${o.tableNumber}` : ''}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            {data.lowStock.length > 0 && (
              <article className="panel rep-card">
                <header>
                  <h3>
                    <AlertTriangle size={16} /> Reorder now
                  </h3>
                  <span className="muted">Stock at or below its reorder level</span>
                </header>
                <ul className="rep-list">
                  {data.lowStock.map((item) => (
                    <li key={item.id}>
                      <strong>{item.name}</strong>
                      <span>
                        {item.onHand} {item.unit}
                      </span>
                      <small className="muted">reorder at {item.reorderLevel}</small>
                    </li>
                  ))}
                </ul>
              </article>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
