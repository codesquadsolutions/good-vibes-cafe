import { useEffect, useMemo, useState } from 'react';
import { MoreVertical, RefreshCw } from 'lucide-react';
import { adminApi } from './lib/api';
import { useLiveRefresh } from './lib/realtime';

function money(n) {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

function formatElapsed(iso) {
  if (!iso) return '0:00';
  const start = new Date(iso).getTime();
  if (Number.isNaN(start)) return '0:00';
  const secs = Math.max(0, Math.floor((Date.now() - start) / 1000));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function sessionHasOrders(session) {
  if (!session) return false;
  if (Number(session.billTotal) > 0) return true;
  const orders = session.orders || [];
  return orders.some((o) => o.status !== 'cancelled' && (o.items?.length || 0) > 0);
}

function FourSeatTable({ occupied, billRequested }) {
  return (
    <div
      className={`seat-table ${occupied ? 'is-occupied' : 'is-free'}${billRequested ? ' is-bill' : ''}`}
      aria-hidden="true"
    >
      {['n', 'e', 's', 'w'].map((pos) => (
        <div key={pos} className={`seat seat-${pos}${occupied ? ' filled' : ''}`}>
          {occupied ? (
            <span className="guest">
              <i className="guest-head" />
              <i className="guest-body" />
            </span>
          ) : (
            <span className="chair" />
          )}
        </div>
      ))}
      <div className="tabletop" />
    </div>
  );
}

export default function FloorPanel({ onOpenBilling, onError }) {
  const [tables, setTables] = useState([]);
  const [spaceFilter, setSpaceFilter] = useState('all');
  const [err, setErr] = useState('');
  const [mergeFrom, setMergeFrom] = useState('');
  const [mergeTo, setMergeTo] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [confirmFree, setConfirmFree] = useState(null);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [occupyTable, setOccupyTable] = useState(null);
  const [partySize, setPartySize] = useState(2);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const reportError = (message) => {
    setErr(message);
    onError?.(message);
  };

  const load = async () => {
    try {
      const data = await adminApi.billingFloor();
      setTables(data.tables || []);
      setErr('');
    } catch (e) {
      reportError(e instanceof Error ? e.message : 'Could not load floor');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLiveRefresh(load, {
    types: ['order.created', 'order.updated', 'session.updated', 'bill.requested', 'waiter.call', 'waiter.updated'],
    fastMs: 20000,
    slowMs: 90000,
  });

  useEffect(() => {
    const hasOpen = tables.some((t) => t.session);
    if (!hasOpen) return undefined;
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [tables]);

  const spaces = useMemo(() => {
    const map = new Map();
    for (const t of tables) {
      if (t.spaceId && t.space) map.set(t.spaceId, t.space);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [tables]);

  const visibleTables = useMemo(() => {
    if (spaceFilter === 'all') return tables;
    return tables.filter((t) => t.spaceId === spaceFilter);
  }, [tables, spaceFilter]);

  const openTab = async (table, covers) => {
    setBusy(true);
    setErr('');
    try {
      await adminApi.billingOpenTab({
        tableId: table.id,
        tableNumber: table.orderNumber || undefined,
        customerName: 'Guest',
        coverCount: Number(covers) || 1,
      });
      setOccupyTable(null);
      await load();
    } catch (e) {
      reportError(e instanceof Error ? e.message : 'Could not open tab');
    } finally {
      setBusy(false);
    }
  };

  const freeTable = async (table) => {
    if (!table?.session) return;
    setBusy(true);
    try {
      await adminApi.billingCancelSession(table.session.id, {
        reason: 'Freed from floor map',
      });
      setConfirmFree(null);
      setSelectedId(null);
      await load();
    } catch (e) {
      reportError(e instanceof Error ? e.message : 'Could not free table');
    } finally {
      setBusy(false);
    }
  };

  const requestFree = (table) => {
    if (sessionHasOrders(table.session)) {
      setConfirmFree(table);
      return;
    }
    freeTable(table);
  };

  const onTableClick = (t) => {
    if (!t.session) {
      setSelectedId(null);
      const seats = Number(t.seats) || 4;
      setPartySize(Math.min(Math.max(seats, 1), 20));
      setOccupyTable(t);
      return;
    }
    setSelectedId((id) => (id === t.id ? null : t.id));
  };

  const confirmOccupy = () => {
    if (!occupyTable) return;
    const n = Math.min(50, Math.max(1, Number(partySize) || 1));
    openTab(occupyTable, n);
  };

  const runMerge = async () => {
    if (!mergeFrom || !mergeTo || mergeFrom === mergeTo) {
      reportError('Pick two different open tabs to merge');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await adminApi.billingMergeSessions({
        sourceSessionId: mergeFrom,
        targetSessionId: mergeTo,
      });
      setMergeFrom('');
      setMergeTo('');
      setMergeOpen(false);
      await load();
    } catch (e) {
      reportError(e instanceof Error ? e.message : 'Could not merge tabs');
    } finally {
      setBusy(false);
    }
  };

  const occupied = tables.filter((t) => t.session);
  const selected = tables.find((t) => t.id === selectedId) || null;
  const freeCount = visibleTables.filter((t) => !t.session).length;
  const occupiedCount = visibleTables.filter((t) => t.session).length;
  const billCount = visibleTables.filter((t) => t.status === 'bill_requested').length;

  return (
    <section className="page-section floor-page">
      <div className="floor-only">
        <header className="floor-toolbar">
          <div className="floor-toolbar-copy">
            <h2 className="serif">Floor</h2>
            <p>
              {occupiedCount} seated · {freeCount} free
              {billCount > 0 ? ` · ${billCount} bill requested` : ''}
            </p>
          </div>

          <div className="floor-space-filters" role="tablist" aria-label="Filter by space">
            <button
              type="button"
              role="tab"
              aria-selected={spaceFilter === 'all'}
              className={`floor-space-chip${spaceFilter === 'all' ? ' active' : ''}`}
              onClick={() => setSpaceFilter('all')}
            >
              All spaces
            </button>
            {spaces.map((sp) => (
              <button
                key={sp.id}
                type="button"
                role="tab"
                aria-selected={spaceFilter === sp.id}
                className={`floor-space-chip${spaceFilter === sp.id ? ' active' : ''}`}
                onClick={() => setSpaceFilter(sp.id)}
              >
                {sp.name}
              </button>
            ))}
          </div>

          <div className="floor-menu floor-menu-float">
            <button
              type="button"
              className="floor-menu-btn"
              aria-label="More floor actions"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreVertical size={16} />
            </button>
            {menuOpen && (
              <>
                <div
                  className="floor-menu-scrim"
                  role="presentation"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="floor-menu-pop" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy}
                    onClick={() => {
                      setMenuOpen(false);
                      load();
                    }}
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={occupied.length < 2}
                    onClick={() => {
                      setMenuOpen(false);
                      setMergeFrom('');
                      setMergeTo('');
                      setMergeOpen(true);
                    }}
                  >
                    Merge tables…
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {err ? <div className="error-box floor-err">{err}</div> : null}

        {selected?.session && (
          <div className="floor-actions panel">
            <div>
              <strong>{selected.label}</strong>
              <span className="muted">
                {' '}
                · {selected.session.coverCount || 1} pax · {formatElapsed(selected.session.createdAt)} ·{' '}
                {money(selected.session.billTotal)}
                {selected.space ? ` · ${selected.space}` : ''}
              </span>
            </div>
            <div className="floor-actions-row">
              <button
                type="button"
                className="btn btn-dark"
                onClick={() => onOpenBilling?.(selected.session)}
              >
                Open billing
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={() => requestFree(selected)}
              >
                Make free
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setSelectedId(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="table-map">
          {visibleTables.length === 0 ? (
            <p className="floor-empty muted">
              No active tables yet. Add tables under Tables and assign a QR number.
            </p>
          ) : (
            visibleTables.map((t) => {
              const isOcc = !!t.session;
              const isBill = t.status === 'bill_requested';
              const isSelected = selectedId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`table-tile four-top ${isOcc ? (isBill ? 'bill_requested' : 'occupied') : 'free'}${isSelected ? ' selected' : ''}${t.waiterCallAt ? ' is-calling' : ''}`}
                  onClick={() => onTableClick(t)}
                  disabled={busy && !isOcc}
                  aria-pressed={isSelected}
                  aria-label={`${t.label}, ${isOcc ? 'occupied' : 'available'}`}
                  title={isOcc ? 'Select for actions' : 'Seat guests'}
                >
                  <FourSeatTable occupied={isOcc} billRequested={isBill} />
                  <div className="tile-copy">
                    <strong className="tile-label">{t.label}</strong>
                    {t.waiterCallAt ? <span className="tile-calling">Calling staff</span> : null}
                    {t.space ? <span className="tile-space">{t.space}</span> : null}
                    {t.session ? (
                      <>
                        <span className="tile-timer" key={`${t.session.id}-${nowTick}`}>
                          {formatElapsed(t.session.createdAt)}
                        </span>
                        <span className="tile-meta-line">
                          {t.session.coverCount || 1} pax · {money(t.session.billTotal)}
                        </span>
                      </>
                    ) : (
                      <span className="tile-avail">Available</span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {occupyTable && (
          <div
            className="floor-modal-scrim"
            role="presentation"
            onClick={() => !busy && setOccupyTable(null)}
          >
            <div
              className="floor-modal occupy-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="occupy-table-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="occupy-table-title">Seat {occupyTable.label}</h3>
              <p>
                How many guests at this table?
                {occupyTable.space ? ` · ${occupyTable.space}` : ''}
              </p>
              <div className="party-picks">
                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`btn party-chip${Number(partySize) === n ? ' active' : ''}`}
                    onClick={() => setPartySize(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <label className="party-custom">
                Custom
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={partySize}
                  onChange={(e) => setPartySize(e.target.value)}
                />
              </label>
              <div className="floor-actions-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => setOccupyTable(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={busy}
                  onClick={confirmOccupy}
                >
                  {busy ? 'Opening…' : 'Seat & start timer'}
                </button>
              </div>
            </div>
          </div>
        )}

        {confirmFree && (
          <div
            className="floor-modal-scrim"
            role="presentation"
            onClick={() => !busy && setConfirmFree(null)}
          >
            <div
              className="floor-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="free-table-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="free-table-title">Make {confirmFree.label} free?</h3>
              <p>
                This table has an open tab
                {Number(confirmFree.session?.billTotal) > 0
                  ? ` with ${money(confirmFree.session.billTotal)} in orders`
                  : ' with orders'}
                . Freeing it will <strong>cancel the session</strong> and open kitchen tickets. This
                cannot be undone from the floor map.
              </p>
              <div className="floor-actions-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => setConfirmFree(null)}
                >
                  Keep seated
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => freeTable(confirmFree)}
                >
                  {busy ? 'Freeing…' : 'Cancel & make free'}
                </button>
              </div>
            </div>
          </div>
        )}

        {mergeOpen && (
          <div
            className="floor-modal-scrim"
            role="presentation"
            onClick={() => {
              if (!busy) {
                setMergeOpen(false);
                setMergeFrom('');
                setMergeTo('');
              }
            }}
          >
            <div
              className="floor-modal merge-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="merge-tables-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="merge-tables-title">Merge tables</h3>
              <p>
                Move all orders from one open tab into another so guests pay a single bill. Need at
                least two occupied tables.
              </p>
              {occupied.length < 2 ? (
                <p className="muted" style={{ marginTop: 12 }}>
                  No two open tabs available right now.
                </p>
              ) : (
                <div className="merge-fields">
                  <label>
                    From tab
                    <select value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)}>
                      <option value="">Select table…</option>
                      {occupied.map((t) => (
                        <option key={t.session.id} value={t.session.id}>
                          {t.label} · {t.session.code} · {money(t.session.billTotal)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Into tab
                    <select value={mergeTo} onChange={(e) => setMergeTo(e.target.value)}>
                      <option value="">Select table…</option>
                      {occupied
                        .filter((t) => t.session.id !== mergeFrom)
                        .map((t) => (
                          <option key={t.session.id} value={t.session.id}>
                            {t.label} · {t.session.code} · {money(t.session.billTotal)}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              )}
              <div className="floor-actions-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => {
                    setMergeOpen(false);
                    setMergeFrom('');
                    setMergeTo('');
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={busy || occupied.length < 2 || !mergeFrom || !mergeTo}
                  onClick={runMerge}
                >
                  {busy ? 'Merging…' : 'Merge tabs'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
