import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Boxes, Check, ChefHat, ChevronDown, Receipt, X } from 'lucide-react';
import { adminApi } from './lib/api';
import { useCafeEvents, useLiveRefresh, useRealtimeStatus } from './lib/realtime';

let audioCtx = null;

/** Two-tone "ding-dong" so a staff call sounds different from the kitchen order bell. */
const CALL_NOTES = [
  [988, 0],
  [784, 0.32],
  [988, 0.9],
  [784, 1.22],
];

/** Quick rising "ka-ching" so a bill request is told apart from a staff call by ear. */
const BILL_NOTES = [
  [1047, 0],
  [1319, 0.12],
  [1568, 0.24],
  [1047, 0.8],
  [1319, 0.92],
  [1568, 1.04],
];

function playChime(notes) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    notes.forEach(([freq, offset]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.6);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.65);
    });
  } catch {
    /* audio blocked until a user gesture */
  }
}

const ORDER_FLASH_MS = 5000;
const ORDER_FLASH_MAX_LINES = 4;

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function orderFlashTitle(order) {
  if (order.mode === 'dine' && order.tableNumber != null) return `Table ${order.tableNumber}`;
  if (order.mode === 'delivery') return 'Delivery';
  if (order.mode === 'pickup') return 'Pickup';
  return `Order #${order.number}`;
}

function orderFlashEyebrow(order) {
  const base = order.source === 'pos' ? 'Sent to kitchen' : 'New order';
  return order.round > 1 ? `${base} · Round ${order.round}` : base;
}

function elapsedLabel(iso, now) {
  const secs = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return `${mins}m ${String(secs % 60).padStart(2, '0')}s`;
}

function billSummary(session) {
  return {
    id: session.id,
    tableNumber: session.tableNumber ?? null,
    customerName: session.customerName || '',
    billTotal: session.billTotal || 0,
    billRequestedAt: session.billRequestedAt || session.updatedAt || new Date().toISOString(),
  };
}

/**
 * App-wide live layer: staff-call and bill-request flashes + trays, low-stock toasts,
 * live status dot, and a nudge for the parent to refresh dashboard stats when anything changes.
 */
