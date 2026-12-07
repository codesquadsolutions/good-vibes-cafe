import { useEffect, useMemo, useState } from 'react';
import { Ban, CircleDollarSign, Printer, RefreshCw, ShoppingBag } from 'lucide-react';
import { adminApi } from './lib/api';
import { printKitchenTicket, printTableSessionBill } from './lib/printReceipt';

/** Mirrors booking-app catalog keys for 86 board */
const CATALOG = [
  { key: 'espresso', name: 'Espresso' },
  { key: 'cappuccino', name: 'Cappuccino' },
  { key: 'latte', name: 'Café Latte' },
  { key: 'filter', name: 'Filter Coffee' },
  { key: 'mocha', name: 'Mocha' },
  { key: 'coldcoffee', name: 'Cold Coffee' },
  { key: 'lemonade', name: 'Fresh Lemonade' },
  { key: 'mojito', name: 'Mint Mojito' },
  { key: 'icedtea', name: 'Peach Iced Tea' },
  { key: 'smoothie', name: 'Berry Smoothie' },
  { key: 'mango', name: 'Mango Shake' },
  { key: 'sandwich', name: 'Grilled Veg Sandwich' },
  { key: 'maggi', name: 'Cheese Maggi' },
  { key: 'fries', name: 'Peri Peri Fries' },
  { key: 'burger', name: 'Crispy Veg Burger' },
  { key: 'wrap', name: 'Paneer Tikka Wrap' },
  { key: 'garlic', name: 'Cheesy Garlic Bread' },
  { key: 'brownie', name: 'Walnut Brownie' },
  { key: 'cheesecake', name: 'Blueberry Cheesecake' },
  { key: 'margherita', name: 'Margherita pizza' },
  { key: 'garden', name: 'Garden Fresh pizza' },
  { key: 'loaded', name: 'Loaded Pepperoni pizza' },
];

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function modeLabel(mode, tableNumber) {
  if (mode === 'dine') return `Table ${tableNumber || '?'}`;
  if (mode === 'pickup') return 'Pickup';
  if (mode === 'delivery') return 'Delivery';
  return mode;
}

