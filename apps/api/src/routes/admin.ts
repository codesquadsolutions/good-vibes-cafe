import express, { Router } from 'express';
import bcrypt from 'bcryptjs';
import { BookingStatus, BookingType, FoodOrderStatus, Prisma, TableSessionStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  adminAuthMiddleware,
  AuthedRequest,
  requireMenuAccess,
  requireUserManager,
  signAdminToken,
} from '../middleware/auth';
import {
  ADMIN_MENU_KEYS,
  ADMIN_MENU_LABELS,
  parseMenuAccess,
  resolveMenuAccess,
  serializeAdminUser,
} from '../lib/adminAccess';
import {
  ACTIVE_KITCHEN_STATUSES,
  ACTIVE_SESSION_STATUSES,
  cafeToday,
  parseFoodOrderStatus,
  parseTableSessionStatus,
  serializeFoodOrder,
  serializeTableSession,
  sessionInclude,
  startOfCafeDayUtc,
  statusTimestamps,
} from '../lib/foodOrders';
import billingRouter from './billing';
import opsRouter from './ops';
import { bannerAdmin } from './orderBanners';
import { loadCafePicks, pickKey } from '../lib/cafePicks';
import reportsRouter from './reports';
import { publishCafeEvent, subscribeCafeEvents } from '../lib/events';
import { restockOrderLine, reverseStockForOrders } from '../lib/stock';
import { grossRupees, toLineInputs } from '../lib/billing';
import { diffFields, writeAudit } from '../lib/audit';
import { serializeWaiterCall } from '../lib/waiterCalls';
import { MENU_IMAGE_MAX_BYTES, MENU_IMAGE_TYPES } from '../lib/menuImages';
import { nextMenuCode } from '../lib/menuCodes';
import { menuOptionGroupsSchema } from '../lib/menuOptions';

const router = Router();

/** Trust the file's magic bytes, not the client-sent Content-Type. */
function sniffImageType(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const adminRoleSchema = z.enum(['OWNER', 'MANAGER', 'STAFF']);

const menuAccessSchema = z
  .array(z.enum(ADMIN_MENU_KEYS as unknown as [string, ...string[]]))
  .min(1)
  .max(ADMIN_MENU_KEYS.length);

const createAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(100),
  role: adminRoleSchema.optional().default('MANAGER'),
  menuAccess: menuAccessSchema.optional(),
});

const updateAdminUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(160).optional(),
  password: z.string().min(6).max(100).optional(),
  role: adminRoleSchema.optional(),
  menuAccess: menuAccessSchema.nullable().optional(),
});

const updateBookingSchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  spaceId: z.string().uuid().nullable().optional(),
  tableId: z.string().uuid().nullable().optional(),
  adminNotes: z.string().max(500).nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timeSlot: z.string().min(4).max(16).optional(),
  guestCount: z.coerce.number().int().min(1).max(80).optional(),
});

const createBookingSchema = z.object({
  type: z.nativeEnum(BookingType).default(BookingType.TABLE),
  status: z.nativeEnum(BookingStatus).optional().default(BookingStatus.CONFIRMED),
  spaceId: z.string().uuid().nullable().optional(),
  tableId: z.string().uuid().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  timeSlot: z.string().min(4).max(16),
  guestCount: z.coerce.number().int().min(1).max(80),
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^\d+]/g, ''))
    .refine((v) => v.length >= 10 && v.length <= 15, 'Enter a valid phone number'),
  occasionNotes: z.string().trim().max(500).optional().nullable().default(''),
  adminNotes: z.string().trim().max(500).optional().nullable().default(''),
});

function generateBookingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const suffix = letters[Math.floor(Math.random() * letters.length)];
  return `GV-${num}${suffix}`;
}

const orderNumberSchema = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().int().min(1).max(99).nullable(),
);

const createTableSchema = z.object({
  spaceId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(1).max(60),
  orderNumber: orderNumberSchema.optional().default(null),
  seats: z.coerce.number().int().min(1).max(80),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  active: z.boolean().optional().default(true),
});

const updateTableSchema = z.object({
  spaceId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(1).max(60).optional(),
  orderNumber: orderNumberSchema.optional(),
  seats: z.coerce.number().int().min(1).max(80).optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
});

const createBlockedSlotSchema = z.object({
  spaceId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().min(4).max(16).nullable().optional(),
  reason: z.string().trim().max(200).optional().default('Private booking'),
});

const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case');

const createSpaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema.optional(),
  tagline: z.string().trim().min(2).max(200).optional().default('Bookable cafe space'),
  capacity: z.coerce.number().int().min(1).max(200),
  minGuests: z.coerce.number().int().min(1).max(200).optional().default(1),
  bookableForEvents: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  active: z.boolean().optional().default(true),
});

const updateSpaceSchema = createSpaceSchema.partial();

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

const offerSchema = z.object({
  code: z.string().trim().min(3).max(24).transform((v) => v.toUpperCase()),
  title: z.string().trim().min(4).max(140),
  description: z.string().trim().min(4).max(300),
  validUntil: z.string().trim().max(32).nullable().optional(),
  active: z.boolean().optional().default(true),
});

const createMenuCategorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema.optional(),
  groupName: z
    .string()
    .trim()
    .max(80)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  note: z.string().trim().max(300).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  active: z.boolean().optional().default(true),
});

const updateMenuCategorySchema = createMenuCategorySchema.partial();

const menuPriceSchema = z
  .union([z.coerce.number().int().min(0).max(99999), z.null()])
  .optional();

/** null / omitted = pick the next free number in the item's category. */
const menuCodeSchema = z
  .union([z.coerce.number().int().min(1).max(99999), z.null()])
  .optional();

const createMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(140),
  code: menuCodeSchema,
  price: menuPriceSchema,
  note: z.string().trim().max(300).nullable().optional(),
  options: menuOptionGroupsSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
  active: z.boolean().optional().default(true),
  available: z.boolean().optional().default(true),
  catalogKey: z.string().trim().min(1).max(80).nullable().optional(),
  gstRate: z.coerce.number().min(0).max(40).optional().default(5),
  priceIncludesGst: z.boolean().optional().default(false),
  hsn: z.string().trim().max(16).nullable().optional(),
  stockItemId: z.string().uuid().nullable().optional(),
  stockPerUnit: z.coerce.number().min(0).max(10000).optional().default(1),
});

const MENU_ITEM_AUDIT_FIELDS = [
  'name',
  'code',
  'price',
  'note',
  'options',
  'categoryId',
  'active',
  'available',
  'catalogKey',
  'gstRate',
  'priceIncludesGst',
  'hsn',
  'stockItemId',
  'stockPerUnit',
  'sortOrder',
];

