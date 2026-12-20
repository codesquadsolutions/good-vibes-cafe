export const ADMIN_MENU_KEYS = [
  'dashboard',
  'floor',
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
] as const;

export type AdminMenuKey = (typeof ADMIN_MENU_KEYS)[number];

export const ADMIN_MENU_LABELS: Record<AdminMenuKey, string> = {
  dashboard: 'Dashboard',
  floor: 'Floor',
  billing: 'Billing',
  today: 'Today',
  kitchen: 'Kitchen',
  orders: 'Orders',
  eightysix: '86 Board',
  bookings: 'Bookings',
  spaces: 'Spaces',
  tables: 'Tables',
  menu: 'Menu',
  inventory: 'Inventory',
  happyhour: 'Happy Hour',
  reports: 'Reports',
  gst: 'GST Pack',
  offers: 'Offers & Ad ROI',
  users: 'User Management',
  profile: 'Profile',
};

const MENU_KEY_SET = new Set<string>(ADMIN_MENU_KEYS);

export function isAdminMenuKey(value: string): value is AdminMenuKey {
  return MENU_KEY_SET.has(value);
}

export function parseMenuAccess(raw: unknown): AdminMenuKey[] | null {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return null;
  const keys = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(isAdminMenuKey);
  return [...new Set(keys)];
}

/** Resolve effective sidebar access for a user. Profile is always included. */
export function resolveMenuAccess(role: string, raw: unknown): AdminMenuKey[] {
  if (role === 'OWNER') {
    return [...ADMIN_MENU_KEYS];
  }

  const parsed = parseMenuAccess(raw);
  if (parsed && parsed.length > 0) {
    const withProfile = parsed.includes('profile') ? parsed : [...parsed, 'profile' as const];
    return withProfile;
  }

  // Legacy / unset: full operational access, but not user management
  return ADMIN_MENU_KEYS.filter((key) => key !== 'users');
}

export function canAccessMenu(role: string, raw: unknown, menu: AdminMenuKey): boolean {
  return resolveMenuAccess(role, raw).includes(menu);
}

export function serializeAdminUser(admin: {
  id: string;
  name: string;
  email: string;
  role: string;
  menuAccess?: unknown;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    menuAccess: resolveMenuAccess(admin.role, admin.menuAccess),
    createdAt: admin.createdAt?.toISOString?.() ?? undefined,
    updatedAt: admin.updatedAt?.toISOString?.() ?? undefined,
  };
}
