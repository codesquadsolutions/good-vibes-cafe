import { useEffect, useMemo, useState } from 'react';
import { Banknote, Printer, RotateCcw, IndianRupee } from 'lucide-react';
import { adminApi } from './lib/api';
import { printSettledBill } from './lib/printReceipt';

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

function formatWhen(iso, showDate) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (showDate) {
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TodayPanel({ onError }) {
  const today = cafeTodayYmd();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [month, setMonth] = useState('');
  const [summary, setSummary] = useState(null);
  const [bills, setBills] = useState([]);
  const [shop, setShop] = useState(null);
  const [topItems, setTopItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const monthOptions = useMemo(() => buildMonthOptions(today), [today]);
  const multiDay = from !== to;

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

  const load = async (fromYmd = from, toYmd = to) => {
    try {
      setLoading(true);
      const res = await adminApi.billingToday(fromYmd, toYmd);
      setSummary(res.summary || null);
      setBills(res.bills || []);
      setShop(res.shop || null);
      setTopItems(res.topItems || []);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load summary');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(from, to);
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

  const reprint = (bill) => {
    printSettledBill({ ...bill, shop: bill.shop || shop });
  };

  const changeTender = async (bill, method) => {
    const ok = window.confirm(`Change bill ${bill.billNo} tender to ${method.toUpperCase()}?`);
    if (!ok) return;
    setBusyId(bill.id);
    try {
      await adminApi.billingChangePayment(bill.id, {
        paymentMethod: method,
        paymentReference: method === 'upi' ? bill.payment?.reference || null : null,
      });
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not change tender');
    } finally {
      setBusyId('');
    }
  };

  const voidBill = async (bill) => {
    const reason = window.prompt(`Void bill ${bill.billNo}? Enter reason:`, '');
    if (!reason || !reason.trim()) return;
    setBusyId(bill.id);
    try {
      await adminApi.billingVoid(bill.id, { reason: reason.trim() });
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not void bill');
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="page-section">
      <div className="stage-top">
        <div>
          <p className="label">{rangeLabel}</p>
          <h2 style={{ margin: '4px 0 0' }}>Day summary</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Settled bills · void · change tender · reprint
          </p>
        </div>
        <div className="today-filters">
          <label className="field">
            <span>Month</span>
            <select
              className="select"
              value={month}
              onChange={(e) => applyMonth(e.target.value)}
              aria-label="Month"
            >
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
            <input
              className="input"
              type="date"
              value={from}
              max={to}
              onChange={(e) => onFromChange(e.target.value)}
            />
          </label>
          <label className="field">
            <span>To</span>
            <input
              className="input"
              type="date"
              value={to}
              min={from}
              onChange={(e) => onToChange(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="today-summary-grid">
        <article className="panel today-tile">
          <span className="label">Revenue</span>
          <strong>{money(summary?.revenue)}</strong>
        </article>
        <article className="panel today-tile">
          <span className="label">Bills</span>
          <strong>{summary?.bills ?? 0}</strong>
        </article>
        <article className="panel today-tile">
          <span className="label">Cash</span>
          <strong>{money(summary?.cash)}</strong>
        </article>
        <article className="panel today-tile">
          <span className="label">UPI</span>
          <strong>{money(summary?.upi)}</strong>
        </article>
        <article className="panel today-tile">
          <span className="label">Discounts</span>
          <strong>{money(summary?.discounts)}</strong>
        </article>
        <article className="panel today-tile">
          <span className="label">Voids</span>
          <strong>{summary?.voids ?? 0}</strong>
        </article>
      </div>

      {topItems.length > 0 && (
        <div className="panel best-sellers">
          <span className="kicker">Best sellers</span>
          <ol>
            {topItems.slice(0, 3).map((item, idx) => (
              <li key={item.name} style={{ '--i': idx }}>
                <span className="best-rank">{idx + 1}</span>
                <span className="best-name">{item.name}</span>
                <span className="best-qty">×{item.qty}</span>
                <span className="best-rev">{money(item.revenue)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {loading ? (
        <div className="empty-state panel">Loading bills…</div>
      ) : !bills.length ? (
        <div className="empty-state panel">
          No settled bills for {multiDay ? 'this range' : 'this date'}.
        </div>
      ) : (
        <div className="panel today-bills">
          <table className="today-table">
            <thead>
              <tr>
                <th>Bill</th>
                <th>Type</th>
                <th>Guest</th>
                <th>Tender</th>
                <th>Total</th>
                <th>{multiDay ? 'When' : 'Time'}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bills.map((bill) => {
                const voided = bill.status === 'voided';
                const method = String(bill.payment?.method || '').toLowerCase();
                return (
                  <tr key={bill.id} className={voided ? 'is-voided' : ''}>
                    <td>
                      <strong>{bill.billNo || bill.code}</strong>
                      {voided ? <em className="muted"> · void</em> : null}
                    </td>
                    <td>
                      {bill.saleKind === 'takeaway'
                        ? 'Takeaway'
                        : `Table ${bill.tableNumber ?? '—'}`}
                    </td>
                    <td>
                      {bill.customerName || '—'}
                      {bill.customerPhone ? (
                        <div className="muted">+91 {bill.customerPhone}</div>
                      ) : null}
                    </td>
                    <td>{method ? method.toUpperCase() : '—'}</td>
                    <td>
                      <strong>{money(bill.payableTotal)}</strong>
                      {bill.discountAmount > 0 ? (
                        <div className="muted">−{money(bill.discountAmount)}</div>
                      ) : null}
                    </td>
                    <td>{formatWhen(bill.paidAt || bill.voidedAt, multiDay)}</td>
                    <td>
                      <div className="today-row-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title="Reprint"
                          disabled={busyId === bill.id}
                          onClick={() => reprint(bill)}
                        >
                          <Printer size={15} />
                        </button>
                        {!voided ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="Set Cash"
                              disabled={busyId === bill.id || method === 'cash'}
                              onClick={() => changeTender(bill, 'cash')}
                            >
                              <Banknote size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="Set UPI"
                              disabled={busyId === bill.id || method === 'upi'}
                              onClick={() => changeTender(bill, 'upi')}
                            >
                              <IndianRupee size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="Void"
                              disabled={busyId === bill.id}
                              onClick={() => voidBill(bill)}
                            >
                              <RotateCcw size={15} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