const updateMenuItemSchema = z.object({
  categoryId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(140).optional(),
  code: menuCodeSchema,
  price: menuPriceSchema,
  note: z.string().trim().max(300).nullable().optional(),
  options: menuOptionGroupsSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  active: z.boolean().optional(),
  available: z.boolean().optional(),
  catalogKey: z.string().trim().min(1).max(80).nullable().optional(),
  gstRate: z.coerce.number().min(0).max(40).optional(),
  priceIncludesGst: z.boolean().optional(),
  hsn: z.string().trim().max(16).nullable().optional(),
  stockItemId: z.string().uuid().nullable().optional(),
  stockPerUnit: z.coerce.number().min(0).max(10000).optional(),
});

const updateFoodOrderSchema = z.object({
  status: z
    .enum(['SENT', 'PREPARING', 'READY', 'SERVED', 'CANCELLED', 'sent', 'preparing', 'ready', 'served', 'cancelled'])
    .optional(),
  adminNotes: z.string().trim().max(500).nullable().optional(),
});

const updateTableSessionSchema = z.object({
  status: z
    .enum([
      'OPEN',
      'BILL_REQUESTED',
      'PAID',
      'CLOSED',
      'CANCELLED',
      'VOIDED',
      'open',
      'bill_requested',
      'paid',
      'closed',
      'cancelled',
      'voided',
    ])
    .optional(),
});

const catalogHoldSchema = z.object({
  key: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(140),
  held: z.boolean(),
});

const orderWithSessionInclude = {
  items: true,
  session: { select: { id: true, code: true, status: true } },
} as const;

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const admin = await prisma.adminUser.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (!admin) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const menuAccess = resolveMenuAccess(admin.role, admin.menuAccess);
    const token = signAdminToken({
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      menuAccess,
    });

    res.json({
      token,
      admin: serializeAdminUser(admin),
      menuOptions: ADMIN_MENU_KEYS.map((key) => ({ key, label: ADMIN_MENU_LABELS[key] })),
    });
  } catch (err) {
    next(err);
  }
});

router.use(adminAuthMiddleware);
router.use(bannerAdmin);
router.use('/billing', billingRouter);
router.use(opsRouter);
router.use(reportsRouter);

