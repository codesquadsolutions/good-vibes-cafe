import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, ChefHat, Printer, Volume2 } from 'lucide-react';
import { adminApi } from './lib/api';

const STATUS_FLOW = {
  sent: { next: 'preparing', label: 'Start preparing' },
  preparing: { next: 'ready', label: 'Mark ready' },
  ready: { next: 'served', label: 'Mark served' },
};

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function modeLabel(mode, tableNumber) {
  if (mode === 'dine') return `Table ${tableNumber || '?'}`;
  if (mode === 'pickup') return 'Pickup';
  if (mode === 'delivery') return 'Delivery';
  return mode;
}

function ageLabel(iso) {
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`;
}

function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02 + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35 + i * 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + 0.4 + i * 0.08);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {
    /* ignore */
  }
}

function printTicket(order) {
  const lines = (order.items || [])
    .map(
      (item) =>
        `<tr><td>${item.quantity}×</td><td>${item.name}${item.description ? `<div style="font-size:11px;opacity:.75">${item.description}</div>` : ''}</td><td style="text-align:right">${money(item.lineTotal)}</td></tr>`,
    )
    .join('');
  const html = `<!doctype html><html><head><title>Order ${order.number}</title>
    <style>
      body{font-family:ui-monospace,Menlo,Consolas,monospace;padding:16px;color:#111}
      h1{font-size:22px;margin:0 0 4px} .meta{margin:0 0 12px;font-size:13px}
      table{width:100%;border-collapse:collapse;font-size:13px}
      td{padding:4px 0;vertical-align:top} .foot{margin-top:12px;font-weight:700;display:flex;justify-content:space-between}
      @media print{body{padding:0}}
    </style></head><body>
    <h1>Order #${order.number}</h1>
    <p class="meta">${modeLabel(order.mode, order.tableNumber)} · ${order.customerName} · +91 ${order.customerPhone}</p>
    <table>${lines}</table>
    <div class="foot"><span>Total</span><span>${money(order.total)}</span></div>
    <script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}</script>
    </body></html>`;
  const w = window.open('', '_blank', 'noopener,noreferrer,width=420,height=640');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export default function KitchenPanel({ onError }) {
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({ sent: 0, preparing: 0, ready: 0 });
  const [loading, setLoading] = useState(true);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('gv_kitchen_sound') !== '0');
  const [now, setNow] = useState(Date.now());
  const knownIds = useRef(new Set());
  const primed = useRef(false);

  const load = async ({ silent } = {}) => {
    try {
      if (!silent) setLoading(true);
      const data = await adminApi.kitchenOrders();
      const next = data.orders || [];
      if (primed.current && soundOn) {
        const fresh = next.filter((o) => o.status === 'sent' && !knownIds.current.has(o.id));
        if (fresh.length) playChime();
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
    const poll = setInterval(() => load({ silent: true }), 3000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundOn]);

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
      await adminApi.updateFoodOrder(order.id, { status });
      await load({ silent: true });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update order');
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem('gv_kitchen_sound', next ? '1' : '0');
    if (next) playChime();
  };

  return (
    <section className="page-section kitchen-page">
      <div className="stage-top">
        <div className="greeting">
          <h1 className="page-title">
            <ChefHat size={22} style={{ marginRight: 8, verticalAlign: '-4px' }} />
            Kitchen
          </h1>
          <p>Live tickets from QR / table orders. New tickets ding when sound is on.</p>
        </div>
        <div className="stage-actions">
          <button type="button" className="btn btn-ghost" onClick={toggleSound}>
            {soundOn ? <Bell size={16} /> : <BellOff size={16} />}
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => playChime()} title="Test chime">
            <Volume2 size={16} />
            Test
          </button>
        </div>
      </div>

      <div className="kitchen-kpis">
        <div className="kpi-chip sent"><strong>{counts.sent}</strong><span>New</span></div>
        <div className="kpi-chip preparing"><strong>{counts.preparing}</strong><span>Preparing</span></div>
        <div className="kpi-chip ready"><strong>{counts.ready}</strong><span>Ready</span></div>
      </div>

      {loading && !orders.length ? (
        <div className="empty-state">Loading kitchen queue…</div>
      ) : !orders.length ? (
        <div className="empty-state">No active tickets. New guest orders will land here.</div>
      ) : (
        <div className="kitchen-board">
          {['sent', 'preparing', 'ready'].map((col) => (
            <div key={col} className={`kitchen-col status-${col}`}>
              <header>
                <h2>{col === 'sent' ? 'New' : col === 'preparing' ? 'Preparing' : 'Ready'}</h2>
                <span>{columns[col].length}</span>
              </header>
              <div className="kitchen-col-body">
                {columns[col].map((order) => {
                  const action = STATUS_FLOW[order.status];
                  return (
                    <article key={order.id} className="ticket">
                      <div className="ticket-top">
                        <strong>#{order.number}</strong>
                        <span className="age">{ageLabel(order.createdAt)}</span>
                      </div>
                      <div className="ticket-mode">{modeLabel(order.mode, order.tableNumber)}</div>
                      <div className="ticket-guest">{order.customerName}</div>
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
                        <span>{money(order.total)}</span>
                        <div className="ticket-actions">
                          <button type="button" className="btn btn-ghost btn-icon" onClick={() => printTicket(order)} title="Print ticket">
                            <Printer size={15} />
                          </button>
                          {action ? (
                            <button type="button" className="btn btn-dark" onClick={() => bump(order, action.next)}>
                              {action.label}
                            </button>
                          ) : null}
                          {order.status === 'sent' ? (
                            <button type="button" className="btn btn-danger" onClick={() => bump(order, 'cancelled')}>
                              Cancel
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
