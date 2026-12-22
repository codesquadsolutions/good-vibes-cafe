import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Banknote, IndianRupee, Printer, ReceiptText, RotateCcw, X } from 'lucide-react';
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
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export default function SettledBillsDrawer({ onClose, onError }) {
  const today = cafeTodayYmd();
  const [date, setDate] = useState(today);
  const [bills, setBills] = useState(null);
  const [shop, setShop] = useState(null);
  const [busyId, setBusyId] = useState('');
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const load = useCallback(async () => {
    try {
      const res = await adminApi.billingToday(date, date);
      setBills(res.bills || []);
      setShop(res.shop || null);
    } catch (err) {
      setBills([]);
      onErrorRef.current?.(err instanceof Error ? err.message : 'Could not load bills');
    }
  }, [date]);

  useEffect(() => {
    setBills(null);
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const changeTender = async (bill, method) => {
    if (!window.confirm(`Change bill ${bill.billNo} tender to ${method.toUpperCase()}?`)) return;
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

  return createPortal(
    <div className="history-scrim" onClick={onClose} role="presentation">
      <aside
        className="history-drawer settled-drawer"
        role="dialog"
        aria-label="Settled bills"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="history-head">
          <div>
            <span className="kicker">
              <ReceiptText size={13} /> Reprint · change tender · void
            </span>
            <h3>Settled bills</h3>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <label className="field settled-date">
          <span>Date</span>
          <input
            className="input"
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value || today)}
          />
        </label>

        {bills === null ? (
          <p className="muted">Loading…</p>
        ) : bills.length === 0 ? (
          <p className="muted">No settled bills on this date.</p>
        ) : (
          <ul className="settled-list">
            {bills.map((bill) => {
              const voided = bill.status === 'voided';
              const method = String(bill.payment?.method || '').toLowerCase();
              const busy = busyId === bill.id;
              return (
                <li key={bill.id} className={voided ? 'is-voided' : ''}>
                  <div className="settled-top">
                    <strong>{bill.billNo || bill.code}</strong>
                    <strong>{money(bill.payableTotal)}</strong>
                  </div>
                  <small className="muted">
                    {bill.saleKind === 'takeaway' ? 'Takeaway' : `Table ${bill.tableNumber ?? '—'}`} ·{' '}
                    {voided ? 'VOID' : method ? method.toUpperCase() : '—'} · {formatTime(bill.paidAt || bill.voidedAt)}
                    {bill.customerName ? ` · ${bill.customerName}` : ''}
                  </small>
                  <div className="today-row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="Reprint"
                      disabled={busy}
                      onClick={() => printSettledBill({ ...bill, shop: bill.shop || shop })}
                    >
                      <Printer size={15} />
                    </button>
                    {!voided ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title="Set Cash"
                          disabled={busy || method === 'cash'}
                          onClick={() => changeTender(bill, 'cash')}
                        >
                          <Banknote size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title="Set UPI"
                          disabled={busy || method === 'upi'}
                          onClick={() => changeTender(bill, 'upi')}
                        >
                          <IndianRupee size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title="Void"
                          disabled={busy}
                          onClick={() => voidBill(bill)}
                        >
                          <RotateCcw size={15} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>,
    document.body,
  );
}
