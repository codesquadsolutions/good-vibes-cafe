import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Ban,
  BarChart3,
  Boxes,
  Building2,
  CalendarDays,
  Camera,
  ChefHat,
  ChevronLeft,
  ClipboardList,
  Clock3,
  Eye,
  FileSpreadsheet,
  History,
  ImagePlus,
  LayoutDashboard,
  LayoutList,
  LogOut,
  Menu,
  MessageCircle,
  Pause,
  Pencil,
  Percent,
  Play,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Table2,
  Tag,
  Trash2,
  UserRound,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { adminApi, getToken, setToken } from './lib/api';
import { downloadTableQr, orderTableNumber } from './lib/tableQr';
import { menuItemImageUrl, shrinkMenuImage } from './lib/menuImage';
import BillingPanel from './BillingPanel';
import EightySixPanel from './EightySixPanel';
import GstPanel from './GstPanel';
import HappyHourPanel from './HappyHourPanel';
import OrderBanners from './OrderBanners';
import InventoryPanel from './InventoryPanel';
import KitchenPanel from './KitchenPanel';
import LiveAlerts from './LiveAlerts';
import MenuItemHistory from './MenuItemHistory';
import MorningStockCheck from './MorningStockCheck';
import MenuOptionsEditor, { optionsFromForm, optionsToForm } from './MenuOptionsEditor';
import OrdersPanel from './OrdersPanel';
import ReportsPanel from './ReportsPanel';
import StationHeatBadge from './StationHeatBadge';
import TodayPanel from './TodayPanel';
import UsersPanel from './UsersPanel';

const PROFILE_STORAGE_PREFIX = 'gv_admin_profile_';

const ALL_ADMIN_MENUS = [
  'dashboard',
  'billing',
  'today',
  'kitchen',
  'orders',
  'eightysix',
  'bookings',
  'spaces',
  'tables',
  'menu',
  'inventory',
  'happyhour',
  'reports',
  'gst',
  'offers',
  'users',
  'profile',
];

function profileStorageKey(adminId) {
  return `${PROFILE_STORAGE_PREFIX}${adminId || 'guest'}`;
}