/** Server-sent events for live floor / kitchen / waiter alerts. */
router.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`retry: 3000\nevent: connected\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);

  const unsubscribe = subscribeCafeEvents((event) => {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

router.get('/waiter-calls', async (_req, res, next) => {
  try {
    const calls = await prisma.waiterCall.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    res.json({ calls: calls.map(serializeWaiterCall) });
  } catch (err) {
    next(err);
  }
});

router.post('/waiter-calls/:id/attend', async (req: AuthedRequest, res, next) => {
  try {
    const call = await prisma.waiterCall.findUnique({ where: { id: req.params.id } });
    if (!call) return res.status(404).json({ error: 'Call not found' });
    const updated =
      call.status === 'PENDING'
        ? await prisma.waiterCall.update({
            where: { id: call.id },
            data: { status: 'ATTENDED', attendedAt: new Date(), attendedBy: req.admin?.name || null },
          })
        : call;
    const payload = serializeWaiterCall(updated);
    publishCafeEvent('waiter.updated', { call: payload });
    res.json({ call: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/me', async (req: AuthedRequest, res, next) => {
  try {
    const admin = await prisma.adminUser.findUnique({ where: { id: req.admin!.sub } });
    if (!admin) {
      return res.status(401).json({ error: 'Admin account no longer exists' });
    }
    res.json({
      admin: serializeAdminUser(admin),
      menuOptions: ADMIN_MENU_KEYS.map((key) => ({ key, label: ADMIN_MENU_LABELS[key] })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', requireUserManager, async (_req, res, next) => {
  try {
    const users = await prisma.adminUser.findMany({
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    res.json({
      users: users.map(serializeAdminUser),
      menuOptions: ADMIN_MENU_KEYS.map((key) => ({ key, label: ADMIN_MENU_LABELS[key] })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/users', requireUserManager, async (req: AuthedRequest, res, next) => {
  try {
    const data = createAdminUserSchema.parse(req.body);
    if (data.role === 'OWNER' && req.admin?.role !== 'OWNER') {
      return res.status(403).json({ error: 'Only an owner can create another owner' });
    }

    const email = data.email.toLowerCase().trim();
    const existing = await prisma.adminUser.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const menuAccess =
      data.role === 'OWNER'
        ? null
        : parseMenuAccess(data.menuAccess) ||
          resolveMenuAccess('MANAGER', null).filter((key) => key !== 'users');

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.adminUser.create({
      data: {
        name: data.name,
        email,
        passwordHash,
        role: data.role,
        menuAccess: menuAccess ?? Prisma.JsonNull,
      },
    });

    res.status(201).json({ user: serializeAdminUser(user) });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', requireUserManager, async (req: AuthedRequest, res, next) => {
  try {
    const userId = String(req.params.id);
    const data = updateAdminUserSchema.parse(req.body);
    const target = await prisma.adminUser.findUnique({ where: { id: userId } });
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (target.role === 'OWNER' && req.admin?.role !== 'OWNER' && req.admin?.sub !== target.id) {
      return res.status(403).json({ error: 'Only an owner can edit owner accounts' });
    }
    if (data.role === 'OWNER' && req.admin?.role !== 'OWNER') {
      return res.status(403).json({ error: 'Only an owner can assign the owner role' });
    }

    const nextRole = data.role ?? target.role;
    let nextMenuAccess: Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined;

    if (nextRole === 'OWNER') {
      nextMenuAccess = Prisma.JsonNull;
    } else if (data.menuAccess !== undefined) {
      const parsed = parseMenuAccess(data.menuAccess);
      if (!parsed || parsed.length === 0) {
        return res.status(400).json({ error: 'Select at least one menu permission' });
      }
      nextMenuAccess = parsed;
    }

    if (data.email) {
      const email = data.email.toLowerCase().trim();
      if (email !== target.email) {
        const clash = await prisma.adminUser.findUnique({ where: { email } });
        if (clash) {
          return res.status(409).json({ error: 'An account with this email already exists' });
        }
      }
    }

    const user = await prisma.adminUser.update({
      where: { id: target.id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.email ? { email: data.email.toLowerCase().trim() } : {}),
        ...(data.role ? { role: data.role } : {}),
        ...(data.password ? { passwordHash: await bcrypt.hash(data.password, 10) } : {}),
        ...(nextMenuAccess !== undefined ? { menuAccess: nextMenuAccess } : {}),
      },
    });

    res.json({ user: serializeAdminUser(user) });
  } catch (err) {
    next(err);
  }
});

router.delete('/users/:id', requireUserManager, async (req: AuthedRequest, res, next) => {
  try {
    const userId = String(req.params.id);
    const target = await prisma.adminUser.findUnique({ where: { id: userId } });
    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (req.admin?.sub === target.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }
    if (target.role === 'OWNER') {
      const ownerCount = await prisma.adminUser.count({ where: { role: 'OWNER' } });
      if (ownerCount <= 1) {
        return res.status(400).json({ error: 'At least one owner account is required' });
      }
      if (req.admin?.role !== 'OWNER') {
        return res.status(403).json({ error: 'Only an owner can delete owner accounts' });
      }
    }

    await prisma.adminUser.delete({ where: { id: target.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function cafeDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: get('weekday'),
  };
}

function addDaysIso(isoDate: string, days: number) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function startOfWeekMonday(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  return addDaysIso(isoDate, diff);
}

router.get('/stats', async (_req, res, next) => {
  try {
    const today = cafeDateParts().date;
    const weekStart = startOfWeekMonday(today);
    const weekDays = Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i));
    const weekEnd = weekDays[6];

    const dayStart = startOfCafeDayUtc(today);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
      totalBookings,
      pendingCount,
      todayCount,
      celebrationEventCount,
      byTypeRaw,
      byUtmRaw,
      offers,
      weekBookings,
      seatedToday,
      completedToday,
      confirmedToday,
      activeTableCount,
      openSessions,
      closedSessionsToday,
      billsRequested,
      activeKitchenOrders,
    ] = await Promise.all([
      prisma.booking.count(),
      prisma.booking.count({ where: { status: 'PENDING' } }),
      prisma.booking.count({
        where: { date: today, status: { not: 'CANCELLED' } },
      }),
      prisma.booking.count({
        where: {
          type: { in: ['CELEBRATION', 'MEETING', 'EVENT'] },
          status: { not: 'CANCELLED' },
        },
      }),
      prisma.booking.groupBy({
        by: ['type'],
        _count: { _all: true },
      }),
      prisma.booking.groupBy({
        by: ['utmSource'],
        _count: { _all: true },
      }),
      prisma.offer.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.booking.findMany({
        where: {
          date: { gte: weekStart, lte: weekEnd },
          status: { not: 'CANCELLED' },
        },
        select: {
          id: true,
          code: true,
          type: true,
          status: true,
          date: true,
          timeSlot: true,
          guestCount: true,
          customerName: true,
          spaceId: true,
          tableId: true,
          space: { select: { id: true, name: true } },
          table: { select: { id: true, label: true } },
        },
        orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }],
      }),
      prisma.booking.findMany({
        where: { date: today, status: 'SEATED' },
        select: { id: true, tableId: true, guestCount: true },
      }),
      prisma.booking.count({
        where: { date: today, status: 'COMPLETED' },
      }),
      prisma.booking.count({
        where: { date: today, status: 'CONFIRMED' },
      }),
      prisma.cafeTable.count({ where: { active: true } }),
      // QR dine-in floor (booking-app table tabs)
      prisma.tableSession.findMany({
        where: { status: { in: ACTIVE_SESSION_STATUSES } },
        select: { id: true, tableNumber: true, status: true },
      }),
      prisma.tableSession.count({
        where: {
          status: { in: [TableSessionStatus.PAID, TableSessionStatus.CLOSED] },
          OR: [
            { closedAt: { gte: dayStart, lt: dayEnd } },
            { paidAt: { gte: dayStart, lt: dayEnd } },
            { updatedAt: { gte: dayStart, lt: dayEnd } },
          ],
        },
      }),
      prisma.tableSession.count({ where: { status: TableSessionStatus.BILL_REQUESTED } }),
      prisma.foodOrder.count({ where: { status: { in: ACTIVE_KITCHEN_STATUSES } } }),
    ]);

    const [kitchenByStatus, pendingWaiterCalls, lowStockCount] = await Promise.all([
      prisma.foodOrder.groupBy({
        by: ['status'],
        where: { status: { in: ACTIVE_KITCHEN_STATUSES } },
        _count: { _all: true },
      }),
      prisma.waiterCall.count({ where: { status: 'PENDING' } }),
      prisma.stockItem.count({
        where: { active: true, onHand: { lte: prisma.stockItem.fields.reorderLevel } },
      }),
    ]);
    const kitchenCount = (status: FoodOrderStatus) =>
      kitchenByStatus.find((row) => row.status === status)?._count._all ?? 0;
    const kitchen = {
      sent: kitchenCount(FoodOrderStatus.SENT),
      preparing: kitchenCount(FoodOrderStatus.PREPARING),
      ready: kitchenCount(FoodOrderStatus.READY),
      total: activeKitchenOrders,
    };

    const totalRedemptions = offers.reduce((sum, o) => sum + o.redemptionCount, 0);

    const weekTablesBooked = weekBookings.filter((b) => b.type === 'TABLE').length;
    const weekSpacesBooked = weekBookings.filter((b) =>
      ['CELEBRATION', 'MEETING', 'EVENT'].includes(b.type),
    ).length;
    const weekGuests = weekBookings.reduce((sum, b) => sum + b.guestCount, 0);
    const weekTotal = weekBookings.length;

    const bookingActiveTables = new Set(
      seatedToday.map((b) => b.tableId).filter((id): id is string => Boolean(id)),
    ).size;
    const orderingActiveTables = new Set(openSessions.map((s) => s.tableNumber)).size;
    // Prefer live QR tabs; fall back to reservation "seated" if no open tabs
    const activeTables = orderingActiveTables || bookingActiveTables;
    const guestsFromBookings = seatedToday.reduce((sum, b) => sum + b.guestCount, 0);
    // Sessions don't store party size — count open tabs as parties on floor
    const guestsOnFloor = guestsFromBookings || openSessions.length;
    const completedTables = closedSessionsToday || completedToday;
    const floorAttention = pendingCount + billsRequested;
    const floorOccupancyPct =
      activeTableCount > 0 ? Math.min(100, Math.round((activeTables / activeTableCount) * 100)) : 0;

    const calendar = weekDays.map((date) => {
      const dayBookings = weekBookings.filter((b) => b.date === date);
      return {
        date,
        weekday: cafeDateParts(new Date(`${date}T12:00:00+05:30`)).weekday,
        count: dayBookings.length,
        tables: dayBookings.filter((b) => b.type === 'TABLE').length,
        spaces: dayBookings.filter((b) =>
          ['CELEBRATION', 'MEETING', 'EVENT'].includes(b.type),
        ).length,
        bookings: dayBookings.slice(0, 8).map((b) => ({
          id: b.id,
          code: b.code,
          type: b.type,
          status: b.status,
          timeSlot: b.timeSlot,
          guestCount: b.guestCount,
          customerName: b.customerName,
          spaceName: b.space?.name || null,
          tableLabel: b.table?.label || null,
        })),
      };
    });

    res.json({
      today,
      totalBookings,
      pendingCount,
      todayCount,
      celebrationEventCount,
      totalRedemptions,
      byType: byTypeRaw.map((row) => ({ type: row.type, count: row._count._all })),
      byUtm: byUtmRaw.map((row) => ({
        source: row.utmSource || 'direct',
        count: row._count._all,
      })),
      week: {
        start: weekStart,
        end: weekEnd,
        tablesBooked: weekTablesBooked,
        spacesBooked: weekSpacesBooked,
        guests: weekGuests,
        total: weekTotal,
      },
      floor: {
        activeTables,
        completedTables,
        pendingCount: floorAttention,
        bookingPending: pendingCount,
        billsRequested,
        openTabs: openSessions.length,
        activeKitchenOrders,
        confirmedToday,
        guestsOnFloor,
        activeTableCount,
        occupancyPct: floorOccupancyPct,
        waiterCalls: pendingWaiterCalls,
      },
      kitchen,
      lowStockCount,
      calendar,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/bookings', async (req, res, next) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const type = req.query.type ? String(req.query.type) : undefined;
    const date = req.query.date ? String(req.query.date) : undefined;
    const search = req.query.search ? String(req.query.search).trim() : undefined;

    const where: Record<string, unknown> = {};
    if (status && status !== 'ALL' && status in BookingStatus) {
      where.status = status as BookingStatus;
    }
    if (type && type !== 'ALL' && type in BookingType) {
      where.type = type as BookingType;
    }
    if (date) {
      where.date = date;
    }
    if (search) {
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { customerName: { contains: search, mode: 'insensitive' } },
        { customerPhone: { contains: search, mode: 'insensitive' } },
      ];
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        space: { select: { id: true, slug: true, name: true } },
        table: { select: { id: true, label: true, seats: true, spaceId: true } },
      },
      orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }, { createdAt: 'desc' }],
    });

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings', async (req, res, next) => {
  try {
    const data = createBookingSchema.parse(req.body);

    const space = data.spaceId
      ? await prisma.space.findUnique({
          where: { id: data.spaceId },
          include: {
            tables: {
              where: { active: true },
              orderBy: [{ seats: 'asc' }, { sortOrder: 'asc' }],
            },
          },
        })
      : null;

    if (data.spaceId && !space) {
      return res.status(404).json({ error: 'Space not found' });
    }

    let assignedTableId: string | null = data.tableId || null;

    if (assignedTableId) {
      const cafeTable = await prisma.cafeTable.findUnique({ where: { id: assignedTableId } });
      if (!cafeTable) {
        return res.status(404).json({ error: 'Table not found' });
      }
      if (space && cafeTable.spaceId !== space.id) {
        return res.status(400).json({ error: 'Table does not belong to the selected space' });
      }
      if (!space) {
        data.spaceId = cafeTable.spaceId;
      }
    } else if (data.type === BookingType.TABLE && space && space.tables.length > 0) {
      const taken = await prisma.booking.findMany({
        where: {
          spaceId: space.id,
          date: data.date,
          timeSlot: data.timeSlot,
          status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
          tableId: { not: null },
        },
        select: { tableId: true },
      });
      const takenIds = new Set(taken.map((b) => b.tableId as string));
      const auto = space.tables.find(
        (t) => !takenIds.has(t.id) && t.seats >= data.guestCount,
      );
      if (auto) assignedTableId = auto.id;
    }

    if (assignedTableId) {
      const clash = await prisma.booking.findFirst({
        where: {
          tableId: assignedTableId,
          date: data.date,
          timeSlot: data.timeSlot,
          status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
        },
      });
      if (clash) {
        return res.status(409).json({
          error: 'That table is already booked for this date and time slot.',
        });
      }
    }

    let code = generateBookingCode();
    for (let i = 0; i < 5; i++) {
      const exists = await prisma.booking.findUnique({ where: { code } });
      if (!exists) break;
      code = generateBookingCode();
    }

    const booking = await prisma.booking.create({
      data: {
        code,
        type: data.type,
        status: data.status,
        spaceId: data.spaceId || space?.id || null,
        tableId: assignedTableId,
        date: data.date,
        timeSlot: data.timeSlot,
        guestCount: data.guestCount,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        occasionNotes: data.occasionNotes || null,
        adminNotes: data.adminNotes || null,
        utmSource: 'admin',
      },
      include: {
        space: { select: { id: true, slug: true, name: true } },
        table: { select: { id: true, label: true, seats: true, spaceId: true } },
      },
    });

    res.status(201).json({ booking });
  } catch (err) {
    next(err);
  }
});

router.patch('/bookings/:id', async (req, res, next) => {
  try {
    const data = updateBookingSchema.parse(req.body);

    if (data.tableId) {
      const cafeTable = await prisma.cafeTable.findUnique({ where: { id: data.tableId } });
      if (!cafeTable) {
        return res.status(404).json({ error: 'Table not found' });
      }
      if (data.spaceId && data.spaceId !== cafeTable.spaceId) {
        return res.status(400).json({ error: 'Table does not belong to the selected space' });
      }
      if (data.spaceId === undefined) {
        data.spaceId = cafeTable.spaceId;
      }
    }

    const booking = await prisma.booking.update({
      where: { id: req.params.id },
      data,
      include: {
        space: { select: { id: true, slug: true, name: true } },
        table: { select: { id: true, label: true, seats: true, spaceId: true } },
      },
    });
    res.json({ booking });
  } catch (err) {
    next(err);
  }
});

router.delete('/bookings/:id', async (req, res, next) => {
  try {
    await prisma.booking.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/spaces', async (_req, res, next) => {
  try {
    const spaces = await prisma.space.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        tables: {
          orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
        },
        blockedSlots: {
          orderBy: { date: 'asc' },
        },
      },
    });
    res.json({ spaces });
  } catch (err) {
    next(err);
  }
});

router.post('/spaces', async (req, res, next) => {
  try {
    const data = createSpaceSchema.parse(req.body);
    const slug = data.slug || slugifyName(data.name);
    if (!slug) {
      return res.status(400).json({ error: 'Could not generate a slug from the space name' });
    }

    const existing = await prisma.space.findUnique({ where: { slug } });
    if (existing) {
      return res.status(409).json({ error: `A space with slug "${slug}" already exists` });
    }

    const maxSort = await prisma.space.aggregate({ _max: { sortOrder: true } });
    const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;

    const space = await prisma.space.create({
      data: {
        name: data.name,
        slug,
        tagline: data.tagline || 'Bookable cafe space',
        capacity: data.capacity,
        minGuests: Math.min(data.minGuests || 1, data.capacity),
        bookableForEvents: data.bookableForEvents ?? true,
        sortOrder,
        active: data.active ?? true,
      },
    });
    res.status(201).json({ space });
  } catch (err) {
    next(err);
  }
});

router.patch('/spaces/:id', async (req, res, next) => {
  try {
    const data = updateSpaceSchema.parse(req.body);

    if (data.slug) {
      const clash = await prisma.space.findFirst({
        where: { slug: data.slug, id: { not: req.params.id } },
      });
      if (clash) {
        return res.status(409).json({ error: `A space with slug "${data.slug}" already exists` });
      }
    }

    const space = await prisma.space.update({
      where: { id: req.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.slug !== undefined ? { slug: data.slug } : {}),
        ...(data.tagline !== undefined ? { tagline: data.tagline } : {}),
        ...(data.capacity !== undefined ? { capacity: data.capacity } : {}),
        ...(data.minGuests !== undefined ? { minGuests: data.minGuests } : {}),
        ...(data.bookableForEvents !== undefined
          ? { bookableForEvents: data.bookableForEvents }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
    });
    res.json({ space });
  } catch (err) {
    next(err);
  }
});

router.delete('/spaces/:id', async (req, res, next) => {
  try {
    const space = await prisma.space.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { bookings: true, blockedSlots: true, tables: true } },
      },
    });
    if (!space) {
      return res.status(404).json({ error: 'Space not found' });
    }

    await prisma.space.delete({ where: { id: req.params.id } });
    res.json({
      ok: true,
      detachedBookings: space._count.bookings,
      removedBlocks: space._count.blockedSlots,
      unlinkedTables: space._count.tables,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/tables', async (_req, res, next) => {
  try {
    const tables = await prisma.cafeTable.findMany({
      include: {
        space: { select: { id: true, name: true, slug: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
    res.json({ tables });
  } catch (err) {
    next(err);
  }
});

router.post('/tables', async (req, res, next) => {
  try {
    const data = createTableSchema.parse(req.body);
    const spaceId = data.spaceId ?? null;

    if (spaceId) {
      const space = await prisma.space.findUnique({ where: { id: spaceId } });
      if (!space) {
        return res.status(404).json({ error: 'Space not found' });
      }
    }

    const clash = await prisma.cafeTable.findFirst({
      where: spaceId
        ? { spaceId, label: data.label }
        : { spaceId: null, label: data.label },
    });
    if (clash) {
      return res.status(409).json({
        error: spaceId
          ? `Table "${data.label}" already exists in this space`
          : `Table "${data.label}" already exists`,
      });
    }

    if (data.orderNumber != null) {
      const orderClash = await prisma.cafeTable.findFirst({
        where: { orderNumber: data.orderNumber },
      });
      if (orderClash) {
        return res.status(409).json({
          error: `Order QR #${data.orderNumber} is already used by "${orderClash.label}"`,
        });
      }
    }

    const maxSort = await prisma.cafeTable.aggregate({
      where: spaceId ? { spaceId } : { spaceId: null },
      _max: { sortOrder: true },
    });
    const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;

    const table = await prisma.cafeTable.create({
      data: {
        spaceId,
        label: data.label,
        orderNumber: data.orderNumber ?? null,
        seats: data.seats,
        sortOrder,
        active: data.active ?? true,
      },
      include: {
        space: { select: { id: true, name: true, slug: true } },
      },
    });
    res.status(201).json({ table });
  } catch (err) {
    next(err);
  }
});

