"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const bootstrap_1 = require("../lib/bootstrap");
const router = (0, express_1.Router)();
const createBookingSchema = zod_1.z.object({
    type: zod_1.z.nativeEnum(client_1.BookingType).default(client_1.BookingType.TABLE),
    spaceSlug: zod_1.z.string().optional(),
    date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
    timeSlot: zod_1.z.string().min(4).max(16),
    guestCount: zod_1.z.coerce.number().int().min(1).max(80),
    customerName: zod_1.z.string().trim().min(2).max(80),
    customerPhone: zod_1.z
        .string()
        .trim()
        .transform((v) => v.replace(/[^\d+]/g, ''))
        .refine((v) => v.length >= 10 && v.length <= 15, 'Enter a valid 10-digit phone number'),
    occasionNotes: zod_1.z.string().trim().max(500).optional().default(''),
    addons: zod_1.z.array(zod_1.z.string().trim().max(60)).max(10).optional().default([]),
    utmSource: zod_1.z.string().trim().max(80).optional().nullable(),
    utmCampaign: zod_1.z.string().trim().max(120).optional().nullable(),
    utmContent: zod_1.z.string().trim().max(120).optional().nullable(),
});
function generateBookingCode() {
    const num = Math.floor(1000 + Math.random() * 9000);
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const suffix = letters[Math.floor(Math.random() * letters.length)];
    return `GV-${num}${suffix}`;
}
router.get('/spaces', async (_req, res, next) => {
    try {
        const spaces = await prisma_1.prisma.space.findMany({
            where: { active: true },
            orderBy: { sortOrder: 'asc' },
        });
        res.json({ spaces });
    }
    catch (err) {
        next(err);
    }
});
router.get('/availability', async (req, res, next) => {
    try {
        const date = String(req.query.date || '').trim();
        const spaceSlug = req.query.spaceSlug ? String(req.query.spaceSlug).trim() : undefined;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ error: 'Provide a valid date (YYYY-MM-DD)' });
        }
        const space = spaceSlug
            ? await prisma_1.prisma.space.findUnique({ where: { slug: spaceSlug } })
            : null;
        const [blockedSlots, bookings] = await Promise.all([
            prisma_1.prisma.blockedSlot.findMany({
                where: {
                    date,
                    ...(space ? { spaceId: space.id } : {}),
                },
                include: { space: { select: { slug: true, name: true } } },
            }),
            prisma_1.prisma.booking.findMany({
                where: {
                    date,
                    status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
                    ...(space ? { spaceId: space.id } : {}),
                },
                select: { timeSlot: true, guestCount: true, type: true, spaceId: true },
            }),
        ]);
        const slots = bootstrap_1.TIME_SLOTS.map((slot) => {
            const blocked = blockedSlots.find((b) => (!space || b.spaceId === space.id) && (b.timeSlot === null || b.timeSlot === slot));
            const slotBookings = bookings.filter((b) => b.timeSlot === slot);
            const bookedGuests = slotBookings.reduce((sum, b) => sum + b.guestCount, 0);
            const hasPrivateEvent = slotBookings.some((b) => b.type === 'CELEBRATION' || b.type === 'EVENT' || b.type === 'MEETING');
            const capacity = space ? space.capacity : 80;
            const remaining = Math.max(0, capacity - bookedGuests);
            return {
                timeSlot: slot,
                available: !blocked && remaining > 0 && !(space?.slug === 'celebration-room' && hasPrivateEvent),
                blockedReason: blocked?.reason || (space?.slug === 'celebration-room' && hasPrivateEvent ? 'Private event booked' : null),
                remainingCapacity: remaining,
            };
        });
        res.json({ date, spaceSlug: spaceSlug || null, slots });
    }
    catch (err) {
        next(err);
    }
});
router.get('/offers/active', async (_req, res, next) => {
    try {
        const offer = await prisma_1.prisma.offer.findFirst({
            where: { active: true },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ offer });
    }
    catch (err) {
        next(err);
    }
});
router.post('/bookings', async (req, res, next) => {
    try {
        const data = createBookingSchema.parse(req.body);
        const space = data.spaceSlug
            ? await prisma_1.prisma.space.findUnique({ where: { slug: data.spaceSlug } })
            : null;
        if (space) {
            const blocked = await prisma_1.prisma.blockedSlot.findFirst({
                where: {
                    spaceId: space.id,
                    date: data.date,
                    OR: [{ timeSlot: null }, { timeSlot: data.timeSlot }],
                },
            });
            if (blocked) {
                return res.status(409).json({
                    error: blocked.reason
                        ? `${space.name} is unavailable for that slot (${blocked.reason}). Please pick another slot or space.`
                        : `${space.name} is already reserved for that slot. Please choose another time.`,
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
                spaceId: space?.id ?? null,
                date: data.date,
                timeSlot: data.timeSlot,
                guestCount: data.guestCount,
                customerName: data.customerName,
                customerPhone: data.customerPhone,
                occasionNotes: data.occasionNotes || null,
                addons: data.addons,
                utmSource: data.utmSource || null,
                utmCampaign: data.utmCampaign || null,
                utmContent: data.utmContent || null,
            },
            include: {
                space: { select: { id: true, slug: true, name: true } },
            },
        });
        res.status(201).json({ booking });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