export default function LiveAlerts({ onActivity, canSeeInventory, onOpenInventory, canSeeBilling, onOpenBill }) {
  const [calls, setCalls] = useState([]);
  const [flash, setFlash] = useState(null);
  const [bills, setBills] = useState([]);
  const [billFlash, setBillFlash] = useState(null);
  const [orderFlash, setOrderFlash] = useState(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [billTrayOpen, setBillTrayOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [busyId, setBusyId] = useState('');
  const flashTimer = useRef(null);
  const billFlashTimer = useRef(null);
  const orderFlashTimer = useRef(null);
  const status = useRealtimeStatus();

  const loadCalls = useCallback(async () => {
    try {
      const res = await adminApi.waiterCalls();
      setCalls(res.calls || []);
    } catch {
      /* keep last list */
    }
  }, []);

  /** Tabs waiting for their bill stay in the tray until settled, or re-opened by a new round. */
  const loadBills = useCallback(async () => {
    try {
      const res = await adminApi.billingOpenTabs();
      setBills((res.sessions || []).filter((s) => s.status === 'bill_requested').map(billSummary));
    } catch {
      /* keep last list */
    }
  }, []);

  useEffect(() => {
    loadCalls();
    loadBills();
  }, [loadCalls, loadBills]);

  useLiveRefresh(loadCalls, { types: ['waiter.call', 'waiter.updated'], fastMs: 8000, slowMs: 60000 });

  useLiveRefresh(loadBills, {
    types: ['bill.requested', 'session.updated', 'order.created', 'order.updated'],
    fastMs: 15000,
    slowMs: 60000,
    debounceMs: 600,
  });

  useLiveRefresh(() => onActivity?.(), {
    types: ['order.created', 'order.updated', 'session.updated', 'bill.requested', 'stock.low', 'waiter.call', 'waiter.updated'],
    fastMs: 45000,
    slowMs: 120000,
    debounceMs: 800,
  });

  useCafeEvents((event) => {
    if (event.type === 'waiter.call') {
      const call = event.payload?.call;
      if (!call) return;
      setCalls((list) => [...list.filter((c) => c.id !== call.id), call]);
      setFlash({ ...call, repeat: !!event.payload?.repeat });
      playChime(CALL_NOTES);
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(null), 9000);
    } else if (event.type === 'bill.requested') {
      const p = event.payload;
      if (!p?.sessionId) return;
      const bill = billSummary({ ...p, id: p.sessionId, billRequestedAt: event.at });
      setBills((list) => [...list.filter((b) => b.id !== bill.id), bill]);
      setBillFlash(bill);
      playChime(BILL_NOTES);
      if (navigator.vibrate) navigator.vibrate([120, 60, 120, 60, 120]);
      clearTimeout(billFlashTimer.current);
      billFlashTimer.current = setTimeout(() => setBillFlash(null), 9000);
    } else if (event.type === 'waiter.updated') {
      const call = event.payload?.call;
      if (!call) return;
      if (call.status !== 'pending') {
        setCalls((list) => list.filter((c) => c.id !== call.id));
        setFlash((f) => (f && f.id === call.id ? null : f));
      }
    } else if (event.type === 'stock.low') {
      const item = event.payload?.item;
      if (!item) return;
      const id = `${item.id}-${event.at}`;
      setToasts((list) => [...list.slice(-2), { id, item }]);
      setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 8000);
    } else if (event.type === 'order.created') {
      const order = event.payload?.order;
      if (!order) return;
      setOrderFlash({ ...order, source: event.payload?.source, key: `${order.id}-${event.at}` });
      clearTimeout(orderFlashTimer.current);
      orderFlashTimer.current = setTimeout(() => setOrderFlash(null), ORDER_FLASH_MS);
    }
  }, ['waiter.call', 'waiter.updated', 'bill.requested', 'stock.low', 'order.created']);

  const ticking = calls.length > 0 || bills.length > 0;
  useEffect(() => {
    if (!ticking) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  useEffect(
    () => () => {
      clearTimeout(flashTimer.current);
      clearTimeout(billFlashTimer.current);
      clearTimeout(orderFlashTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!calls.length) setTrayOpen(false);
  }, [calls.length]);

  useEffect(() => {
    if (!bills.length) setBillTrayOpen(false);
  }, [bills.length]);

  const openBill = (bill) => {
    setBillFlash(null);
    setBillTrayOpen(false);
    onOpenBill?.(bill.id);
  };

  const attend = async (call) => {
    setBusyId(call.id);
    try {
      await adminApi.attendWaiterCall(call.id);
      setCalls((list) => list.filter((c) => c.id !== call.id));
      setFlash((f) => (f && f.id === call.id ? null : f));
    } catch {
      loadCalls();
    } finally {
      setBusyId('');
    }
  };

  return createPortal(
    <>
      {flash && (
        <div className="waiter-flash" role="alertdialog" aria-live="assertive" aria-label={`Table ${flash.tableNumber} is calling`}>
          <div className="waiter-flash-card">
            <span className="waiter-flash-bell" aria-hidden="true">
              <i />
              <i />
              <BellRing size={40} />
            </span>
            <span className="waiter-flash-eyebrow">{flash.repeat ? 'Calling again' : 'Staff requested'}</span>
            <strong className="waiter-flash-table">Table {flash.tableNumber}</strong>
            {flash.customerName && <span className="waiter-flash-name">{flash.customerName}</span>}
            {flash.message && <p className="waiter-flash-msg">“{flash.message}”</p>}
            <div className="waiter-flash-actions">
              <button type="button" className="btn btn-dark" disabled={busyId === flash.id} onClick={() => attend(flash)}>
                <Check size={16} /> On my way
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setFlash(null)}>
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {!flash && billFlash && (
        <div
          className="waiter-flash bill-flash"
          role="alertdialog"
          aria-live="assertive"
          aria-label={`Table ${billFlash.tableNumber ?? ''} requested the bill`}
        >
          <div className="waiter-flash-card">
            <span className="waiter-flash-bell" aria-hidden="true">
              <i />
              <i />
              <Receipt size={40} />
            </span>
            <span className="waiter-flash-eyebrow">Bill requested</span>
            <strong className="waiter-flash-table">
              {billFlash.tableNumber != null ? `Table ${billFlash.tableNumber}` : 'Table tab'}
            </strong>
            {billFlash.customerName && <span className="waiter-flash-name">{billFlash.customerName}</span>}
            <span className="order-flash-total">{money(billFlash.billTotal)}</span>
            <div className="waiter-flash-actions">
              {canSeeBilling && (
                <button type="button" className="btn btn-dark" onClick={() => openBill(billFlash)}>
                  <Receipt size={16} /> Open bill
                </button>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => setBillFlash(null)}>
                Later
              </button>
            </div>
          </div>
        </div>
      )}

      {!flash && !billFlash && orderFlash && (
        <div
          key={orderFlash.key}
          className="waiter-flash order-flash"
          role="alert"
          aria-live="assertive"
          onClick={() => setOrderFlash(null)}
        >
          <div className="waiter-flash-card">
            <span className="waiter-flash-bell" aria-hidden="true">
              <i />
              <i />
              <ChefHat size={40} />
            </span>
            <span className="waiter-flash-eyebrow">{orderFlashEyebrow(orderFlash)}</span>
            <strong className="waiter-flash-table">{orderFlashTitle(orderFlash)}</strong>
            <span className="waiter-flash-name">
              #{orderFlash.number}
              {orderFlash.customerName ? ` · ${orderFlash.customerName}` : ''}
            </span>
            <ul className="order-flash-items">
              {(orderFlash.items || []).slice(0, ORDER_FLASH_MAX_LINES).map((item) => (
                <li key={item.id}>
                  <b>{item.quantity}×</b> {item.name}
                </li>
              ))}
              {(orderFlash.items?.length || 0) > ORDER_FLASH_MAX_LINES && (
                <li className="order-flash-more">+{orderFlash.items.length - ORDER_FLASH_MAX_LINES} more</li>
              )}
            </ul>
            <span className="order-flash-total">{money(orderFlash.total)}</span>
            <i className="order-flash-timer" style={{ animationDuration: `${ORDER_FLASH_MS}ms` }} />
          </div>
        </div>
      )}

      <div className="live-corner">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            className="stock-toast"
            onClick={() => canSeeInventory && onOpenInventory?.()}
          >
            <Boxes size={16} />
            <span>
              <strong>Low stock: {t.item.name}</strong>
              <small>
                {t.item.onHand} {t.item.unit} left · reorder at {t.item.reorderLevel}
              </small>
            </span>
          </button>
        ))}

        {calls.length > 0 && (
          <div className={`waiter-tray ${trayOpen ? 'open' : ''}`}>
            <button
              type="button"
              className="waiter-tray-head"
              aria-expanded={trayOpen}
              onClick={() => setTrayOpen((v) => !v)}
            >
              <BellRing size={16} />
              <span>
                {calls.length} table{calls.length === 1 ? '' : 's'} calling
              </span>
              <ChevronDown size={16} className="waiter-tray-chevron" />
            </button>
            {trayOpen && (
              <ul className="waiter-tray-list">
                {calls.map((call) => (
                  <li key={call.id}>
                    <div>
                      <strong>Table {call.tableNumber}</strong>
                      <small>
                        {call.customerName ? `${call.customerName} · ` : ''}
                        waiting {elapsedLabel(call.createdAt, now)}
                      </small>
                      {call.message && <em>“{call.message}”</em>}
                    </div>
                    <button
                      type="button"
                      className="btn btn-dark btn-sm"
                      disabled={busyId === call.id}
                      onClick={() => attend(call)}
                    >
                      On my way
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {bills.length > 0 && (
          <div className={`waiter-tray bill-tray ${billTrayOpen ? 'open' : ''}`}>
            <button
              type="button"
              className="waiter-tray-head"
              aria-expanded={billTrayOpen}
              onClick={() => setBillTrayOpen((v) => !v)}
            >
              <Receipt size={16} />
              <span>
                {bills.length} bill{bills.length === 1 ? '' : 's'} requested
              </span>
              <ChevronDown size={16} className="waiter-tray-chevron" />
            </button>
            {billTrayOpen && (
              <ul className="waiter-tray-list">
                {bills.map((bill) => (
                  <li key={bill.id}>
                    <div>
                      <strong>
                        {bill.tableNumber != null ? `Table ${bill.tableNumber}` : 'Table tab'} · {money(bill.billTotal)}
                      </strong>
                      <small>
                        {bill.customerName ? `${bill.customerName} · ` : ''}
                        waiting {elapsedLabel(bill.billRequestedAt, now)}
                      </small>
                    </div>
                    {canSeeBilling && (
                      <button type="button" className="btn btn-dark btn-sm" onClick={() => openBill(bill)}>
                        Open bill
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <span className={`live-dot live-${status}`} title={status === 'live' ? 'Live updates on' : 'Reconnecting — falling back to polling'}>
          <i />
          {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'}
          {status !== 'live' && status !== 'connecting' && <X size={11} />}
        </span>
      </div>
    </>,
    document.body,
  );
}
