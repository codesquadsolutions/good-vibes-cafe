import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, ChefHat, MoreVertical, Volume2 } from 'lucide-react';
import { adminApi } from './lib/api';
import { useLiveRefresh } from './lib/realtime';
import StationHeatBadge from './StationHeatBadge';

const STATUS_FLOW = {
  sent: { next: 'preparing', label: 'Start preparing', short: 'Start' },
  preparing: { next: 'ready', label: 'Mark ready', short: 'Ready' },
  ready: { next: 'served', label: 'Mark served', short: 'Serve' },
};

const COLUMNS = [
  { key: 'sent', title: 'New' },
  { key: 'preparing', title: 'Preparing' },
  { key: 'ready', title: 'Ready' },
];

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function modeLabel(order) {
  if (order.mode === 'dine') {
    const round = order.round ? ` · R${order.round}` : '';
    return order.tableNumber ? `Table ${order.tableNumber}${round}` : 'Dine in';
  }
  if (order.mode === 'pickup') return 'Pickup';
  if (order.mode === 'delivery') return 'Delivery';
  return order.mode;
}

function sessionCode(order) {
  return order.session?.code || '';
}

function ageLabel(iso) {
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
}

const ORDER_RINGTONE_SRC = `${import.meta.env.BASE_URL}music/order-ringtone.mp3`;
let ringtoneAudio = null;

function playBellRing() {
  try {
    if (!ringtoneAudio) {
      ringtoneAudio = new Audio(ORDER_RINGTONE_SRC);
      ringtoneAudio.preload = 'auto';
    }
    ringtoneAudio.pause();
    ringtoneAudio.currentTime = 0;
    const playPromise = ringtoneAudio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        /* autoplay may be blocked until a user gesture */
      });
    }
  } catch {
    /* ignore */
  }
}

function vibrateDevice() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([80, 40, 80, 40, 160]);
    }
  } catch {
    /* ignore */
  }
}

