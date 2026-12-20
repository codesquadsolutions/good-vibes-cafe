import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Boxes, Check, ChevronDown, X } from 'lucide-react';
import { adminApi } from './lib/api';
import { useCafeEvents, useLiveRefresh, useRealtimeStatus } from './lib/realtime';

let audioCtx = null;

/** Two-tone "ding-dong" so a staff call sounds different from the kitchen order bell. */
function playCallChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx || new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const now = audioCtx.currentTime;
    [
      [988, 0],
      [784, 0.32],
      [988, 0.9],
      [784, 1.22],
    ].forEach(([freq, offset]) => {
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

function elapsedLabel(iso, now) {
  const secs = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return `${mins}m ${String(secs % 60).padStart(2, '0')}s`;
}

/**
 * App-wide live layer: staff-call flash + tray, low-stock toasts, live status dot,
 * and a nudge for the parent to refresh dashboard stats when anything changes.
 */
export default function LiveAlerts({ onActivity, canSeeInventory, onOpenInventory }) {
  const [calls, setCalls] = useState([]);
  const [flash, setFlash] = useState(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [busyId, setBusyId] = useState('');
  const flashTimer = useRef(null);
  const status = useRealtimeStatus();

  const loadCalls = useCallback(async () => {
    try {
      const res = await adminApi.waiterCalls();
      setCalls(res.calls || []);
    } catch {
      /* keep last list */
    }
  }, []);

  useEffect(() => {
    loadCalls();
  }, [loadCalls]);

  useLiveRefresh(loadCalls, { types: ['waiter.call', 'waiter.updated'], fastMs: 8000, slowMs: 60000 });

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
      playCallChime();
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(null), 9000);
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
    }
  }, ['waiter.call', 'waiter.updated', 'stock.low']);

  useEffect(() => {
    if (!calls.length) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [calls.length]);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  useEffect(() => {
    if (!calls.length) setTrayOpen(false);
  }, [calls.length]);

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