export default function OrdersPanel({ onError }) {
  const [orders, setOrders] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [stats, setStats] = useState(null);
  const [holds, setHolds] = useState({});
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [todayOnly, setTodayOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [savingHold, setSavingHold] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const [ordersRes, statsRes, holdsRes, sessionsRes] = await Promise.all([
        adminApi.foodOrders({
          status: status === 'ALL' ? '' : status,
          q,
          today: todayOnly ? '1' : '',
        }),
        adminApi.orderStats(),
        adminApi.catalogHolds(),
        adminApi.tableSessions({ status: 'active' }),
      ]);
      setOrders(ordersRes.orders || []);
      setStats(statsRes);
      setSessions(sessionsRes.sessions || []);
      const map = {};
      (holdsRes.holds || []).forEach((h) => {
        map[h.key] = h;
      });
      setHolds(map);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 8000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, todayOnly]);

  const heldCount = useMemo(
    () => CATALOG.filter((item) => holds[item.key]?.held).length,
    [holds],
  );

  const setStatusFor = async (order, next) => {
    try {
      await adminApi.updateFoodOrder(order.id, { status: next });
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update order');
    }
  };

  const setSessionStatus = async (session, next) => {
    try {
      await adminApi.updateTableSession(session.id, { status: next });
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update table tab');
    }
  };

  const toggleHold = async (item) => {
    const currentlyHeld = Boolean(holds[item.key]?.held);
    setSavingHold(item.key);
    try {
      const res = await adminApi.setCatalogHold(item.key, {
        key: item.key,
        name: item.name,
        held: !currentlyHeld,
      });
      setHolds((prev) => ({ ...prev, [item.key]: res.hold }));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not update 86 status');
    } finally {
      setSavingHold('');
    }
  };

  return (
    <section className="page-section orders-page">
      <div className="stage-top">
        <div className="greeting">
          <h1 className="page-title">
            <ShoppingBag size={22} style={{ marginRight: 8, verticalAlign: '-4px' }} />
            Orders
          </h1>
          <p>Manager view — open table tabs, kitchen tickets, and 86 the QR menu.</p>
        </div>
        <div className="stage-actions">
          <button type="button" className="btn btn-ghost" onClick={load}>
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      <div className="orders-stats">
        <div className="stat-card">
          <CircleDollarSign size={18} />
          <div>
            <strong>{money(stats?.revenueToday || 0)}</strong>
            <span>Revenue today</span>
          </div>
        </div>
        <div className="stat-card">
          <ShoppingBag size={18} />
          <div>
            <strong>{stats?.openTabs ?? sessions.length}</strong>
            <span>Open tabs</span>
          </div>
        </div>
        <div className="stat-card">
          <Ban size={18} />
          <div>
            <strong>{stats?.billsRequested ?? '—'}</strong>
            <span>Bills requested</span>
          </div>
        </div>
        <div className="stat-card">
          <Ban size={18} />
          <div>
            <strong>{heldCount}</strong>
            <span>Items 86’d</span>
          </div>
        </div>
      </div>

      {sessions.length > 0 ? (
        <div className="open-tabs-strip">
          <h2 className="label" style={{ margin: '0 0 10px' }}>Open table tabs</h2>
          <div className="open-tabs-grid">
            {sessions.map((session) => (
              <article
                key={session.id}
                className={`open-tab-card ${session.status === 'bill_requested' ? 'bill' : ''}`}
              >
                <div className="ticket-top">
                  <strong>Table {session.tableNumber}</strong>
                  <span className={`status-pill ${session.status === 'bill_requested' ? 'ready' : 'sent'}`}>
                    {session.status === 'bill_requested' ? 'Bill requested' : 'Open'}
                  </span>
                </div>
                <div className="muted">{session.code} · {session.roundCount} round{session.roundCount === 1 ? '' : 's'}</div>
                <div style={{ margin: '8px 0', fontWeight: 700 }}>{money(session.billTotal)}</div>
                <div className="muted" style={{ marginBottom: 10 }}>
                  {session.customerName || 'Guest'} · +91 {session.customerPhone || '—'}
                </div>
                <div className="ticket-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    title="Print bill"
                    onClick={() => printTableSessionBill(session)}
                  >
                    <Printer size={15} />
                  </button>
                  {session.status === 'bill_requested' ? (
                    <button
                      type="button"
                      className="btn btn-dark"
                      onClick={() => {
                        printTableSessionBill(session, { paidBy: 'Counter' });
                        setSessionStatus(session, 'paid');
                      }}
                    >
                      Mark paid
                    </button>
                  ) : (
                    <button type="button" className="btn btn-outline" onClick={() => setSessionStatus(session, 'bill_requested')}>
                      Request bill
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={() => setSessionStatus(session, 'closed')}>
                    Close tab
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : null}

      <div className="orders-layout">
        <div className="orders-main">
          <div className="toolbar-row">
            <input
              type="search"
              placeholder="Search name, phone, order #"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') load();
              }}
            />
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">All statuses</option>
              <option value="sent">Sent</option>
              <option value="preparing">Preparing</option>
              <option value="ready">Ready</option>
              <option value="served">Served</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={todayOnly}
                onChange={(e) => setTodayOnly(e.target.checked)}
              />
              Today only
            </label>
            <button type="button" className="btn btn-outline" onClick={load}>
              Search
            </button>
          </div>

          {loading && !orders.length ? (
            <div className="empty-state">Loading orders…</div>
          ) : !orders.length ? (
            <div className="empty-state">No food orders match these filters.</div>
          ) : (
            <div className="orders-table-wrap">
              <table className="orders-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>When</th>
                    <th>Guest</th>
                    <th>Mode</th>
                    <th>Items</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td><strong>{order.number}</strong></td>
                      <td>{new Date(order.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                      <td>
                        <div>{order.customerName}</div>
                        <div className="muted">+91 {order.customerPhone}</div>
                      </td>
                      <td>
                        {modeLabel(order.mode, order.tableNumber)}
                        {order.round ? <div className="muted">Round {order.round}{order.session?.code ? ` · ${order.session.code}` : ''}</div> : null}
                      </td>
                      <td>
                        {(order.items || []).slice(0, 3).map((item) => (
                          <div key={item.id}>{item.quantity}× {item.name}</div>
                        ))}
                        {(order.items || []).length > 3 ? (
                          <div className="muted">+{order.items.length - 3} more</div>
                        ) : null}
                      </td>
                      <td>{money(order.total)}</td>
                      <td><span className={`status-pill ${order.status}`}>{order.status}</span></td>
                      <td className="row-actions">
                        <button type="button" className="btn btn-ghost btn-icon" onClick={() => printKitchenTicket(order)} title="Print">
                          <Printer size={15} />
                        </button>
                        {order.status === 'sent' || order.status === 'preparing' ? (
                          <button type="button" className="btn btn-danger" onClick={() => setStatusFor(order, 'cancelled')}>
                            Cancel
                          </button>
                        ) : null}
                        {order.status === 'ready' ? (
                          <button type="button" className="btn btn-dark" onClick={() => setStatusFor(order, 'served')}>
                            Served
                          </button>
                        ) : null}
                        {order.status === 'cancelled' || order.status === 'served' || order.status === 'ready' ? null : (
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() =>
                              setStatusFor(
                                order,
                                order.status === 'sent' ? 'preparing' : 'ready',
                              )
                            }
                          >
                            Advance
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="eighty-six-board">
          <header>
            <h2>86 board</h2>
            <p>Sold-out items hide on the QR ordering app.</p>
          </header>
          <div className="eighty-six-list">
            {CATALOG.map((item) => {
              const held = Boolean(holds[item.key]?.held);
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`eighty-six-item ${held ? 'held' : ''}`}
                  disabled={savingHold === item.key}
                  onClick={() => toggleHold(item)}
                >
                  <span>{item.name}</span>
                  <strong>{held ? '86’d' : 'Available'}</strong>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </section>
  );
}
