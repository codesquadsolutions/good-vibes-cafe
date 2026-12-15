import { useEffect, useState } from 'react';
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

function formatTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TodayPanel({ onError }) {
  const [date, setDate] = useState(cafeTodayYmd());
  const [summary, setSummary] = useState(null);
  const [bills, setBills] = useState([]);
  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  const load = async (ymd = date) => {
    try {
      setLoading(true);
      const res = await adminApi.billingToday(ymd);
      setSummary(res.summary || null);
      setBills(res.bills || []);
      setShop(res.shop || null);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load today');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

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
          <p className="label">Today</p>
          <h2 style={{ margin: '4px 0 0' }}>Day summary</h2>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Settled bills · void · change tender · reprint
          </p>
        </div>
        <label className="field" style={{ minWidth: 160 }}>
          <span>Date</span>
          <input
            className="input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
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

      {loading ? (
        <div className="empty-state panel">Loading bills…</div>
      ) : !bills.length ? (
        <div className="empty-state panel">No settled bills for this date.</div>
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
                <th>Time</th>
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
                    <td>{formatTime(bill.paidAt || bill.voidedAt)}</td>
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
