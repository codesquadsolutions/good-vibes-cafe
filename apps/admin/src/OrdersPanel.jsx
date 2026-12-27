import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Ban, CircleDollarSign, MoreVertical, Pencil, Printer, ShoppingBag } from 'lucide-react';
import { adminApi } from './lib/api';
import { useLiveRefresh } from './lib/realtime';
import { printKitchenTicket, printOrderBill, printSettledBill } from './lib/printReceipt';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function modeLabel(mode, tableNumber) {
  if (mode === 'dine') return tableNumber ? `Table ${tableNumber}` : 'Dine in';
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

function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function itemCountLabel(count) {
  return `${count} item${count === 1 ? '' : 's'}`;
}

function statusPillClass(status) {
  if (status === 'bill_requested') return 'ready';
  if (status === 'open') return 'sent';
  return status || 'sent';
}

function statusLabel(status) {
  if (status === 'bill_requested') return 'bill';
  return status || '—';
}

function OrderActionMenu({ label, open, disabled, onToggle, onClose, onDelete, dropDown }) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!menuRef.current?.contains(e.target)) onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  return (
    <div className={`order-item-menu${dropDown ? ' drop-down' : ''}`} ref={menuRef}>
      <button
        type="button"
        className="btn btn-ghost btn-icon order-item-menu-btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={onToggle}
      >
        <MoreVertical size={16} />
      </button>
      {open ? (
        <div className="ticket-menu-pop order-item-menu-pop" role="menu">
          <button
            type="button"
            role="menuitem"
            className="ticket-menu-item danger"
            disabled={disabled}
            onClick={onDelete}
          >
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function OrdersPanel({ onError, onSettleSession }) {
  const [orders, setOrders] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [todayOnly, setTodayOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState(null);
  const [shop, setShop] = useState(null);
  const [openItemMenuId, setOpenItemMenuId] = useState('');
  const [deletingItemId, setDeletingItemId] = useState('');
  const [openRowMenuKey, setOpenRowMenuKey] = useState('');
  const [deletingRowKey, setDeletingRowKey] = useState('');

  const load = async ({ silent } = {}) => {
    try {
      if (!silent) setLoading(true);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, todayOnly]);

  useLiveRefresh(() => load({ silent: true }), {
    types: ['order.created', 'order.updated', 'session.updated', 'bill.requested'],
    fastMs: 8000,
    slowMs: 60000,
  });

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
          .sort(
            (a, b) =>
              (a.round || 0) - (b.round || 0) || Date.parse(a.createdAt) - Date.parse(b.createdAt),
          );
        const active = tickets.filter((t) => t.status !== 'cancelled');
        const items = active.flatMap((t) => t.items || []);
        const total = active.reduce((sum, t) => sum + (t.total || 0), 0);
        const live = sessionById.get(group.id);
        let rowStatus = live?.status || 'open';
        if (!live) {
          if (active.length === 0) rowStatus = 'cancelled';
          else if (active.every((t) => t.status === 'served')) rowStatus = 'served';
          else if (active.some((t) => t.status === 'ready')) rowStatus = 'ready';
          else if (active.some((t) => t.status === 'preparing')) rowStatus = 'preparing';
          else rowStatus = 'sent';
        }
        return {
          kind: 'session',
          key: `session-${group.id}`,
          id: group.id,
          code: live?.code || group.code,
          tableNumber: live?.tableNumber || group.tableNumber,
          customerName: live?.customerName || group.customerName,
          customerPhone: live?.customerPhone || group.customerPhone,
          createdAt: group.createdAt,
          roundCount: active.length,
          items,
          total: live?.billTotal ?? total,
          status: rowStatus,
          tickets,
          session: live || {
            id: group.id,
            code: group.code,
            tableNumber: group.tableNumber,
            customerName: group.customerName,
            customerPhone: group.customerPhone,
            billTotal: total,
            roundCount: active.length,
            status: rowStatus,
            orders: tickets,
            createdAt: group.createdAt,
          },
        };
      }),
      ...singles.map((row) => ({
        ...row,
        key: `order-${row.order.id}`,
      })),
    ];

    rows.sort((a, b) => {
      const ta = a.kind === 'session' ? a.createdAt : a.order.createdAt;
      const tb = b.kind === 'session' ? b.createdAt : b.order.createdAt;
      return Date.parse(tb) - Date.parse(ta);
    });
    return rows;
  }, [orders, sessionById]);

  const selected = useMemo(
    () => billRows.find((row) => row.key === selectedKey) || null,
    [billRows, selectedKey],
  );

  useEffect(() => {
    if (selectedKey && !selected) setSelectedKey(null);
  }, [selectedKey, selected]);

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

  const printSessionBill = async (session) => {
    try {
      const res = await adminApi.billingBill(session.id);
      printSettledBill(res.bill);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not load bill');
    }
  };

  const printFoodOrderBill = async (order) => {
    if (order.sessionId) {
      await printSessionBill({ id: order.sessionId });
      return;
    }
    try {
      let shopInfo = shop;
      if (!shopInfo) {
        const res = await adminApi.billingShop();
        shopInfo = res.shop || null;
        setShop(shopInfo);
      }
      printOrderBill(order, shopInfo);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not print bill');
    }
  };

  const printRowBill = (row) =>
    row.kind === 'session' ? printSessionBill(row.session) : printFoodOrderBill(row.order);

  const deleteLineItem = async (item) => {
    if (!item?.id || !item.orderId) {
      onError?.('Could not find that item on the order');
      return;
    }
    const lastOnTicket =
      (orders.find((order) => order.id === item.orderId)?.items || []).length <= 1;
    const extra = lastOnTicket ? ' This is the last item, so the ticket will be cancelled.' : '';
    const ok = window.confirm(
      `Remove ${item.quantity}× ${item.name} from this order?${extra}`,
    );
    if (!ok) return;
    try {
      setDeletingItemId(item.id);
      setOpenItemMenuId('');
      await adminApi.deleteFoodOrderItem(item.orderId, item.id);
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not delete item');
    } finally {
      setDeletingItemId('');
    }
  };

  const deleteOrderRow = async (row) => {
    const isSession = row.kind === 'session';
    const label = isSession
      ? `Table ${row.tableNumber}`
      : `${modeLabel(row.order.mode, row.order.tableNumber)} #${row.order.number}`;
    const ok = window.confirm(
      isSession
        ? `Delete ${label} order? All items on this tab will be cancelled.`
        : `Delete ${label}? This order will be cancelled.`,
    );
    if (!ok) return;
    try {
      setDeletingRowKey(row.key);
      setOpenRowMenuKey('');
      if (isSession) {
        const tickets = (row.tickets || []).filter((ticket) => ticket.status !== 'cancelled');
        for (const ticket of tickets) {
          await adminApi.updateFoodOrder(ticket.id, { status: 'cancelled' });
        }
        await adminApi.billingCancelSession(row.id, { reason: 'Deleted from orders' });
      } else {
        await adminApi.updateFoodOrder(row.order.id, { status: 'cancelled' });
      }
      await load();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not delete order');
    } finally {
      setDeletingRowKey('');
    }
  };

  if (selected) {
    const isSession = selected.kind === 'session';
    const title = isSession
      ? `Table ${selected.tableNumber}`
      : modeLabel(selected.order.mode, selected.order.tableNumber);
    const subtitle = isSession
      ? `${selected.code} · ${formatDateTime(selected.createdAt)}`
      : `#${selected.order.number} · ${formatDateTime(selected.order.createdAt)}`;
    const rowStatus = isSession ? selected.status : selected.order.status;
    const items = isSession
      ? (selected.tickets || [])
          .filter((ticket) => ticket.status !== 'cancelled')
          .flatMap((ticket) =>
            (ticket.items || []).map((item) => ({ ...item, orderId: ticket.id })),
          )
      : (selected.order.items || []).map((item) => ({ ...item, orderId: selected.order.id }));
    const canEditItems = isSession
      ? selected.status === 'open' || selected.status === 'bill_requested'
      : selected.order.status !== 'cancelled';
    const total = isSession ? selected.total : selected.order.total;
    const customerName = isSession
      ? selected.customerName || 'Guest'
      : selected.order.customerName || 'Guest';
    const customerPhone = isSession
      ? selected.customerPhone || '—'
      : selected.order.customerPhone || '—';

    return (
      <section className="page-section orders-page orders-detail-page">
        <div className="stage-top orders-top">
          <div className="greeting">
            <button
              type="button"
              className="btn btn-ghost orders-back-btn"
              onClick={() => setSelectedKey(null)}
            >
              <ArrowLeft size={16} />
              Back to orders
            </button>
            <h1 className="page-title">{title}</h1>
            <p>{subtitle}</p>
          </div>
          <span className={`status-pill ${statusPillClass(rowStatus)}`}>
            {statusLabel(rowStatus)}
          </span>
        </div>

        <div className="order-detail-panel panel">
          <div className="order-detail-summary">
            <div>
              <span className="label">Guest</span>
              <strong>{customerName}</strong>
              <span className="muted">+91 {customerPhone}</span>
            </div>
            <div>
              <span className="label">Total</span>
              <strong className="order-detail-total">{money(total)}</strong>
              <span className="muted">{itemCountLabel(items.length)}</span>
            </div>
            {isSession ? (
              <div>
                <span className="label">Rounds</span>
                <strong>
                  {selected.roundCount} round{selected.roundCount === 1 ? '' : 's'}
                </strong>
              </div>
            ) : null}
          </div>

          <div className="order-detail-actions">
            {isSession ? (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => printSessionBill(selected.session)}
                >
                  <Printer size={15} />
                  Print bill
                </button>
                {selected.status === 'open' || selected.status === 'bill_requested' ? (
                  <button
                    type="button"
                    className="btn btn-dark"
                    onClick={() => onSettleSession?.(selected.session.id)}
                  >
                    Settle
                  </button>
                ) : null}
                {selected.status === 'open' ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setSessionStatus(selected.session, 'bill_requested')}
                  >
                    Request bill
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setSessionStatus(selected.session, 'closed')}
                >
                  Close tab
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => printFoodOrderBill(selected.order)}
                >
                  <Printer size={15} />
                  Print bill
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => printKitchenTicket(selected.order)}
                >
                  Kitchen ticket
                </button>
                {selected.order.status === 'sent' || selected.order.status === 'preparing' ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setStatusFor(selected.order, 'cancelled')}
                  >
                    Cancel
                  </button>
                ) : null}
                {selected.order.status === 'ready' ? (
                  <button
                    type="button"
                    className="btn btn-dark"
                    onClick={() => setStatusFor(selected.order, 'served')}
                  >
                    Served
                  </button>
                ) : null}
                {selected.order.status === 'cancelled' ||
                selected.order.status === 'served' ||
                selected.order.status === 'ready' ? null : (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() =>
                      setStatusFor(
                        selected.order,
                        selected.order.status === 'sent' ? 'preparing' : 'ready',
                      )
                    }
                  >
                    Advance
                  </button>
                )}
              </>
            )}
          </div>

          {isSession && selected.tickets?.length ? (
            <div className="order-detail-rounds">
              <h3>Kitchen rounds</h3>
              <ul>
                {selected.tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <div className="order-detail-round-head">
                      <strong>
                        Round {ticket.round || '—'} · #{ticket.number}
                      </strong>
                      <span className={`status-pill ${ticket.status}`}>{ticket.status}</span>
                    </div>
                    <div className="muted">
                      {formatTime(ticket.createdAt)} · {money(ticket.total)}
                    </div>
                    {ticket.customerNote ? (
                      <div className="order-detail-note compact">
                        <span>Guest note</span>
                        <p>{ticket.customerNote}</p>
                      </div>
                    ) : null}
                    <div className="order-detail-round-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title="Print ticket"
                        onClick={() => printKitchenTicket(ticket)}
                      >
                        <Printer size={14} />
                      </button>
                      {ticket.status === 'sent' || ticket.status === 'preparing' ? (
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => setStatusFor(ticket, 'cancelled')}
                        >
                          Cancel
                        </button>
                      ) : null}
                      {ticket.status === 'ready' ? (
                        <button
                          type="button"
                          className="btn btn-dark"
                          onClick={() => setStatusFor(ticket, 'served')}
                        >
                          Served
                        </button>
                      ) : null}
                      {ticket.status === 'cancelled' ||
                      ticket.status === 'served' ||
                      ticket.status === 'ready' ? null : (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() =>
                            setStatusFor(ticket, ticket.status === 'sent' ? 'preparing' : 'ready')
                          }
                        >
                          Advance
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {!isSession && selected.order.customerNote ? (
            <div className="order-detail-note">
              <span>Guest note</span>
              <p>{selected.order.customerNote}</p>
            </div>
          ) : null}

          <div className="order-detail-items">
            <h3>Items</h3>
            <ul>
              {items.length ? (
                items.map((item, index) => (
                  <li
                    key={item.id || `${item.name}-${index}`}
                    className={openItemMenuId === item.id ? 'has-menu' : undefined}
                  >
                    <span className="order-modal-qty">{item.quantity}×</span>
                    <span className="order-modal-copy">
                      <strong>{item.name}</strong>
                      {item.description ? <em>{item.description}</em> : null}
                    </span>
                    {item.lineTotal != null || item.price != null ? (
                      <span className="order-modal-price">
                        {money(
                          item.lineTotal ?? Number(item.price || 0) * Number(item.quantity || 0),
                        )}
                      </span>
                    ) : null}
                    {canEditItems && item.id ? (
                      <OrderActionMenu
                        label={`${item.name} options`}
                        open={openItemMenuId === item.id}
                        disabled={deletingItemId === item.id}
                        onToggle={() =>
                          setOpenItemMenuId((current) => (current === item.id ? '' : item.id))
                        }
                        onClose={() => setOpenItemMenuId('')}
                        onDelete={() => deleteLineItem(item)}
                      />
                    ) : null}
                  </li>
                ))
              ) : (
                <li className="order-modal-empty">No items on this order.</li>
              )}
            </ul>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-section orders-page">
      <div className="stage-top orders-top">
        <div className="greeting">
          <h1 className="page-title">
            <ShoppingBag size={18} className="orders-title-icon" aria-hidden="true" />
            Orders
          </h1>
          <p>Open an order to view details and take action.</p>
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
          <div className="orders-list-table" role="list">
            {billRows.map((row) => {
              const canDelete =
                row.kind === 'session'
                  ? row.status === 'open' || row.status === 'bill_requested'
                  : row.order.status !== 'cancelled';
              const rowMenu = canDelete ? (
                <OrderActionMenu
                  label={
                    row.kind === 'session'
                      ? `Table ${row.tableNumber} options`
                      : `Order #${row.order.number} options`
                  }
                  open={openRowMenuKey === row.key}
                  disabled={deletingRowKey === row.key}
                  dropDown
                  onToggle={() =>
                    setOpenRowMenuKey((current) => (current === row.key ? '' : row.key))
                  }
                  onClose={() => setOpenRowMenuKey('')}
                  onDelete={() => deleteOrderRow(row)}
                />
              ) : null;

              if (row.kind === 'session') {
                return (
                  <div
                    key={row.key}
                    className={`orders-list-row${openRowMenuKey === row.key ? ' has-menu' : ''}`}
                    role="listitem"
                  >
                    <div className="orders-list-main">
                      <strong>Table {row.tableNumber}</strong>
                      <span className="orders-list-sub">
                        {row.code} · {formatTime(row.createdAt)} · {row.customerName || 'Guest'}
                      </span>
                    </div>
                    <span className={`status-pill ${statusPillClass(row.status)}`}>
                      {statusLabel(row.status)}
                    </span>
                    <strong className="orders-list-amount">{money(row.total)}</strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon orders-print-btn"
                      title="Print bill"
                      aria-label="Print bill"
                      onClick={() => printRowBill(row)}
                    >
                      <Printer size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline orders-edit-btn"
                      onClick={() => setSelectedKey(row.key)}
                    >
                      <Pencil size={14} />
                      Edit
                    </button>
                    {rowMenu}
                  </div>
                );
              }

              const order = row.order;
              return (
                <div
                  key={row.key}
                  className={`orders-list-row${openRowMenuKey === row.key ? ' has-menu' : ''}`}
                  role="listitem"
                >
                  <div className="orders-list-main">
                    <strong>{modeLabel(order.mode, order.tableNumber)}</strong>
                    <span className="orders-list-sub">
                      #{order.number} · {formatTime(order.createdAt)} · {order.customerName || 'Guest'}
                    </span>
                  </div>
                  <span className={`status-pill ${order.status}`}>{order.status}</span>
                  <strong className="orders-list-amount">{money(order.total)}</strong>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon orders-print-btn"
                    title="Print bill"
                    aria-label="Print bill"
                    onClick={() => printRowBill(row)}
                  >
                    <Printer size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline orders-edit-btn"
                    onClick={() => setSelectedKey(row.key)}
                  >
                    <Pencil size={14} />
                    Edit
                  </button>
                  {rowMenu}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
