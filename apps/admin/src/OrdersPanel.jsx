import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, CircleDollarSign, Eye, Printer, RefreshCw, ShoppingBag, X } from 'lucide-react';
import { adminApi } from './lib/api';
import { printKitchenTicket, printTableSessionBill } from './lib/printReceipt';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function modeLabel(mode, tableNumber) {
  if (mode === 'dine') return `Table ${tableNumber || '?'}`;
  if (mode === 'pickup') return 'Pickup';
  if (mode === 'delivery') return 'Delivery';
  return mode;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function itemCountLabel(count) {
  return `${count} item${count === 1 ? '' : 's'}`;
}

function ItemsModal({ detail, onClose }) {
  if (!detail || typeof document === 'undefined') return null;

  return createPortal(
    <div className="order-modal-scrim" role="presentation" onClick={onClose}>
      <div
        className="order-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Ordered items"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="order-modal-head">
          <div>
            <h3>{detail.title}</h3>
            <p>{detail.subtitle}</p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>

        <ul className="order-modal-items">
          {detail.items.length ? (
            detail.items.map((item, index) => (
              <li key={item.id || `${item.name}-${index}`}>
                <span className="order-modal-qty">{item.quantity}×</span>
                <span className="order-modal-copy">
                  <strong>{item.name}</strong>
                  {item.description ? <em>{item.description}</em> : null}
                </span>
                {item.lineTotal != null || item.price != null ? (
                  <span className="order-modal-price">
                    {money(item.lineTotal ?? Number(item.price || 0) * Number(item.quantity || 0))}
                  </span>
                ) : null}
              </li>
            ))
          ) : (
            <li className="order-modal-empty">No items on this order.</li>
          )}
        </ul>

        <footer className="order-modal-foot">
          <span>{itemCountLabel(detail.items.length)}</span>
          <strong>{money(detail.total)}</strong>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export default function OrdersPanel({ onError }) {
  const [orders, setOrders] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [todayOnly, setTodayOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [itemsDetail, setItemsDetail] = useState(null);

  const load = async () => {
    try {
      setLoading(true);
      const [ordersRes, statsRes, sessionsRes] = await Promise.all([
        adminApi.foodOrders({
          status: status === 'ALL' ? '' : status,
          q,
          today: todayOnly ? '1' : '',
        }),
        adminApi.orderStats(),
        adminApi.tableSessions({ status: 'active' }),
      ]);
      setOrders(ordersRes.orders || []);
      setStats(statsRes);
      setSessions(sessionsRes.sessions || []);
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

  useEffect(() => {
    if (!itemsDetail) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setItemsDetail(null);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [itemsDetail]);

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

  const openSessionItems = (row) => {
    setItemsDetail({
      title: `Table ${row.tableNumber}`,
      subtitle: `${row.code} · ${row.roundCount} round${row.roundCount === 1 ? '' : 's'} · ${row.customerName || 'Guest'}`,
      items: row.items || [],
      total: row.total,
    });
  };

  const openOrderItems = (order) => {
    setItemsDetail({
      title: modeLabel(order.mode, order.tableNumber),
      subtitle: `#${order.number} · ${order.customerName || 'Guest'}`,
      items: order.items || [],
      total: order.total,
    });
  };

  return (
    <section className="page-section orders-page">
      <div className="stage-top orders-top">
        <div className="greeting">
          <h1 className="page-title">
            <ShoppingBag size={18} className="orders-title-icon" aria-hidden="true" />
            Orders
          </h1>
          <p>Open tabs, kitchen tickets, and bills.</p>
        </div>
        <div className="stage-actions orders-top-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon orders-refresh-btn"
            onClick={load}
            aria-label="Refresh"
            title="Refresh"
          >
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="orders-stats">
        <div className="stat-card">
          <CircleDollarSign size={16} aria-hidden="true" />
          <div>
            <strong>{money(stats?.revenueToday || 0)}</strong>
            <span>Revenue</span>
          </div>
        </div>
        <div className="stat-card">
          <ShoppingBag size={16} aria-hidden="true" />
          <div>
            <strong>{stats?.openTabs ?? sessions.length}</strong>
            <span>Open tabs</span>
          </div>
        </div>
        <div className="stat-card">
          <Ban size={16} aria-hidden="true" />
          <div>
            <strong>{stats?.billsRequested ?? '—'}</strong>
            <span>Bills</span>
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

      <div className="orders-main">
          <div className="toolbar-row orders-toolbar">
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
            <div className="orders-card-list">
              {billRows.map((row) => {
                if (row.kind === 'session') {
                  const statusClass =
                    row.status === 'bill_requested'
                      ? 'ready'
                      : row.status === 'open'
                        ? 'sent'
                        : row.status;
                  return (
                    <article key={`session-${row.id}`} className="order-card">
                      <div className="order-card-top">
                        <div className="order-card-main">
                          <strong>Table {row.tableNumber}</strong>
                          <span className="order-card-sub">
                            Bill {row.code} · {formatTime(row.createdAt)}
                          </span>
                        </div>
                        <span className={`status-pill ${statusClass}`}>
                          {row.status === 'bill_requested' ? 'bill' : row.status}
                        </span>
                      </div>

                      <div className="order-card-meta">
                        <span>{row.customerName || 'Guest'}</span>
                        <span>+91 {row.customerPhone || '—'}</span>
                        <span>
                          {row.roundCount} round{row.roundCount === 1 ? '' : 's'}
                        </span>
                      </div>

                      <div className="order-card-foot">
                        <div className="order-card-total">
                          <strong>{money(row.total)}</strong>
                          <button
                            type="button"
                            className="btn btn-outline order-view-btn"
                            onClick={() => openSessionItems(row)}
                          >
                            <Eye size={15} />
                            View · {itemCountLabel(row.items.length)}
                          </button>
                        </div>
                        <div className="order-card-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => printTableSessionBill(row.session)}
                            title="Print bill"
                            aria-label="Print bill"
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
                        </div>
                      </div>
                    </article>
                  );
                }

                const order = row.order;
                const items = order.items || [];
                return (
                  <article key={order.id} className="order-card">
                    <div className="order-card-top">
                      <div className="order-card-main">
                        <strong>{modeLabel(order.mode, order.tableNumber)}</strong>
                        <span className="order-card-sub">
                          #{order.number} · {formatTime(order.createdAt)}
                        </span>
                      </div>
                      <span className={`status-pill ${order.status}`}>{order.status}</span>
                    </div>

                    <div className="order-card-meta">
                      <span>{order.customerName || 'Guest'}</span>
                      <span>+91 {order.customerPhone || '—'}</span>
                    </div>

                    <div className="order-card-foot">
                      <div className="order-card-total">
                        <strong>{money(order.total)}</strong>
                        <button
                          type="button"
                          className="btn btn-outline order-view-btn"
                          onClick={() => openOrderItems(order)}
                        >
                          <Eye size={15} />
                          View · {itemCountLabel(items.length)}
                        </button>
                      </div>
                      <div className="order-card-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => printKitchenTicket(order)}
                          title="Print"
                          aria-label="Print"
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
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
      </div>

      <ItemsModal detail={itemsDetail} onClose={() => setItemsDetail(null)} />
    </section>
  );
}