function TicketCard({ order, onBump, busyId, menuOpen, onToggleMenu, onCloseMenu }) {
  const action = STATUS_FLOW[order.status];
  const code = sessionCode(order);
  const busy = busyId === order.id;
  const age = ageLabel(order.createdAt);
  const ageHot = age.endsWith('h') || (age.endsWith('m') && Number.parseInt(age, 10) >= 15);
  const canCancel = order.status === 'sent' || order.status === 'preparing';
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointer = (e) => {
      if (!menuRef.current?.contains(e.target)) onCloseMenu();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseMenu();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, onCloseMenu]);

  return (
    <article className={`ticket status-${order.status}`}>
      <div className="ticket-head">
        <div className="ticket-head-main">
          <div className="ticket-mode">{modeLabel(order)}</div>
          <div className="ticket-meta">
            <span className="ticket-num">#{order.number}</span>
            {code ? <span className="ticket-code">{code}</span> : null}
            <span className="ticket-guest">{order.customerName}</span>
          </div>
        </div>
        <div className="ticket-head-aside">
          <span className={`age ${ageHot ? 'age-hot' : ''}`}>{age}</span>
          {canCancel ? (
            <div className="ticket-menu" ref={menuRef}>
              <button
                type="button"
                className="btn btn-ghost btn-icon ticket-menu-btn"
                aria-label="Ticket options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                disabled={busy}
                onClick={onToggleMenu}
              >
                <MoreVertical size={16} />
              </button>
              {menuOpen ? (
                <div className="ticket-menu-pop" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="ticket-menu-item danger"
                    disabled={busy}
                    onClick={() => {
                      onCloseMenu();
                      onBump(order, 'cancelled');
                    }}
                  >
                    Cancel order
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {order.customerNote ? (
        <div className="ticket-note">
          <span>Note</span>
          <p>{order.customerNote}</p>
        </div>
      ) : null}

      <ul className="ticket-items">
        {order.items.map((item) => (
          <li key={item.id}>
            <b>{item.quantity}×</b>
            <span>
              {item.name}
              {item.description ? <em>{item.description}</em> : null}
            </span>
          </li>
        ))}
      </ul>

      <div className="ticket-foot">
        <div className="ticket-foot-meta">
          <span className="ticket-total">{money(order.total)}</span>
        </div>
        {action ? (
          <button
            type="button"
            className="btn btn-dark ticket-primary"
            disabled={busy}
            onClick={() => onBump(order, action.next)}
          >
            <span className="label-full">{busy ? 'Updating…' : action.label}</span>
            <span className="label-short">{busy ? '…' : action.short}</span>
          </button>
        ) : null}
      </div>
    </article>
  );
}

export default function KitchenPanel({ onError }) {
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({ sent: 0, preparing: 0, ready: 0 });
  const [loading, setLoading] = useState(true);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('gv_kitchen_sound') !== '0');
  const [now, setNow] = useState(Date.now());
  const [activeCol, setActiveCol] = useState('sent');
  const [busyId, setBusyId] = useState('');
  const [openMenuId, setOpenMenuId] = useState('');
  const [alerting, setAlerting] = useState(false);
  const [alertCount, setAlertCount] = useState(0);
  const knownIds = useRef(new Set());
  const primed = useRef(false);
  const alertTimer = useRef(null);

  const triggerNewOrderAlert = (count = 1) => {
    if (soundOn) {
      playBellRing();
      vibrateDevice();
    }
    setAlertCount(count);
    setAlerting(true);
    setActiveCol('sent');
    if (alertTimer.current) window.clearTimeout(alertTimer.current);
    alertTimer.current = window.setTimeout(() => {
      setAlerting(false);
      setAlertCount(0);
    }, 2800);
  };

  const load = async ({ silent } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await adminApi.kitchenOrders();
      const next = data.orders || [];
      if (primed.current) {
        const fresh = next.filter((o) => o.status === 'sent' && !knownIds.current.has(o.id));
        if (fresh.length) triggerNewOrderAlert(fresh.length);
      }
      knownIds.current = new Set(next.map((o) => o.id));
      primed.current = true;
      setOrders(next);
      setCounts(data.counts || { sent: 0, preparing: 0, ready: 0 });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load kitchen queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(clock);
      if (alertTimer.current) window.clearTimeout(alertTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const live = useLiveRefresh(() => load({ silent: true }), {
    types: ['order.created', 'order.updated', 'session.updated'],
    fastMs: 3000,
    slowMs: 20000,
    debounceMs: 120,
  });

  const columns = useMemo(() => {
    void now;
    return {
      sent: orders.filter((o) => o.status === 'sent'),
      preparing: orders.filter((o) => o.status === 'preparing'),
      ready: orders.filter((o) => o.status === 'ready'),
    };
  }, [orders, now]);

  const bump = async (order, status) => {
    try {
      setBusyId(order.id);
      await adminApi.updateFoodOrder(order.id, { status });
      await load({ silent: true });
      if (status === 'preparing') setActiveCol('preparing');
      else if (status === 'ready') setActiveCol('ready');
      else if (status === 'served' || status === 'cancelled') {
        /* stay / auto-advance via effect */
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update order');
    } finally {
      setBusyId('');
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem('gv_kitchen_sound', next ? '1' : '0');
    if (next) triggerNewOrderAlert(1);
  };

  return (
    <section className={`page-section kitchen-page ${alerting ? 'kitchen-alerting' : ''}`}>
      {alerting ? (
        <div className="kitchen-alert-banner" role="status" aria-live="assertive">
          <span className="kitchen-alert-bell" aria-hidden="true">
            <Bell size={18} />
          </span>
          <strong>
            {alertCount > 1 ? `${alertCount} new tickets` : 'New ticket'}
          </strong>
          <span>Check the New column</span>
        </div>
      ) : null}

      <div className="stage-top kitchen-top">
        <div className="greeting">
          <h1 className="page-title">
            <ChefHat size={20} className="kitchen-title-icon" aria-hidden="true" />
            Kitchen
          </h1>
          <p>{live ? 'Live tickets' : 'Tickets refresh every few seconds'} · bell + vibrate on new orders</p>
        </div>
        <StationHeatBadge
          sent={counts.sent || 0}
          preparing={counts.preparing || 0}
          ready={counts.ready || 0}
          compact
        />
        <div className="stage-actions kitchen-sound-actions">
          <button
            type="button"
            className={`btn btn-ghost kitchen-sound-btn ${soundOn ? 'on' : ''} ${alerting ? 'ringing' : ''}`}
            onClick={toggleSound}
            aria-label={soundOn ? 'Sound on' : 'Sound off'}
          >
            {soundOn ? <Bell size={16} /> : <BellOff size={16} />}
            <span className="sound-label">{soundOn ? 'Sound on' : 'Sound off'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon kitchen-test-btn"
            onClick={() => triggerNewOrderAlert(1)}
            title="Test alert"
            aria-label="Test alert"
          >
            <Volume2 size={16} />
          </button>
        </div>
      </div>

      <div className="kitchen-kpis" role="tablist" aria-label="Kitchen status">
        {COLUMNS.map((col) => (
          <button
            key={col.key}
            type="button"
            role="tab"
            aria-selected={activeCol === col.key}
            className={`kpi-chip ${col.key} ${activeCol === col.key ? 'active' : ''}`}
            onClick={() => setActiveCol(col.key)}
          >
            <strong>{counts[col.key] || 0}</strong>
            <span>{col.title}</span>
          </button>
        ))}
      </div>

      {loading && !orders.length ? (
        <div className="empty-state">Loading kitchen queue…</div>
      ) : !orders.length ? (
        <div className="empty-state">No active tickets. New guest orders will land here.</div>
      ) : (
        <div className="kitchen-board">
          {COLUMNS.map((col) => (
            <div
              key={col.key}
              className={`kitchen-col status-${col.key} ${activeCol === col.key ? 'is-active' : ''}`}
              role="tabpanel"
              aria-label={col.title}
            >
              <header>
                <h2>{col.title}</h2>
                <span>{columns[col.key].length}</span>
              </header>
              <div className="kitchen-col-body">
                {columns[col.key].length ? (
                  columns[col.key].map((order) => (
                    <TicketCard
                      key={order.id}
                      order={order}
                      onBump={bump}
                      busyId={busyId}
                      menuOpen={openMenuId === order.id}
                      onToggleMenu={() =>
                        setOpenMenuId((current) => (current === order.id ? '' : order.id))
                      }
                      onCloseMenu={() => setOpenMenuId('')}
                    />
                  ))
                ) : (
                  <div className="kitchen-col-empty">No {col.title.toLowerCase()} tickets</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
