import { useCallback, useEffect, useState } from 'react';
import {
  CalendarOff,
  CheckCircle2,
  ClipboardList,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { adminApi, getToken, setToken } from './lib/api';

const STATUSES = ['ALL', 'PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED'];
const TYPES = ['ALL', 'TABLE', 'CELEBRATION', 'MEETING', 'EVENT'];
const TIME_SLOTS = [
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
];

const EMPTY_SPACE_FORM = {
  name: '',
  slug: '',
  tagline: '',
  capacity: 20,
  minGuests: 1,
  sortOrder: 0,
  bookableForEvents: true,
  active: true,
};

function slugifyName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function formatWhatsAppGuest(booking) {
  const digits = booking.customerPhone.replace(/[^\d]/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const tableBit = booking.table ? `, Table ${booking.table.label}` : '';
  const msg = `Hi ${booking.customerName}! Your booking (${booking.code}) at Good Vibes Cafe, Bogadi Main Road, Mysuru is ${booking.status} for ${booking.date} at ${booking.timeSlot} (${booking.guestCount} guests${booking.space ? `, ${booking.space.name}` : ''}${tableBit}). See you soon!`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
}

function LoginScreen({ onSuccess }) {
  const [email, setEmail] = useState('admin@goodvibescafe.in');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await adminApi.login(email, password);
      setToken(res.token);
      onSuccess(res.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="brand-row">
          <div className="seal">GV</div>
          <div>
            <h1 className="serif" style={{ margin: 0, fontSize: '1.35rem' }}>
              Good Vibes Admin
            </h1>
            <div style={{ fontSize: '0.82rem', color: '#6c5f52' }}>
              Bookings, Spaces & Counter Offers
            </div>
          </div>
        </div>

        {error && <div className="error-box">{error}</div>}

        <div style={{ display: 'grid', gap: '0.85rem' }}>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.84rem', fontWeight: 600 }}>
            Admin Email
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label style={{ display: 'grid', gap: '0.35rem', fontSize: '0.84rem', fontWeight: 600 }}>
            Password
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter manager password"
              required
            />
          </label>
          <button
            type="submit"
            className="btn btn-dark"
            style={{ width: '100%', padding: '0.78rem' }}
            disabled={loading}
          >
            {loading ? 'Signing in...' : 'Sign In to Dashboard'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [admin, setAdmin] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState('bookings');

  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [blockedSlots, setBlockedSlots] = useState([]);
  const [offers, setOffers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');

  // Block slot form
  const [blockSpaceId, setBlockSpaceId] = useState('');
  const [blockDate, setBlockDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [blockTimeSlot, setBlockTimeSlot] = useState('');
  const [blockReason, setBlockReason] = useState('Private celebration booking');

  // Space create / edit form
  const [editingSpaceId, setEditingSpaceId] = useState(null);
  const [spaceForm, setSpaceForm] = useState(EMPTY_SPACE_FORM);
  const [spaceSlugTouched, setSpaceSlugTouched] = useState(false);
  const [savingSpace, setSavingSpace] = useState(false);

  // Tables under a space
  const [tablesSpaceId, setTablesSpaceId] = useState('');
  const [editingTableId, setEditingTableId] = useState(null);
  const [tableLabel, setTableLabel] = useState('');
  const [tableSeats, setTableSeats] = useState(4);
  const [savingTable, setSavingTable] = useState(false);

  // New offer form
  const [offerCode, setOfferCode] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerValid, setOfferValid] = useState('2026-12-31');

  useEffect(() => {
    if (!getToken()) {
      setCheckingAuth(false);
      return;
    }
    adminApi
      .me()
      .then((res) => setAdmin(res.admin))
      .catch(() => setToken(''))
      .finally(() => setCheckingAuth(false));
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, bookingsRes, spacesRes, blocksRes, offersRes] = await Promise.all([
        adminApi.stats(),
        adminApi.bookings({
          status: statusFilter,
          type: typeFilter,
          date: dateFilter,
          search,
        }),
        adminApi.spaces(),
        adminApi.blockedSlots(),
        adminApi.offers(),
      ]);
      setStats(statsRes);
      setBookings(bookingsRes.bookings || []);
      setSpaces(spacesRes.spaces || []);
      const nextSpaces = spacesRes.spaces || [];
      if (!blockSpaceId || !nextSpaces.some((sp) => sp.id === blockSpaceId)) {
        setBlockSpaceId(nextSpaces[0]?.id || '');
      }
      if (!tablesSpaceId || !nextSpaces.some((sp) => sp.id === tablesSpaceId)) {
        setTablesSpaceId(nextSpaces[0]?.id || '');
      }
      setBlockedSlots(blocksRes.blockedSlots || []);
      setOffers(offersRes.offers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      if (!getToken()) setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, dateFilter, search, blockSpaceId, tablesSpaceId]);

  useEffect(() => {
    if (admin) {
      loadAll();
    }
  }, [admin, loadAll]);

  const updateBooking = async (id, patch) => {
    try {
      await adminApi.updateBooking(id, patch);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update booking');
    }
  };

  const handleCreateBlock = async (e) => {
    e.preventDefault();
    if (!blockSpaceId) return;
    try {
      await adminApi.createBlockedSlot({
        spaceId: blockSpaceId,
        date: blockDate,
        timeSlot: blockTimeSlot || null,
        reason: blockReason,
      });
      setBlockTimeSlot('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not block slot');
    }
  };

  const handleDeleteBlock = async (id) => {
    try {
      await adminApi.deleteBlockedSlot(id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove block');
    }
  };

  const resetSpaceForm = () => {
    setEditingSpaceId(null);
    setSpaceForm(EMPTY_SPACE_FORM);
    setSpaceSlugTouched(false);
  };

  const startEditSpace = (space) => {
    setEditingSpaceId(space.id);
    setSpaceForm({
      name: space.name || '',
      slug: space.slug || '',
      tagline: space.tagline || '',
      capacity: space.capacity ?? 20,
      minGuests: space.minGuests ?? 1,
      sortOrder: space.sortOrder ?? 0,
      bookableForEvents: space.bookableForEvents !== false,
      active: space.active !== false,
    });
    setSpaceSlugTouched(true);
  };

  const updateSpaceField = (field, value) => {
    setSpaceForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'name' && !editingSpaceId && !spaceSlugTouched) {
        next.slug = slugifyName(value);
      }
      return next;
    });
  };

  const handleSaveSpace = async (e) => {
    e.preventDefault();
    setSavingSpace(true);
    setError('');
    try {
      const payload = {
        name: spaceForm.name.trim(),
        slug: (spaceForm.slug || slugifyName(spaceForm.name)).trim(),
        tagline: spaceForm.tagline.trim() || 'Bookable cafe space',
        capacity: Number(spaceForm.capacity) || 1,
        minGuests: Number(spaceForm.minGuests) || 1,
        sortOrder: Number(spaceForm.sortOrder) || 0,
        bookableForEvents: Boolean(spaceForm.bookableForEvents),
        active: Boolean(spaceForm.active),
      };

      if (editingSpaceId) {
        await adminApi.updateSpace(editingSpaceId, payload);
      } else {
        const created = await adminApi.createSpace(payload);
        if (created.space?.id) setBlockSpaceId(created.space.id);
      }
      resetSpaceForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save space');
    } finally {
      setSavingSpace(false);
    }
  };

  const handleDeleteSpace = async (space) => {
    const ok = window.confirm(
      `Delete "${space.name}"?\n\nExisting bookings keep their history but lose this space assignment. Tables and blocked slots for this space are removed.`,
    );
    if (!ok) return;
    try {
      await adminApi.deleteSpace(space.id);
      if (editingSpaceId === space.id) resetSpaceForm();
      if (blockSpaceId === space.id) setBlockSpaceId('');
      if (tablesSpaceId === space.id) {
        setTablesSpaceId('');
        resetTableForm();
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete space');
    }
  };

  const resetTableForm = () => {
    setEditingTableId(null);
    setTableLabel('');
    setTableSeats(4);
  };

  const startEditTable = (table) => {
    setEditingTableId(table.id);
    setTablesSpaceId(table.spaceId);
    setTableLabel(table.label || '');
    setTableSeats(table.seats ?? 4);
  };

  const handleSaveTable = async (e) => {
    e.preventDefault();
    if (!tablesSpaceId) {
      setError('Select a space before adding a table');
      return;
    }
    setSavingTable(true);
    setError('');
    try {
      const payload = {
        label: tableLabel.trim(),
        seats: Number(tableSeats) || 1,
      };
      if (editingTableId) {
        await adminApi.updateTable(editingTableId, payload);
      } else {
        await adminApi.createTable({
          spaceId: tablesSpaceId,
          ...payload,
          active: true,
        });
      }
      resetTableForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save table');
    } finally {
      setSavingTable(false);
    }
  };

  const handleDeleteTable = async (table) => {
    const ok = window.confirm(
      `Delete table "${table.label}"?\n\nExisting bookings keep their history but lose this table assignment.`,
    );
    if (!ok) return;
    try {
      await adminApi.deleteTable(table.id);
      if (editingTableId === table.id) resetTableForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete table');
    }
  };

  const tablesForSpace = (spaceId) =>
    (spaces.find((sp) => sp.id === spaceId)?.tables || []).slice().sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return String(a.label).localeCompare(String(b.label));
    });

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    try {
      await adminApi.createOffer({
        code: offerCode,
        title: offerTitle,
        description: offerDesc,
        validUntil: offerValid || null,
        active: true,
      });
      setOfferCode('');
      setOfferTitle('');
      setOfferDesc('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create offer');
    }
  };

  const handleRedeemOffer = async (id) => {
    try {
      await adminApi.redeemOffer(id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record redemption');
    }
  };

  const handleToggleOffer = async (offer) => {
    try {
      await adminApi.updateOffer(offer.id, { active: !offer.active });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update offer');
    }
  };

  if (checkingAuth) {
    return (
      <div className="login-shell" style={{ color: '#f7f2e8' }}>
        Loading Good Vibes Admin...
      </div>
    );
  }

  if (!admin) {
    return <LoginScreen onSuccess={setAdmin} />;
  }

  return (
    <>
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div className="seal">GV</div>
          <div>
            <strong className="serif" style={{ fontSize: '1.1rem' }}>
              Good Vibes Bookings Admin
            </strong>
            <div style={{ fontSize: '0.76rem', opacity: 0.72 }}>
              Signed in as {admin.name} ({admin.email})
            </div>
          </div>
        </div>

        <nav className="topbar-nav">
          <button
            type="button"
            className={`nav-tab ${tab === 'bookings' ? 'active' : ''}`}
            onClick={() => setTab('bookings')}
          >
            <ClipboardList size={15} /> Bookings
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'spaces' ? 'active' : ''}`}
            onClick={() => setTab('spaces')}
          >
            <CalendarOff size={15} /> Spaces & Blocks
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'offers' ? 'active' : ''}`}
            onClick={() => setTab('offers')}
          >
            <Tag size={15} /> Offers & Ad ROI
          </button>
          <button type="button" className="nav-tab" onClick={loadAll} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            type="button"
            className="nav-tab"
            onClick={() => {
              setToken('');
              setAdmin(null);
            }}
          >
            <LogOut size={15} /> Logout
          </button>
        </nav>
      </header>

      <main className="main">
        {error && <div className="error-box">{error}</div>}

        <section className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Pending Approval</div>
            <div className="kpi-value" style={{ color: '#b84a2d' }}>
              {stats?.pendingCount ?? 0}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Bookings Today</div>
            <div className="kpi-value">{stats?.todayCount ?? 0}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Celebrations & Events</div>
            <div className="kpi-value" style={{ color: '#2c5031' }}>
              {stats?.celebrationEventCount ?? 0}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Counter Coupon Redemptions</div>
            <div className="kpi-value">{stats?.totalRedemptions ?? 0}</div>
          </div>
        </section>

        {tab === 'bookings' && (
          <section className="panel">
            <div className="toolbar">
              <select
                className="select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    Status: {s}
                  </option>
                ))}
              </select>

              <select
                className="select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    Type: {t}
                  </option>
                ))}
              </select>

              <input
                type="date"
                className="input"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />

              <input
                type="search"
                className="input"
                style={{ flex: 1, minWidth: '200px' }}
                placeholder="Search booking code, guest name, or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              {dateFilter && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setDateFilter('')}
                >
                  Clear date
                </button>
              )}
            </div>

            {bookings.length === 0 ? (
              <p style={{ color: '#6c5f52', textAlign: 'center', padding: '2rem 0' }}>
                No bookings match the current filters.
              </p>
            ) : (
              <div className="booking-list">
                {bookings.map((b) => (
                  <article className="booking-item" key={b.id}>
                    <div className="booking-top">
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
                        <strong className="serif" style={{ fontSize: '1.15rem' }}>
                          {b.code}
                        </strong>
                        <span className="badge badge-type">{b.type}</span>
                        <span className={`badge badge-${b.status}`}>{b.status}</span>
                        {b.utmSource && (
                          <span className="badge" style={{ background: '#ede4d3', color: '#1e1813' }}>
                            via {b.utmSource}
                          </span>
                        )}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                        {b.date} · {b.timeSlot} · {b.guestCount} guests
                        {b.table?.label ? ` · ${b.table.label}` : ''}
                      </div>
                    </div>

                    <div className="booking-meta">
                      <span>
                        <strong>Guest:</strong> {b.customerName}
                      </span>
                      <span>
                        <strong>Phone:</strong>{' '}
                        <a href={`tel:${b.customerPhone}`}>{b.customerPhone}</a>
                      </span>
                      <span>
                        <strong>Space:</strong>{' '}
                        <select
                          className="select"
                          style={{ padding: '0.2rem 0.45rem', marginLeft: '0.25rem' }}
                          value={b.spaceId || ''}
                          onChange={(e) =>
                            updateBooking(b.id, {
                              spaceId: e.target.value || null,
                              tableId: null,
                            })
                          }
                        >
                          <option value="">Unassigned</option>
                          {spaces.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.name}
                            </option>
                          ))}
                        </select>
                      </span>
                      <span>
                        <strong>Table:</strong>{' '}
                        <select
                          className="select"
                          style={{ padding: '0.2rem 0.45rem', marginLeft: '0.25rem' }}
                          value={b.tableId || ''}
                          disabled={!b.spaceId}
                          onChange={(e) =>
                            updateBooking(b.id, { tableId: e.target.value || null })
                          }
                        >
                          <option value="">
                            {b.type === 'TABLE' ? 'Unassigned table' : 'Whole space / N/A'}
                          </option>
                          {tablesForSpace(b.spaceId).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label} ({t.seats} seats)
                              {t.active === false ? ' · inactive' : ''}
                            </option>
                          ))}
                        </select>
                      </span>
                    </div>

                    {(b.occasionNotes || (Array.isArray(b.addons) && b.addons.length > 0)) && (
                      <div style={{ fontSize: '0.86rem', color: '#4c4237' }}>
                        {b.occasionNotes && (
                          <div>
                            <strong>Notes:</strong> {b.occasionNotes}
                          </div>
                        )}
                        {Array.isArray(b.addons) && b.addons.length > 0 && (
                          <div style={{ marginTop: '0.25rem' }}>
                            <strong>Add-ons:</strong> {b.addons.join(', ')}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="booking-actions">
                      {b.status === 'PENDING' && (
                        <button
                          type="button"
                          className="btn btn-bamboo"
                          onClick={() => updateBooking(b.id, { status: 'CONFIRMED' })}
                        >
                          <CheckCircle2 size={14} /> Confirm
                        </button>
                      )}
                      {b.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          className="btn btn-dark"
                          onClick={() => updateBooking(b.id, { status: 'SEATED' })}
                        >
                          Mark Seated
                        </button>
                      )}
                      {(b.status === 'CONFIRMED' || b.status === 'SEATED') && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => updateBooking(b.id, { status: 'COMPLETED' })}
                        >
                          Complete
                        </button>
                      )}
                      {b.status !== 'CANCELLED' && b.status !== 'COMPLETED' && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => updateBooking(b.id, { status: 'CANCELLED' })}
                        >
                          Cancel
                        </button>
                      )}
                      <a
                        href={formatWhatsAppGuest(b)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-saffron"
                      >
                        <MessageCircle size={14} /> WhatsApp Guest
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'spaces' && (
          <section style={{ display: 'grid', gap: '1.25rem' }}>
            <div className="split-2">
              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  {editingSpaceId ? 'Edit Space' : 'Create New Space'}
                </h2>
                <p style={{ fontSize: '0.88rem', color: '#6c5f52' }}>
                  Add or update bookable areas shown in the block dropdown and booking assignments.
                </p>
                <form onSubmit={handleSaveSpace} style={{ display: 'grid', gap: '0.75rem' }}>
                  <input
                    className="input"
                    placeholder="Space name (e.g. Terracotta Brick Terrace)"
                    value={spaceForm.name}
                    onChange={(e) => updateSpaceField('name', e.target.value)}
                    required
                  />
                  <input
                    className="input"
                    placeholder="Slug (e.g. brick-terrace)"
                    value={spaceForm.slug}
                    onChange={(e) => {
                      setSpaceSlugTouched(true);
                      updateSpaceField('slug', slugifyName(e.target.value));
                    }}
                    required
                  />
                  <input
                    className="input"
                    placeholder="Short tagline"
                    value={spaceForm.tagline}
                    onChange={(e) => updateSpaceField('tagline', e.target.value)}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.65rem' }}>
                    <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600 }}>
                      Capacity
                      <input
                        className="input"
                        type="number"
                        min="1"
                        max="200"
                        value={spaceForm.capacity}
                        onChange={(e) => updateSpaceField('capacity', e.target.value)}
                        required
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600 }}>
                      Min guests
                      <input
                        className="input"
                        type="number"
                        min="1"
                        max="200"
                        value={spaceForm.minGuests}
                        onChange={(e) => updateSpaceField('minGuests', e.target.value)}
                      />
                    </label>
                    <label style={{ display: 'grid', gap: '0.3rem', fontSize: '0.8rem', fontWeight: 600 }}>
                      Sort order
                      <input
                        className="input"
                        type="number"
                        min="0"
                        max="999"
                        value={spaceForm.sortOrder}
                        onChange={(e) => updateSpaceField('sortOrder', e.target.value)}
                      />
                    </label>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.86rem' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <input
                        type="checkbox"
                        checked={spaceForm.bookableForEvents}
                        onChange={(e) => updateSpaceField('bookableForEvents', e.target.checked)}
                      />
                      Bookable for events
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <input
                        type="checkbox"
                        checked={spaceForm.active}
                        onChange={(e) => updateSpaceField('active', e.target.checked)}
                      />
                      Active on site
                    </label>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                    <button type="submit" className="btn btn-dark" disabled={savingSpace}>
                      {savingSpace
                        ? 'Saving...'
                        : editingSpaceId
                          ? 'Save Space Changes'
                          : 'Create Space'}
                    </button>
                    {editingSpaceId && (
                      <button type="button" className="btn btn-outline" onClick={resetSpaceForm}>
                        <X size={14} /> Cancel Edit
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  All Spaces ({spaces.length})
                </h2>
                {spaces.length === 0 ? (
                  <p style={{ color: '#6c5f52' }}>No spaces yet. Create one on the left.</p>
                ) : (
                  <div className="booking-list">
                    {spaces.map((sp) => (
                      <div className="booking-item" key={sp.id}>
                        <div className="booking-top">
                          <div>
                            <strong className="serif" style={{ fontSize: '1.05rem' }}>
                              {sp.name}
                            </strong>
                            <div style={{ fontSize: '0.8rem', color: '#6c5f52', marginTop: '0.15rem' }}>
                              {sp.slug} · Capacity {sp.capacity} · {(sp.tables || []).length} tables
                              {sp.active === false ? ' · Inactive' : ''}
                            </div>
                          </div>
                          <span
                            className={`badge ${sp.active === false ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}
                          >
                            {sp.active === false ? 'INACTIVE' : 'ACTIVE'}
                          </span>
                        </div>
                        {sp.tagline && (
                          <div style={{ fontSize: '0.86rem', color: '#4c4237' }}>{sp.tagline}</div>
                        )}
                        <div className="booking-actions">
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => startEditSpace(sp)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-bamboo"
                            onClick={() => {
                              setTablesSpaceId(sp.id);
                              resetTableForm();
                            }}
                          >
                            Manage Tables
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger"
                            onClick={() => handleDeleteSpace(sp)}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="split-2">
              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  {editingTableId ? 'Edit Table' : 'Add Table to Space'}
                </h2>
                <p style={{ fontSize: '0.88rem', color: '#6c5f52' }}>
                  Tables belong to one space. Table bookings reserve a specific table; celebration /
                  event bookings can still reserve the whole space.
                </p>
                <form onSubmit={handleSaveTable} style={{ display: 'grid', gap: '0.75rem' }}>
                  <select
                    className="select"
                    value={tablesSpaceId}
                    onChange={(e) => {
                      setTablesSpaceId(e.target.value);
                      if (editingTableId) resetTableForm();
                    }}
                    required
                    disabled={Boolean(editingTableId)}
                  >
                    {spaces.length === 0 && <option value="">No spaces available</option>}
                    {spaces.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                  <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '0.65rem' }}>
                    <input
                      className="input"
                      placeholder="Table label (e.g. T1, Window Booth)"
                      value={tableLabel}
                      onChange={(e) => setTableLabel(e.target.value)}
                      required
                    />
                    <input
                      className="input"
                      type="number"
                      min="1"
                      max="80"
                      placeholder="Seats"
                      value={tableSeats}
                      onChange={(e) => setTableSeats(e.target.value)}
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                    <button type="submit" className="btn btn-dark" disabled={savingTable || !spaces.length}>
                      {savingTable
                        ? 'Saving...'
                        : editingTableId
                          ? 'Save Table Changes'
                          : 'Add Table'}
                    </button>
                    {editingTableId && (
                      <button type="button" className="btn btn-outline" onClick={resetTableForm}>
                        <X size={14} /> Cancel Edit
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  Tables in{' '}
                  {spaces.find((sp) => sp.id === tablesSpaceId)?.name || 'Selected Space'} (
                  {tablesForSpace(tablesSpaceId).length})
                </h2>
                {tablesForSpace(tablesSpaceId).length === 0 ? (
                  <p style={{ color: '#6c5f52' }}>
                    No tables yet for this space. Add T1, T2, window booths, etc. on the left.
                  </p>
                ) : (
                  <div className="booking-list">
                    {tablesForSpace(tablesSpaceId).map((table) => (
                      <div
                        key={table.id}
                        className="booking-item"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.75rem',
                        }}
                      >
                        <div>
                          <strong>{table.label}</strong>
                          <div style={{ fontSize: '0.85rem', color: '#6c5f52' }}>
                            {table.seats} seats
                            {table.active === false ? ' · Inactive' : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => startEditTable(table)}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger"
                            onClick={() => handleDeleteTable(table)}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="split-2">
              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  Block a Space or Time Slot
                </h2>
                <p style={{ fontSize: '0.88rem', color: '#6c5f52' }}>
                  Block a space when a private birthday, meeting, or shoot reserves it so customers
                  cannot double-book.
                </p>
                <form onSubmit={handleCreateBlock} style={{ display: 'grid', gap: '0.8rem' }}>
                  <select
                    className="select"
                    value={blockSpaceId}
                    onChange={(e) => setBlockSpaceId(e.target.value)}
                    required
                  >
                    {spaces.length === 0 && <option value="">No spaces available</option>}
                    {spaces.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name} (Capacity {sp.capacity})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    className="input"
                    value={blockDate}
                    onChange={(e) => setBlockDate(e.target.value)}
                    required
                  />
                  <select
                    className="select"
                    value={blockTimeSlot}
                    onChange={(e) => setBlockTimeSlot(e.target.value)}
                  >
                    <option value="">Block Full Day</option>
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        Slot: {slot}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className="input"
                    placeholder="Reason (e.g. Birthday party 6-9 PM)"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                  />
                  <button type="submit" className="btn btn-brick" disabled={!spaces.length}>
                    <Plus size={15} /> Block Selected Slot
                  </button>
                </form>
              </div>

              <div className="panel">
                <h2 className="serif" style={{ marginTop: 0 }}>
                  Active Blocked Slots ({blockedSlots.length})
                </h2>
                {blockedSlots.length === 0 ? (
                  <p style={{ color: '#6c5f52' }}>No slots blocked right now.</p>
                ) : (
                  <div className="booking-list">
                    {blockedSlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="booking-item"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div>
                          <strong>{slot.space?.name}</strong>
                          <div style={{ fontSize: '0.85rem', color: '#6c5f52' }}>
                            {slot.date} · {slot.timeSlot || 'Full Day'} — {slot.reason}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => handleDeleteBlock(slot.id)}
                        >
                          <Trash2 size={14} /> Unblock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {tab === 'offers' && (
          <section className="split-2">
            <div className="panel">
              <h2 className="serif" style={{ marginTop: 0 }}>
                Walk-In Counter Offers
              </h2>
              <p style={{ fontSize: '0.88rem', color: '#6c5f52' }}>
                Tap <strong>+1 Redeemed</strong> whenever a walk-in guest shows the website offer
                code at the counter.
              </p>

              <div className="booking-list" style={{ marginBottom: '1.25rem' }}>
                {offers.map((offer) => (
                  <div className="booking-item" key={offer.id}>
                    <div className="booking-top">
                      <div>
                        <strong className="serif" style={{ fontSize: '1.1rem' }}>
                          {offer.code}
                        </strong>{' '}
                        <span
                          className={`badge ${offer.active ? 'badge-CONFIRMED' : 'badge-CANCELLED'}`}
                        >
                          {offer.active ? 'LIVE ON SITE' : 'INACTIVE'}
                        </span>
                      </div>
                      <strong>{offer.redemptionCount} redeemed</strong>
                    </div>
                    <div style={{ fontSize: '0.9rem' }}>
                      <strong>{offer.title}</strong>
                      <div style={{ color: '#6c5f52', marginTop: '0.2rem' }}>
                        {offer.description}
                      </div>
                    </div>
                    <div className="booking-actions">
                      <button
                        type="button"
                        className="btn btn-saffron"
                        onClick={() => handleRedeemOffer(offer.id)}
                      >
                        +1 Redeemed at Counter
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => handleToggleOffer(offer)}
                      >
                        {offer.active ? 'Pause Offer' : 'Make Active'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <h3 className="serif">Create New Offer</h3>
              <form onSubmit={handleCreateOffer} style={{ display: 'grid', gap: '0.7rem' }}>
                <input
                  className="input"
                  placeholder="Code (e.g. EVENING15)"
                  value={offerCode}
                  onChange={(e) => setOfferCode(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Headline (e.g. Free Cold Coffee with any Pizza)"
                  value={offerTitle}
                  onChange={(e) => setOfferTitle(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Terms shown on ticket"
                  value={offerDesc}
                  onChange={(e) => setOfferDesc(e.target.value)}
                  required
                />
                <input
                  type="date"
                  className="input"
                  value={offerValid}
                  onChange={(e) => setOfferValid(e.target.value)}
                />
                <button type="submit" className="btn btn-dark">
                  Publish Active Offer
                </button>
              </form>
            </div>

            <div className="panel">
              <h2 className="serif" style={{ marginTop: 0 }}>
                Bookings by Ad Source (UTM)
              </h2>
              <p style={{ fontSize: '0.88rem', color: '#6c5f52' }}>
                Tracks every booking submitted from Meta (`?utm_source=meta`), Google
                (`?utm_source=google`), or direct visits.
              </p>
              <div className="utm-list" style={{ marginBottom: '1.5rem' }}>
                {(stats?.byUtm || []).map((row) => (
                  <div className="utm-pill" key={row.source}>
                    <strong>{row.source}</strong>: {row.count} bookings
                  </div>
                ))}
              </div>

              <h3 className="serif">Bookings by Type</h3>
              <div className="utm-list">
                {(stats?.byType || []).map((row) => (
                  <div className="utm-pill" key={row.type}>
                    <strong>{row.type}</strong>: {row.count}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </>
  );
}
