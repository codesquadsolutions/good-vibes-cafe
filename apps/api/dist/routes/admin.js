"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(4),
});
const updateBookingSchema = zod_1.z.object({
    status: zod_1.z.nativeEnum(client_1.BookingStatus).optional(),
    spaceId: zod_1.z.string().uuid().nullable().optional(),
    tableId: zod_1.z.string().uuid().nullable().optional(),
    adminNotes: zod_1.z.string().max(500).nullable().optional(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    timeSlot: zod_1.z.string().min(4).max(16).optional(),
    guestCount: zod_1.z.coerce.number().int().min(1).max(80).optional(),
});
const createBookingSchema = zod_1.z.object({
    type: zod_1.z.nativeEnum(client_1.BookingType).default(client_1.BookingType.TABLE),
    status: zod_1.z.nativeEnum(client_1.BookingStatus).optional().default(client_1.BookingStatus.CONFIRMED),
    spaceId: zod_1.z.string().uuid().nullable().optional(),
    tableId: zod_1.z.string().uuid().nullable().optional(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
    timeSlot: zod_1.z.string().min(4).max(16),
    guestCount: zod_1.z.coerce.number().int().min(1).max(80),
    customerName: zod_1.z.string().trim().min(2).max(80),
    customerPhone: zod_1.z
        .string()
        .trim()
        .transform((v) => v.replace(/[^\d+]/g, ''))
        .refine((v) => v.length >= 10 && v.length <= 15, 'Enter a valid phone number'),
    occasionNotes: zod_1.z.string().trim().max(500).optional().nullable().default(''),
    adminNotes: zod_1.z.string().trim().max(500).optional().nullable().default(''),
});
function generateBookingCode() {
    const num = Math.floor(1000 + Math.random() * 9000);
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const suffix = letters[Math.floor(Math.random() * letters.length)];
    return `GV-${num}${suffix}`;
}
const createTableSchema = zod_1.z.object({
    spaceId: zod_1.z.string().uuid().nullable().optional(),
    label: zod_1.z.string().trim().min(1).max(60),
    seats: zod_1.z.coerce.number().int().min(1).max(80),
    sortOrder: zod_1.z.coerce.number().int().min(0).max(999).optional().default(0),
    active: zod_1.z.boolean().optional().default(true),
});
const updateTableSchema = zod_1.z.object({
    spaceId: zod_1.z.string().uuid().nullable().optional(),
    label: zod_1.z.string().trim().min(1).max(60).optional(),
    seats: zod_1.z.coerce.number().int().min(1).max(80).optional(),
    sortOrder: zod_1.z.coerce.number().int().min(0).max(999).optional(),
    active: zod_1.z.boolean().optional(),
});
const createBlockedSlotSchema = zod_1.z.object({
    spaceId: zod_1.z.string().uuid(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: zod_1.z.string().min(4).max(16).nullable().optional(),
    reason: zod_1.z.string().trim().max(200).optional().default('Private booking'),
});
const slugSchema = zod_1.z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case');
const createSpaceSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(120),
    slug: slugSchema.optional(),
    tagline: zod_1.z.string().trim().min(2).max(200).optional().default('Bookable cafe space'),
    capacity: zod_1.z.coerce.number().int().min(1).max(200),
    minGuests: zod_1.z.coerce.number().int().min(1).max(200).optional().default(1),
    bookableForEvents: zod_1.z.boolean().optional().default(true),
    sortOrder: zod_1.z.coerce.number().int().min(0).max(999).optional().default(0),
    active: zod_1.z.boolean().optional().default(true),
});
const updateSpaceSchema = createSpaceSchema.partial();
function slugifyName(name) {
    return name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}
const offerSchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(3).max(24).transform((v) => v.toUpperCase()),
    title: zod_1.z.string().trim().min(4).max(140),
    description: zod_1.z.string().trim().min(4).max(300),
    validUntil: zod_1.z.string().trim().max(32).nullable().optional(),
    active: zod_1.z.boolean().optional().default(true),
});
router.post('/login', async (req, res, next) => {
    try {
        const { email, password } = loginSchema.parse(req.body);
        const admin = await prisma_1.prisma.adminUser.findUnique({
            where: { email: email.toLowerCase().trim() },
        });
        if (!admin) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        const valid = await bcryptjs_1.default.compare(password, admin.passwordHash);
        if (!valid) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }
        const token = (0, auth_1.signAdminToken)({
            sub: admin.id,
            email: admin.email,
            name: admin.name,
            role: admin.role,
        });
        res.json({
            token,
            admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
        });
    }
    catch (err) {
        next(err);
    }
});
router.use(auth_1.adminAuthMiddleware);
router.get('/me', (req, res) => {
    res.json({ admin: req.admin });
});
function cafeDateParts(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
    }).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        weekday: get('weekday'),
    };
}
function addDaysIso(isoDate, days) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
}
function startOfWeekMonday(isoDate) {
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
        const [totalBookings, pendingCount, todayCount, celebrationEventCount, byTypeRaw, byUtmRaw, offers, weekBookings, seatedToday, completedToday, confirmedToday, activeTableCount,] = await Promise.all([
            prisma_1.prisma.booking.count(),
            prisma_1.prisma.booking.count({ where: { status: 'PENDING' } }),
            prisma_1.prisma.booking.count({
                where: { date: today, status: { not: 'CANCELLED' } },
            }),
            prisma_1.prisma.booking.count({
                where: {
                    type: { in: ['CELEBRATION', 'MEETING', 'EVENT'] },
                    status: { not: 'CANCELLED' },
                },
            }),
            prisma_1.prisma.booking.groupBy({
                by: ['type'],
                _count: { _all: true },
            }),
            prisma_1.prisma.booking.groupBy({
                by: ['utmSource'],
                _count: { _all: true },
            }),
            prisma_1.prisma.offer.findMany({ orderBy: { createdAt: 'desc' } }),
            prisma_1.prisma.booking.findMany({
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
            prisma_1.prisma.booking.findMany({
                where: { date: today, status: 'SEATED' },
                select: { id: true, tableId: true, guestCount: true },
            }),
            prisma_1.prisma.booking.count({
                where: { date: today, status: 'COMPLETED' },
            }),
            prisma_1.prisma.booking.count({
                where: { date: today, status: 'CONFIRMED' },
            }),
            prisma_1.prisma.cafeTable.count({ where: { active: true } }),
        ]);
        const totalRedemptions = offers.reduce((sum, o) => sum + o.redemptionCount, 0);
        const weekTablesBooked = weekBookings.filter((b) => b.type === 'TABLE').length;
        const weekSpacesBooked = weekBookings.filter((b) => ['CELEBRATION', 'MEETING', 'EVENT'].includes(b.type)).length;
        const weekGuests = weekBookings.reduce((sum, b) => sum + b.guestCount, 0);
        const weekTotal = weekBookings.length;
        const activeTables = new Set(seatedToday.map((b) => b.tableId).filter((id) => Boolean(id))).size;
        const guestsOnFloor = seatedToday.reduce((sum, b) => sum + b.guestCount, 0);
        const floorOccupancyPct = activeTableCount > 0 ? Math.min(100, Math.round((activeTables / activeTableCount) * 100)) : 0;
        const calendar = weekDays.map((date) => {
            const dayBookings = weekBookings.filter((b) => b.date === date);
            return {
                date,
                weekday: cafeDateParts(new Date(`${date}T12:00:00+05:30`)).weekday,
                count: dayBookings.length,
                tables: dayBookings.filter((b) => b.type === 'TABLE').length,
                spaces: dayBookings.filter((b) => ['CELEBRATION', 'MEETING', 'EVENT'].includes(b.type)).length,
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
                completedTables: completedToday,
                pendingCount,
                confirmedToday,
                guestsOnFloor,
                activeTableCount,
                occupancyPct: floorOccupancyPct,
            },
            calendar,
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/bookings', async (req, res, next) => {
    try {
        const status = req.query.status ? String(req.query.status) : undefined;
        const type = req.query.type ? String(req.query.type) : undefined;
        const date = req.query.date ? String(req.query.date) : undefined;
        const search = req.query.search ? String(req.query.search).trim() : undefined;
        const where = {};
        if (status && status !== 'ALL' && status in client_1.BookingStatus) {
            where.status = status;
        }
        if (type && type !== 'ALL' && type in client_1.BookingType) {
            where.type = type;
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
        const bookings = await prisma_1.prisma.booking.findMany({
            where,
            include: {
                space: { select: { id: true, slug: true, name: true } },
                table: { select: { id: true, label: true, seats: true, spaceId: true } },
            },
            orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }, { createdAt: 'desc' }],
        });
        res.json({ bookings });
    }
    catch (err) {
        next(err);
    }
});
router.post('/bookings', async (req, res, next) => {
    try {
        const data = createBookingSchema.parse(req.body);
        const space = data.spaceId
            ? await prisma_1.prisma.space.findUnique({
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
        let assignedTableId = data.tableId || null;
        if (assignedTableId) {
            const cafeTable = await prisma_1.prisma.cafeTable.findUnique({ where: { id: assignedTableId } });
            if (!cafeTable) {
                return res.status(404).json({ error: 'Table not found' });
            }
            if (space && cafeTable.spaceId !== space.id) {
                return res.status(400).json({ error: 'Table does not belong to the selected space' });
            }
            if (!space) {
                data.spaceId = cafeTable.spaceId;
            }
        }
        else if (data.type === client_1.BookingType.TABLE && space && space.tables.length > 0) {
            const taken = await prisma_1.prisma.booking.findMany({
                where: {
                    spaceId: space.id,
                    date: data.date,
                    timeSlot: data.timeSlot,
                    status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
                    tableId: { not: null },
                },
                select: { tableId: true },
            });
            const takenIds = new Set(taken.map((b) => b.tableId));
            const auto = space.tables.find((t) => !takenIds.has(t.id) && t.seats >= data.guestCount);
            if (auto)
                assignedTableId = auto.id;
        }
        if (assignedTableId) {
            const clash = await prisma_1.prisma.booking.findFirst({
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
            const exists = await prisma_1.prisma.booking.findUnique({ where: { code } });
            if (!exists)
                break;
            code = generateBookingCode();
        }
        const booking = await prisma_1.prisma.booking.create({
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
    }
    catch (err) {
        next(err);
    }
});
router.patch('/bookings/:id', async (req, res, next) => {
    try {
        const data = updateBookingSchema.parse(req.body);
        if (data.tableId) {
            const cafeTable = await prisma_1.prisma.cafeTable.findUnique({ where: { id: data.tableId } });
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
        const booking = await prisma_1.prisma.booking.update({
            where: { id: req.params.id },
            data,
            include: {
                space: { select: { id: true, slug: true, name: true } },
                table: { select: { id: true, label: true, seats: true, spaceId: true } },
            },
        });
        res.json({ booking });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/bookings/:id', async (req, res, next) => {
    try {
        await prisma_1.prisma.booking.delete({ where: { id: req.params.id } });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
router.get('/spaces', async (_req, res, next) => {
    try {
        const spaces = await prisma_1.prisma.space.findMany({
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
    }
    catch (err) {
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
        const existing = await prisma_1.prisma.space.findUnique({ where: { slug } });
        if (existing) {
            return res.status(409).json({ error: `A space with slug "${slug}" already exists` });
        }
        const maxSort = await prisma_1.prisma.space.aggregate({ _max: { sortOrder: true } });
        const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;
        const space = await prisma_1.prisma.space.create({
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
    }
    catch (err) {
        next(err);
    }
});
router.patch('/spaces/:id', async (req, res, next) => {
    try {
        const data = updateSpaceSchema.parse(req.body);
        if (data.slug) {
            const clash = await prisma_1.prisma.space.findFirst({
                where: { slug: data.slug, id: { not: req.params.id } },
            });
            if (clash) {
                return res.status(409).json({ error: `A space with slug "${data.slug}" already exists` });
            }
        }
        const space = await prisma_1.prisma.space.update({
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
    }
    catch (err) {
        next(err);
    }
});
router.delete('/spaces/:id', async (req, res, next) => {
    try {
        const space = await prisma_1.prisma.space.findUnique({
            where: { id: req.params.id },
            include: {
                _count: { select: { bookings: true, blockedSlots: true, tables: true } },
            },
        });
        if (!space) {
            return res.status(404).json({ error: 'Space not found' });
        }
        await prisma_1.prisma.space.delete({ where: { id: req.params.id } });
        res.json({
            ok: true,
            detachedBookings: space._count.bookings,
            removedBlocks: space._count.blockedSlots,
            unlinkedTables: space._count.tables,
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/tables', async (_req, res, next) => {
    try {
        const tables = await prisma_1.prisma.cafeTable.findMany({
            include: {
                space: { select: { id: true, name: true, slug: true } },
            },
            orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
        });
        res.json({ tables });
    }
    catch (err) {
        next(err);
    }
});
router.post('/tables', async (req, res, next) => {
    try {
        const data = createTableSchema.parse(req.body);
        const spaceId = data.spaceId ?? null;
        if (spaceId) {
            const space = await prisma_1.prisma.space.findUnique({ where: { id: spaceId } });
            if (!space) {
                return res.status(404).json({ error: 'Space not found' });
            }
        }
        const clash = await prisma_1.prisma.cafeTable.findFirst({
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
        const maxSort = await prisma_1.prisma.cafeTable.aggregate({
            where: spaceId ? { spaceId } : { spaceId: null },
            _max: { sortOrder: true },
        });
        const sortOrder = data.sortOrder || (maxSort._max.sortOrder || 0) + 1;
        const table = await prisma_1.prisma.cafeTable.create({
            data: {
                spaceId,
                label: data.label,
                seats: data.seats,
                sortOrder,
                active: data.active ?? true,
            },
            include: {
                space: { select: { id: true, name: true, slug: true } },
            },
        });
        res.status(201).json({ table });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/tables/:id', async (req, res, next) => {
    try {
        const data = updateTableSchema.parse(req.body);
        const existing = await prisma_1.prisma.cafeTable.findUnique({ where: { id: req.params.id } });
        if (!existing) {
            return res.status(404).json({ error: 'Table not found' });
        }
        const nextSpaceId = data.spaceId !== undefined ? data.spaceId : existing.spaceId;
        const nextLabel = data.label !== undefined ? data.label : existing.label;
        if (data.spaceId) {
            const space = await prisma_1.prisma.space.findUnique({ where: { id: data.spaceId } });
            if (!space) {
                return res.status(404).json({ error: 'Space not found' });
            }
        }
        if (nextLabel !== existing.label || nextSpaceId !== existing.spaceId) {
            const clash = await prisma_1.prisma.cafeTable.findFirst({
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
        const table = await prisma_1.prisma.cafeTable.update({
            where: { id: req.params.id },
            data,
            include: {
                space: { select: { id: true, name: true, slug: true } },
            },
        });
        res.json({ table });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/tables/:id', async (req, res, next) => {
    try {
        const existing = await prisma_1.prisma.cafeTable.findUnique({
            where: { id: req.params.id },
            include: { _count: { select: { bookings: true } } },
        });
        if (!existing) {
            return res.status(404).json({ error: 'Table not found' });
        }
        await prisma_1.prisma.cafeTable.delete({ where: { id: req.params.id } });
        res.json({ ok: true, detachedBookings: existing._count.bookings });
    }
    catch (err) {
        next(err);
    }
});
router.get('/blocked-slots', async (_req, res, next) => {
    try {
        const blockedSlots = await prisma_1.prisma.blockedSlot.findMany({
            include: { space: { select: { id: true, slug: true, name: true } } },
            orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }],
        });
        res.json({ blockedSlots });
    }
    catch (err) {
        next(err);
    }
});
router.post('/blocked-slots', async (req, res, next) => {
    try {
        const data = createBlockedSlotSchema.parse(req.body);
        const blockedSlot = await prisma_1.prisma.blockedSlot.create({
            data: {
                spaceId: data.spaceId,
                date: data.date,
                timeSlot: data.timeSlot || null,
                reason: data.reason || 'Private booking',
            },
            include: { space: { select: { id: true, slug: true, name: true } } },
        });
        res.status(201).json({ blockedSlot });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/blocked-slots/:id', async (req, res, next) => {
    try {
        await prisma_1.prisma.blockedSlot.delete({ where: { id: req.params.id } });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
router.get('/offers', async (_req, res, next) => {
    try {
        const offers = await prisma_1.prisma.offer.findMany({ orderBy: { createdAt: 'desc' } });
        res.json({ offers });
    }
    catch (err) {
        next(err);
    }
});
router.post('/offers', async (req, res, next) => {
    try {
        const data = offerSchema.parse(req.body);
        if (data.active) {
            await prisma_1.prisma.offer.updateMany({ data: { active: false } });
        }
        const offer = await prisma_1.prisma.offer.create({ data });
        res.status(201).json({ offer });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/offers/:id', async (req, res, next) => {
    try {
        const data = offerSchema.partial().parse(req.body);
        if (data.active) {
            await prisma_1.prisma.offer.updateMany({
                where: { id: { not: req.params.id } },
                data: { active: false },
            });
        }
        const offer = await prisma_1.prisma.offer.update({
            where: { id: req.params.id },
            data,
        });
        res.json({ offer });
    }
    catch (err) {
        next(err);
    }
});
router.post('/offers/:id/redeem', async (req, res, next) => {
    try {
        const offer = await prisma_1.prisma.offer.update({
            where: { id: req.params.id },
            data: { redemptionCount: { increment: 1 } },
        });
        res.json({ offer });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