router.patch('/tables/:id', async (req, res, next) => {
  try {
    const data = updateTableSchema.parse(req.body);
    const existing = await prisma.cafeTable.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Table not found' });
    }

    const nextSpaceId = data.spaceId !== undefined ? data.spaceId : existing.spaceId;
    const nextLabel = data.label !== undefined ? data.label : existing.label;

    if (data.spaceId) {
      const space = await prisma.space.findUnique({ where: { id: data.spaceId } });
      if (!space) {
        return res.status(404).json({ error: 'Space not found' });
      }
    }

    if (nextLabel !== existing.label || nextSpaceId !== existing.spaceId) {
      const clash = await prisma.cafeTable.findFirst({
        where: nextSpaceId
          ? { spaceId: nextSpaceId, label: nextLabel, id: { not: existing.id } }
          : { spaceId: null, label: nextLabel, id: { not: existing.id } },
      });
      if (clash) {
        return res.status(409).json({
          error: nextSpaceId
            ? `Table "${nextLabel}" already exists in this space`
            : `Table "${nextLabel}" already exists`,
        });
      }
    }

    if (data.orderNumber !== undefined && data.orderNumber != null) {
      const orderClash = await prisma.cafeTable.findFirst({
        where: { orderNumber: data.orderNumber, id: { not: existing.id } },
      });
      if (orderClash) {
        return res.status(409).json({
          error: `Order QR #${data.orderNumber} is already used by "${orderClash.label}"`,
        });
      }
    }

    const table = await prisma.cafeTable.update({
      where: { id: req.params.id },
      data,
      include: {
        space: { select: { id: true, name: true, slug: true } },
      },
    });
    res.json({ table });
  } catch (err) {
    next(err);
  }
});

