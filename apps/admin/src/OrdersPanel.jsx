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

  const sessionById = useMemo(() => {
    const map = new Map();
    sessions.forEach((s) => map.set(s.id, s));
    return map;
  }, [sessions]);

  /** One row per dine-in tab; pickup/delivery stay as single tickets. */
  const billRows = useMemo(() => {
    const groups = new Map();
    const singles = [];

    for (const order of orders) {
      if (order.mode === 'dine' && order.sessionId) {
        let group = groups.get(order.sessionId);
        if (!group) {
          group = {
            kind: 'session',
            id: order.sessionId,
            code: order.session?.code || order.sessionId.slice(0, 8),
            tableNumber: order.tableNumber,
            customerName: order.customerName,
            customerPhone: order.customerPhone,
            createdAt: order.createdAt,
            tickets: [],
          };
          groups.set(order.sessionId, group);
        }
        group.tickets.push(order);
        if (Date.parse(order.createdAt) < Date.parse(group.createdAt)) {
          group.createdAt = order.createdAt;
        }
        if (order.session?.code) group.code = order.session.code;
        continue;
      }
      singles.push({ kind: 'order', order });
    }

    const rows = [
      ...Array.from(groups.values()).map((group) => {
        const tickets = group.tickets
          .slice()
          .sort((a, b) => (a.round || 0) - (b.round || 0) || Date.parse(a.createdAt) - Date.parse(b.createdAt));
        const active = tickets.filter((t) => t.status !== 'cancelled');
        const items = active.flatMap((t) => t.items || []);
        const total = active.reduce((sum, t) => sum + (t.total || 0), 0);
        const live = sessionById.get(group.id);
        let status = live?.status || 'open';
        if (!live) {
          if (active.length === 0) status = 'cancelled';
          else if (active.every((t) => t.status === 'served')) status = 'served';
          else if (active.some((t) => t.status === 'ready')) status = 'ready';
          else if (active.some((t) => t.status === 'preparing')) status = 'preparing';
          else status = 'sent';
        }
        return {
          kind: 'session',
          id: group.id,
          code: live?.code || group.code,
          tableNumber: live?.tableNumber || group.tableNumber,
          customerName: live?.customerName || group.customerName,
          customerPhone: live?.customerPhone || group.customerPhone,
          createdAt: group.createdAt,
          roundCount: active.length,
          items,
          total: live?.billTotal ?? total,
          status,
          tickets,
          session: live || {
            id: group.id,
            code: group.code,
            tableNumber: group.tableNumber,
            customerName: group.customerName,
            customerPhone: group.customerPhone,
            billTotal: total,
            roundCount: active.length,
            status,
            orders: tickets,
            createdAt: group.createdAt,
          },
        };
      }),
      ...singles,
    ];

    rows.sort((a, b) => {
      const ta = a.kind === 'session' ? a.createdAt : a.order.createdAt;
      const tb = b.kind === 'session' ? b.createdAt : b.order.createdAt;
      return Date.parse(tb) - Date.parse(ta);
    });
    return rows;
  }, [orders, sessionById]);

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

          {loading && !billRows.length ? (
            <div className="empty-state">Loading orders…</div>
          ) : !billRows.length ? (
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
                  {billRows.map((row) => {
                    if (row.kind === 'session') {
                      const statusClass =
                        row.status === 'bill_requested'
                          ? 'ready'
                          : row.status === 'open'
                            ? 'sent'
                            : row.status;
                      return (
                        <tr key={`session-${row.id}`}>
                          <td>
                            <strong>Bill</strong>
                            <div className="muted">{row.code}</div>
                          </td>
                          <td>
                            {new Date(row.createdAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td>
                            <div>{row.customerName}</div>
                            <div className="muted">+91 {row.customerPhone}</div>
                          </td>
                          <td>
                            Table {row.tableNumber}
                            <div className="muted">
                              {row.roundCount} round{row.roundCount === 1 ? '' : 's'} · one bill
                            </div>
                          </td>
                          <td>
                            {row.items.slice(0, 4).map((item) => (
                              <div key={item.id}>
                                {item.quantity}× {item.name}
                              </div>
                            ))}
                            {row.items.length > 4 ? (
                              <div className="muted">+{row.items.length - 4} more</div>
                            ) : null}
                          </td>
                          <td>{money(row.total)}</td>
                          <td>
                            <span className={`status-pill ${statusClass}`}>
                              {row.status === 'bill_requested' ? 'bill' : row.status}
                            </span>
                          </td>
                          <td className="row-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => printTableSessionBill(row.session)}
                              title="Print bill"
                            >
                              <Printer size={15} />
                            </button>
                            {row.status === 'open' || row.status === 'bill_requested' ? (
                              <button
                                type="button"
                                className="btn btn-dark"
                                onClick={() => {
                                  printTableSessionBill(row.session, { paidBy: 'Counter' });
                                  setSessionStatus(row.session, 'paid');
                                }}
                              >
                                Mark paid
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    }

                    const order = row.order;
                    return (
                      <tr key={order.id}>
                        <td><strong>{order.number}</strong></td>
                        <td>
                          {new Date(order.createdAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td>
                          <div>{order.customerName}</div>
                          <div className="muted">+91 {order.customerPhone}</div>
                        </td>
                        <td>{modeLabel(order.mode, order.tableNumber)}</td>
                        <td>
                          {(order.items || []).slice(0, 3).map((item) => (
                            <div key={item.id}>
                              {item.quantity}× {item.name}
                            </div>
                          ))}
                          {(order.items || []).length > 3 ? (
                            <div className="muted">+{order.items.length - 3} more</div>
                          ) : null}
                        </td>
                        <td>{money(order.total)}</td>
                        <td><span className={`status-pill ${order.status}`}>{order.status}</span></td>
                        <td className="row-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => printKitchenTicket(order)}
                            title="Print"
                          >
                            <Printer size={15} />
                          </button>
                          {order.status === 'sent' || order.status === 'preparing' ? (
                            <button
                              type="button"
                              className="btn btn-danger"
                              onClick={() => setStatusFor(order, 'cancelled')}
                            >
                              Cancel
                            </button>
                          ) : null}
                          {order.status === 'ready' ? (
                            <button
                              type="button"
                              className="btn btn-dark"
                              onClick={() => setStatusFor(order, 'served')}
                            >
                              Served
                            </button>
                          ) : null}
                          {order.status === 'cancelled' ||
                          order.status === 'served' ||
                          order.status === 'ready' ? null : (
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() =>
                                setStatusFor(order, order.status === 'sent' ? 'preparing' : 'ready')
                              }
                            >
                              Advance
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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
