import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Lightbulb,
  Minus,
  PackageX,
  TrendingDown,
  TrendingUp,
  Users,
  Utensils,
} from 'lucide-react';
import { adminApi } from './lib/api';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function cafeTodayYmd() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function daysInMonth(year, monthIndex0) {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function monthBounds(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return null;
  const last = daysInMonth(y, m - 1);
  const mm = String(m).padStart(2, '0');
  return {
    from: `${y}-${mm}-01`,
    to: `${y}-${mm}-${String(last).padStart(2, '0')}`,
  };
}

function monthKeyFromRange(from, to) {
  if (!from || !to || from.slice(0, 7) !== to.slice(0, 7)) return '';
  const bounds = monthBounds(from.slice(0, 7));
  if (!bounds) return '';
  return bounds.from === from && bounds.to === to ? from.slice(0, 7) : '';
}

function buildMonthOptions(todayYmd) {
  const [ty, tm] = todayYmd.split('-').map(Number);
  const options = [];
  for (let i = 0; i < 18; i++) {
    const d = new Date(ty, tm - 1 - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const value = `${y}-${String(m).padStart(2, '0')}`;
    const label = d.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    options.push({ value, label });
  }
  return options;
}

function hourLabel(h) {
  return `${h % 12 || 12}${h >= 12 ? 'pm' : 'am'}`;
}

function weekdayName(ymd) {
  return new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long' });
}

function shortDate(ymd) {
  return new Date(`${ymd}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function pctChange(now, before) {
  if (!before) return now ? null : 0;
  return Math.round(((now - before) / before) * 100);
}

function share(part, whole) {
  return whole ? Math.round((part / whole) * 100) : 0;
}

function compareLabel(data) {
  const { compare } = data;
  if (compare.sameWeekday) {
    return `last ${weekdayName(compare.from)}${compare.sameTime ? ' at this time' : ''}`;
  }
  if (compare.previousMonth) {
    const name = new Date(`${compare.from}T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long' });
    return compare.sameTime ? `the same days of ${name}` : name;
  }
  return `${shortDate(compare.from)} → ${shortDate(compare.to)}${compare.sameTime ? ' (same point)' : ''}`;
}

/** Turns the numbers into a short, ordered list of things worth acting on. */
function buildInsights(data) {
  const cur = data.current;
  const prev = data.previous;
  const vs = compareLabel(data);
  const out = [];
  const add = (tone, title, detail) => out.push({ tone, title, detail });

  if (!cur.bills) {
    add('warn', 'No sales yet in this period', prev.bills ? `${vs}: ${money(prev.revenue)} from ${prev.bills} bills.` : '');
  } else {
    const rev = pctChange(cur.revenue, prev.revenue);
    if (rev != null && Math.abs(rev) >= 10) {
      const billsChange = pctChange(cur.bills, prev.bills) ?? 0;
      const avgChange = pctChange(cur.avgBill, prev.avgBill) ?? 0;
      const footfallDriven = Math.abs(billsChange) >= Math.abs(avgChange);
      if (rev < 0) {
        add(
          'bad',
          `Sales down ${Math.abs(rev)}% vs ${vs}`,
          footfallDriven
            ? `Fewer bills (${cur.bills} vs ${prev.bills}). Bring people in: post an offer, nudge bookings, run a happy hour in quiet slots.`
            : `Smaller bills (${money(cur.avgBill)} vs ${money(prev.avgBill)}). Push add-ons, desserts and combos at the counter.`,
        );
      } else {
        add(
          'good',
          `Sales up ${rev}% vs ${vs}`,
          footfallDriven
            ? `More bills (${cur.bills} vs ${prev.bills}). Whatever brought them in is working; keep it going.`
            : `Bigger bills (${money(cur.avgBill)} vs ${money(prev.avgBill)}). Upselling is paying off.`,
        );
      }
    } else if (prev.bills) {
      add('good', `Sales steady vs ${vs}`, `${money(cur.revenue)} now, ${money(prev.revenue)} then.`);
    }

    const given = cur.discounts + cur.happyHourGiven;
    const givenShare = share(given, cur.revenue + given);
    if (givenShare >= 10) {
      add(
        'warn',
        `${givenShare}% of sales given away as discounts`,
        `${money(cur.discounts)} in bill discounts and ${money(cur.happyHourGiven)} in happy hour. Check these are bringing extra guests, not just cutting margin.`,
      );
    }
  }

  const lost = cur.voidValue + cur.cancelledValue;
  if (lost > 0) {
    add(
      lost >= cur.revenue * 0.05 ? 'bad' : 'warn',
      `${money(lost)} lost to voids and cancellations`,
      `${cur.voids} voided bill${cur.voids === 1 ? '' : 's'}, ${cur.cancelledOrders} cancelled order${cur.cancelledOrders === 1 ? '' : 's'}. Review the reasons under Reports.`,
    );
  }

  if (data.lowStock.length) {
    add(
      'bad',
      `Reorder ${data.lowStock.length} stock item${data.lowStock.length === 1 ? '' : 's'}`,
      data.lowStock
        .slice(0, 5)
        .map((s) => `${s.name} (${s.onHand} ${s.unit} left)`)
        .join(', '),
    );
  }

  if (data.soldOut.length) {
    add('warn', `${data.soldOut.length} menu item${data.soldOut.length === 1 ? ' is' : 's are'} marked sold out`, data.soldOut.slice(0, 6).join(', '));
  }

  if (cur.avgPrepMinutes != null && cur.avgPrepMinutes >= 15) {
    add(
      'warn',
      `Kitchen averaging ${cur.avgPrepMinutes} min per order`,
      prev.avgPrepMinutes != null ? `It was ${prev.avgPrepMinutes} min ${vs}. Consider prep ahead or another hand at peak.` : 'Consider prep ahead or another hand at peak.',
    );
  }

  if (cur.bills) {
    const peak = cur.byHour.reduce((best, v, h) => (v > cur.byHour[best] ? h : best), 0);
    const active = cur.byHour.map((v, h) => ({ v, h })).filter((x) => x.v > 0);
    if (active.length >= 3) {
      const first = active[0].h;
      const last = active[active.length - 1].h;
      let quiet = null;
      for (let h = first; h <= last; h++) {
        if (quiet == null || cur.byHour[h] < cur.byHour[quiet]) quiet = h;
      }
      add(
        'info',
        `Busiest at ${hourLabel(peak)}–${hourLabel((peak + 1) % 24)}, quietest at ${hourLabel(quiet)}`,
        `${share(cur.byHour[peak], cur.revenue)}% of sales came in the peak hour. Staff up then; use the quiet hour for a happy hour or prep.`,
      );
    }

    const riser = data.topItems
      .filter((i) => i.qty - i.previousQty >= 3)
      .sort((a, b) => b.qty - b.previousQty - (a.qty - a.previousQty))[0];
    if (riser) {
      add('good', `${riser.name} is picking up`, `${riser.qty} sold vs ${riser.previousQty} ${vs}. Keep it stocked and featured.`);
    }
  }

  const slow = data.notSelling.items;
  if (slow.length) {
    add(
      'info',
      `${slow.length} menu item${slow.length === 1 ? " hasn't" : "s haven't"} sold in ${data.notSelling.days} days`,
      'Reprice, move them up the menu, or drop them to cut waste and prep time.',
    );
  }

  if (cur.bills >= 5) {
    const capture = share(data.guests.identified, cur.bills);
    if (capture < 50) {
      add('info', `Phone captured on only ${capture}% of bills`, 'Ask for a number at billing so you can run repeat-visit offers.');
    }
  }

  const rank = { bad: 0, warn: 1, good: 2, info: 3 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

function Delta({ now, before, invert = false }) {
  const change = pctChange(now, before);
  if (change == null) return <span className="pulse-delta is-flat">new</span>;
  if (change === 0) {
    return (
      <span className="pulse-delta is-flat">
        <Minus size={12} /> 0%
      </span>
    );
  }
  const good = invert ? change < 0 : change > 0;
  return (
    <span className={`pulse-delta ${good ? 'is-good' : 'is-bad'}`}>
      {change > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {Math.abs(change)}%
    </span>
  );
}

function Tile({ label, value, now, before, invert, hint }) {
  return (
    <article className="panel today-tile pulse-tile">
      <span className="label">{label}</span>
      <strong>{value}</strong>
      <span className="pulse-tile-foot">
        <Delta now={now} before={before} invert={invert} />
        {hint ? <small className="muted">{hint}</small> : null}
      </span>
    </article>
  );
}

const TONE_ICON = {
  bad: AlertTriangle,
  warn: AlertTriangle,
  good: CheckCircle2,
  info: Lightbulb,
};

export default function TodayPanel({ onError }) {
  const today = cafeTodayYmd();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const monthOptions = useMemo(() => buildMonthOptions(today), [today]);

  const rangeLabel = useMemo(() => {
    if (month) {
      const opt = monthOptions.find((o) => o.value === month);
      return opt?.label || month;
    }
    if (from === to) {
      if (from === today) return 'Today';
      return from;
    }
    return `${from} → ${to}`;
  }, [from, to, month, monthOptions, today]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    adminApi
      .insights(from, to)
      .then((res) => alive && setData(res))
      .catch((err) => alive && onError?.(err instanceof Error ? err.message : 'Could not load insights'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const applyMonth = (ym) => {
    setMonth(ym);
    if (!ym) return;
    const bounds = monthBounds(ym);
    if (!bounds) return;
    setFrom(bounds.from);
    setTo(bounds.to);
  };

  const onFromChange = (value) => {
    const nextFrom = value || today;
    let nextTo = to;
    if (nextFrom > nextTo) nextTo = nextFrom;
    setFrom(nextFrom);
    setTo(nextTo);
    setMonth(monthKeyFromRange(nextFrom, nextTo));
  };

  const onToChange = (value) => {
    const nextTo = value || today;
    let nextFrom = from;
    if (nextTo < nextFrom) nextFrom = nextTo;
    setFrom(nextFrom);
    setTo(nextTo);
    setMonth(monthKeyFromRange(nextFrom, nextTo));
  };

  const insights = useMemo(() => (data ? buildInsights(data) : []), [data]);

  const hours = useMemo(() => {
    if (!data) return [];
    const cur = data.current.byHour;
    const prev = data.previous.byHour;
    const active = cur.map((v, h) => (v > 0 || prev[h] > 0 ? h : -1)).filter((h) => h >= 0);
    const lo = active.length ? Math.max(0, Math.min(...active) - 1) : 8;
    const hi = active.length ? Math.min(23, Math.max(...active) + 1) : 22;
    const rows = [];
    for (let h = lo; h <= hi; h++) rows.push({ hour: h, now: cur[h], before: prev[h] });
    return rows;
  }, [data]);
  const hourMax = Math.max(1, ...hours.map((r) => Math.max(r.now, r.before)));

  const cur = data?.current;
  const prev = data?.previous;
  const vs = data ? compareLabel(data) : '';
  const itemTotal = data ? data.categories.reduce((sum, c) => sum + c.revenue, 0) || 1 : 1;
  const topMax = data ? Math.max(1, ...data.topItems.map((i) => i.revenue)) : 1;
  const repeatRate = data ? share(data.guests.returning, data.guests.identified) : 0;

  return (
    <section className="page-section pulse-page">
      <div className="stage-top">
        <div>
          <p className="label">{rangeLabel}</p>
          <h2 style={{ margin: '4px 0 0' }}>Business pulse</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {data ? `Compared with ${vs}` : 'How the cafe is doing and what to act on'}
          </p>
        </div>
        <div className="today-filters">
          <label className="field">
            <span>Month</span>
            <select className="select" value={month} onChange={(e) => applyMonth(e.target.value)} aria-label="Month">
              <option value="">Custom range</option>
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input className="input" type="date" value={from} max={to} onChange={(e) => onFromChange(e.target.value)} />
          </label>
          <label className="field">
            <span>To</span>
            <input className="input" type="date" value={to} min={from} onChange={(e) => onToChange(e.target.value)} />
          </label>
        </div>
      </div>

      {loading && !data ? (
        <div className="empty-state panel">Reading the numbers…</div>
      ) : !data ? null : (
        <div className={`rep-body ${loading ? 'is-loading' : ''}`}>
          <div className="today-summary-grid">
            <Tile label="Revenue" value={money(cur.revenue)} now={cur.revenue} before={prev.revenue} hint={`was ${money(prev.revenue)}`} />
            <Tile label="Bills" value={cur.bills} now={cur.bills} before={prev.bills} hint={`was ${prev.bills}`} />
            <Tile label="Avg bill" value={money(cur.avgBill)} now={cur.avgBill} before={prev.avgBill} hint={`was ${money(prev.avgBill)}`} />
            <Tile
              label="Spend / guest"
              value={cur.perCover ? money(cur.perCover) : '—'}
              now={cur.perCover}
              before={prev.perCover}
              hint={cur.covers ? `${cur.covers} dine-in guests` : 'no covers logged'}
            />
            <Tile
              label="Discounts given"
              value={money(cur.discounts + cur.happyHourGiven)}
              now={cur.discounts + cur.happyHourGiven}
              before={prev.discounts + prev.happyHourGiven}
              invert
              hint={`${share(cur.discounts + cur.happyHourGiven, cur.revenue + cur.discounts + cur.happyHourGiven)}% of sales`}
            />
            <Tile
              label="Voids & cancels"
              value={money(cur.voidValue + cur.cancelledValue)}
              now={cur.voidValue + cur.cancelledValue}
              before={prev.voidValue + prev.cancelledValue}
              invert
              hint={`${cur.voids + cur.cancelledOrders} total`}
            />
          </div>

          <div className="rep-grid">
            <article className="panel rep-card rep-wide pulse-actions">
              <header>
                <h3>
                  <Lightbulb size={16} /> Act on this
                </h3>
                <span className="muted">What the numbers are saying</span>
              </header>
              {insights.length === 0 ? (
                <p className="muted">Nothing unusual. Keep doing what you're doing.</p>
              ) : (
                <ul className="pulse-insights">
                  {insights.map((item, i) => {
                    const Icon = TONE_ICON[item.tone];
                    return (
                      <li key={i} className={`is-${item.tone}`} style={{ '--i': i }}>
                        <Icon size={16} />
                        <div>
                          <strong>{item.title}</strong>
                          {item.detail ? <p>{item.detail}</p> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </article>

            <article className="panel rep-card rep-wide">
              <header>
                <h3>
                  <Clock3 size={16} /> Sales by hour
                </h3>
                <span className="muted pulse-legend">
                  <i className="is-now" /> This period <i className="is-before" /> {vs}
                </span>
              </header>
              {!hours.some((r) => r.now || r.before) ? (
                <p className="muted">No sales to chart yet.</p>
              ) : (
                <div className="rep-bars" role="img" aria-label="Sales by hour compared with the previous period">
                  {hours.map((r, i) => (
                    <div
                      key={r.hour}
                      className="rep-bar pulse-bar"
                      title={`${hourLabel(r.hour)} · ${money(r.now)} (was ${money(r.before)})`}
                    >
                      <span className="pulse-bar-pair">
                        <span className="pulse-bar-before" style={{ '--h': `${(r.before / hourMax) * 100}%` }} />
                        <span className="rep-bar-fill" style={{ '--h': `${(r.now / hourMax) * 100}%`, '--i': i }} />
                      </span>
                      <span className="rep-bar-label">{hourLabel(r.hour)}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="panel rep-card">
              <header>
                <h3>
                  <Utensils size={16} /> What earns the money
                </h3>
                <span className="muted">Top items by revenue · arrow vs {vs}</span>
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
                        <span className="rep-top-bar" style={{ '--w': `${(item.revenue / topMax) * 100}%` }} />
                      </span>
                      <span className="rep-top-qty">
                        ×{item.qty}{' '}
                        {item.qty > item.previousQty ? (
                          <TrendingUp size={12} className="pulse-up" />
                        ) : item.qty < item.previousQty ? (
                          <TrendingDown size={12} className="pulse-down" />
                        ) : null}
                      </span>
                      <span className="rep-top-rev">{money(item.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
              {data.categories.length > 0 && (
                <dl className="rep-dl rep-dl-stack">
                  {data.categories.slice(0, 6).map((c) => (
                    <div key={c.name}>
                      <dt>{c.name}</dt>
                      <dd>
                        {money(c.revenue)} <span className="muted">· {share(c.revenue, itemTotal)}%</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </article>

            <article className="panel rep-card">
              <header>
                <h3>
                  <Users size={16} /> Guests
                </h3>
                <span className="muted">Who is coming back</span>
              </header>
              <dl className="rep-dl rep-dl-stack">
                <div>
                  <dt>Guests with a phone on the bill</dt>
                  <dd>
                    {data.guests.identified}{' '}
                    <span className="muted">· {share(data.guests.identified, cur.bills)}% of bills</span>
                  </dd>
                </div>
                <div>
                  <dt>First visit</dt>
                  <dd>{data.guests.new}</dd>
                </div>
                <div>
                  <dt>Came back</dt>
                  <dd>
                    {data.guests.returning} <span className="muted">· {repeatRate}%</span>
                  </dd>
                </div>
                <div>
                  <dt>Dine-in</dt>
                  <dd>
                    {money(cur.dineIn)} <span className="muted">· {share(cur.dineIn, cur.revenue)}%</span>
                  </dd>
                </div>
                <div>
                  <dt>Takeaway</dt>
                  <dd>
                    {money(cur.takeaway)} <span className="muted">· {share(cur.takeaway, cur.revenue)}%</span>
                  </dd>
                </div>
                <div>
                  <dt>Kitchen prep</dt>
                  <dd>{cur.avgPrepMinutes == null ? '—' : `${cur.avgPrepMinutes} min avg`}</dd>
                </div>
              </dl>
            </article>

            <article className="panel rep-card">
              <header>
                <h3>
                  <TrendingDown size={16} /> Not selling
                </h3>
                <span className="muted">
                  On the menu but no orders in the last {data.notSelling.days} days
                </span>
              </header>
              {data.notSelling.items.length === 0 ? (
                <p className="muted">Every item sold at least once. Nice menu.</p>
              ) : (
                <ul className="rep-list">
                  {data.notSelling.items.slice(0, 10).map((item) => (
                    <li key={item.name}>
                      <strong>{item.name}</strong>
                      <span>{money(item.price)}</span>
                      <small className="muted">{item.category}</small>
                    </li>
                  ))}
                  {data.notSelling.items.length > 10 && (
                    <li>
                      <span className="muted">+{data.notSelling.items.length - 10} more</span>
                    </li>
                  )}
                </ul>
              )}
            </article>

            <article className="panel rep-card">
              <header>
                <h3>
                  <PackageX size={16} /> Stock to sort out
                </h3>
                <span className="muted">Low stock and items marked sold out</span>
              </header>
              {data.lowStock.length === 0 && data.soldOut.length === 0 ? (
                <p className="muted">Stock looks fine.</p>
              ) : (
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
                  {data.soldOut.map((name) => (
                    <li key={`out-${name}`}>
                      <strong>{name}</strong>
                      <span className="pulse-down">sold out</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div>
        </div>
      )}
    </section>
  );
}