router.delete('/tables/:id', async (req, res, next) => {
  try {
    const existing = await prisma.cafeTable.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { bookings: true } } },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Table not found' });
    }

    await prisma.cafeTable.delete({ where: { id: req.params.id } });
    res.json({ ok: true, detachedBookings: existing._count.bookings });
  } catch (err) {
    next(err);
  }
});

router.get('/blocked-slots', async (_req, res, next) => {
  try {
    const blockedSlots = await prisma.blockedSlot.findMany({
      include: { space: { select: { id: true, slug: true, name: true } } },
      orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }],
    });
    res.json({ blockedSlots });
  } catch (err) {
    next(err);
  }
});

router.post('/blocked-slots', async (req, res, next) => {
  try {
    const data = createBlockedSlotSchema.parse(req.body);
    const blockedSlot = await prisma.blockedSlot.create({
      data: {
        spaceId: data.spaceId,
        date: data.date,
        timeSlot: data.timeSlot || null,
        reason: data.reason || 'Private booking',
      },
      include: { space: { select: { id: true, slug: true, name: true } } },
    });
    res.status(201).json({ blockedSlot });
  } catch (err) {
    next(err);
  }
});

router.delete('/blocked-slots/:id', async (req, res, next) => {
  try {
    await prisma.blockedSlot.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/offers', async (_req, res, next) => {
  try {
    const offers = await prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ offers });
  } catch (err) {
    next(err);
  }
});

router.post('/offers', async (req, res, next) => {
  try {
    const data = offerSchema.parse(req.body);
    if (data.active) {
      await prisma.offer.updateMany({ data: { active: false } });
    }
    const offer = await prisma.offer.create({ data });
    res.status(201).json({ offer });
  } catch (err) {
    next(err);
  }
});

router.patch('/offers/:id', async (req, res, next) => {
  try {
    const data = offerSchema.partial().parse(req.body);
    if (data.active) {
      await prisma.offer.updateMany({
        where: { id: { not: req.params.id } },
        data: { active: false },
      });
    }
    const offer = await prisma.offer.update({
      where: { id: req.params.id },
      data,
    });
    res.json({ offer });
  } catch (err) {
    next(err);
  }
});

router.post('/offers/:id/redeem', async (req, res, next) => {
  try {
    const offer = await prisma.offer.update({
      where: { id: req.params.id },
      data: { redemptionCount: { increment: 1 } },
    });
    res.json({ offer });
  } catch (err) {
    next(err);
  }
});

