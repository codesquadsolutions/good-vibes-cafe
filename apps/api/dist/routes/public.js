"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const bootstrap_1 = require("../lib/bootstrap");
const foodOrders_1 = require("../lib/foodOrders");
const router = (0, express_1.Router)();
const createBookingSchema = zod_1.z.object({
    type: zod_1.z.nativeEnum(client_1.BookingType).default(client_1.BookingType.TABLE),
    spaceSlug: zod_1.z.string().optional(),
    tableId: zod_1.z.string().uuid().optional().nullable(),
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
            include: {
                tables: {
                    where: { active: true },
                    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
                    select: { id: true, label: true, seats: true, sortOrder: true },
                },
            },
        });
        res.json({ spaces });
    }
    catch (err) {
        next(err);
    }
});
router.get('/menu', async (_req, res, next) => {
    try {
        const categories = await prisma_1.prisma.menuCategory.findMany({
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            select: {
                id: true,
                slug: true,
                name: true,
                note: true,
                sortOrder: true,
                items: {
                    where: { active: true },
                    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                    select: {
                        id: true,
                        name: true,
                        price: true,
                        note: true,
                        sortOrder: true,
                        available: true,
                        catalogKey: true,
                    },
                },
            },
        });
        res.json({ categories });
    }
    catch (err) {
        next(err);
    }
});
/** Sold-out catalog keys for QR booking-app (CatalogHold + MenuItem.available=false) */
router.get('/sold-out', async (_req, res, next) => {
    try {
        const [holds, unavailable] = await Promise.all([
            prisma_1.prisma.catalogHold.findMany({ where: { held: true }, select: { key: true, name: true } }),
            prisma_1.prisma.menuItem.findMany({
                where: { available: false, active: true, catalogKey: { not: null } },
                select: { catalogKey: true, name: true },
            }),
        ]);
        const map = new Map();
        for (const row of holds)
            map.set(row.key, row.name);
        for (const row of unavailable) {
            if (row.catalogKey)
                map.set(row.catalogKey, row.name);
        }
        res.json({
            keys: Array.from(map.keys()),
            items: Array.from(map.entries()).map(([key, name]) => ({ key, name })),
        });
    }
    catch (err) {
        next(err);
    }
});
const createFoodOrderItemSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(140),
    description: zod_1.z.string().trim().max(400).optional().nullable(),
    quantity: zod_1.z.coerce.number().int().min(1).max(50),
    unitPrice: zod_1.z.coerce.number().int().min(0).max(99999),
    kind: zod_1.z.enum(['item', 'pizza']).optional().default('item'),
    catalogKey: zod_1.z.string().trim().max(80).optional().nullable(),
    meta: zod_1.z.record(zod_1.z.any()).optional().nullable(),
});
const createFoodOrderSchema = zod_1.z.object({
    mode: zod_1.z.enum(['dine', 'pickup', 'delivery', 'DINE', 'PICKUP', 'DELIVERY']),
    customerName: zod_1.z.string().trim().min(2).max(80),
    customerPhone: zod_1.z
        .string()
        .trim()
        .transform((v) => v.replace(/\D/g, ''))
        .transform((v) => (v.length === 12 && v.startsWith('91') ? v.slice(2) : v))
        .refine((v) => v.length === 10, 'Enter a valid 10-digit phone number'),
    tableNumber: zod_1.z.coerce.number().int().min(1).max(99).optional().nullable(),
    address: zod_1.z.string().trim().max(300).optional().nullable(),
    items: zod_1.z.array(createFoodOrderItemSchema).min(1).max(40),
});
router.post('/orders', async (req, res, next) => {
    try {
        const data = createFoodOrderSchema.parse(req.body);
        const mode = (0, foodOrders_1.parseFoodOrderMode)(data.mode);
        if (!mode) {
            return res.status(400).json({ error: 'Invalid order mode' });
        }
        if (mode === 'DINE' && !data.tableNumber) {
            return res.status(400).json({ error: 'Table number is required for dine-in' });
        }
        if (mode === 'DELIVERY' && !String(data.address || '').trim()) {
            return res.status(400).json({ error: 'Address is required for delivery' });
        }
        const catalogKeys = data.items
            .map((item) => item.catalogKey)
            .filter((key) => Boolean(key));
        const menuByKey = new Map();
        if (catalogKeys.length) {
            const [holds, unavailable, menuRows] = await Promise.all([
                prisma_1.prisma.catalogHold.findMany({
                    where: { key: { in: catalogKeys }, held: true },
                    select: { key: true, name: true },
                }),
                prisma_1.prisma.menuItem.findMany({
                    where: { catalogKey: { in: catalogKeys }, available: false },
                    select: { catalogKey: true, name: true },
                }),
                prisma_1.prisma.menuItem.findMany({
                    where: { catalogKey: { in: catalogKeys } },
                    select: { catalogKey: true, name: true, gstRate: true, priceIncludesGst: true },
                }),
            ]);
            for (const row of menuRows) {
                if (row.catalogKey) {
                    menuByKey.set(row.catalogKey, {
                        gstRate: row.gstRate,
                        priceIncludesGst: row.priceIncludesGst,
                        name: row.name,
                    });
                }
            }
            const blocked = [...holds, ...unavailable.map((u) => ({ key: u.catalogKey, name: u.name }))];
            if (blocked.length) {
                return res.status(409).json({
                    error: `Sold out: ${blocked.map((b) => b.name).join(', ')}`,
                    soldOut: blocked.map((b) => b.key),
                });
            }
        }
        const total = data.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            let sessionId = null;
            let round = null;
            let session = null;
            if (mode === 'DINE' && data.tableNumber) {
                session = await (0, foodOrders_1.ensureDineSession)(tx, {
                    tableNumber: data.tableNumber,
                    customerName: data.customerName,
                    customerPhone: data.customerPhone,
                });
                sessionId = session.id;
                const maxRound = session.orders.reduce((max, o) => Math.max(max, o.round || 0), 0);
                round = maxRound + 1;
            }
            const number = await (0, foodOrders_1.nextFoodOrderNumber)(tx);
            const order = await tx.foodOrder.create({
                data: {
                    number,
                    mode,
                    status: client_1.FoodOrderStatus.SENT,
                    customerName: data.customerName,
                    customerPhone: data.customerPhone,
                    tableNumber: mode === 'DINE' ? data.tableNumber ?? null : null,
                    address: mode === 'DELIVERY' ? String(data.address || '').trim() : null,
                    total,
                    sessionId,
                    round,
                    items: {
                        create: data.items.map((item) => {
                            const menu = item.catalogKey ? menuByKey.get(item.catalogKey) : null;
                            return {
                                name: item.name,
                                description: item.description ?? null,
                                quantity: item.quantity,
                                unitPrice: item.unitPrice,
                                lineTotal: item.quantity * item.unitPrice,
                                kind: item.kind,
                                catalogKey: item.catalogKey ?? null,
                                meta: item.meta ?? undefined,
                                gstRate: menu?.gstRate ?? 5,
                                priceIncludesGst: menu?.priceIncludesGst ?? true,
                            };
                        }),
                    },
                },
                include: {
                    items: true,
                    session: { select: { id: true, code: true, status: true } },
                },
            });
            if (sessionId) {
                session = await tx.tableSession.findUniqueOrThrow({
                    where: { id: sessionId },
                    include: foodOrders_1.sessionInclude,
                });
            }
            return { order, session };
        });
        res.status(201).json({
            order: (0, foodOrders_1.serializeFoodOrder)(result.order),
            session: result.session ? (0, foodOrders_1.serializeTableSession)(result.session) : null,
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/sessions/table/:tableNumber', async (req, res, next) => {
    try {
        const tableNumber = Number(req.params.tableNumber);
        if (!Number.isInteger(tableNumber) || tableNumber < 1 || tableNumber > 99) {
            return res.status(400).json({ error: 'Invalid table number' });
        }
        const phone = String(req.query.phone || '')
            .replace(/\D/g, '')
            .replace(/^91(?=\d{10}$)/, '');
        const session = await prisma_1.prisma.tableSession.findFirst({
            where: {
                tableNumber,
                status: { in: [client_1.TableSessionStatus.OPEN, client_1.TableSessionStatus.BILL_REQUESTED] },
                ...(phone.length === 10 ? { customerPhone: phone } : {}),
            },
            orderBy: { createdAt: 'desc' },
            include: foodOrders_1.sessionInclude,
        });
        if (!session) {
            return res.status(404).json({ error: 'No open tab for this table' });
        }
        res.json({ session: (0, foodOrders_1.serializeTableSession)(session) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/sessions/:idOrCode', async (req, res, next) => {
    try {
        const raw = String(req.params.idOrCode || '').trim();
        const session = await prisma_1.prisma.tableSession.findFirst({
            where: { OR: [{ id: raw }, { code: raw.toUpperCase() }] },
            include: foodOrders_1.sessionInclude,
        });
        if (!session) {
            return res.status(404).json({ error: 'Table session not found' });
        }
        res.json({ session: (0, foodOrders_1.serializeTableSession)(session) });
    }
    catch (err) {
        next(err);
    }
});
router.post('/sessions/:idOrCode/request-bill', async (req, res, next) => {
    try {
        const raw = String(req.params.idOrCode || '').trim();
        const session = await prisma_1.prisma.tableSession.findFirst({
            where: { OR: [{ id: raw }, { code: raw.toUpperCase() }] },
            include: foodOrders_1.sessionInclude,
        });
        if (!session) {
            return res.status(404).json({ error: 'Table session not found' });
        }
        if (session.status === client_1.TableSessionStatus.PAID || session.status === client_1.TableSessionStatus.CLOSED) {
            return res.status(409).json({ error: 'This table tab is already closed' });
        }
        if (session.status === client_1.TableSessionStatus.CANCELLED) {
            return res.status(409).json({ error: 'This table tab was cancelled' });
        }
        const active = session.orders.filter((o) => o.status !== client_1.FoodOrderStatus.CANCELLED);
        if (!active.length) {
            return res.status(409).json({ error: 'Nothing to bill yet — order something first' });
        }
        const updated = await prisma_1.prisma.tableSession.update({
            where: { id: session.id },
            data: {
                status: client_1.TableSessionStatus.BILL_REQUESTED,
                billRequestedAt: new Date(),
            },
            include: foodOrders_1.sessionInclude,
        });
        res.json({ session: (0, foodOrders_1.serializeTableSession)(updated) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/orders/:idOrNumber', async (req, res, next) => {
    try {
        const raw = String(req.params.idOrNumber || '').trim();
        const asNumber = /^\d+$/.test(raw) ? Number(raw) : null;
        const order = await prisma_1.prisma.foodOrder.findFirst({
            where: asNumber != null ? { number: asNumber } : { id: raw },
            include: {
                items: true,
                session: { select: { id: true, code: true, status: true } },
            },
        });
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }
        res.json({ order: (0, foodOrders_1.serializeFoodOrder)(order) });
    }
    catch (err) {
        next(err);
    }
});
router.post('/orders/:idOrNumber/cancel', async (req, res, next) => {
    try {
        const raw = String(req.params.idOrNumber || '').trim();
        const asNumber = /^\d+$/.test(raw) ? Number(raw) : null;
        const order = await prisma_1.prisma.foodOrder.findFirst({
            where: asNumber != null ? { number: asNumber } : { id: raw },
            include: {
                items: true,
                session: { select: { id: true, code: true, status: true } },
            },
        });
        if (!order) {
            return res.status(404).json({ error: 'Order not found' });
        }
        if (order.status !== client_1.FoodOrderStatus.SENT) {
            return res.status(409).json({ error: 'Order can only be cancelled before the kitchen starts' });
        }
        const updated = await prisma_1.prisma.foodOrder.update({
            where: { id: order.id },
            data: { status: client_1.FoodOrderStatus.CANCELLED, cancelledAt: new Date() },
            include: {
                items: true,
                session: { select: { id: true, code: true, status: true } },
            },
        });
        res.json({ order: (0, foodOrders_1.serializeFoodOrder)(updated) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/availability', async (req, res, next) => {
    try {
        const date = String(req.query.date || '').trim();
        const spaceSlug = req.query.spaceSlug ? String(req.query.spaceSlug).trim() : undefined;
        const bookingType = req.query.type ? String(req.query.type).trim().toUpperCase() : 'TABLE';
        const guestCount = req.query.guestCount ? Number(req.query.guestCount) : 1;
        const guests = Number.isFinite(guestCount) && guestCount > 0 ? guestCount : 1;
        const useTables = bookingType === 'TABLE';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
            return res.status(400).json({ error: 'Provide a valid date (YYYY-MM-DD)' });
        }
        const space = spaceSlug
            ? await prisma_1.prisma.space.findUnique({
                where: { slug: spaceSlug },
                include: {
                    tables: {
                        where: { active: true },
                        orderBy: [{ seats: 'asc' }, { sortOrder: 'asc' }],
                    },
                },
            })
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
                select: {
                    timeSlot: true,
                    guestCount: true,
                    type: true,
                    spaceId: true,
                    tableId: true,
                },
            }),
        ]);
        const activeTables = space?.tables || [];
        const hasTables = useTables && activeTables.length > 0;
        const slots = bootstrap_1.TIME_SLOTS.map((slot) => {
            const blocked = blockedSlots.find((b) => (!space || b.spaceId === space.id) && (b.timeSlot === null || b.timeSlot === slot));
            const slotBookings = bookings.filter((b) => b.timeSlot === slot);
            const hasPrivateEvent = slotBookings.some((b) => b.type === 'CELEBRATION' || b.type === 'EVENT' || b.type === 'MEETING');
            if (hasTables) {
                const spaceBlockedForEvents = Boolean(blocked) || hasPrivateEvent;
                const takenTableIds = new Set(slotBookings.filter((b) => b.tableId).map((b) => b.tableId));
                const availableTables = spaceBlockedForEvents
                    ? []
                    : activeTables
                        .filter((t) => !takenTableIds.has(t.id) && t.seats >= guests)
                        .map((t) => ({ id: t.id, label: t.label, seats: t.seats }));
                const freeAny = !spaceBlockedForEvents && activeTables.some((t) => !takenTableIds.has(t.id));
                return {
                    timeSlot: slot,
                    available: !spaceBlockedForEvents && availableTables.length > 0,
                    blockedReason: blocked?.reason
                        || (hasPrivateEvent
                            ? 'Private event booked'
                            : !freeAny
                                ? 'All tables booked'
                                : availableTables.length === 0
                                    ? `No table seats ${guests}+ guests`
                                    : null),
                    remainingCapacity: availableTables.reduce((sum, t) => sum + t.seats, 0),
                    availableTables,
                    tablesTotal: activeTables.length,
                    tablesFree: spaceBlockedForEvents
                        ? 0
                        : activeTables.filter((t) => !takenTableIds.has(t.id)).length,
                };
            }
            const bookedGuests = slotBookings.reduce((sum, b) => sum + b.guestCount, 0);
            const capacity = space ? space.capacity : 80;
            const remaining = Math.max(0, capacity - bookedGuests);
            return {
                timeSlot: slot,
                available: !blocked && remaining > 0 && !(space?.slug === 'celebration-room' && hasPrivateEvent),
                blockedReason: blocked?.reason ||
                    (space?.slug === 'celebration-room' && hasPrivateEvent ? 'Private event booked' : null),
                remainingCapacity: remaining,
                availableTables: [],
                tablesTotal: 0,
                tablesFree: 0,
            };
        });
        res.json({
            date,
            spaceSlug: spaceSlug || null,
            guestCount: guests,
            type: bookingType,
            hasTables,
            slots,
        });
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
            ? await prisma_1.prisma.space.findUnique({
                where: { slug: data.spaceSlug },
                include: {
                    tables: {
                        where: { active: true },
                        orderBy: [{ seats: 'asc' }, { sortOrder: 'asc' }],
                    },
                },
            })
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
            if (data.type === client_1.BookingType.TABLE) {
                const privateEvent = await prisma_1.prisma.booking.findFirst({
                    where: {
                        spaceId: space.id,
                        date: data.date,
                        timeSlot: data.timeSlot,
                        status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
                        type: { in: ['CELEBRATION', 'EVENT', 'MEETING'] },
                    },
                });
                if (privateEvent) {
                    return res.status(409).json({
                        error: `${space.name} is reserved for a private event in that slot.`,
                    });
                }
            }
        }
        let assignedTableId = null;
        // TABLE bookings use individual tables when the space has them.
        if (data.type === client_1.BookingType.TABLE && space && space.tables.length > 0) {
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
            if (data.tableId) {
                const chosen = space.tables.find((t) => t.id === data.tableId);
                if (!chosen) {
                    return res.status(400).json({ error: 'Selected table is not part of this space' });
                }
                if (takenIds.has(chosen.id)) {
                    return res.status(409).json({
                        error: `Table ${chosen.label} is already booked for that slot. Please pick another table.`,
                    });
                }
                if (chosen.seats < data.guestCount) {
                    return res.status(400).json({
                        error: `Table ${chosen.label} seats ${chosen.seats}, but you need ${data.guestCount} guests.`,
                    });
                }
                assignedTableId = chosen.id;
            }
            else {
                const auto = space.tables.find((t) => !takenIds.has(t.id) && t.seats >= data.guestCount);
                if (!auto) {
                    return res.status(409).json({
                        error: `No free table in ${space.name} seats ${data.guestCount}+ guests for that slot.`,
                    });
                }
                assignedTableId = auto.id;
            }
        }
        else if (data.tableId) {
            // Non-table booking types (or spaces without tables) ignore/reject explicit table picks.
            const cafeTable = await prisma_1.prisma.cafeTable.findUnique({ where: { id: data.tableId } });
            if (!cafeTable || (space && cafeTable.spaceId !== space.id)) {
                return res.status(400).json({ error: 'Invalid table for this booking' });
            }
            assignedTableId = cafeTable.id;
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
                tableId: assignedTableId,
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
                table: { select: { id: true, label: true, seats: true } },
            },
        });
        res.status(201).json({ booking });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