function loadStoredProfile(adminId) {
  try {
    const raw = localStorage.getItem(profileStorageKey(adminId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredProfile(adminId, profile) {
  localStorage.setItem(profileStorageKey(adminId), JSON.stringify(profile));
}

/** Pages that share another page's permission instead of having their own. */
const MENU_ACCESS_ALIASES = { categories: 'menu', banners: 'happyhour' };

function canAccessMenu(admin, page) {
  if (!admin) return false;
  const key = MENU_ACCESS_ALIASES[page] || page;
  if (admin.role === 'OWNER') return true;
  if (key === 'profile') return true;
  if (!Array.isArray(admin.menuAccess) || admin.menuAccess.length === 0) {
    return key !== 'users';
  }
  return admin.menuAccess.includes(key);
}

function firstAccessibleTab(admin) {
  return ALL_ADMIN_MENUS.find((key) => canAccessMenu(admin, key)) || 'profile';
}

function mergeAdminProfile(admin) {
  if (!admin) return null;
  const id = admin.id || admin.sub;
  const stored = loadStoredProfile(id);
  return {
    ...admin,
    id,
    menuAccess: Array.isArray(admin.menuAccess) ? admin.menuAccess : null,
    name: stored?.name?.trim() || admin.name,
    phone: stored?.phone || '',
    title: stored?.title || 'Cafe Manager',
    avatarUrl: stored?.avatarUrl || '',
  };
}

function initialsFromName(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function readImageAsDataUrl(file, maxSize = 512) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('Image must be under 8MB'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function ProfileAvatar({ admin, size = 'md', className = '' }) {
  const initials = initialsFromName(admin?.name);
  if (admin?.avatarUrl) {
    return (
      <span className={`profile-avatar ${size} ${className}`.trim()}>
        <img src={admin.avatarUrl} alt="" />
      </span>
    );
  }
  return (
    <span className={`profile-avatar ${size} fallback ${className}`.trim()} aria-hidden="true">
      {initials}
    </span>
  );
}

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

const PRESET_MENU_GROUPS = ['Beverages', 'Starters', 'Main Course', 'Desserts'];

const EMPTY_MENU_CATEGORY_FORM = {
  name: '',
  slug: '',
  groupName: '',
  note: '',
  sortOrder: 0,
  active: true,
};

const EMPTY_MENU_ITEM_FORM = {
  categoryId: '',
  name: '',
  code: '',
  price: '',
  note: '',
  options: [],
  sortOrder: 0,
  active: true,
  available: true,
  gstRate: 5,
  priceIncludesGst: false,
  hsn: '',
  catalogKey: '',
  stockItemId: '',
  stockPerUnit: 1,
};

function formatMenuPrice(price) {
  if (price === null || price === undefined || price === '') return 'On display';
  return `₹${price}`;
}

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

const DOCK_MAG_RADIUS = 150;
const DOCK_MAG_GAP = 22;

function useDockMagnify(enabled, railRef) {
  const stateRef = useRef({ y: null, m: new Map(), t: 0, raf: 0 });

  useEffect(() => {
    const rail = railRef.current;
    if (!enabled || !rail || prefersReducedMotion()) {
      rail?.querySelectorAll('[data-dock]').forEach((el) => {
        el.style.removeProperty('--m');
        el.style.removeProperty('--g');
      });
      return undefined;
    }

    const state = stateRef.current;

    const tick = (now) => {
      const items = [...rail.querySelectorAll('[data-dock]')].filter((el) => el.offsetParent);
      const rects = items.map((el) => el.getBoundingClientRect());
      const gaps = items.map((el) => ((state.m.get(el) ?? 1) - 1) * DOCK_MAG_GAP);
      let shift = 0;
      let animating = false;

      const dt = state.t ? Math.min(64, now - state.t) : 16.7;
      state.t = now;
      const lerp = 1 - 0.88 ** (dt / 16.7);

      items.forEach((el, i) => {
        const center = rects[i].top + rects[i].height / 2 - shift - gaps[i] / 2;
        shift += gaps[i];
        const dist = state.y === null ? Infinity : Math.abs(state.y - center);
        const target =
          1 + 0.5 * (dist < DOCK_MAG_RADIUS ? (Math.cos((Math.PI * dist) / DOCK_MAG_RADIUS) + 1) / 2 : 0);
        const cur = state.m.get(el) ?? 1;
        let next = cur + (target - cur) * lerp;
        if (Math.abs(target - next) < 0.002) next = target;
        else animating = true;
        state.m.set(el, next);
      });

      items.forEach((el) => {
        const scale = state.m.get(el) ?? 1;
        if (scale === 1) {
          el.style.removeProperty('--m');
          el.style.removeProperty('--g');
        } else {
          el.style.setProperty('--m', scale.toFixed(4));
          el.style.setProperty('--g', `${((scale - 1) * DOCK_MAG_GAP).toFixed(2)}px`);
        }
      });

      if (animating || state.y !== null) {
        state.raf = requestAnimationFrame(tick);
      } else {
        state.t = 0;
        state.m.clear();
        state.raf = 0;
      }
    };

    const kick = () => {
      if (!state.raf) state.raf = requestAnimationFrame(tick);
    };

    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      state.y = e.clientY;
      kick();
    };

    const onLeave = () => {
      state.y = null;
      kick();
    };

    rail.addEventListener('pointermove', onMove);
    rail.addEventListener('pointerleave', onLeave);
    return () => {
      rail.removeEventListener('pointermove', onMove);
      rail.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(state.raf);
      state.raf = 0;
      rail.querySelectorAll('[data-dock]').forEach((el) => {
        el.style.removeProperty('--m');
        el.style.removeProperty('--g');
      });
    };
  }, [enabled, railRef]);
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
      onSuccess(mergeAdminProfile(res.admin));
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
  const [settleSessionId, setSettleSessionId] = useState(null);
  const [calendarDay, setCalendarDay] = useState('');

  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [tables, setTables] = useState([]);
  const [offers, setOffers] = useState([]);
  const [menuCategories, setMenuCategories] = useState([]);
  const [savingPick, setSavingPick] = useState('');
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
  const [tableOrderNumber, setTableOrderNumber] = useState('');
  const [tableSeats, setTableSeats] = useState(4);
  const [savingTable, setSavingTable] = useState(false);
  const [linkingSpaceId, setLinkingSpaceId] = useState('');
  const [linkTableId, setLinkTableId] = useState('');

  const [offerCode, setOfferCode] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerValid, setOfferValid] = useState('2026-12-31');
  const [booting, setBooting] = useState(() => !prefersReducedMotion());
  const [showSpaceForm, setShowSpaceForm] = useState(false);
  const [showBookingForm, setShowBookingForm] = useState(false);
  const [bookingDetailId, setBookingDetailId] = useState(null);
  const [bookingForm, setBookingForm] = useState(EMPTY_BOOKING_FORM);
  const [savingBooking, setSavingBooking] = useState(false);
  const [showTableForm, setShowTableForm] = useState(false);
  const [spaceSearch, setSpaceSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedMenuCategoryId, setSelectedMenuCategoryId] = useState('');
  const [showMenuCategoryForm, setShowMenuCategoryForm] = useState(false);
  const [editingMenuCategoryId, setEditingMenuCategoryId] = useState(null);
  const [menuCategoryForm, setMenuCategoryForm] = useState(EMPTY_MENU_CATEGORY_FORM);
  const [customMenuGroup, setCustomMenuGroup] = useState(false);
  const [menuCategorySlugTouched, setMenuCategorySlugTouched] = useState(false);
  const [savingMenuCategory, setSavingMenuCategory] = useState(false);
  const [showMenuItemForm, setShowMenuItemForm] = useState(false);
  const [editingMenuItemId, setEditingMenuItemId] = useState(null);
  const [menuItemForm, setMenuItemForm] = useState(EMPTY_MENU_ITEM_FORM);
  const [savingMenuItem, setSavingMenuItem] = useState(false);
  const [menuImageCurrentUrl, setMenuImageCurrentUrl] = useState('');
  const [menuImageDraft, setMenuImageDraft] = useState(null);
  const [menuImageRemoved, setMenuImageRemoved] = useState(false);
  const [uploadingImageItemId, setUploadingImageItemId] = useState('');
  const [stockOptions, setStockOptions] = useState([]);
  const [historyItem, setHistoryItem] = useState(null);
  const [profileForm, setProfileForm] = useState({
    name: '',
    phone: '',
    title: 'Cafe Manager',
    avatarUrl: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const avatarInputRef = useRef(null);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches,
  );
  const [railOpen, setRailOpen] = useState(
    () => !(typeof window !== 'undefined' && window.matchMedia('(max-width: 980px)').matches),
  );
  const dockRef = useRef(null);

  useDockMagnify(!railOpen && !isMobile, dockRef);

  useEffect(() => {
    if (!getToken()) {
      setCheckingAuth(false);
      return;
    }
    adminApi
      .me()
      .then((res) => setAdmin(mergeAdminProfile(res.admin)))
      .catch(() => setToken(''))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (!admin || tab !== 'profile') return;
    setProfileForm({
      name: admin.name || '',
      phone: admin.phone || '',
      title: admin.title || 'Cafe Manager',
      avatarUrl: admin.avatarUrl || '',
    });
  }, [admin?.id, tab]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 980px)');
    const sync = () => {
      const mobile = mq.matches;
      setIsMobile(mobile);
      setRailOpen(!mobile);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!isMobile || !railOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setRailOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [isMobile, railOpen]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setTab('bookings');
        window.setTimeout(() => searchRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const finishBoot = useCallback(() => setBooting(false), []);

  const goTab = useCallback((next) => {
    setTab((current) => {
      if (admin && !canAccessMenu(admin, next)) return current;
      return next;
    });
    if (window.matchMedia('(max-width: 980px)').matches) {
      setRailOpen(false);
    }
  }, [admin]);

  useEffect(() => {
    if (!admin) return;
    if (!canAccessMenu(admin, tab)) {
      setTab(firstAccessibleTab(admin));
    }
  }, [admin, tab]);

  useEffect(() => {
    if (admin) setBooting(!prefersReducedMotion());
  }, [admin]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statsRes, bookingsRes, spacesRes, tablesRes, offersRes, menuRes] = await Promise.all([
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
        adminApi.menuCategories(),
      ]);
      setStats(statsRes);
      setBookings(bookingsRes.bookings || []);
      setSpaces(spacesRes.spaces || []);
      setTables(tablesRes.tables || []);
      setOffers(offersRes.offers || []);
      const nextCategories = menuRes.categories || [];
      setMenuCategories(nextCategories);
      setSelectedMenuCategoryId((prev) =>
        prev && nextCategories.some((cat) => cat.id === prev) ? prev : '',
      );
      if (statsRes?.today) {
        setCalendarDay((prev) => prev || statsRes.today);
      }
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

  useEffect(() => {
    if (!bookingDetailId) return undefined;
    if (!bookings.some((b) => b.id === bookingDetailId)) {
      setBookingDetailId(null);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setBookingDetailId(null);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [bookingDetailId, bookings]);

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

  const handleToggleSpace = async (space) => {
    try {
      await adminApi.updateSpace(space.id, { active: space.active === false });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update space');
    }
  };

  const resetTableForm = () => {
    setEditingTableId(null);
    setTableLabel('');
    setTableOrderNumber('');
    setTableSeats(4);
    setShowTableForm(false);
  };

  const startCreateTable = () => {
    setEditingTableId(null);
    setTableLabel('');
    setTableOrderNumber('');
    setTableSeats(4);
    setShowTableForm(true);
  };

  const startEditTable = (table) => {
    setEditingTableId(table.id);
    setTableLabel(table.label || '');
    setTableOrderNumber(
      table.orderNumber != null && table.orderNumber !== ''
        ? String(table.orderNumber)
        : '',
    );
    setTableSeats(table.seats ?? 4);
    setShowTableForm(true);
  };

  const handleSaveTable = async (e) => {
    e.preventDefault();
    setSavingTable(true);
    setError('');
    try {
      const orderRaw = String(tableOrderNumber).trim();
      const payload = {
        label: tableLabel.trim(),
        seats: Number(tableSeats) || 1,
        orderNumber: orderRaw === '' ? null : Number(orderRaw),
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

  const handleDownloadTableQr = async (table) => {
    try {
      setError('');
      await downloadTableQr(table);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download QR');
    }
  };

  const openSpaceTableLinks = (spaceId) => {
    setLinkingSpaceId(spaceId);
    setLinkTableId('');
    setTab('spaces');
  };

  const resetMenuCategoryForm = () => {
    setEditingMenuCategoryId(null);
    setMenuCategoryForm(EMPTY_MENU_CATEGORY_FORM);
    setCustomMenuGroup(false);
    setMenuCategorySlugTouched(false);
    setShowMenuCategoryForm(false);
  };

  const startCreateMenuCategory = () => {
    setEditingMenuCategoryId(null);
    setMenuCategoryForm(EMPTY_MENU_CATEGORY_FORM);
    setCustomMenuGroup(false);
    setMenuCategorySlugTouched(false);
    setShowMenuItemForm(false);
    setEditingMenuItemId(null);
    setShowMenuCategoryForm(true);
  };

  const startEditMenuCategory = (category) => {
    setEditingMenuCategoryId(category.id);
    setMenuCategoryForm({
      name: category.name || '',
      slug: category.slug || '',
      groupName: category.groupName || '',
      note: category.note || '',
      sortOrder: category.sortOrder ?? 0,
      active: category.active !== false,
    });
    setCustomMenuGroup(false);
    setMenuCategorySlugTouched(true);
    setShowMenuItemForm(false);
    setEditingMenuItemId(null);
    setShowMenuCategoryForm(true);
    requestAnimationFrame(() =>
      document.querySelector('.menu-page .form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  };

  const updateMenuCategoryField = (field, value) => {
    setMenuCategoryForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'name' && !editingMenuCategoryId && !menuCategorySlugTouched) {
        next.slug = slugifyName(value);
      }
      return next;
    });
  };

  const handleSaveMenuCategory = async (e) => {
    e.preventDefault();
    setSavingMenuCategory(true);
    setError('');
    try {
      const payload = {
        name: menuCategoryForm.name.trim(),
        slug: (menuCategoryForm.slug || slugifyName(menuCategoryForm.name)).trim(),
        groupName: menuCategoryForm.groupName.trim() || null,
        note: menuCategoryForm.note.trim() || null,
        sortOrder: Number(menuCategoryForm.sortOrder) || 0,
        active: Boolean(menuCategoryForm.active),
      };
      if (editingMenuCategoryId) {
        await adminApi.updateMenuCategory(editingMenuCategoryId, payload);
      } else {
        const res = await adminApi.createMenuCategory(payload);
        if (res.category?.id) setSelectedMenuCategoryId(res.category.id);
      }
      resetMenuCategoryForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save menu category');
    } finally {
      setSavingMenuCategory(false);
    }
  };

  const handleDeleteMenuCategory = async (category) => {
    const ok = window.confirm(
      `Delete "${category.name}"?\n\nAll items in this category will be removed.`,
    );
    if (!ok) return;
    try {
      await adminApi.deleteMenuCategory(category.id);
      if (editingMenuCategoryId === category.id) resetMenuCategoryForm();
      if (selectedMenuCategoryId === category.id) setSelectedMenuCategoryId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete menu category');
    }
  };

  const handleToggleMenuCategory = async (category) => {
    try {
      await adminApi.updateMenuCategory(category.id, { active: category.active === false });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update menu category');
    }
  };

  const clearMenuImageDraft = (currentUrl = '') => {
    setMenuImageDraft((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setMenuImageRemoved(false);
    setMenuImageCurrentUrl(currentUrl);
  };

  const handlePickMenuImage = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const blob = await shrinkMenuImage(file);
      setMenuImageDraft((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return { blob, previewUrl: URL.createObjectURL(blob) };
      });
      setMenuImageRemoved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that image');
    }
  };

  const handleRemoveMenuImage = () => {
    clearMenuImageDraft(menuImageCurrentUrl);
    if (menuImageCurrentUrl) setMenuImageRemoved(true);
  };

  const replaceMenuItemInState = (item) => {
    setMenuCategories((prev) =>
      prev.map((cat) => ({
        ...cat,
        items: (cat.items || []).map((row) => (row.id === item.id ? { ...row, ...item } : row)),
      })),
    );
  };

  const handleCafePick = async (item, checked) => {
    setSavingPick(item.id);
    try {
      const saved = await adminApi.setCafePick(item.id, checked);
      replaceMenuItemInState({ id: item.id, cafePick: saved.cafePick });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Café picks');
    } finally {
      setSavingPick('');
    }
  };

  const handleQuickMenuImage = async (item, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImageItemId(item.id);
    setError('');
    try {
      const blob = await shrinkMenuImage(file);
      const res = await adminApi.uploadMenuItemImage(item.id, blob);
      replaceMenuItemInState(res.item);
      if (editingMenuItemId === item.id) clearMenuImageDraft(menuItemImageUrl(res.item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload photo');
    } finally {
      setUploadingImageItemId('');
    }
  };

  const resetMenuItemForm = () => {
    setEditingMenuItemId(null);
    setMenuItemForm({
      ...EMPTY_MENU_ITEM_FORM,
      categoryId: selectedMenuCategoryId || menuCategories[0]?.id || '',
    });
    clearMenuImageDraft();
    setShowMenuItemForm(false);
  };

  const startCreateMenuItem = () => {
    setEditingMenuItemId(null);
    clearMenuImageDraft();
    setMenuItemForm({
      ...EMPTY_MENU_ITEM_FORM,
      categoryId: selectedMenuCategoryId || menuCategories[0]?.id || '',
    });
    setShowMenuCategoryForm(false);
    setEditingMenuCategoryId(null);
    setShowMenuItemForm(true);
  };

  const startEditMenuItem = (item) => {
    setEditingMenuItemId(item.id);
    clearMenuImageDraft(menuItemImageUrl(item));
    setMenuItemForm({
      categoryId: item.categoryId || selectedMenuCategoryId || '',
      name: item.name || '',
      code: item.code == null ? '' : String(item.code),
      price: item.price === null || item.price === undefined ? '' : String(item.price),
      note: item.note || '',
      options: optionsToForm(item.options),
      sortOrder: item.sortOrder ?? 0,
      active: item.active !== false,
      available: item.available !== false,
      gstRate: item.gstRate ?? 5,
      priceIncludesGst: item.priceIncludesGst === true,
      hsn: item.hsn || '',
      catalogKey: item.catalogKey || '',
      stockItemId: item.stockItemId || '',
      stockPerUnit: item.stockPerUnit ?? 1,
    });
    setShowMenuCategoryForm(false);
    setEditingMenuCategoryId(null);
    setShowMenuItemForm(true);
    requestAnimationFrame(() =>
      document.querySelector('.menu-page .form-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  };

  useEffect(() => {
    if (!showMenuItemForm) return;
    adminApi
      .inventoryOptions()
      .then((res) => setStockOptions(res.items || []))
      .catch(() => setStockOptions([]));
  }, [showMenuItemForm]);

  const updateMenuItemField = (field, value) => {
    setMenuItemForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveMenuItem = async (e) => {
    e.preventDefault();
    setSavingMenuItem(true);
    setError('');
    try {
      const priceRaw = String(menuItemForm.price).trim();
      const codeRaw = String(menuItemForm.code ?? '').trim();
      const payload = {
        categoryId: menuItemForm.categoryId,
        name: menuItemForm.name.trim(),
        code: codeRaw === '' ? null : Number(codeRaw),
        price: priceRaw === '' ? null : Number(priceRaw),
        note: menuItemForm.note.trim() || null,
        options: optionsFromForm(menuItemForm.options),
        sortOrder: Number(menuItemForm.sortOrder) || 0,
        active: Boolean(menuItemForm.active),
        available: Boolean(menuItemForm.available),
        gstRate: Number(menuItemForm.gstRate) || 5,
        priceIncludesGst: Boolean(menuItemForm.priceIncludesGst),
        hsn: String(menuItemForm.hsn || '').trim() || null,
        catalogKey: String(menuItemForm.catalogKey || '').trim() || null,
        stockItemId: menuItemForm.stockItemId || null,
        stockPerUnit: Number(menuItemForm.stockPerUnit) > 0 ? Number(menuItemForm.stockPerUnit) : 1,
      };
      const res = editingMenuItemId
        ? await adminApi.updateMenuItem(editingMenuItemId, payload)
        : await adminApi.createMenuItem(payload);
      const savedId = res.item?.id || editingMenuItemId;
      if (!editingMenuItemId && savedId) setEditingMenuItemId(savedId);
      if (savedId && menuImageDraft?.blob) {
        await adminApi.uploadMenuItemImage(savedId, menuImageDraft.blob);
      } else if (savedId && menuImageRemoved) {
        await adminApi.removeMenuItemImage(savedId);
      }
      if (payload.categoryId) setSelectedMenuCategoryId(payload.categoryId);
      resetMenuItemForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save menu item');
    } finally {
      setSavingMenuItem(false);
    }
  };

  const handleDeleteMenuItem = async (item) => {
    const ok = window.confirm(`Delete "${item.name}" from the menu?`);
    if (!ok) return;
    try {
      await adminApi.deleteMenuItem(item.id);
      if (editingMenuItemId === item.id) resetMenuItemForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete menu item');
    }
  };

  const handleToggleMenuItem = async (item) => {
    try {
      await adminApi.updateMenuItem(item.id, { active: !item.active });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update menu item');
    }
  };

  const handleToggleMenuItemAvailable = async (item) => {
    try {
      const nextAvailable = item.available === false;
      await adminApi.updateMenuItem(item.id, { available: nextAvailable });
      setMenuCategories((prev) =>
        prev.map((cat) => ({
          ...cat,
          items: (cat.items || []).map((row) =>
            row.id === item.id ? { ...row, available: nextAvailable } : row,
          ),
        })),
      );
      if (editingMenuItemId === item.id) {
        setMenuItemForm((prev) => ({ ...prev, available: nextAvailable }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update availability');
    }
  };

  /** Morning stock check: throws on failure so the prompt keeps the item unanswered. */
  const markMenuItemBackInStock = async (item) => {
    try {
      await adminApi.updateMenuItem(item.id, { available: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update availability');
      throw err;
    }
    setMenuCategories((prev) =>
      prev.map((cat) => ({
        ...cat,
        items: (cat.items || []).map((row) => (row.id === item.id ? { ...row, available: true } : row)),
      })),
    );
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

  const updateProfileField = (key, value) => {
    setProfileForm((prev) => ({ ...prev, [key]: value }));
    setProfileSaved(false);
  };

  const handleAvatarPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      updateProfileField('avatarUrl', dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update photo');
    }
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (!admin) return;
    const name = profileForm.name.trim();
    if (name.length < 2) {
      setError('Name must be at least 2 characters');
      return;
    }
    setSavingProfile(true);
    setError('');
    const nextProfile = {
      name,
      phone: profileForm.phone.trim(),
      title: profileForm.title.trim() || 'Cafe Manager',
      avatarUrl: profileForm.avatarUrl || '',
    };
    saveStoredProfile(admin.id, nextProfile);
    setAdmin((prev) => (prev ? { ...prev, ...nextProfile, email: prev.email, id: prev.id, role: prev.role } : prev));
    setProfileSaved(true);
    setSavingProfile(false);
  };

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
  const lowStockCount = stats?.lowStockCount ?? 0;

  const refreshStats = useCallback(async () => {
    try {
      setStats(await adminApi.stats());
    } catch {
      /* next poll will retry */
    }
  }, []);

  const filteredSpaces = useMemo(() => {
    const q = spaceSearch.trim().toLowerCase();
    if (!q) return spaces;
    return spaces.filter((sp) => {
      const hay = `${sp.name || ''} ${sp.tagline || ''} ${sp.slug || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [spaces, spaceSearch]);

  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const list = tables.slice().sort((a, b) => String(a.label).localeCompare(String(b.label)));
    if (!q) return list;
    return list.filter((t) => String(t.label || '').toLowerCase().includes(q));
  }, [tables, tableSearch]);

  const selectedMenuCategory = useMemo(
    () => menuCategories.find((cat) => cat.id === selectedMenuCategoryId) || null,
    [menuCategories, selectedMenuCategoryId],
  );

  const menuItemGroups = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    // Item numbers are unique across the menu, so a numeric search ignores the category filter.
    const byCode = /^\d+$/.test(q);
    const scope = selectedMenuCategory && !byCode ? [selectedMenuCategory] : menuCategories;
    return scope
      .map((cat) => ({
        category: cat,
        items: (cat.items || []).filter((item) => {
          if (!q) return true;
          if (byCode) return item.code != null && String(item.code).startsWith(q);
          return `${item.name || ''} ${item.note || ''}`.toLowerCase().includes(q);
        }),
      }))
      .filter((group) => group.items.length > 0 || (!q && selectedMenuCategory));
  }, [selectedMenuCategory, menuCategories, menuSearch]);

  const menuItemCount = useMemo(
    () => menuCategories.reduce((sum, cat) => sum + (cat.items?.length || 0), 0),
    [menuCategories],
  );

  /** Categories bucketed by their group, in sort order; ungrouped categories stand alone. */
  const menuCategorySections = useMemo(() => {
    const sections = [];
    for (const cat of menuCategories) {
      const group = (cat.groupName || '').trim();
      const last = sections[sections.length - 1];
      const existing = group && sections.find((s) => s.group.toLowerCase() === group.toLowerCase());
      if (existing) existing.categories.push(cat);
      else if (!group && last && !last.group) last.categories.push(cat);
      else sections.push({ group, categories: [cat] });
    }
    return sections;
  }, [menuCategories]);

  const renderCategoryOptions = (renderOption) =>
    menuCategorySections.map((section) =>
      section.group ? (
        <optgroup key={`group-${section.group}`} label={section.group}>
          {section.categories.map(renderOption)}
        </optgroup>
      ) : (
        section.categories.map(renderOption)
      ),
    );

  const menuGroupNames = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const raw of [...PRESET_MENU_GROUPS, ...menuCategories.map((cat) => cat.groupName)]) {
      const name = (raw || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out;
  }, [menuCategories]);

  const greeting = useMemo(() => greetingForHour(new Date().getHours()), []);
  const firstName = useMemo(() => {
    const raw = (admin?.name || '').trim();
    if (!raw) return 'Manager';
    const cleaned = raw.replace(/^Good Vibes\s+/i, '').trim();
    return cleaned.split(/\s+/)[0] || 'Manager';
  }, [admin?.name]);

  const selectedCalendarDay = calendarDay || stats?.today || '';
  const calendarDays = stats?.calendar || [];
  const selectedDayData =
    calendarDays.find((d) => d.date === selectedCalendarDay) || calendarDays[0] || null;
  const weekStats = stats?.week;
  const floorStats = stats?.floor;
  const occupancyPct = floorStats?.occupancyPct ?? 0;
  const ringStyle = {
    background: `conic-gradient(#fff8f2 ${occupancyPct * 3.6}deg, rgba(255,248,242,0.18) 0deg)`,
  };

  if (checkingAuth) {
    return (
      <div className="app-atmosphere login-shell" style={{ color: 'var(--wine-deep)' }}>
        <RoomBackdrop />
        Loading Good Vibes Admin...
      </div>
    );
  }

  if (!admin) {
    return <LoginScreen onSuccess={setAdmin} />;
  }

  const menuCategoryFormPanel = showMenuCategoryForm ? (
    <div className="panel form-panel">
      <div className="panel-head">
        <div>
          <h3>{editingMenuCategoryId ? 'Edit category' : 'New category'}</h3>
          <p>Groups items on the cafe site menu board.</p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={resetMenuCategoryForm}
          aria-label="Close form"
        >
          <X size={16} />
        </button>
      </div>
      <form onSubmit={handleSaveMenuCategory} className="form-stack">
        <div className="field-grid">
          <label className="field field-span-2">
            <span>Name</span>
            <input
              className="input"
              placeholder="e.g. Thin Crust Italian Pizzas"
              value={menuCategoryForm.name}
              onChange={(e) => updateMenuCategoryField('name', e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Slug</span>
            <input
              className="input"
              placeholder="thin-crust-pizzas"
              value={menuCategoryForm.slug}
              onChange={(e) => {
                setMenuCategorySlugTouched(true);
                updateMenuCategoryField('slug', slugifyName(e.target.value));
              }}
              required
            />
          </label>
          <div className="field">
            <span>Parent group</span>
            <select
              className="select"
              aria-label="Parent group"
              value={
                customMenuGroup
                  ? '__new__'
                  : menuGroupNames.find(
                      (g) => g.toLowerCase() === (menuCategoryForm.groupName || '').trim().toLowerCase(),
                    ) || ''
              }
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setCustomMenuGroup(true);
                  updateMenuCategoryField('groupName', '');
                } else {
                  setCustomMenuGroup(false);
                  updateMenuCategoryField('groupName', e.target.value);
                }
              }}
            >
              <option value="">None (top-level)</option>
              {menuGroupNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              <option value="__new__">+ New parent group…</option>
            </select>
            {customMenuGroup ? (
              <input
                className="input"
                placeholder="Type new parent group name…"
                aria-label="New parent group name"
                value={menuCategoryForm.groupName}
                onChange={(e) => updateMenuCategoryField('groupName', e.target.value)}
                maxLength={80}
                autoFocus
                required
              />
            ) : null}
          </div>
          <label className="field">
            <span>Sort order</span>
            <input
              className="input"
              type="number"
              min="0"
              max="999"
              value={menuCategoryForm.sortOrder}
              onChange={(e) => updateMenuCategoryField('sortOrder', e.target.value)}
            />
          </label>
          <label className="field">
            <span>Note</span>
            <input
              className="input"
              placeholder="Optional line under the category title"
              value={menuCategoryForm.note}
              onChange={(e) => updateMenuCategoryField('note', e.target.value)}
            />
          </label>
        </div>
        <div className="check-row">
          <label className="check-pill">
            <input
              type="checkbox"
              checked={menuCategoryForm.active}
              onChange={(e) => updateMenuCategoryField('active', e.target.checked)}
            />
            Active on site
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-dark" disabled={savingMenuCategory}>
            {savingMenuCategory ? 'Saving...' : editingMenuCategoryId ? 'Save changes' : 'Create category'}
          </button>
          <button type="button" className="btn btn-outline" onClick={resetMenuCategoryForm}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  ) : null;

  return (
    <div className="app-atmosphere">
      <RoomBackdrop />
      {booting && <BootIntro onDone={finishBoot} />}
      <LiveAlerts
        onActivity={refreshStats}
        canSeeInventory={canAccessMenu(admin, 'inventory')}
        onOpenInventory={() => goTab('inventory')}
        canSeeBilling={canAccessMenu(admin, 'billing')}
        onOpenBill={(sessionId) => {
          setSettleSessionId(sessionId);
          goTab('billing');
        }}
      />
      <MorningStockCheck
        categories={menuCategories}
        enabled={!booting && canAccessMenu(admin, 'menu')}
        onMarkAvailable={markMenuItemBackInStock}
      />
      {historyItem && (
        <MenuItemHistory
          item={historyItem}
          categories={menuCategories}
          stockOptions={stockOptions}
          onClose={() => setHistoryItem(null)}
        />
      )}
      <div
        className={`dash-shell ${booting ? 'booting' : ''} ${railOpen ? 'rail-open' : 'rail-folded'}`}
        style={{ '--base': '1200ms' }}
      >
        <header className="app-topbar">
          <button
            type="button"
            className="hamburger-btn"
            aria-label={railOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={railOpen}
            onClick={() => setRailOpen((v) => !v)}
          >
            {railOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          <div className="app-topbar-brand">
            <div className="brand-mark">
              <img src="/logo.webp" alt="" />
            </div>
            <div>
              <strong>Good Vibes</strong>
              <span>Cafe workspace</span>
            </div>
          </div>
          <button
            type="button"
            className="topbar-profile"
            aria-label="Open profile"
            title="Profile"
            onClick={() => goTab('profile')}
          >
            <ProfileAvatar admin={admin} size="md" />
          </button>
        </header>

        {isMobile && railOpen && (
          <button
            type="button"
            className="dock-scrim"
            aria-label="Close menu"
            onClick={() => setRailOpen(false)}
          />
        )}

        <aside
          ref={dockRef}
          className={`dock ${railOpen ? 'open' : ''}`}
          aria-hidden={isMobile && !railOpen ? true : undefined}
          inert={isMobile && !railOpen ? true : undefined}
        >
          <button
            type="button"
            className="dock-toggle"
            aria-label={railOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            title={railOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            onClick={() => setRailOpen((v) => !v)}
          >
            <ChevronLeft size={16} strokeWidth={2.4} />
          </button>

          <div className="dock-brand">
            <div className="brand-mark">
              <img src="/logo.webp" alt="" />
            </div>
            <div className="dock-brand-copy">
              <strong>Good Vibes</strong>
              <span>Cafe workspace</span>
            </div>
          </div>

          <div className="dock-search dock-cafe-name">
            <span className="dock-search-field">
              <strong>Cafe Good Vibes</strong>
            </span>
          </div>

          <nav className="dock-nav-wrap" aria-label="Workspace">
            <div className="dock-section">
              <div className="dock-label">Main</div>
              {canAccessMenu(admin, 'dashboard') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'dashboard' ? 'active' : ''}`}
                  style={{ '--i': 0 }}
                  data-dock
                  data-tip="Dashboard"
                  aria-label="Dashboard"
                  aria-current={tab === 'dashboard' ? 'page' : undefined}
                  onClick={() => goTab('dashboard')}
                >
                  <LayoutDashboard size={18} />
                  <span className="dock-link-label">Dashboard</span>
                </button>
              )}
              {canAccessMenu(admin, 'billing') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'billing' ? 'active' : ''}`}
                  style={{ '--i': 1 }}
                  data-dock
                  data-tip="Billing"
                  aria-label="Billing"
                  aria-current={tab === 'billing' ? 'page' : undefined}
                  onClick={() => {
                    setSettleSessionId(null);
                    goTab('billing');
                  }}
                >
                  <Receipt size={18} />
                  <span className="dock-link-label">Billing</span>
                </button>
              )}
              {canAccessMenu(admin, 'kitchen') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'kitchen' ? 'active' : ''}`}
                  style={{ '--i': 3 }}
                  data-dock
                  data-tip="Kitchen"
                  aria-label="Kitchen"
                  aria-current={tab === 'kitchen' ? 'page' : undefined}
                  onClick={() => goTab('kitchen')}
                >
                  <ChefHat size={18} />
                  <span className="dock-link-label">Kitchen</span>
                  {(stats?.kitchen?.sent ?? 0) > 0 && (
                    <span className="dock-count">{stats.kitchen.sent}</span>
                  )}
                </button>
              )}
              {canAccessMenu(admin, 'orders') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'orders' ? 'active' : ''}`}
                  style={{ '--i': 4 }}
                  data-dock
                  data-tip="Orders"
                  aria-label="Orders"
                  aria-current={tab === 'orders' ? 'page' : undefined}
                  onClick={() => goTab('orders')}
                >
                  <ShoppingBag size={18} />
                  <span className="dock-link-label">Orders</span>
                </button>
              )}
              {canAccessMenu(admin, 'menu') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'menu' ? 'active' : ''}`}
                  style={{ '--i': 5 }}
                  data-dock
                  data-tip="Menu"
                  aria-label="Menu"
                  aria-current={tab === 'menu' ? 'page' : undefined}
                  onClick={() => goTab('menu')}
                >
                  <Utensils size={18} />
                  <span className="dock-link-label">Menu</span>
                </button>
              )}
              {canAccessMenu(admin, 'categories') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'categories' ? 'active' : ''}`}
                  style={{ '--i': 5 }}
                  data-dock
                  data-tip="Categories"
                  aria-label="Categories"
                  aria-current={tab === 'categories' ? 'page' : undefined}
                  onClick={() => goTab('categories')}
                >
                  <LayoutList size={18} />
                  <span className="dock-link-label">Categories</span>
                </button>
              )}
              {canAccessMenu(admin, 'eightysix') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'eightysix' ? 'active' : ''}`}
                  style={{ '--i': 6 }}
                  data-dock
                  data-tip="Out of Stock"
                  aria-label="Out of Stock"
                  aria-current={tab === 'eightysix' ? 'page' : undefined}
                  onClick={() => goTab('eightysix')}
                >
                  <Ban size={18} />
                  <span className="dock-link-label">Out of Stock</span>
                </button>
              )}
              {canAccessMenu(admin, 'bookings') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'bookings' ? 'active' : ''}`}
                  style={{ '--i': 7 }}
                  data-dock
                  data-tip="Bookings"
                  aria-label="Bookings"
                  aria-current={tab === 'bookings' ? 'page' : undefined}
                  onClick={() => goTab('bookings')}
                >
                  <ClipboardList size={18} />
                  <span className="dock-link-label">Bookings</span>
                  {(stats?.pendingCount ?? 0) > 0 && (
                    <span className="dock-count">{stats.pendingCount}</span>
                  )}
                </button>
              )}
              {canAccessMenu(admin, 'today') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'today' ? 'active' : ''}`}
                  style={{ '--i': 8 }}
                  data-dock
                  data-tip="Today"
                  aria-label="Today"
                  aria-current={tab === 'today' ? 'page' : undefined}
                  onClick={() => goTab('today')}
                >
                  <CalendarDays size={18} />
                  <span className="dock-link-label">Today</span>
                </button>
              )}
              {canAccessMenu(admin, 'spaces') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'spaces' ? 'active' : ''}`}
                  style={{ '--i': 9 }}
                  data-dock
                  data-tip="Spaces"
                  aria-label="Spaces"
                  aria-current={tab === 'spaces' ? 'page' : undefined}
                  onClick={() => goTab('spaces')}
                >
                  <Building2 size={18} />
                  <span className="dock-link-label">Spaces</span>
                </button>
              )}
              {canAccessMenu(admin, 'tables') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'tables' ? 'active' : ''}`}
                  style={{ '--i': 10 }}
                  data-dock
                  data-tip="Tables"
                  aria-label="Tables"
                  aria-current={tab === 'tables' ? 'page' : undefined}
                  onClick={() => goTab('tables')}
                >
                  <Table2 size={18} />
                  <span className="dock-link-label">Tables</span>
                </button>
              )}
              {canAccessMenu(admin, 'inventory') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'inventory' ? 'active' : ''}`}
                  style={{ '--i': 11 }}
                  data-dock
                  data-tip="Inventory"
                  aria-label="Inventory"
                  aria-current={tab === 'inventory' ? 'page' : undefined}
                  onClick={() => goTab('inventory')}
                >
                  <Boxes size={18} />
                  <span className="dock-link-label">Inventory</span>
                  {lowStockCount > 0 && <span className="dock-count">{lowStockCount}</span>}
                </button>
              )}
              {canAccessMenu(admin, 'happyhour') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'happyhour' ? 'active' : ''}`}
                  style={{ '--i': 12 }}
                  data-dock
                  data-tip="Happy Hour"
                  aria-label="Happy Hour"
                  aria-current={tab === 'happyhour' ? 'page' : undefined}
                  onClick={() => goTab('happyhour')}
                >
                  <Percent size={18} />
                  <span className="dock-link-label">Happy Hour</span>
                </button>
              )}
              {canAccessMenu(admin, 'banners') && (
                <button type="button" className={`dock-link ${tab === 'banners' ? 'active' : ''}`}
                  style={{ '--i': 13 }} data-dock data-tip="Offer Banners" aria-label="Offer Banners"
                  aria-current={tab === 'banners' ? 'page' : undefined} onClick={() => goTab('banners')}>
                  <ImagePlus size={18} />
                  <span className="dock-link-label">Offer Banners</span>
                </button>
              )}
            </div>

            {(canAccessMenu(admin, 'reports') || canAccessMenu(admin, 'gst')) && (
              <div className="dock-section">
                <div className="dock-label">Finance</div>
                {canAccessMenu(admin, 'reports') && (
                  <button
                    type="button"
                    className={`dock-link ${tab === 'reports' ? 'active' : ''}`}
                    style={{ '--i': 13 }}
                    data-dock
                    data-tip="Reports"
                    aria-label="Reports"
                    aria-current={tab === 'reports' ? 'page' : undefined}
                    onClick={() => goTab('reports')}
                  >
                    <BarChart3 size={18} />
                    <span className="dock-link-label">Reports</span>
                  </button>
                )}
                {canAccessMenu(admin, 'gst') && (
                  <button
                    type="button"
                    className={`dock-link ${tab === 'gst' ? 'active' : ''}`}
                    style={{ '--i': 14 }}
                    data-dock
                    data-tip="GST Pack"
                    aria-label="GST Pack"
                    aria-current={tab === 'gst' ? 'page' : undefined}
                    onClick={() => goTab('gst')}
                  >
                    <FileSpreadsheet size={18} />
                    <span className="dock-link-label">GST Pack</span>
                  </button>
                )}
              </div>
            )}

            <div className="dock-section">
              <div className="dock-label">Growth</div>
              {canAccessMenu(admin, 'offers') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'offers' ? 'active' : ''}`}
                  style={{ '--i': 15 }}
                  data-dock
                  data-tip="Offers"
                  aria-label="Offers & Ad ROI"
                  aria-current={tab === 'offers' ? 'page' : undefined}
                  onClick={() => goTab('offers')}
                >
                  <Tag size={18} />
                  <span className="dock-link-label">Offers & Ad ROI</span>
                </button>
              )}
              {canAccessMenu(admin, 'users') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'users' ? 'active' : ''}`}
                  style={{ '--i': 16 }}
                  data-dock
                  data-tip="Users"
                  aria-label="User Management"
                  aria-current={tab === 'users' ? 'page' : undefined}
                  onClick={() => goTab('users')}
                >
                  <Users size={18} />
                  <span className="dock-link-label">User Management</span>
                </button>
              )}
              {canAccessMenu(admin, 'profile') && (
                <button
                  type="button"
                  className={`dock-link ${tab === 'profile' ? 'active' : ''}`}
                  style={{ '--i': 17 }}
                  data-dock
                  data-tip="Profile"
                  aria-label="Profile"
                  aria-current={tab === 'profile' ? 'page' : undefined}
                  onClick={() => goTab('profile')}
                >
                  <UserRound size={18} />
                  <span className="dock-link-label">Profile</span>
                </button>
              )}
            </div>
          </nav>

          <button type="button" className="dock-meta dock-meta-btn" onClick={() => goTab('profile')}>
            <ProfileAvatar admin={admin} size="sm" />
            <span className="dock-meta-copy">
              <strong>{admin.name}</strong>
              <span className="dock-meta-email">{admin.email}</span>
            </span>
          </button>

          <div className="dock-foot">
            <button
              type="button"
              className="dock-link"
              data-dock
              data-tip="Logout"
              aria-label="Logout"
              onClick={() => {
                setToken('');
                setAdmin(null);
              }}
            >
              <LogOut size={18} />
              <span className="dock-link-label">Logout</span>
            </button>
          </div>
        </aside>

        <main className="stage">
          {error && <div className="error-box">{error}</div>}

          {tab === 'billing' && canAccessMenu(admin, 'billing') && (
            <BillingPanel
              settleSessionId={settleSessionId}
              onError={(message) => setError(message)}
              onSettled={() => setSettleSessionId(null)}
            />
          )}

          {tab === 'today' && canAccessMenu(admin, 'today') && (
            <TodayPanel onError={(message) => setError(message)} />
          )}

          {tab === 'kitchen' && canAccessMenu(admin, 'kitchen') && (
            <KitchenPanel onError={(message) => setError(message)} />
          )}

          {tab === 'orders' && canAccessMenu(admin, 'orders') && (
            <OrdersPanel
              onError={(message) => setError(message)}
              onSettleSession={(sessionId) => {
                setSettleSessionId(sessionId);
                goTab('billing');
              }}
            />
          )}

          {tab === 'eightysix' && canAccessMenu(admin, 'eightysix') && (
            <EightySixPanel onError={(message) => setError(message)} />
          )}

          {tab === 'users' && canAccessMenu(admin, 'users') && (
            <UsersPanel currentAdmin={admin} onError={(message) => setError(message)} />
          )}

          {tab === 'inventory' && canAccessMenu(admin, 'inventory') && (
            <InventoryPanel
              onError={(message) => setError(message)}
              onChanged={() => {
                refreshStats();
                adminApi
                  .menuCategories()
                  .then((res) => setMenuCategories(res.categories || []))
                  .catch(() => {});
              }}
            />
          )}

          {tab === 'banners' && canAccessMenu(admin, 'banners') && <OrderBanners />}
          {tab === 'happyhour' && canAccessMenu(admin, 'happyhour') && (
            <HappyHourPanel onError={(message) => setError(message)} />
          )}

          {tab === 'reports' && canAccessMenu(admin, 'reports') && (
            <ReportsPanel onError={(message) => setError(message)} />
          )}

          {tab === 'gst' && canAccessMenu(admin, 'gst') && (
            <GstPanel onError={(message) => setError(message)} />
          )}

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

              <div className="dash-board">
                <article className="week-hero">
                  <div className="week-hero-copy">
                    <span className="week-hero-eyebrow">This week · floor outlook</span>
                    <h2 className="week-hero-title">Tables & spaces booked for the week</h2>
                    <p className="week-hero-sub">
                      {weekStats?.total
                        ? `${weekStats.total} booking${weekStats.total === 1 ? '' : 's'} · ${weekStats.guests || 0} guests expected`
                        : 'No bookings on the books for this week yet.'}
                    </p>
                    <div className="week-hero-stats">
                      <div>
                        <strong>{weekStats?.tablesBooked ?? 0}</strong>
                        <span>Tables booked</span>
                      </div>
                      <div>
                        <strong>{weekStats?.spacesBooked ?? 0}</strong>
                        <span>Spaces booked</span>
                      </div>
                      <div>
                        <strong>{stats?.todayCount ?? 0}</strong>
                        <span>Today</span>
                      </div>
                    </div>
                    <div className="week-hero-actions">
                      <button
                        type="button"
                        className="btn btn-light"
                        onClick={() => goTab('billing')}
                      >
                        Open tables <ArrowUpRight size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost-light"
                        onClick={() => {
                          setStatusFilter('ALL');
                          setDateFilter('');
                          setTab('bookings');
                        }}
                      >
                        View bookings
                      </button>
                      <button
                        type="button"
                        className="btn btn-fab btn-fab-light"
                        aria-label="Add booking"
                        title="Add booking"
                        onClick={() => {
                          resetBookingForm();
                          setShowBookingForm(true);
                          setTab('bookings');
                        }}
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                  </div>
                  <div className="week-hero-ring" aria-hidden="true">
                    <div className="occupancy-ring" style={ringStyle}>
                      <div className="occupancy-ring-core">
                        <strong>{occupancyPct}%</strong>
                        <span>on floor</span>
                      </div>
                    </div>
                    <p className="occupancy-caption">
                      {floorStats?.activeTables ?? 0} of {floorStats?.activeTableCount ?? 0} tables
                      seated now
                    </p>
                  </div>
                </article>

                <aside className="dash-calendar">
                  <div className="dash-cal-head">
                    <div>
                      <strong className="dash-cal-daynum">
                        {selectedDayData
                          ? String(Number(selectedDayData.date.slice(-2))).padStart(2, '0')
                          : '--'}
                      </strong>
                      <span className="dash-cal-weekday">
                        {selectedDayData?.weekday || '—'}
                      </span>
                    </div>
                    <p>
                      {weekStats?.start && weekStats?.end
                        ? `Week ${weekStats.start.slice(5)} → ${weekStats.end.slice(5)}`
                        : 'This week'}
                      {selectedDayData ? ` · ${selectedDayData.count} bookings` : ''}
                    </p>
                  </div>

                  <div className="dash-cal-strip" role="tablist" aria-label="Week days">
                    {calendarDays.map((day) => {
                      const dayNum = Number(day.date.slice(-2));
                      const active = day.date === selectedCalendarDay;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`dash-cal-chip ${active ? 'active' : ''}`}
                          onClick={() => setCalendarDay(day.date)}
                        >
                          <span>{day.weekday?.[0] || '?'}</span>
                          <strong>{dayNum}</strong>
                          {day.count > 0 ? <i /> : null}
                        </button>
                      );
                    })}
                  </div>

                  <div className="dash-cal-events">
                    {!selectedDayData?.bookings?.length ? (
                      <div className="dash-cal-empty">No bookings on this day.</div>
                    ) : (
                      selectedDayData.bookings.map((b, idx) => (
                        <button
                          key={b.id}
                          type="button"
                          className="dash-cal-event"
                          onClick={() => {
                            setStatusFilter('ALL');
                            setDateFilter(selectedDayData.date);
                            setSearch(b.code || b.customerName || '');
                            setTab('bookings');
                          }}
                        >
                          <div className="dash-cal-event-time">
                            <strong>{b.timeSlot}</strong>
                            {idx === 0 && selectedDayData.date === stats?.today ? (
                              <span className="dash-cal-next">Next</span>
                            ) : null}
                          </div>
                          <div className="dash-cal-event-body">
                            <strong>
                              {b.customerName}
                              {b.tableLabel ? ` · ${b.tableLabel}` : ''}
                            </strong>
                            <span>
                              {b.type === 'TABLE'
                                ? b.spaceName || 'Table booking'
                                : b.spaceName || b.type}
                              {' · '}
                              {b.guestCount} guests
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </aside>
              </div>

              {(canAccessMenu(admin, 'kitchen') || (stats?.floor?.waiterCalls ?? 0) > 0) && (
                <div className="dash-live-strip">
                  {canAccessMenu(admin, 'kitchen') && (
                    <StationHeatBadge
                      sent={stats?.kitchen?.sent ?? 0}
                      preparing={stats?.kitchen?.preparing ?? 0}
                      ready={stats?.kitchen?.ready ?? 0}
                      onClick={() => goTab('kitchen')}
                    />
                  )}
                  {(stats?.floor?.waiterCalls ?? 0) > 0 && (
                    <span className="dash-live-chip warn">
                      {stats.floor.waiterCalls} table{stats.floor.waiterCalls === 1 ? '' : 's'} calling staff
                    </span>
                  )}
                  {lowStockCount > 0 && canAccessMenu(admin, 'inventory') && (
                    <button type="button" className="dash-live-chip" onClick={() => goTab('inventory')}>
                      <Boxes size={14} /> {lowStockCount} item{lowStockCount === 1 ? '' : 's'} low on stock
                    </button>
                  )}
                </div>
              )}

              <section className="floor-kpi-grid">
                <button
                  type="button"
                  className="floor-kpi"
                  style={{ '--i': 0 }}
                  onClick={() => goTab('billing')}
                >
                  <div className="floor-kpi-top">
                    <span className="floor-kpi-icon">
                      <Table2 size={16} />
                    </span>
                    <span className="floor-kpi-hint">Live now</span>
                  </div>
                  <RollingNumber value={floorStats?.activeTables ?? 0} className="floor-kpi-value" />
                  <div className="floor-kpi-label">Active tables</div>
                  <p className="floor-kpi-sub">Open QR dine-in tabs · still dining</p>
                </button>

                <button
                  type="button"
                  className="floor-kpi"
                  style={{ '--i': 1 }}
                  onClick={() => goTab('orders')}
                >
                  <div className="floor-kpi-top">
                    <span className="floor-kpi-icon">
                      <Utensils size={16} />
                    </span>
                    <span className="floor-kpi-hint">Re-approach</span>
                  </div>
                  <RollingNumber
                    value={floorStats?.completedTables ?? 0}
                    className="floor-kpi-value"
                  />
                  <div className="floor-kpi-label">Completed tables</div>
                  <p className="floor-kpi-sub">Tabs paid / closed today · offer dessert</p>
                </button>

                <button
                  type="button"
                  className="floor-kpi floor-kpi-accent"
                  style={{ '--i': 2 }}
                  onClick={() => {
                    if ((floorStats?.billsRequested ?? 0) > 0) goTab('orders');
                    else {
                      setStatusFilter('PENDING');
                      setTab('bookings');
                    }
                  }}
                >
                  <div className="floor-kpi-top">
                    <span className="floor-kpi-icon">
                      <Clock3 size={16} />
                    </span>
                    <span className="floor-kpi-hint">Needs review</span>
                  </div>
                  <RollingNumber
                    value={floorStats?.pendingCount ?? 0}
                    className="floor-kpi-value"
                  />
                  <div className="floor-kpi-label">Needs attention</div>
                  <p className="floor-kpi-sub">
                    {(floorStats?.billsRequested ?? 0) > 0
                      ? `${floorStats.billsRequested} bill request${floorStats.billsRequested === 1 ? '' : 's'}${(floorStats?.bookingPending ?? 0) > 0 ? ` · ${floorStats.bookingPending} booking` : ''}`
                      : 'Bill requests + booking approvals'}
                  </p>
                </button>

                <button
                  type="button"
                  className="floor-kpi"
                  style={{ '--i': 3 }}
                  onClick={() => goTab('billing')}
                >
                  <div className="floor-kpi-top">
                    <span className="floor-kpi-icon">
                      <Users size={16} />
                    </span>
                    <span className="floor-kpi-hint">On floor</span>
                  </div>
                  <RollingNumber
                    value={floorStats?.guestsOnFloor ?? 0}
                    className="floor-kpi-value"
                  />
                  <div className="floor-kpi-label">Open tabs</div>
                  <p className="floor-kpi-sub">
                    {floorStats?.activeKitchenOrders ?? 0} kitchen ticket{(floorStats?.activeKitchenOrders ?? 0) === 1 ? '' : 's'} in flight
                  </p>
                </button>
              </section>
            </section>
          )}

          {tab === 'bookings' && (
            <section className="page-section bookings-page">
              <div className="page-head bookings-head">
                <h2 className="page-title">
                  <ClipboardList size={18} className="bookings-title-icon" aria-hidden="true" />
                  Bookings
                </h2>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className={`btn btn-outline bookings-pending-btn${statusFilter === 'PENDING' ? ' is-active' : ''}`}
                    onClick={() => setStatusFilter((prev) => (prev === 'PENDING' ? 'ALL' : 'PENDING'))}
                  >
                    <Clock3 size={15} />
                    <span className="bookings-pending-label">Pending</span>
                    {(stats?.pendingCount ?? 0) > 0 ? (
                      <span className="bookings-pending-count">{stats.pendingCount}</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add booking"
                    title="Add booking"
                    onClick={startCreateBooking}
                  >
                    <Plus size={18} />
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

              <section className="panel bookings-panel">
              <div className="toolbar bookings-filters">
                <input
                  type="search"
                  ref={searchRef}
                  className="input bookings-filter-search"
                  placeholder="Code, guest, or phone"
                  aria-label="Search bookings"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                <div className="bookings-filter-row">
                  <select
                    className="select"
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s === 'ALL' ? 'All status' : s}
                      </option>
                    ))}
                  </select>

                  <select
                    className="select"
                    aria-label="Filter by type"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                  >
                    {TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t === 'ALL' ? 'All types' : t}
                      </option>
                    ))}
                  </select>

                  <div className="bookings-filter-date">
                    <input
                      type="date"
                      className="input"
                      aria-label="Filter by date"
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                    />
                    {dateFilter ? (
                      <button
                        type="button"
                        className="bookings-date-clear"
                        aria-label="Clear date"
                        onClick={() => setDateFilter('')}
                      >
                        <X size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {bookings.length === 0 ? (
                <p style={{ color: 'var(--muted)', textAlign: 'center', padding: '1.25rem 0' }}>
                  No bookings match the current filters.
                </p>
              ) : (
                <div className="booking-list orders-card-list">
                  {bookings.map((b) => {
                    const spaceName = spaces.find((sp) => sp.id === b.spaceId)?.name;
                    return (
                    <article className="order-card booking-card" key={b.id}>
                      <div className="order-card-top">
                        <div className="order-card-main">
                          <strong>{b.customerName || 'Guest'}</strong>
                          <span className="order-card-sub">
                            {b.code} · {b.date} · {b.timeSlot}
                          </span>
                        </div>
                        <span className={`badge badge-${b.status}`}>{b.status}</span>
                      </div>

                      <div className="order-card-meta">
                        <span className="badge badge-type">{b.type}</span>
                        <span>{b.guestCount} guests</span>
                        {b.table?.label ? <span>{b.table.label}</span> : null}
                        {spaceName ? <span>{spaceName}</span> : null}
                        <a href={`tel:${b.customerPhone}`}>{b.customerPhone}</a>
                      </div>

                      <div className="order-card-foot">
                        <div className="order-card-total">
                          <button
                            type="button"
                            className="btn btn-outline order-view-btn"
                            onClick={() => setBookingDetailId(b.id)}
                          >
                            <Eye size={15} />
                            View
                          </button>
                        </div>
                        <div className="order-card-actions booking-card-actions">
                          {b.status === 'PENDING' ? (
                            <button
                              type="button"
                              className="btn btn-bamboo"
                              onClick={() => updateBooking(b.id, { status: 'CONFIRMED' })}
                            >
                              Confirm
                            </button>
                          ) : null}
                          {b.status === 'CONFIRMED' ? (
                            <button
                              type="button"
                              className="btn btn-dark"
                              onClick={() => updateBooking(b.id, { status: 'SEATED' })}
                            >
                              Seated
                            </button>
                          ) : null}
                          {b.status === 'SEATED' ? (
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() => updateBooking(b.id, { status: 'COMPLETED' })}
                            >
                              Complete
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                    );
                  })}
                </div>
              )}
            </section>

              {bookingDetailId
                ? createPortal(
                    (() => {
                      const b = bookings.find((row) => row.id === bookingDetailId);
                      if (!b) return null;
                      const close = () => setBookingDetailId(null);
                      return (
                        <div className="order-modal-scrim" role="presentation" onClick={close}>
                          <div
                            className="order-modal booking-detail-modal"
                            role="dialog"
                            aria-modal="true"
                            aria-label="Booking details"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <header className="order-modal-head">
                              <div>
                                <h3>{b.customerName || 'Guest'}</h3>
                                <p>
                                  {b.code} · {b.date} · {b.timeSlot} · {b.guestCount} guests
                                </p>
                              </div>
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                onClick={close}
                                aria-label="Close"
                              >
                                <X size={18} />
                              </button>
                            </header>

                            <div className="order-modal-items booking-detail-body">
                              <div className="booking-detail-row">
                                <span>Status</span>
                                <strong className={`badge badge-${b.status}`}>{b.status}</strong>
                              </div>
                              <div className="booking-detail-row">
                                <span>Type</span>
                                <strong>{b.type}</strong>
                              </div>
                              <div className="booking-detail-row">
                                <span>Phone</span>
                                <a href={`tel:${b.customerPhone}`}>{b.customerPhone}</a>
                              </div>
                              {b.utmSource ? (
                                <div className="booking-detail-row">
                                  <span>Source</span>
                                  <strong>via {b.utmSource}</strong>
                                </div>
                              ) : null}
                              {b.occasionNotes ? (
                                <div className="booking-detail-notes">
                                  <span>Notes</span>
                                  <p>{b.occasionNotes}</p>
                                </div>
                              ) : null}
                              {Array.isArray(b.addons) && b.addons.length > 0 ? (
                                <div className="booking-detail-notes">
                                  <span>Add-ons</span>
                                  <p>{b.addons.join(', ')}</p>
                                </div>
                              ) : null}

                              <label className="field">
                                <span>Space</span>
                                <select
                                  className="select"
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
                              </label>

                              <label className="field">
                                <span>Table</span>
                                <select
                                  className="select"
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
                              </label>
                            </div>

                            <footer className="order-modal-foot booking-detail-foot">
                              <a
                                href={formatWhatsAppGuest(b)}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-saffron"
                              >
                                <MessageCircle size={14} /> WhatsApp
                              </a>
                              <div className="booking-detail-actions">
                                {b.status === 'PENDING' ? (
                                  <button
                                    type="button"
                                    className="btn btn-bamboo"
                                    onClick={() => updateBooking(b.id, { status: 'CONFIRMED' })}
                                  >
                                    Confirm
                                  </button>
                                ) : null}
                                {b.status === 'CONFIRMED' ? (
                                  <button
                                    type="button"
                                    className="btn btn-dark"
                                    onClick={() => updateBooking(b.id, { status: 'SEATED' })}
                                  >
                                    Seated
                                  </button>
                                ) : null}
                                {(b.status === 'CONFIRMED' || b.status === 'SEATED') && (
                                  <button
                                    type="button"
                                    className="btn btn-outline"
                                    onClick={() => updateBooking(b.id, { status: 'COMPLETED' })}
                                  >
                                    Complete
                                  </button>
                                )}
                                {b.status !== 'CANCELLED' && b.status !== 'COMPLETED' ? (
                                  <button
                                    type="button"
                                    className="btn btn-danger"
                                    onClick={() => updateBooking(b.id, { status: 'CANCELLED' })}
                                  >
                                    Cancel
                                  </button>
                                ) : null}
                              </div>
                            </footer>
                          </div>
                        </div>
                      );
                    })(),
                    document.body,
                  )
                : null}
            </section>
          )}

          {tab === 'spaces' && (
            <section className="page-section spaces-page">
              <div className="page-head spaces-head">
                <h2 className="page-title">Spaces</h2>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add space"
                    title="Add space"
                    onClick={startCreateSpace}
                  >
                    <Plus size={18} />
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
                          placeholder="e.g. COSMO"
                          value={spaceForm.name}
                          onChange={(e) => updateSpaceField('name', e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Slug</span>
                        <input
                          className="input"
                          placeholder="cosmo"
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
                          <div className="table-row-main">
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
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add space"
                    title="Add space"
                    onClick={startCreateSpace}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              ) : (
                <>
                  <label className="list-search">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      className="input"
                      placeholder="Search spaces…"
                      aria-label="Search spaces"
                      value={spaceSearch}
                      onChange={(e) => setSpaceSearch(e.target.value)}
                    />
                  </label>

                  {filteredSpaces.length === 0 ? (
                    <p className="empty-inline">No spaces match “{spaceSearch.trim()}”.</p>
                  ) : (
                    <div className="space-grid">
                      {filteredSpaces.map((sp) => (
                        <article
                          className={`space-card ${linkingSpaceId === sp.id ? 'is-linking' : ''}`}
                          key={sp.id}
                        >
                          <div className="space-card-top">
                            <div className="space-card-copy">
                              <h3 className="serif">{sp.name}</h3>
                              {sp.tagline ? <p>{sp.tagline}</p> : null}
                            </div>
                            <span
                              className={`badge ${sp.active === false ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}
                            >
                              {sp.active === false ? 'Off' : 'On'}
                            </span>
                          </div>
                          <div className="meta-chips">
                            <span>{sp.capacity} cap</span>
                            <span>Min {sp.minGuests || 1}</span>
                            <span>{tablesForSpace(sp.id).length} tbl</span>
                            {sp.bookableForEvents !== false && <span>Events</span>}
                          </div>
                          <div className="space-card-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-icon"
                              aria-label={`Edit ${sp.name}`}
                              title="Edit"
                              onClick={() => startEditSpace(sp)}
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-bamboo btn-icon"
                              aria-label={`Tables for ${sp.name}`}
                              title="Tables"
                              onClick={() => openSpaceTableLinks(sp.id)}
                            >
                              <Table2 size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-icon"
                              aria-label={
                                sp.active === false ? `Activate ${sp.name}` : `Pause ${sp.name}`
                              }
                              title={sp.active === false ? 'Activate' : 'Pause'}
                              onClick={() => handleToggleSpace(sp)}
                            >
                              {sp.active === false ? <Play size={15} /> : <Pause size={15} />}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-icon"
                              aria-label={`Delete ${sp.name}`}
                              title="Delete"
                              onClick={() => handleDeleteSpace(sp)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {tab === 'tables' && (
            <section className="page-section tables-page">
              <div className="page-head tables-head">
                <div>
                  <h2 className="page-title">Tables</h2>
                  <p className="page-sub">
                    Download a QR per table. Simple labels like T5 work automatically; named tables
                    need an Order QR # (unique 1–99). Sticker shows the label; kitchen uses that #.
                  </p>
                </div>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add table"
                    title="Add table"
                    onClick={startCreateTable}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              {showTableForm && (
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>{editingTableId ? 'Edit table' : 'New table'}</h3>
                      <p>
                        Set Order QR # for kitchen (unique 1–99). Names like “Long Table 1” need
                        their own number so they don’t clash with T1.
                      </p>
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
                          placeholder="e.g. T1, Long Table 1"
                          value={tableLabel}
                          onChange={(e) => setTableLabel(e.target.value)}
                          required
                        />
                      </label>
                      <label className="field">
                        <span>Order QR #</span>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="99"
                          placeholder="e.g. 21"
                          value={tableOrderNumber}
                          onChange={(e) => setTableOrderNumber(e.target.value)}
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
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add table"
                    title="Add table"
                    onClick={startCreateTable}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              ) : (
                <div className="panel table-list-panel">
                  <label className="list-search">
                    <Search size={15} aria-hidden="true" />
                    <input
                      type="search"
                      className="input"
                      placeholder="Search tables…"
                      aria-label="Search tables"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                    />
                  </label>
                  <div className="table-list-head" aria-hidden="true">
                    <span>Table</span>
                    <span>Seats</span>
                    <span>Status</span>
                    <span />
                  </div>
                  <div className="table-list">
                    {filteredTables.length === 0 ? (
                      <p className="empty-inline">No tables match “{tableSearch.trim()}”.</p>
                    ) : (
                      filteredTables.map((table) => (
                        <div className="table-row" key={table.id}>
                          <div className="table-row-main">
                            <div className="table-row-primary">
                              <strong className="serif">{table.label}</strong>
                              <div className="table-row-meta">
                                <span>{table.seats} seats</span>
                                <span>
                                  {orderTableNumber(table)
                                    ? `QR #${orderTableNumber(table)}`
                                    : 'No QR #'}
                                </span>
                                <span
                                  className={`badge ${table.active === false ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}
                                >
                                  {table.active === false ? 'Paused' : 'Active'}
                                </span>
                              </div>
                            </div>
                            <div className="table-row-actions">
                              <button
                                type="button"
                                className="btn btn-outline btn-icon"
                                aria-label={
                                  orderTableNumber(table)
                                    ? `Download order QR for ${table.label}`
                                    : `Add a number to ${table.label} to download QR`
                                }
                                title={
                                  orderTableNumber(table)
                                    ? `Download QR → kitchen #${orderTableNumber(table)}`
                                    : 'Set Order QR # (or use a simple label like T5)'
                                }
                                onClick={() => handleDownloadTableQr(table)}
                              >
                                <QrCode size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-icon"
                                aria-label={`Edit ${table.label}`}
                                title="Edit"
                                onClick={() => startEditTable(table)}
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-icon"
                                aria-label={
                                  table.active === false
                                    ? `Activate ${table.label}`
                                    : `Pause ${table.label}`
                                }
                                title={table.active === false ? 'Activate' : 'Pause'}
                                onClick={() => handleToggleTable(table)}
                              >
                                {table.active === false ? <Play size={15} /> : <Pause size={15} />}
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-icon"
                                aria-label={`Delete ${table.label}`}
                                title="Delete"
                                onClick={() => handleDeleteTable(table)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'menu' && (
            <section className="page-section menu-page">
              <div className="page-head tables-head">
                <h2 className="page-title">Menu</h2>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={startCreateMenuCategory}
                  >
                    Add category
                  </button>
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add menu item"
                    title="Add menu item"
                    onClick={startCreateMenuItem}
                    disabled={menuCategories.length === 0}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              {menuCategoryFormPanel}

              {showMenuItemForm && (
                <div className="panel form-panel">
                  <div className="panel-head">
                    <div>
                      <h3>{editingMenuItemId ? 'Edit menu item' : 'New menu item'}</h3>
                      <p>Leave price blank for display-only items.</p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={resetMenuItemForm}
                      aria-label="Close form"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <form onSubmit={handleSaveMenuItem} className="form-stack">
                    <div className="field-grid">
                      <label className="field field-span-2 menu-name-field">
                        <span>Name</span>
                        <input
                          className="input"
                          placeholder="e.g. Margherita Pizza"
                          value={menuItemForm.name}
                          onChange={(e) => updateMenuItemField('name', e.target.value)}
                          autoFocus={!editingMenuItemId}
                          required
                        />
                      </label>
                      <div className="field field-span-2">
                        <span>Photo</span>
                        {(() => {
                          const previewUrl =
                            menuImageDraft?.previewUrl || (menuImageRemoved ? '' : menuImageCurrentUrl);
                          return (
                            <div className="menu-photo-field">
                              <div className="menu-photo-preview">
                                {previewUrl ? (
                                  <img src={previewUrl} alt="" />
                                ) : (
                                  <ImagePlus size={22} aria-hidden="true" />
                                )}
                              </div>
                              <div className="menu-photo-actions">
                                <label className="btn btn-outline">
                                  <Camera size={15} />
                                  {previewUrl ? 'Change photo' : 'Upload photo'}
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="sr-only"
                                    onChange={handlePickMenuImage}
                                  />
                                </label>
                                {previewUrl ? (
                                  <button type="button" className="btn btn-ghost" onClick={handleRemoveMenuImage}>
                                    Remove
                                  </button>
                                ) : null}
                                <small>
                                  {menuImageDraft
                                    ? 'New photo, saved when you save the item.'
                                    : menuImageRemoved
                                      ? 'Photo will be removed when you save.'
                                      : 'JPEG, PNG or WebP. Large photos are resized automatically.'}
                                </small>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                      <label className="field">
                        <span>Category</span>
                        <select
                          className="select"
                          value={menuItemForm.categoryId}
                          onChange={(e) => updateMenuItemField('categoryId', e.target.value)}
                          required
                        >
                          <option value="">Select category</option>
                          {renderCategoryOptions((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Item no.</span>
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="99999"
                          inputMode="numeric"
                          placeholder="Auto"
                          value={menuItemForm.code}
                          onChange={(e) => updateMenuItemField('code', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Price (₹)</span>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          max="99999"
                          placeholder="Leave blank if on display"
                          value={menuItemForm.price}
                          onChange={(e) => updateMenuItemField('price', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Sort order</span>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          max="999"
                          value={menuItemForm.sortOrder}
                          onChange={(e) => updateMenuItemField('sortOrder', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>GST %</span>
                        <input
                          className="input"
                          type="number"
                          min="0"
                          max="40"
                          step="0.1"
                          value={menuItemForm.gstRate}
                          onChange={(e) => updateMenuItemField('gstRate', e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>HSN (optional)</span>
                        <input
                          className="input"
                          placeholder="e.g. 2106"
                          value={menuItemForm.hsn}
                          onChange={(e) => updateMenuItemField('hsn', e.target.value)}
                        />
                      </label>
                      <label className="field field-span-2">
                        <span>Note</span>
                        <input
                          className="input"
                          placeholder="Ingredients or short description"
                          value={menuItemForm.note}
                          onChange={(e) => updateMenuItemField('note', e.target.value)}
                        />
                      </label>
                      <MenuOptionsEditor
                        value={menuItemForm.options}
                        onChange={(next) => updateMenuItemField('options', next)}
                      />
                      <label className="field field-span-2">
                        <span>QR menu key (optional)</span>
                        <input
                          className="input"
                          placeholder="e.g. cappuccino — links this item to the table QR menu"
                          value={menuItemForm.catalogKey}
                          onChange={(e) => updateMenuItemField('catalogKey', e.target.value.trim())}
                        />
                      </label>
                      <label className="field">
                        <span>Linked stock</span>
                        <select
                          className="select"
                          value={menuItemForm.stockItemId}
                          onChange={(e) => updateMenuItemField('stockItemId', e.target.value)}
                        >
                          <option value="">Not tracked</option>
                          {stockOptions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.onHand} {s.unit})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>Uses per serving</span>
                        <input
                          className="input"
                          type="number"
                          min="0.001"
                          step="0.001"
                          disabled={!menuItemForm.stockItemId}
                          value={menuItemForm.stockPerUnit}
                          onChange={(e) => updateMenuItemField('stockPerUnit', e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="check-row">
                      <label className="check-pill">
                        <input
                          type="checkbox"
                          checked={menuItemForm.active}
                          onChange={(e) => updateMenuItemField('active', e.target.checked)}
                        />
                        Active on site
                      </label>
                      <label className="check-pill">
                        <input
                          type="checkbox"
                          checked={menuItemForm.available}
                          onChange={(e) => updateMenuItemField('available', e.target.checked)}
                        />
                        Available to order
                      </label>
                      <label className="check-pill">
                        <input
                          type="checkbox"
                          checked={menuItemForm.priceIncludesGst}
                          onChange={(e) => updateMenuItemField('priceIncludesGst', e.target.checked)}
                        />
                        Price includes GST
                      </label>
                    </div>
                    <div className="form-actions">
                      <button type="submit" className="btn btn-dark" disabled={savingMenuItem}>
                        {savingMenuItem
                          ? 'Saving...'
                          : editingMenuItemId
                            ? 'Save changes'
                            : 'Create item'}
                      </button>
                      <button type="button" className="btn btn-outline" onClick={resetMenuItemForm}>
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {menuCategories.length === 0 ? (
                <div className="empty-state panel">
                  <Utensils size={28} />
                  <h3>No menu yet</h3>
                  <p>Seed runs on API boot, or add your first category here.</p>
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add category"
                    title="Add category"
                    onClick={startCreateMenuCategory}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="panel menu-board">
                    <div className="menu-toolbar">
                      <label className="field menu-cat-filter">
                        <span>Category</span>
                        <select
                          className="select"
                          value={selectedMenuCategoryId}
                          onChange={(e) => setSelectedMenuCategoryId(e.target.value)}
                          aria-label="Filter by category"
                        >
                          <option value="">All categories ({menuItemCount})</option>
                          {renderCategoryOptions((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name} ({cat.items?.length || 0}){cat.active === false ? ' · Off' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="list-search menu-search">
                        <Search size={15} aria-hidden="true" />
                        <input
                          type="search"
                          className="input"
                          placeholder="Search name or item no.…"
                          aria-label="Search menu items"
                          value={menuSearch}
                          onChange={(e) => setMenuSearch(e.target.value)}
                        />
                      </label>
                      {selectedMenuCategory && (
                        <div className="table-row-actions">
                          <button
                            type="button"
                            className="btn btn-outline btn-icon"
                            aria-label={`Edit ${selectedMenuCategory.name}`}
                            title="Edit category"
                            onClick={() => startEditMenuCategory(selectedMenuCategory)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-icon"
                            aria-label={
                              selectedMenuCategory.active === false
                                ? `Activate ${selectedMenuCategory.name}`
                                : `Pause ${selectedMenuCategory.name}`
                            }
                            title={selectedMenuCategory.active === false ? 'Activate' : 'Pause'}
                            onClick={() => handleToggleMenuCategory(selectedMenuCategory)}
                          >
                            {selectedMenuCategory.active === false ? (
                              <Play size={15} />
                            ) : (
                              <Pause size={15} />
                            )}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-icon"
                            aria-label={`Delete ${selectedMenuCategory.name}`}
                            title="Delete category"
                            onClick={() => handleDeleteMenuCategory(selectedMenuCategory)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    {menuItemGroups.length === 0 ? (
                      <p className="empty-inline">
                        {menuSearch.trim() ? `No items match “${menuSearch.trim()}”.` : 'No items yet.'}
                      </p>
                    ) : (
                      <div className="menu-board-list">
                        {menuItemGroups.map(({ category, items }) => (
                          <section key={category.id} className="billing-product-cat">
                            <h4>
                              {category.groupName ? `${category.groupName} · ` : ''}
                              {category.name} <span>{items.length}</span>
                              {category.active === false ? <em className="menu-cat-off">Off</em> : null}
                            </h4>
                            {items.length === 0 ? (
                              <p className="empty-inline">No items in this category yet.</p>
                            ) : (
                              <div className="menu-tile-grid">
                                {items.map((item) => {
                                  const isAvailable = item.available !== false;
                                  const isPaused = item.active === false;
                                  const imageUrl = menuItemImageUrl(item);
                                  const isUploading = uploadingImageItemId === item.id;
                                  const lowStock =
                                    item.stockItem && item.stockItem.onHand <= item.stockItem.reorderLevel;
                                  return (
                                    <article
                                      key={item.id}
                                      className={`menu-tile${isAvailable ? '' : ' is-unavailable'}${isPaused ? ' is-paused' : ''}`}
                                    >
                                      <button
                                        type="button"
                                        className="menu-tile-body"
                                        title={`Edit ${item.name}`}
                                        onClick={() => startEditMenuItem(item)}
                                      >
                                        <span className="billing-product-name">
                                          {item.code != null ? (
                                            <b className="billing-product-code">{item.code}</b>
                                          ) : null}
                                          {item.name}
                                        </span>
                                        <strong>{formatMenuPrice(item.price)}</strong>
                                        {Array.isArray(item.options) && item.options.length ? (
                                          <span className="menu-tile-options">
                                            {item.options
                                              .map((g) => (g.choices || []).map((c) => c.name).join(' / '))
                                              .join(' · ')}
                                          </span>
                                        ) : null}
                                        {isPaused || !isAvailable || lowStock ? (
                                          <span className="menu-tile-flags">
                                            {isPaused ? <em>Paused</em> : null}
                                            {!isAvailable ? <em>Sold out</em> : null}
                                            {lowStock ? (
                                              <em className="is-low">
                                                {item.stockItem.onHand} {item.stockItem.unit} left
                                              </em>
                                            ) : null}
                                          </span>
                                        ) : null}
                                      </button>
                                      <label className="menu-pick">
                                        <input type="checkbox" checked={!!item.cafePick}
                                          aria-label={`Café picks: ${item.name}`}
                                          disabled={!!savingPick}
                                          onChange={e => handleCafePick(item, e.target.checked)} />
                                        {savingPick === item.id ? 'Saving…' : 'Café picks'}
                                      </label>
                                      <label
                                        className={`menu-row-thumb menu-tile-thumb${imageUrl ? ' has-image' : ''}${isUploading ? ' is-busy' : ''}`}
                                        title={imageUrl ? 'Change photo' : 'Upload photo'}
                                      >
                                        {imageUrl ? (
                                          <img src={imageUrl} alt="" loading="lazy" />
                                        ) : (
                                          <ImagePlus size={14} aria-hidden="true" />
                                        )}
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp"
                                          className="sr-only"
                                          disabled={isUploading}
                                          aria-label={`${imageUrl ? 'Change' : 'Upload'} photo for ${item.name}`}
                                          onChange={(e) => handleQuickMenuImage(item, e)}
                                        />
                                      </label>
                                      <div className="menu-tile-actions">
                                        <button
                                          type="button"
                                          className={`avail-switch${isAvailable ? ' on' : ''}`}
                                          role="switch"
                                          aria-checked={isAvailable}
                                          aria-label={
                                            isAvailable
                                              ? `Mark ${item.name} unavailable`
                                              : `Mark ${item.name} available`
                                          }
                                          title={
                                            isAvailable
                                              ? 'Available — tap to mark out of stock'
                                              : 'Unavailable — tap to restore'
                                          }
                                          onClick={() => handleToggleMenuItemAvailable(item)}
                                        >
                                          <span className="avail-switch-track" aria-hidden="true">
                                            <span className="avail-switch-thumb" />
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-icon"
                                          aria-label={`Edit history for ${item.name}`}
                                          title="Edit history"
                                          onClick={() => setHistoryItem(item)}
                                        >
                                          <History size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-icon"
                                          aria-label={isPaused ? `Activate ${item.name}` : `Pause ${item.name}`}
                                          title={isPaused ? 'Activate' : 'Pause'}
                                          onClick={() => handleToggleMenuItem(item)}
                                        >
                                          {isPaused ? <Play size={14} /> : <Pause size={14} />}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-icon menu-tile-delete"
                                          aria-label={`Delete ${item.name}`}
                                          title="Delete"
                                          onClick={() => handleDeleteMenuItem(item)}
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    </article>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}

          {tab === 'categories' && (
            <section className="page-section menu-page categories-page">
              <div className="page-head tables-head">
                <div>
                  <h2 className="page-title">Categories</h2>
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    {menuCategories.length} categories · {menuItemCount} items
                  </p>
                </div>
                <div className="page-head-actions">
                  <button
                    type="button"
                    className="btn btn-dark btn-fab"
                    aria-label="Add category"
                    title="Add category"
                    onClick={startCreateMenuCategory}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              {menuCategoryFormPanel}

              {menuCategories.length === 0 ? (
                <div className="empty-state panel">
                  <LayoutList size={28} />
                  <h3>No categories yet</h3>
                  <p>Add your first category, then add items to it under Menu.</p>
                </div>
              ) : (
                <div className="panel table-list-panel">
                  <div className="table-list">
                    {menuCategorySections.map((section, sectionIndex) => (
                      <Fragment key={section.group ? `group-${section.group}` : `top-${sectionIndex}`}>
                        {section.group ? <h4 className="cat-group-head">{section.group}</h4> : null}
                    {section.categories.map((cat) => {
                      const items = cat.items || [];
                      const soldOut = items.filter((item) => item.available === false).length;
                      const paused = items.filter((item) => item.active === false).length;
                      const isOff = cat.active === false;
                      return (
                        <div className={`table-row${isOff ? ' is-unavailable' : ''}`} key={cat.id}>
                          <div className="table-row-main">
                            <span className="cat-order" title="Sort order">
                              {cat.sortOrder ?? 0}
                            </span>
                            <div className="table-row-primary">
                              <strong className="serif">{cat.name}</strong>
                              <div className="table-row-meta">
                                <span>
                                  {items.length} item{items.length === 1 ? '' : 's'}
                                </span>
                                <span className="muted">/{cat.slug}</span>
                                {cat.note ? <span>{cat.note}</span> : null}
                                <span className={`badge ${isOff ? 'badge-CANCELLED' : 'badge-CONFIRMED'}`}>
                                  {isOff ? 'Paused' : 'Active'}
                                </span>
                                {soldOut ? <span className="badge badge-PENDING">{soldOut} sold out</span> : null}
                                {paused ? <span className="badge badge-soft">{paused} paused</span> : null}
                              </div>
                            </div>
                            <div className="table-row-actions">
                              <button
                                type="button"
                                className="btn btn-outline"
                                title="Open this category's items in Menu"
                                onClick={() => {
                                  setSelectedMenuCategoryId(cat.id);
                                  setMenuSearch('');
                                  goTab('menu');
                                }}
                              >
                                <Utensils size={14} /> Items
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-icon"
                                aria-label={`Edit ${cat.name}`}
                                title="Edit category"
                                onClick={() => startEditMenuCategory(cat)}
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-icon"
                                aria-label={isOff ? `Activate ${cat.name}` : `Pause ${cat.name}`}
                                title={isOff ? 'Activate' : 'Pause'}
                                onClick={() => handleToggleMenuCategory(cat)}
                              >
                                {isOff ? <Play size={15} /> : <Pause size={15} />}
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-icon"
                                aria-label={`Delete ${cat.name}`}
                                title="Delete category"
                                onClick={() => handleDeleteMenuCategory(cat)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                      </Fragment>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'profile' && (
            <section className="page-section profile-page">
              <div className="page-head profile-head">
                <h2 className="page-title">Profile</h2>
              </div>

              <form className="panel profile-panel" onSubmit={handleSaveProfile}>
                <div className="profile-hero">
                  <div className="profile-photo-wrap">
                    <ProfileAvatar
                      admin={{ ...admin, ...profileForm }}
                      size="xl"
                    />
                    <button
                      type="button"
                      className="profile-photo-edit"
                      aria-label="Change profile photo"
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      <Camera size={16} />
                    </button>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={handleAvatarPick}
                    />
                  </div>
                  <div className="profile-hero-copy">
                    <h3>{profileForm.name || admin.name}</h3>
                    <p>{profileForm.title || 'Cafe Manager'}</p>
                    <span>{admin.email}</span>
                  </div>
                </div>

                <div className="field-grid">
                  <label className="field">
                    <span>Display name</span>
                    <input
                      className="input"
                      value={profileForm.name}
                      onChange={(e) => updateProfileField('name', e.target.value)}
                      required
                      minLength={2}
                      maxLength={120}
                    />
                  </label>
                  <label className="field">
                    <span>Role / title</span>
                    <input
                      className="input"
                      value={profileForm.title}
                      onChange={(e) => updateProfileField('title', e.target.value)}
                      placeholder="Cafe Manager"
                      maxLength={80}
                    />
                  </label>
                  <label className="field">
                    <span>Email</span>
                    <input className="input" value={admin.email || ''} disabled readOnly />
                  </label>
                  <label className="field">
                    <span>Phone</span>
                    <input
                      className="input"
                      type="tel"
                      value={profileForm.phone}
                      onChange={(e) => updateProfileField('phone', e.target.value)}
                      placeholder="10-digit mobile"
                      maxLength={20}
                    />
                  </label>
                </div>

                <div className="profile-photo-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => avatarInputRef.current?.click()}
                  >
                    <Camera size={16} />
                    Change photo
                  </button>
                  {profileForm.avatarUrl ? (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => updateProfileField('avatarUrl', '')}
                    >
                      Remove photo
                    </button>
                  ) : null}
                </div>

                <div className="form-actions profile-actions">
                  <button type="submit" className="btn btn-dark" disabled={savingProfile}>
                    {savingProfile ? 'Saving...' : 'Save profile'}
                  </button>
                  {profileSaved ? <span className="profile-saved">Saved</span> : null}
                </div>
              </form>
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