router.get('/menu/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.menuCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        items: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            stockItem: { select: { id: true, name: true, unit: true, onHand: true, reorderLevel: true, active: true } },
          },
        },
      },
    });
    const isPick = await loadCafePicks();
    res.json({ categories: categories.map(cat => ({
      ...cat, items: cat.items.map(item => ({ ...item, cafePick: isPick(item) })),
    })) });
  } catch (err) {
    next(err);
  }
});

router.put('/menu/items/:id/cafe-pick', requireMenuAccess('menu'), async (req, res, next) => {
  try {
    const { cafePick } = z.object({ cafePick: z.boolean() }).parse(req.body);
    const item = await prisma.menuItem.findUnique({
      where: { id: String(req.params.id) }, select: { id: true },
    });
    if (!item) return res.status(404).json({ error: 'Menu item not found' });
    const key = pickKey(item.id);
    await prisma.appSetting.upsert({
      where: { key }, create: { key, value: cafePick }, update: { value: cafePick },
    });
    publishCafeEvent('menu.updated', { itemId: item.id });
    res.json({ id: item.id, cafePick });
  } catch (err) { next(err); }
});

router.post('/menu/categories', async (req, res, next) => {
  try {
    const data = createMenuCategorySchema.parse(req.body);
    const slug = data.slug || slugifyName(data.name);
    if (!slug) {
      return res.status(400).json({ error: 'Could not generate a slug from the category name' });
    }

    const existing = await prisma.menuCategory.findUnique({ where: { slug } });
    if (existing) {
      return res.status(409).json({ error: `A category with slug "${slug}" already exists` });
    }

    const maxSort = await prisma.menuCategory.aggregate({ _max: { sortOrder: true } });
    const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;

    const category = await prisma.menuCategory.create({
      data: {
        name: data.name,
        slug,
        groupName: data.groupName ?? null,
        note: data.note ?? null,
        sortOrder,
        active: data.active ?? true,
      },
      include: { items: true },
    });
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.patch('/menu/categories/:id', async (req, res, next) => {
  try {
    const data = updateMenuCategorySchema.parse(req.body);

    if (data.slug) {
      const clash = await prisma.menuCategory.findFirst({
        where: { slug: data.slug, id: { not: req.params.id } },
      });
      if (clash) {
        return res.status(409).json({ error: `A category with slug "${data.slug}" already exists` });
      }
    }

    const category = await prisma.menuCategory.update({
      where: { id: req.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.slug !== undefined ? { slug: data.slug } : {}),
        ...(data.groupName !== undefined ? { groupName: data.groupName } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
      include: {
        items: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
      },
    });
    res.json({ category });
  } catch (err) {
    next(err);
  }
});

router.delete('/menu/categories/:id', async (req, res, next) => {
  try {
    const category = await prisma.menuCategory.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { items: true } } },
    });
    if (!category) {
      return res.status(404).json({ error: 'Menu category not found' });
    }

    await prisma.menuCategory.delete({ where: { id: req.params.id } });
    res.json({ ok: true, deletedItems: category._count.items });
  } catch (err) {
    next(err);
  }
});

