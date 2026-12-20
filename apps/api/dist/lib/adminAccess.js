"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ADMIN_MENU_LABELS = exports.ADMIN_MENU_KEYS = void 0;
exports.isAdminMenuKey = isAdminMenuKey;
exports.parseMenuAccess = parseMenuAccess;
exports.resolveMenuAccess = resolveMenuAccess;
exports.canAccessMenu = canAccessMenu;
exports.serializeAdminUser = serializeAdminUser;
exports.ADMIN_MENU_KEYS = [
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
];
exports.ADMIN_MENU_LABELS = {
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
const MENU_KEY_SET = new Set(exports.ADMIN_MENU_KEYS);
function isAdminMenuKey(value) {
    return MENU_KEY_SET.has(value);
}
function parseMenuAccess(raw) {
    if (raw == null)
        return null;
    if (!Array.isArray(raw))
        return null;
    const keys = raw
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter(isAdminMenuKey);
    return [...new Set(keys)];
}
/** Resolve effective sidebar access for a user. Profile is always included. */
function resolveMenuAccess(role, raw) {
    if (role === 'OWNER') {
        return [...exports.ADMIN_MENU_KEYS];
    }
    const parsed = parseMenuAccess(raw);
    if (parsed && parsed.length > 0) {
        const withProfile = parsed.includes('profile') ? parsed : [...parsed, 'profile'];
        return withProfile;
    }
    // Legacy / unset: full operational access, but not user management
    return exports.ADMIN_MENU_KEYS.filter((key) => key !== 'users');
}
function canAccessMenu(role, raw, menu) {
    return resolveMenuAccess(role, raw).includes(menu);
}
function serializeAdminUser(admin) {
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
