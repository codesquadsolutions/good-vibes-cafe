import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock3,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Table2,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { adminApi, getToken, setToken } from './lib/api';

const STATUSES = ['ALL', 'PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED'];
const TYPES = ['ALL', 'TABLE', 'CELEBRATION', 'MEETING', 'EVENT'];
const BOOKING_TYPES = ['TABLE', 'CELEBRATION', 'MEETING', 'EVENT'];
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

const EMPTY_BOOKING_FORM = {
  type: 'TABLE',
  status: 'CONFIRMED',
  spaceId: '',
  tableId: '',
  date: new Date().toISOString().slice(0, 10),
  timeSlot: '19:00',
  guestCount: 2,
  customerName: '',
  customerPhone: '',
  occasionNotes: '',
};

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

function greetingForHour(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatLongDate(date = new Date()) {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function RoomBackdrop() {
  return (
    <div className="room" aria-hidden="true">
      <div className="room-box">
        <img className="room-img" src="/bg-interior.webp" alt="" decoding="async" />
      </div>
      <div className="room-veil" />
    </div>
  );
}

function BootIntro({ onDone }) {
  useEffect(() => {
    if (prefersReducedMotion()) {
      onDone?.();
      return undefined;
    }
    const timer = window.setTimeout(() => onDone?.(), 2900);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  if (prefersReducedMotion()) return null;

  const letters = 'GOOD VIBES'.split('');

  return (
    <div className="boot" aria-hidden="true">
      <div className="boot-stage">
        <div className="boot-mark">
          <img src="/logo.webp" alt="" />
        </div>
        <div className="boot-word">
          {letters.map((ch, i) => (
            <span key={`${ch}-${i}`} style={{ '--c': i }}>
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          ))}
        </div>
        <div className="boot-tag">Cafe workspace</div>
        <div className="boot-bar">
          <i />
        </div>
      </div>
    </div>
  );
}

function WordGreeting({ text }) {
  const parts = text.split(/(\s+)/);
  let wordIndex = 0;
  return (
    <h1>
      {parts.map((part, i) => {
        if (/^\s+$/.test(part)) return <span key={`s-${i}`}>{part}</span>;
        const w = wordIndex;
        wordIndex += 1;
        return (
          <span key={`w-${i}`} className="word" style={{ '--w': w }}>
            {part}
          </span>
        );
      })}
    </h1>
  );
}

const SEARCH_HINTS = [
  'Find a booking…',
  'Search guest name…',
  'Lookup phone or code…',
  'Ask about today’s floor…',
];

function RollingNumber({ value, className = '' }) {
  const target = Number(value) || 0;
  const [display, setDisplay] = useState(0);
  const currentRef = useRef(0);
  const frameRef = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      currentRef.current = target;
      setDisplay(target);
      return undefined;
    }

    const start = currentRef.current;
    const diff = target - start;
    if (diff === 0) return undefined;

    const duration = Math.min(900, 320 + Math.abs(diff) * 40);
    const startedAt = performance.now();

    const tick = (now) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(start + diff * eased);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [target]);

  return <div className={className}>{display}</div>;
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
    <div className="app-atmosphere login-shell">
      <RoomBackdrop />
      <form className="login-card" onSubmit={submit}>
        <div className="brand-row">
          <div className="brand-mark">
            <img src="/logo.webp" alt="" />
          </div>
          <div>
            <h1 className="serif" style={{ margin: 0, fontSize: '1.35rem', color: 'var(--wine-deep)' }}>
              Good Vibes Admin
            </h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
              Studio workspace for bookings & floor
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
            style={{ width: '100%', padding: '0.85rem' }}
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
  const [tab, setTab] = useState('dashboard');

  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [tables, setTables] = useState([]);
  const [offers, setOffers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const searchRef = useRef(null);

  const [editingSpaceId, setEditingSpaceId] = useState(null);
  const [spaceForm, setSpaceForm] = useState(EMPTY_SPACE_FORM);
  const [spaceSlugTouched, setSpaceSlugTouched] = useState(false);
  const [savingSpace, setSavingSpace] = useState(false);

  const [editingTableId, setEditingTableId] = useState(null);
  const [tableLabel, setTableLabel] = useState('');
  const [tableSeats, setTableSeats] = useState(4);
  const [savingTable, setSavingTable] = useState(false);
  const [linkingSpaceId, setLinkingSpaceId] = useState('');
  const [linkTableId, setLinkTableId] = useState('');

  const [offerCode, setOfferCode] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerValid, setOfferValid] = useState('2026-12-31');
  const [booting, setBooting] = useState(() => !prefersReducedMotion());
  const [hintIndex, setHintIndex] = useState(0);
  const [showSpaceForm, setShowSpaceForm] = useState(false);
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [bookingForm, setBookingForm] = useState(EMPTY_BOOKING_FORM);
  const [savingBooking, setSavingBooking] = useState(false);
  const [showTableForm, setShowTableForm] = useState(false);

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

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTab('bookings');
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!admin || search) return undefined;
    const timer = window.setInterval(() => {
      setHintIndex((i) => (i + 1) % SEARCH_HINTS.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [admin, search]);

  const finishBoot = useCallback(() => setBooting(false), []);

  useEffect(() => {
    if (admin) setBooting(!prefersReducedMotion());
  }, [admin]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, bookingsRes, spacesRes, tablesRes, offersRes] = await Promise.all([
        adminApi.stats(),
        adminApi.bookings({
          status: statusFilter,
          type: typeFilter,
          date: dateFilter,
          search,
        }),
        adminApi.spaces(),
        adminApi.tables(),
        adminApi.offers(),
      ]);
      setStats(statsRes);
      setBookings(bookingsRes.bookings || []);
      setSpaces(spacesRes.spaces || []);
      setTables(tablesRes.tables || []);
      setOffers(offersRes.offers || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      if (!getToken()) setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, dateFilter, search]);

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

  const resetBookingForm = () => {
    setBookingForm({
      ...EMPTY_BOOKING_FORM,
      date: new Date().toISOString().slice(0, 10),
      spaceId: spaces[0]?.id || '',
    });
    setShowBookingForm(false);
  };

  const startCreateBooking = () => {
    setBookingForm({
      ...EMPTY_BOOKING_FORM,
      date: new Date().toISOString().slice(0, 10),
      spaceId: spaces[0]?.id || '',
      tableId: '',
    });
    setShowBookingForm(true);
  };

  const updateBookingField = (field, value) => {
    setBookingForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'spaceId') next.tableId = '';
      if (field === 'type' && value !== 'TABLE') next.tableId = '';
      return next;
    });
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    setSavingBooking(true);
    setError('');
    try {
      await adminApi.createBooking({
        type: bookingForm.type,
        status: bookingForm.status,
        spaceId: bookingForm.spaceId || null,
        tableId: bookingForm.tableId || null,
        date: bookingForm.date,
        timeSlot: bookingForm.timeSlot,
        guestCount: Number(bookingForm.guestCount) || 1,
        customerName: bookingForm.customerName.trim(),
        customerPhone: bookingForm.customerPhone.trim(),
        occasionNotes: bookingForm.occasionNotes.trim() || null,
      });
      resetBookingForm();
      setStatusFilter('ALL');
      setDateFilter(bookingForm.date);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create booking');
    } finally {
      setSavingBooking(false);
    }
  };

  const resetSpaceForm = () => {
    setEditingSpaceId(null);
    setSpaceForm(EMPTY_SPACE_FORM);
    setSpaceSlugTouched(false);
    setShowSpaceForm(false);
  };

  const startCreateSpace = () => {
    setEditingSpaceId(null);
    setSpaceForm(EMPTY_SPACE_FORM);
    setSpaceSlugTouched(false);
    setShowSpaceForm(true);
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
    setShowSpaceForm(true);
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
        await adminApi.createSpace(payload);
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
      `Delete "${space.name}"?\n\nExisting bookings keep their history but lose this space assignment. Linked tables become unassigned.`,
    );
    if (!ok) return;
    try {
      await adminApi.deleteSpace(space.id);
      if (editingSpaceId === space.id) resetSpaceForm();
      if (linkingSpaceId === space.id) {
        setLinkingSpaceId('');
        setLinkTableId('');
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
    setShowTableForm(false);
  };

  const startCreateTable = () => {
    setEditingTableId(null);
    setTableLabel('');
    setTableSeats(4);
    setShowTableForm(true);
  };

  const startEditTable = (table) => {
    setEditingTableId(table.id);
    setTableLabel(table.label || '');
    setTableSeats(table.seats ?? 4);
    setShowTableForm(true);
  };

  const handleSaveTable = async (e) => {
    e.preventDefault();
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

  const handleLinkTable = async (e) => {
    e.preventDefault();
    if (!linkingSpaceId || !linkTableId) return;
    setError('');
    try {
      await adminApi.updateTable(linkTableId, { spaceId: linkingSpaceId });
      setLinkTableId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link table');
    }
  };

  const handleUnlinkTable = async (table) => {
    try {
      await adminApi.updateTable(table.id, { spaceId: null });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlink table');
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

  const handleToggleTable = async (table) => {
    try {
      await adminApi.updateTable(table.id, { active: !table.active });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update table');
    }
  };

  const openSpaceTableLinks = (spaceId) => {
    setLinkingSpaceId(spaceId);
    setLinkTableId('');
    setTab('spaces');
  };

  const tablesForSpace = (spaceId) =>
    tables
      .filter((table) => table.spaceId === spaceId)
      .slice()
      .sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return String(a.label).localeCompare(String(b.label));
      });

  const unassignedTables = tables
    .filter((table) => !table.spaceId)
    .slice()
    .sort((a, b) => String(a.label).localeCompare(String(b.label)));

  const linkingSpace = spaces.find((sp) => sp.id === linkingSpaceId);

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

  const attentionCount = useMemo(() => stats?.pendingCount ?? 0, [stats?.pendingCount]);

  const greeting = useMemo(() => greetingForHour(new Date().getHours()), []);
  const firstName = useMemo(() => {
    const raw = (admin?.name || '').trim();
    if (!raw) return 'Manager';
    const cleaned = raw.replace(/^Good Vibes\s+/i, '').trim();
    return cleaned.split(/\s+/)[0] || 'Manager';
  }, [admin?.name]);

  if (checkingAuth) {
    return (
      <div className="app-atmosphere login-shell" style={{ color: '#fff8f2' }}>
        <RoomBackdrop />
        Loading Good Vibes Admin...
      </div>
    );
  }

  if (!admin) {
    return <LoginScreen onSuccess={setAdmin} />;
  }

  return (
    <div className="app-atmosphere">
      <RoomBackdrop />
      {booting && <BootIntro onDone={finishBoot} />}
      <div className={`dash-shell ${booting ? 'booting' : ''}`} style={{ '--base': '1200ms' }}>
        <aside className="dock">
          <div className="dock-brand">
            <div className="brand-mark">
              <img src="/logo.webp" alt="" />
            </div>
            <div>
              <strong>Good Vibes</strong>
              <span>Cafe workspace</span>
            </div>
          </div>

          <label className={`dock-search ${search ? 'has-value' : ''}`}>
            <span className="search-orb" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="dock-search-field">
              <input
                ref={searchRef}
                type="search"
                placeholder=""
                aria-label="Search bookings"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setTab('bookings');
                }}
              />
              {!search && <span className="typed-hint">{SEARCH_HINTS[hintIndex]}</span>}
            </span>
            <span className="kbd">⌘K</span>
          </label>

          <div className="dock-nav-wrap">
            <div className="dock-section">
              <div className="dock-label">Main</div>
              <button
                type="button"
                className={`dock-link ${tab === 'dashboard' ? 'active' : ''}`}
                style={{ '--i': 0 }}
                onClick={() => setTab('dashboard')}
              >
                <LayoutDashboard size={16} />
                Dashboard
              </button>
              <button
                type="button"
                className={`dock-link ${tab === 'bookings' ? 'active' : ''}`}
                style={{ '--i': 1 }}
                onClick={() => setTab('bookings')}
              >
                <ClipboardList size={16} />
                Bookings
                {(stats?.pendingCount ?? 0) > 0 && (
                  <span className="dock-count">{stats.pendingCount}</span>
                )}
              </button>
              <button
                type="button"
                className={`dock-link ${tab === 'spaces' ? 'active' : ''}`}
                style={{ '--i': 2 }}
                onClick={() => setTab('spaces')}
              >
                <Building2 size={16} />
                Spaces
              </button>
              <button
                type="button"
                className={`dock-link ${tab === 'tables' ? 'active' : ''}`}
                style={{ '--i': 3 }}
                onClick={() => setTab('tables')}
              >
                <Table2 size={16} />
                Tables
              </button>
            </div>

            <div className="dock-section">
              <div className="dock-label">Growth</div>
              <button
                type="button"
                className={`dock-link ${tab === 'offers' ? 'active' : ''}`}
                style={{ '--i': 4 }}
                onClick={() => setTab('offers')}
              >
                <Tag size={16} />
                Offers & Ad ROI
              </button>
            </div>
          </div>

          <div className="dock-spacer" />

          <div className="dock-meta">
            <strong>{admin.name}</strong>
            {admin.email}
          </div>

          <div className="dock-foot">
            <button type="button" className="dock-link" onClick={loadAll} disabled={loading}>
              <RefreshCw size={16} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
            <button
              type="button"
              className="dock-link"
              onClick={() => {
                setToken('');
                setAdmin(null);
              }}
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </aside>

        <main className="stage">
          {error && <div className="error-box">{error}</div>}

          {tab === 'dashboard' && (
            <section className="page-section">
              <div className="stage-top">
                <div className="greeting">
                  <WordGreeting text={`${greeting}, ${firstName}.`} />
                  <p>
                    {formatLongDate()}
                    {attentionCount > 0
                      ? ` · ${attentionCount} thing${attentionCount === 1 ? '' : 's'} need your attention`
                      : ' · Floor looks clear'}
                  </p>
                </div>
              </div>

              <section className="kpi-grid">
                <button
                  type="button"
                  className="kpi-card kpi-card-btn"
                  style={{ '--i': 0 }}
                  onClick={() => {
                    setStatusFilter('PENDING');
                    setTab('bookings');
                  }}
                >
                  <div className="kpi-label">Pending Approval</div>
                  <RollingNumber
                    value={stats?.pendingCount ?? 0}
                    className="kpi-value accent-brick"
                  />
                </button>
                <button
                  type="button"
                  className="kpi-card kpi-card-btn"
                  style={{ '--i': 1 }}
                  onClick={() => {
                    setStatusFilter('ALL');
                    setDateFilter(new Date().toISOString().slice(0, 10));
                    setTab('bookings');
                  }}
                >
                  <div className="kpi-label">Bookings Today</div>
                  <RollingNumber value={stats?.todayCount ?? 0} className="kpi-value" />
                </button>
                <div className="kpi-card" style={{ '--i': 2 }}>
                  <div className="kpi-label">Celebrations & Events</div>
                  <RollingNumber
                    value={stats?.celebrationEventCount ?? 0}
                    className="kpi-value accent-bamboo"
                  />
                </div>
                <button
                  type="button"
                  className="kpi-card kpi-card-btn"
                  style={{ '--i': 3 }}
                  onClick={() => setTab('offers')}
                >
                  <div className="kpi-label">Counter Redemptions</div>
                  <RollingNumber value={stats?.totalRedemptions ?? 0} className="kpi-value" />
                </button>
              </section>

            </section>
          )}

          {tab === 'bookings' && (
            <section className="page-section">
              <div className="page-head">
                <div>
                  <h2 className="page-title">Bookings</h2>
                  <p className="page-sub">Review, assign, and update guest reservations.</p>
                </div>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setStatusFilter('PENDING')}
                  >
                    <Clock3 size={15} />
                    Pending
                    {(stats?.pendingCount ?? 0) > 0 ? ` (${stats.pendingCount})` : ''}
                  </button>
                  <button type="button" className="btn btn-dark" onClick={startCreateBooking}>
                    <Plus size={15} />
                    Add booking
                  </button>
                </div>
              </div>

              {showBookingForm && (
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>New booking</h3>
                      <p>Create a walk-in or phone reservation for the floor.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={resetBookingForm}
                      aria-label="Close form"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <form onSubmit={handleCreateBooking} className="form-stack">
                    <div className="field-grid">
                      <label className="field">
                        <span>Guest name</span>
                        <input
                          className="input"
                          placeholder="Guest full name"
                          value={bookingForm.customerName}
                          onChange={(e) => updateBookingField('customerName', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Phone</span>
                        <input
                          className="input"
                          type="tel"
                          placeholder="10-digit mobile"
                          value={bookingForm.customerPhone}
                          onChange={(e) => updateBookingField('customerPhone', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Type</span>
                        <select
                          className="select"
                          value={bookingForm.type}
                          onChange={(e) => updateBookingField('type', e.target.value)}
                        >
                          {BOOKING_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Status</span>
                        <select
                          className="select"
                          value={bookingForm.status}
                          onChange={(e) => updateBookingField('status', e.target.value)}
                        >
                          {['PENDING', 'CONFIRMED', 'SEATED'].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Date</span>
                        <input
                          className="input"
                          type="date"
                          value={bookingForm.date}
                          onChange={(e) => updateBookingField('date', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Time slot</span>
                        <select
                          className="select"
                          value={bookingForm.timeSlot}
                          onChange={(e) => updateBookingField('timeSlot', e.target.value)}
                          required
                        >
                          {TIME_SLOTS.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Guests</span>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="80"
                          value={bookingForm.guestCount}
                          onChange={(e) => updateBookingField('guestCount', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Space</span>
                        <select
                          className="select"
                          value={bookingForm.spaceId}
                          onChange={(e) => updateBookingField('spaceId', e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {spaces.map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Table</span>
                        <select
                          className="select"
                          value={bookingForm.tableId}
                          onChange={(e) => updateBookingField('tableId', e.target.value)}
                          disabled={!bookingForm.spaceId || bookingForm.type !== 'TABLE'}
                        >
                          <option value="">
                            {bookingForm.type === 'TABLE' ? 'Auto / unassigned' : 'N/A'}
                          </option>
                          {tablesForSpace(bookingForm.spaceId).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label} ({t.seats} seats)
                              {t.active === false ? ' · inactive' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field field-span-2">
                        <span>Notes</span>
                        <input
                          className="input"
                          placeholder="Occasion, preference, or staff note"
                          value={bookingForm.occasionNotes}
                          onChange={(e) => updateBookingField('occasionNotes', e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="form-actions">
                      <button type="submit" className="btn btn-dark" disabled={savingBooking}>
                        {savingBooking ? 'Saving...' : 'Create booking'}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={resetBookingForm}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              )}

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
                <p style={{ color: 'var(--muted)', textAlign: 'center', padding: '2rem 0' }}>
                  No bookings match the current filters.
                </p>
              ) : (
                <div className="booking-list">
                  {bookings.map((b) => (
                    <article className="booking-item" key={b.id}>
                      <div className="booking-top">
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <strong className="serif" style={{ fontSize: '1.15rem' }}>
                            {b.code}
                          </strong>
                          <span className="badge badge-type">{b.type}</span>
                          <span className={`badge badge-${b.status}`}>{b.status}</span>
                          {b.utmSource && (
                            <span
                              className="badge"
                              style={{ background: 'rgba(92,31,40,0.08)', color: 'var(--ink)' }}
                            >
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
            </section>
          )}

          {tab === 'spaces' && (
            <section className="page-section">
              <div className="page-head">
                <div>
                  <h2 className="page-title">Spaces</h2>
                  <p className="page-sub">Manage cafe areas, capacity, and floor assignments.</p>
                </div>
                <div className="page-head-actions">
                  <button type="button" className="btn btn-dark" onClick={startCreateSpace}>
                    <Plus size={15} />
                    Add space
                  </button>
                </div>
              </div>

              {showSpaceForm && (
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>{editingSpaceId ? 'Edit space' : 'New space'}</h3>
                      <p>Shown on the booking form and floor assignment tools.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={resetSpaceForm}
                      aria-label="Close form"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <form onSubmit={handleSaveSpace} className="form-stack">
                    <div className="field-grid">
                      <label className="field field-span-2">
                        <span>Name</span>
                        <input
                          className="input"
                          placeholder="e.g. Terracotta Brick Terrace"
                          value={spaceForm.name}
                          onChange={(e) => updateSpaceField('name', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Slug</span>
                        <input
                          className="input"
                          placeholder="brick-terrace"
                          value={spaceForm.slug}
                          onChange={(e) => {
                            setSpaceSlugTouched(true);
                            updateSpaceField('slug', slugifyName(e.target.value));
                          }}
                          required
                        />
                      </label>
                      <label className="field field-span-2">
                        <span>Tagline</span>
                        <input
                          className="input"
                          placeholder="Short line guests see when booking"
                          value={spaceForm.tagline}
                          onChange={(e) => updateSpaceField('tagline', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Capacity</span>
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
                      <label className="field">
                        <span>Min guests</span>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="200"
                          value={spaceForm.minGuests}
                          onChange={(e) => updateSpaceField('minGuests', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Sort order</span>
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
                    <div className="check-row">
                      <label className="check-pill">
                        <input
                          type="checkbox"
                          checked={spaceForm.bookableForEvents}
                          onChange={(e) => updateSpaceField('bookableForEvents', e.target.checked)}
                        />
                        Bookable for events
                      </label>
                      <label className="check-pill">
                        <input
                          type="checkbox"
                          checked={spaceForm.active}
                          onChange={(e) => updateSpaceField('active', e.target.checked)}
                        />
                        Active on site
                      </label>
                    </div>
                    <div className="form-actions">
                      <button type="submit" className="btn btn-dark" disabled={savingSpace}>
                        {savingSpace
                          ? 'Saving...'
                          : editingSpaceId
                            ? 'Save changes'
                            : 'Create space'}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={resetSpaceForm}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {linkingSpace && (
                <div className="panel form-panel space-link-panel">
                  <div className="panel-head">
                    <div>
                      <h3>Tables in {linkingSpace.name}</h3>
                      <p>Link cafe tables to this space for floor assignment.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={() => {
                        setLinkingSpaceId('');
                        setLinkTableId('');
                      }}
                      aria-label="Close table links"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <form onSubmit={handleLinkTable} className="space-link-form">
                    <label className="field field-grow">
                      <span>Link a table</span>
                      <select
                        className="select"
                        value={linkTableId}
                        onChange={(e) => setLinkTableId(e.target.value)}
                        required
                      >
                        <option value="">
                          {unassignedTables.length
                            ? 'Select an unassigned table'
                            : 'No unassigned tables'}
                        </option>
                        {unassignedTables.map((table) => (
                          <option key={table.id} value={table.id}>
                            {table.label} · {table.seats} seats
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      className="btn btn-dark"
                      disabled={!linkTableId || !unassignedTables.length}
                    >
                      Link table
                    </button>
                  </form>

                  {tablesForSpace(linkingSpace.id).length === 0 ? (
                    <div className="empty-inline">
                      <p>No tables linked yet. Create tables on the Tables page, then link them here.</p>
                    </div>
                  ) : (
                    <div className="table-list space-linked-list">
                      {tablesForSpace(linkingSpace.id).map((table) => (
                        <div className="table-row table-row-compact" key={table.id}>
                          <div className="table-row-primary">
                            <strong className="serif">{table.label}</strong>
                            <span className="table-row-space">{table.seats} seats</span>
                          </div>
                          <div className="table-row-actions">
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => handleUnlinkTable(table)}
                            >
                              Unlink
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {spaces.length === 0 ? (
                <div className="empty-state panel">
                  <Building2 size={28} />
                  <h3>No spaces yet</h3>
                  <p>Add your first cafe area so bookings can be assigned to the floor.</p>
                  <button type="button" className="btn btn-dark" onClick={startCreateSpace}>
                    <Plus size={15} />
                    Add space
                  </button>
                </div>
              ) : (
                <div className="space-grid">
                  {spaces.map((sp) => (
                    <article
                      className={`space-card ${linkingSpaceId === sp.id ? 'is-linking' : ''}`}
                      key={sp.id}
                    >
                      <div className="space-card-top">
                        <div>
                          <h3 className="serif">{sp.name}</h3>
                          {sp.tagline ? <p>{sp.tagline}</p> : null}
                        </div>
                        <span
                          className={`badge ${sp.active === false ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}
                        >
                          {sp.active === false ? 'Inactive' : 'Active'}
                        </span>
                      </div>
                      <div className="meta-chips">
                        <span>{sp.capacity} capacity</span>
                        <span>Min {sp.minGuests || 1}</span>
                        <span>{tablesForSpace(sp.id).length} tables</span>
                        {sp.bookableForEvents !== false && <span>Events</span>}
                      </div>
                      <div className="space-card-actions">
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
                          onClick={() => openSpaceTableLinks(sp.id)}
                        >
                          <Table2 size={14} /> Tables
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => handleDeleteSpace(sp)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'tables' && (
            <section className="page-section">
              <div className="page-head">
                <div>
                  <h2 className="page-title">Tables</h2>
                  <p className="page-sub">Cafe-wide tables · link them to spaces on the Spaces page.</p>
                </div>
                <div className="page-head-actions">
                  <button type="button" className="btn btn-dark" onClick={startCreateTable}>
                    <Plus size={15} />
                    Add table
                  </button>
                </div>
              </div>

              {showTableForm && (
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>{editingTableId ? 'Edit table' : 'New table'}</h3>
                      <p>Label and seats only. Assign to a space from Spaces.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={resetTableForm}
                      aria-label="Close form"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <form onSubmit={handleSaveTable} className="form-stack">
                    <div className="field-grid">
                      <label className="field">
                        <span>Label</span>
                        <input
                          className="input"
                          placeholder="e.g. T1, Window Booth"
                          value={tableLabel}
                          onChange={(e) => setTableLabel(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Seats</span>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="80"
                          value={tableSeats}
                          onChange={(e) => setTableSeats(e.target.value)}
                          required
                        />
                      </label>
                    </div>
                    <div className="form-actions">
                      <button type="submit" className="btn btn-dark" disabled={savingTable}>
                        {savingTable
                          ? 'Saving...'
                          : editingTableId
                            ? 'Save changes'
                            : 'Create table'}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={resetTableForm}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {tables.length === 0 ? (
                <div className="empty-state panel">
                  <Table2 size={28} />
                  <h3>No tables yet</h3>
                  <p>Add tables here, then link them to spaces from the Spaces page.</p>
                  <button type="button" className="btn btn-dark" onClick={startCreateTable}>
                    <Plus size={15} />
                    Add table
                  </button>
                </div>
              ) : (
                <div className="panel table-list-panel">
                  <div className="table-list-head" aria-hidden="true">
                    <span>Table</span>
                    <span>Seats</span>
                    <span>Status</span>
                    <span />
                  </div>
                  <div className="table-list">
                    {tables
                      .slice()
                      .sort((a, b) => String(a.label).localeCompare(String(b.label)))
                      .map((table) => (
                        <div className="table-row" key={table.id}>
                          <div className="table-row-primary">
                            <strong className="serif">{table.label}</strong>
                          </div>
                          <div className="table-row-meta">
                            <span>{table.seats} seats</span>
                            <span
                              className={`badge ${table.active === false ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}
                            >
                              {table.active === false ? 'Paused' : 'Active'}
                            </span>
                          </div>
                          <div className="table-row-actions">
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => startEditTable(table)}
                            >
                              <Pencil size={14} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => handleToggleTable(table)}
                            >
                              {table.active === false ? 'Activate' : 'Pause'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger"
                              onClick={() => handleDeleteTable(table)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'offers' && (
            <section className="split-2">
              <div className="panel">
                <h2 style={{ marginTop: 0 }}>Walk-In Counter Offers</h2>
                <p style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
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
                        <div style={{ color: 'var(--muted)', marginTop: '0.2rem' }}>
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

                <h3>Create New Offer</h3>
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
                <h2 style={{ marginTop: 0 }}>Bookings by Ad Source (UTM)</h2>
                <p style={{ fontSize: '0.88rem', color: 'var(--muted)' }}>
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

                <h3>Bookings by Type</h3>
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
      </div>
    </div>
  );
}