router.post('/menu/items', async (req: AuthedRequest, res, next) => {
  try {
    const data = createMenuItemSchema.parse(req.body);
    const category = await prisma.menuCategory.findUnique({ where: { id: data.categoryId } });
    if (!category) {
      return res.status(404).json({ error: 'Menu category not found' });
    }
    if (data.catalogKey) {
      const clash = await prisma.menuItem.findUnique({ where: { catalogKey: data.catalogKey } });
      if (clash) {
        return res.status(409).json({ error: `QR key "${data.catalogKey}" is already used by ${clash.name}` });
      }
    }
    if (data.code != null) {
      const clash = await prisma.menuItem.findUnique({ where: { code: data.code } });
      if (clash) {
        return res.status(409).json({ error: `Item no. ${data.code} is already used by ${clash.name}` });
      }
    }

    const maxSort = await prisma.menuItem.aggregate({
      where: { categoryId: data.categoryId },
      _max: { sortOrder: true },
    });
    const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;
    const code = data.code ?? (await nextMenuCode(data.categoryId));

    const item = await prisma.menuItem.create({
      data: {
        categoryId: data.categoryId,
        name: data.name,
        code,
        price: data.price ?? null,
        note: data.note ?? null,
        options: data.options?.length ? data.options : Prisma.DbNull,
        sortOrder,
        active: data.active ?? true,
        available: data.available ?? true,
        catalogKey: data.catalogKey ?? null,
        gstRate: data.gstRate ?? 5,
        priceIncludesGst: data.priceIncludesGst ?? false,
        hsn: data.hsn ?? null,
        stockItemId: data.stockItemId ?? null,
        stockPerUnit: data.stockPerUnit ?? 1,
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    });
    await writeAudit({
      actor: req.admin,
      action: 'created',
      entity: 'menu_item',
      entityId: item.id,
      meta: { name: item.name, price: item.price, category: category.name },
    });
    publishCafeEvent('menu.updated', { itemId: item.id });
    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});

router.get('/menu/items/:id/history', async (req, res, next) => {
  try {
    const entries = await prisma.auditLog.findMany({
      where: { entity: 'menu_item', entityId: req.params.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({
      history: entries.map((e) => ({
        id: e.id,
        action: e.action,
        userName: e.userName,
        meta: e.meta,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/menu/items/:id', async (req: AuthedRequest, res, next) => {
  try {
    const data = updateMenuItemSchema.parse(req.body);
    const existing = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    if (data.catalogKey && data.catalogKey !== existing.catalogKey) {
      const clash = await prisma.menuItem.findUnique({ where: { catalogKey: data.catalogKey } });
      if (clash) {
        return res.status(409).json({ error: `QR key "${data.catalogKey}" is already used by ${clash.name}` });
      }
    }

    if (data.categoryId) {
      const category = await prisma.menuCategory.findUnique({ where: { id: data.categoryId } });
      if (!category) {
        return res.status(404).json({ error: 'Menu category not found' });
      }
    }
    if (data.code != null && data.code !== existing.code) {
      const clash = await prisma.menuItem.findUnique({ where: { code: data.code } });
      if (clash) {
        return res.status(409).json({ error: `Item no. ${data.code} is already used by ${clash.name}` });
      }
    }
    const code =
      data.code != null
        ? data.code
        : data.code === null && existing.code == null
          ? await nextMenuCode(data.categoryId || existing.categoryId)
          : undefined;

    const item = await prisma.menuItem.update({
      where: { id: req.params.id },
      data: {
        ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(code !== undefined ? { code } : {}),
        ...(data.price !== undefined ? { price: data.price } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
        ...(data.options !== undefined
          ? { options: data.options?.length ? data.options : Prisma.DbNull }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.available !== undefined ? { available: data.available } : {}),
        ...(data.catalogKey !== undefined ? { catalogKey: data.catalogKey } : {}),
        ...(data.gstRate !== undefined ? { gstRate: data.gstRate } : {}),
        ...(data.priceIncludesGst !== undefined ? { priceIncludesGst: data.priceIncludesGst } : {}),
        ...(data.hsn !== undefined ? { hsn: data.hsn } : {}),
        ...(data.stockItemId !== undefined ? { stockItemId: data.stockItemId } : {}),
        ...(data.stockPerUnit !== undefined ? { stockPerUnit: data.stockPerUnit } : {}),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    });
    const changes = diffFields(existing, item, MENU_ITEM_AUDIT_FIELDS);
    if (Object.keys(changes).length) {
      const onlyAvailability = Object.keys(changes).length === 1 && 'available' in changes;
      await writeAudit({
        actor: req.admin,
        action: onlyAvailability ? (item.available ? 'restocked' : 'sold_out') : 'updated',
        entity: 'menu_item',
        entityId: item.id,
        meta: { name: item.name, changes } as Prisma.InputJsonValue,
      });
      publishCafeEvent('menu.updated', { itemId: item.id });
    }
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/menu/items/:id/image',
  requireMenuAccess('menu'),
  express.raw({ type: 'image/*', limit: MENU_IMAGE_MAX_BYTES }),
  async (req: AuthedRequest, res, next) => {
    try {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        return res.status(400).json({ error: 'Send the image file as the request body' });
      }
      const mimeType = sniffImageType(body);
      if (!mimeType || !MENU_IMAGE_TYPES.has(mimeType)) {
        return res.status(415).json({ error: 'Use a JPEG, PNG or WebP image' });
      }
      const existing = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
      if (!existing) {
        return res.status(404).json({ error: 'Menu item not found' });
      }

      const data = new Uint8Array(body);
      const [, item] = await prisma.$transaction([
        prisma.menuItemImage.upsert({
          where: { menuItemId: existing.id },
          create: { menuItemId: existing.id, mimeType, data },
          update: { mimeType, data },
        }),
        prisma.menuItem.update({ where: { id: existing.id }, data: { imageUpdatedAt: new Date() } }),
      ]);
      await writeAudit({
        actor: req.admin,
        action: 'image_updated',
        entity: 'menu_item',
        entityId: item.id,
        meta: { name: item.name, bytes: body.length },
      });
      publishCafeEvent('menu.updated', { itemId: item.id });
      res.json({ item });
    } catch (err) {
      next(err);
    }
  },
);

router.delete('/menu/items/:id/image', requireMenuAccess('menu'), async (req: AuthedRequest, res, next) => {
  try {
    const existing = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    const [, item] = await prisma.$transaction([
      prisma.menuItemImage.deleteMany({ where: { menuItemId: existing.id } }),
      prisma.menuItem.update({ where: { id: existing.id }, data: { imageUpdatedAt: null } }),
    ]);
    if (existing.imageUpdatedAt) {
      await writeAudit({
        actor: req.admin,
        action: 'image_removed',
        entity: 'menu_item',
        entityId: item.id,
        meta: { name: item.name },
      });
      publishCafeEvent('menu.updated', { itemId: item.id });
    }
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.delete('/menu/items/:id', async (req: AuthedRequest, res, next) => {
  try {
    const existing = await prisma.menuItem.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Menu item not found' });
    }

    await prisma.$transaction([
      prisma.menuItem.delete({ where: { id: existing.id } }),
      prisma.appSetting.deleteMany({ where: { key: pickKey(existing.id) } }),
    ]);
    await writeAudit({
      actor: req.admin,
      action: 'deleted',
      entity: 'menu_item',
      entityId: existing.id,
      meta: { name: existing.name, price: existing.price },
    });
    publishCafeEvent('menu.updated', { itemId: existing.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/kitchen', async (_req, res, next) => {
  try {
    const orders = await prisma.foodOrder.findMany({
      where: { status: { in: ACTIVE_KITCHEN_STATUSES } },
      include: orderWithSessionInclude,
      orderBy: [{ createdAt: 'asc' }],
    });
    res.json({
      orders: orders.map(serializeFoodOrder),
      counts: {
        sent: orders.filter((o) => o.status === FoodOrderStatus.SENT).length,
        preparing: orders.filter((o) => o.status === FoodOrderStatus.PREPARING).length,
        ready: orders.filter((o) => o.status === FoodOrderStatus.READY).length,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/stats', async (_req, res, next) => {
  try {
    const dayStart = startOfCafeDayUtc();
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const whereToday: Prisma.FoodOrderWhereInput = {
      createdAt: { gte: dayStart, lt: dayEnd },
    };

    const [todayOrders, activeKitchen, cancelledToday, revenueAgg, openTabs, billsRequested] =
      await Promise.all([
        prisma.foodOrder.count({ where: whereToday }),
        prisma.foodOrder.count({ where: { status: { in: ACTIVE_KITCHEN_STATUSES } } }),
        prisma.foodOrder.count({
          where: { ...whereToday, status: FoodOrderStatus.CANCELLED },
        }),
        prisma.foodOrder.aggregate({
          where: {
            ...whereToday,
            status: {
              in: [
                FoodOrderStatus.READY,
                FoodOrderStatus.SERVED,
                FoodOrderStatus.PREPARING,
                FoodOrderStatus.SENT,
              ],
            },
          },
          _sum: { total: true },
        }),
        prisma.tableSession.count({ where: { status: { in: ACTIVE_SESSION_STATUSES } } }),
        prisma.tableSession.count({ where: { status: TableSessionStatus.BILL_REQUESTED } }),
      ]);

    const byStatus = await prisma.foodOrder.groupBy({
      by: ['status'],
      where: whereToday,
      _count: { _all: true },
      _sum: { total: true },
    });

    res.json({
      date: cafeToday(),
      todayOrders,
      activeKitchen,
      cancelledToday,
      revenueToday: revenueAgg._sum.total || 0,
      openTabs,
      billsRequested,
      byStatus: byStatus.map((row) => ({
        status: row.status.toLowerCase(),
        count: row._count._all,
        total: row._sum.total || 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const statusRaw = req.query.status ? String(req.query.status) : '';
    const modeRaw = req.query.mode ? String(req.query.mode).toUpperCase() : '';
    const q = req.query.q ? String(req.query.q).trim() : '';
    const todayOnly = String(req.query.today || '') === '1' || String(req.query.today || '') === 'true';

    const where: Prisma.FoodOrderWhereInput = {};
    if (statusRaw && statusRaw.toUpperCase() !== 'ALL') {
      const status = parseFoodOrderStatus(statusRaw);
      if (status) where.status = status;
    }
    if (modeRaw === 'DINE' || modeRaw === 'PICKUP' || modeRaw === 'DELIVERY') {
      where.mode = modeRaw;
    }
    if (todayOnly) {
      const dayStart = startOfCafeDayUtc();
      where.createdAt = { gte: dayStart, lt: new Date(dayStart.getTime() + 24 * 60 * 60 * 1000) };
    }
    if (q) {
      const asNumber = /^\d+$/.test(q) ? Number(q) : null;
      where.OR = [
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q } },
        ...(asNumber != null ? [{ number: asNumber }] : []),
      ];
    }

    const orders = await prisma.foodOrder.findMany({
      where,
      include: orderWithSessionInclude,
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });
    res.json({ orders: orders.map(serializeFoodOrder) });
  } catch (err) {
    next(err);
  }
});

router.patch('/orders/:id', async (req: AuthedRequest, res, next) => {
  try {
    const data = updateFoodOrderSchema.parse(req.body);
    const existing = await prisma.foodOrder.findUnique({
      where: { id: req.params.id },
      include: orderWithSessionInclude,
    });
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const nextStatus = data.status ? parseFoodOrderStatus(data.status) : null;
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.foodOrder.update({
        where: { id: existing.id },
        data: {
          ...(nextStatus ? { status: nextStatus, ...statusTimestamps(nextStatus) } : {}),
          ...(data.adminNotes !== undefined ? { adminNotes: data.adminNotes } : {}),
        },
        include: orderWithSessionInclude,
      });
      if (nextStatus === FoodOrderStatus.CANCELLED && existing.status !== FoodOrderStatus.CANCELLED) {
        await reverseStockForOrders(tx, [existing.id], req.admin?.name);
      }
      return row;
    });
    const payload = serializeFoodOrder(updated);
    publishCafeEvent('order.updated', { order: payload, source: 'admin' });
    if (updated.sessionId) publishCafeEvent('session.updated', { sessionId: updated.sessionId });
    res.json({ order: payload });
  } catch (err) {
    next(err);
  }
});

router.delete('/orders/:id/items/:itemId', async (req: AuthedRequest, res, next) => {
  try {
    const existing = await prisma.foodOrder.findUnique({
      where: { id: req.params.id },
      include: {
        ...orderWithSessionInclude,
        onlinePayment: { select: { status: true } },
      },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const item = existing.items.find((row) => row.id === req.params.itemId);
    if (!item) {
      return res.status(404).json({ error: 'Item not found on this order' });
    }
    if (existing.status === FoodOrderStatus.CANCELLED) {
      return res.status(409).json({ error: 'Cancelled orders cannot be edited' });
    }
    if (existing.onlinePayment) {
      return res.status(409).json({ error: 'Paid online orders cannot be edited' });
    }
    if (
      existing.session &&
      existing.session.status !== TableSessionStatus.OPEN &&
      existing.session.status !== TableSessionStatus.BILL_REQUESTED
    ) {
      return res.status(409).json({ error: 'This tab is no longer open' });
    }

    const remaining = existing.items.filter((row) => row.id !== item.id);
    const nextTotal = remaining.length ? grossRupees(toLineInputs(remaining)) : 0;
    const cancelTicket = remaining.length === 0;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.foodOrderItem.delete({ where: { id: item.id } });
      if (cancelTicket) {
        const row = await tx.foodOrder.update({
          where: { id: existing.id },
          data: {
            total: 0,
            status: FoodOrderStatus.CANCELLED,
            ...statusTimestamps(FoodOrderStatus.CANCELLED),
          },
          include: orderWithSessionInclude,
        });
        await reverseStockForOrders(tx, [existing.id], req.admin?.name);
        return row;
      }
      await restockOrderLine(tx, {
        orderId: existing.id,
        catalogKey: item.catalogKey,
        quantity: item.quantity,
        createdBy: req.admin?.name,
      });
      return tx.foodOrder.update({
        where: { id: existing.id },
        data: { total: nextTotal },
        include: orderWithSessionInclude,
      });
    });

    await writeAudit({
      actor: req.admin,
      action: 'order.item_delete',
      entity: 'food_order',
      entityId: existing.id,
      meta: {
        itemId: item.id,
        name: item.name,
        quantity: item.quantity,
        cancelledTicket: cancelTicket,
      },
    });

    const payload = serializeFoodOrder(updated);
    publishCafeEvent('order.updated', { order: payload, source: 'admin' });
    if (updated.sessionId) publishCafeEvent('session.updated', { sessionId: updated.sessionId });
    res.json({ order: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions', async (req, res, next) => {
  try {
    const statusRaw = req.query.status ? String(req.query.status) : 'active';
    const where: Prisma.TableSessionWhereInput = {};
    if (statusRaw === 'active' || statusRaw === 'ACTIVE') {
      where.status = { in: ACTIVE_SESSION_STATUSES };
    } else if (statusRaw && statusRaw.toUpperCase() !== 'ALL') {
      const status = parseTableSessionStatus(statusRaw);
      if (status) where.status = status;
    }

    const sessions = await prisma.tableSession.findMany({
      where,
      include: sessionInclude,
      orderBy: [{ updatedAt: 'desc' }],
      take: 100,
    });
    res.json({ sessions: sessions.map(serializeTableSession) });
  } catch (err) {
    next(err);
  }
});

router.patch('/sessions/:id', async (req, res, next) => {
  try {
    const data = updateTableSessionSchema.parse(req.body);
    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: sessionInclude,
    });
    if (!existing) {
      return res.status(404).json({ error: 'Table session not found' });
    }

    const nextStatus = data.status ? parseTableSessionStatus(data.status) : null;
    const now = new Date();
    const updated = await prisma.tableSession.update({
      where: { id: existing.id },
      data: {
        ...(nextStatus
          ? {
              status: nextStatus,
              ...(nextStatus === TableSessionStatus.BILL_REQUESTED
                ? { billRequestedAt: existing.billRequestedAt || now }
                : {}),
              ...(nextStatus === TableSessionStatus.PAID ? { paidAt: now } : {}),
              ...(nextStatus === TableSessionStatus.CLOSED
                ? { closedAt: now, paidAt: existing.paidAt || now }
                : {}),
              ...(nextStatus === TableSessionStatus.OPEN
                ? { billRequestedAt: null, paidAt: null, closedAt: null }
                : {}),
            }
          : {}),
      },
      include: sessionInclude,
    });
    publishCafeEvent('session.updated', { sessionId: updated.id });
    res.json({ session: serializeTableSession(updated) });
  } catch (err) {
    next(err);
  }
});

router.get('/catalog-holds', async (_req, res, next) => {
  try {
    const holds = await prisma.catalogHold.findMany({ orderBy: { name: 'asc' } });
    res.json({ holds });
  } catch (err) {
    next(err);
  }
});

router.put('/catalog-holds/:key', async (req, res, next) => {
  try {
    const data = catalogHoldSchema.parse({ ...req.body, key: req.params.key });
    const hold = await prisma.catalogHold.upsert({
      where: { key: data.key },
      create: { key: data.key, name: data.name, held: data.held },
      update: { name: data.name, held: data.held },
    });
    publishCafeEvent('menu.updated', { catalogKey: hold.key });
    res.json({ hold });
  } catch (err) {
    next(err);
  }
});

export default router;
