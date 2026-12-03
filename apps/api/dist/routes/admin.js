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
    adminNotes: zod_1.z.string().max(500).nullable().optional(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    timeSlot: zod_1.z.string().min(4).max(16).optional(),
    guestCount: zod_1.z.coerce.number().int().min(1).max(80).optional(),
});
const createBlockedSlotSchema = zod_1.z.object({
    spaceId: zod_1.z.string().uuid(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: zod_1.z.string().min(4).max(16).nullable().optional(),
    reason: zod_1.z.string().trim().max(200).optional().default('Private booking'),
});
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
router.get('/stats', async (_req, res, next) => {
    try {
        const today = new Date().toISOString().slice(0, 10);
        const [totalBookings, pendingCount, todayCount, celebrationEventCount, byTypeRaw, byUtmRaw, offers,] = await Promise.all([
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
        ]);
        const totalRedemptions = offers.reduce((sum, o) => sum + o.redemptionCount, 0);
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
            },
            orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }, { createdAt: 'desc' }],
        });
        res.json({ bookings });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/bookings/:id', async (req, res, next) => {
    try {
        const data = updateBookingSchema.parse(req.body);
        const booking = await prisma_1.prisma.booking.update({
            where: { id: req.params.id },
            data,
            include: {
                space: { select: { id: true, slug: true, name: true } },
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
