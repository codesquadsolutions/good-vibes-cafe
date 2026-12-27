"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const foodOrders_1 = require("../lib/foodOrders");
const billing_1 = require("../lib/billing");
const events_1 = require("../lib/events");
const pricing_1 = require("../lib/pricing");
const stock_1 = require("../lib/stock");
const orderLines_1 = require("../lib/orderLines");
const menuOptions_1 = require("../lib/menuOptions");
const auth_1 = require("../middleware/auth");
const audit_1 = require("../lib/audit");
const settings_1 = require("../lib/settings");
const router = (0, express_1.Router)();
const phoneSchema = zod_1.z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .transform((v) => (v.length === 12 && v.startsWith('91') ? v.slice(2) : v))
    .refine((v) => !v || v.length === 10, 'Enter a valid 10-digit phone number')
    .optional()
    .nullable();
const cartLineSchema = zod_1.z.object({
    menuItemId: zod_1.z.string().uuid().optional(),
    name: zod_1.z.string().trim().min(1).max(140),
    description: zod_1.z.string().trim().max(400).optional().nullable(),
    quantity: zod_1.z.coerce.number().int().min(1).max(50),
    unitPrice: zod_1.z.coerce.number().int().min(0).max(99999),
    catalogKey: zod_1.z.string().trim().max(80).optional().nullable(),
    gstRate: zod_1.z.coerce.number().min(0).max(40).optional(),
    priceIncludesGst: zod_1.z.boolean().optional(),
    kind: zod_1.z.enum(['item', 'pizza']).optional().default('item'),
    options: menuOptions_1.optionPicksSchema.optional().nullable(),
});
const takeawaySchema = zod_1.z.object({
    customerName: zod_1.z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
    discountPercent: zod_1.z.coerce.number().min(0).max(100).optional().default(0),
    tipAmount: zod_1.z.coerce.number().int().min(0).max(99999).optional().default(0),
    paymentMethod: zod_1.z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
    paymentReference: zod_1.z.string().trim().max(80).optional().nullable(),
    items: zod_1.z.array(cartLineSchema).min(1).max(40),
});
const settleSchema = zod_1.z.object({
    discountPercent: zod_1.z.coerce.number().min(0).max(100).optional().default(0),
    tipAmount: zod_1.z.coerce.number().int().min(0).max(99999).optional().default(0),
    paymentMethod: zod_1.z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
    paymentReference: zod_1.z.string().trim().max(80).optional().nullable(),
    customerName: zod_1.z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
});
const voidSchema = zod_1.z.object({
    reason: zod_1.z.string().trim().min(2).max(200),
});
const changePaymentSchema = zod_1.z.object({
    paymentMethod: zod_1.z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
    paymentReference: zod_1.z.string().trim().max(80).optional().nullable(),
});
const openTabSchema = zod_1.z
    .object({
    tableId: zod_1.z.string().uuid().optional(),
    tableNumber: zod_1.z.coerce.number().int().min(1).max(99).optional(),
    customerName: zod_1.z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
    coverCount: zod_1.z.coerce.number().int().min(0).max(50).optional().nullable(),
})
    .refine((d) => Boolean(d.tableId || d.tableNumber), {
    message: 'Choose a table',
});
const mergeSessionsSchema = zod_1.z.object({
    sourceSessionId: zod_1.z.string().uuid(),
    targetSessionId: zod_1.z.string().uuid(),
});
const cancelSessionSchema = zod_1.z.object({
    reason: zod_1.z.string().trim().min(2).max(200).optional().default('Freed from floor map'),
});
async function nextFreeOrderNumber(tx) {
    const [tables, sessions] = await Promise.all([
        tx.cafeTable.findMany({
            where: { orderNumber: { not: null } },
            select: { orderNumber: true },
        }),
        tx.tableSession.findMany({
            where: {
                status: { in: foodOrders_1.ACTIVE_SESSION_STATUSES },
                tableNumber: { not: null },
            },
            select: { tableNumber: true },
        }),
    ]);
    const used = new Set();
    for (const row of tables) {
        if (row.orderNumber != null)
            used.add(row.orderNumber);
    }
    for (const row of sessions) {
        if (row.tableNumber != null)
            used.add(row.tableNumber);
    }
    for (let n = 1; n <= 99; n++) {
        if (!used.has(n))
            return n;
    }
    throw new Error('No free floor table numbers left (1–99)');
}
const addItemsSchema = zod_1.z.object({
    items: zod_1.z.array(cartLineSchema).min(1).max(40),
    customerName: zod_1.z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
});
class CartError extends Error {
    status = 409;
}
/**
 * Menu-linked lines are priced from the database (with any live happy hour),
 * so the till can't drift from the menu or double-apply a discount.
 */
async function resolveCartItems(items) {
    const ids = items.map((i) => i.menuItemId).filter((id) => Boolean(id));
    const [{ byId }, liveRules] = await Promise.all([(0, orderLines_1.lookupMenuRows)({ ids }), (0, pricing_1.loadLiveHappyHours)()]);
    const linked = ids.map((id) => byId.get(id));
    const unavailable = linked.filter((row) => row && !row.available);
    const outOfStock = (0, orderLines_1.outOfStockRows)(linked);
    const blocked = [...new Set([...unavailable, ...outOfStock].map((row) => row.name))];
    if (blocked.length) {
        throw new CartError(`Sold out: ${blocked.join(', ')}`);
    }
    return items.map((item) => {
        const menu = item.menuItemId ? byId.get(item.menuItemId) : undefined;
        let basePrice = menu?.price ?? item.unitPrice ?? 0;
        let description = item.description ?? null;
        let meta = null;
        const groups = menu ? (0, menuOptions_1.parseMenuOptions)(menu.options) : [];
        if (menu && groups.length) {
            const picked = (0, menuOptions_1.resolveOptionPicks)(menu.name, groups, item.options);
            if (!picked.ok)
                throw new CartError(picked.error);
            basePrice += picked.extra;
            description = [picked.label, description].filter(Boolean).join(' · ').slice(0, 400) || null;
            meta = { options: picked.picks };
        }
        const priced = (0, pricing_1.priceLineForHappyHour)({
            name: item.name || menu?.name || 'Item',
            description,
            quantity: item.quantity,
            unitPrice: basePrice,
            lineTotal: item.quantity * basePrice,
            meta,
        }, menu ? liveRules : [], menu?.category?.slug ?? null);
        return {
            ...priced,
            kind: item.kind || 'item',
            catalogKey: item.catalogKey ?? menu?.catalogKey ?? null,
            gstRate: item.gstRate ?? menu?.gstRate ?? 5,
            priceIncludesGst: item.priceIncludesGst ?? menu?.priceIncludesGst ?? false,
            menu,
        };
    });
}
function sessionEvent(sessionId, reason) {
    (0, events_1.publishCafeEvent)('session.updated', { sessionId, reason });
}
function lowStockEvents(items) {
    for (const item of items) {
        (0, events_1.publishCafeEvent)('stock.low', { id: item.id, name: item.name, onHand: item.onHand, unit: item.unit });
    }
}
router.get('/shop', (_req, res) => {
    res.json({ shop: (0, billing_1.shopConfig)() });
});
/** `enabled` is the staff master switch; `open` is whether customers can order right now. */
async function orderingResponse() {
    const s = await (0, settings_1.qrOrderingState)();
    return { enabled: s.manual, schedule: s.schedule, inHours: s.inHours, open: s.open, message: s.message };
}
router.get('/ordering', async (_req, res, next) => {
    try {
        res.json(await orderingResponse());
    }
    catch (err) {
        next(err);
    }
});
router.patch('/ordering', (0, auth_1.requireMenuAccess)('billing'), async (req, res, next) => {
    try {
        const { enabled } = zod_1.z.object({ enabled: zod_1.z.boolean() }).parse(req.body);
        await (0, settings_1.setQrOrderingEnabled)(enabled);
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: enabled ? 'resumed' : 'paused',
            entity: 'qr_ordering',
        });
        (0, events_1.publishCafeEvent)('ordering.updated', { enabled });
        res.json(await orderingResponse());
    }
    catch (err) {
        next(err);
    }
});
const hm = zod_1.z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
/** Auto open/close hours (IST) for the order app. */
router.put('/ordering/schedule', (0, auth_1.requireMenuAccess)('billing'), async (req, res, next) => {
    try {
        const schedule = zod_1.z.object({ enabled: zod_1.z.boolean(), open: hm, close: hm }).parse(req.body);
        await (0, settings_1.setQrOrderingSchedule)(schedule);
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: 'schedule_updated',
            entity: 'qr_ordering',
            meta: schedule,
        });
        (0, events_1.publishCafeEvent)('ordering.updated', { enabled: (await (0, settings_1.qrOrderingState)()).manual });
        res.json(await orderingResponse());
    }
    catch (err) {
        next(err);
    }
});
router.get('/menu', async (_req, res, next) => {
    try {
        const [categories, liveRules] = await Promise.all([
            prisma_1.prisma.menuCategory.findMany({
                where: { active: true },
                orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                include: {
                    items: {
                        where: { active: true, available: true, price: { not: null } },
                        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                        include: { stockItem: { select: { onHand: true, active: true } } },
                    },
                },
            }),
            (0, pricing_1.loadLiveHappyHours)(),
        ]);
        res.json({
            happyHours: liveRules.map((r) => ({
                id: r.id,
                name: r.name,
                discountPercent: r.discountPercent,
                endTime: r.endTime,
            })),
            categories: categories.map((cat) => {
                const rule = (0, pricing_1.happyHourFor)(liveRules, cat.slug);
                return {
                    id: cat.id,
                    name: cat.name,
                    slug: cat.slug,
                    groupName: cat.groupName,
                    note: cat.note,
                    items: cat.items
                        .filter((item) => !(0, stock_1.isOutOfStock)(item))
                        .map((item) => {
                        const price = (0, pricing_1.applyHappyHourPrice)(item.price ?? 0, rule);
                        return {
                            id: item.id,
                            name: item.name,
                            code: item.code,
                            price,
                            basePrice: item.price,
                            happyHourPercent: price !== item.price ? rule?.discountPercent ?? null : null,
                            note: item.note,
                            options: (0, menuOptions_1.parseMenuOptions)(item.options),
                            catalogKey: item.catalogKey,
                            gstRate: item.gstRate,
                            priceIncludesGst: item.priceIncludesGst,
                            hsn: item.hsn,
                        };
                    }),
                };
            }),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/open-tabs', async (_req, res, next) => {
    try {
        const sessions = await prisma_1.prisma.tableSession.findMany({
            where: {
                status: { in: foodOrders_1.ACTIVE_SESSION_STATUSES },
                saleKind: client_1.SaleKind.DINE_IN,
            },
            include: billing_1.billingSessionInclude,
            orderBy: [{ updatedAt: 'desc' }],
            take: 100,
        });
        res.json({ sessions: sessions.map(foodOrders_1.serializeTableSession) });
    }
    catch (err) {
        next(err);
    }
});
/** Live floor map: active tables + open dine-in sessions by orderNumber. */
/** Billing floor shows T1…T{n} by QR table number, independent of the booking spaces' table records. */
const FLOOR_TABLE_COUNT = 15;
router.get('/floor', async (_req, res, next) => {
    try {
        const sessions = await prisma_1.prisma.tableSession.findMany({
            where: {
                status: { in: foodOrders_1.ACTIVE_SESSION_STATUSES },
                saleKind: client_1.SaleKind.DINE_IN,
                tableNumber: { not: null },
            },
            include: billing_1.billingSessionInclude,
        });
        const calls = await prisma_1.prisma.waiterCall.findMany({
            where: { status: 'PENDING' },
            select: { tableNumber: true, createdAt: true },
        });
        const callByTable = new Map(calls.map((c) => [c.tableNumber, c.createdAt.toISOString()]));
        const byTable = new Map(sessions
            .filter((s) => s.tableNumber != null)
            .map((s) => [s.tableNumber, s]));
        // Open tabs on numbers above the fixed range stay visible so they can still be billed.
        const numbers = new Set(Array.from({ length: FLOOR_TABLE_COUNT }, (_, i) => i + 1));
        for (const n of byTable.keys())
            numbers.add(n);
        res.json({
            tables: [...numbers]
                .sort((a, b) => a - b)
                .map((n) => {
                const session = byTable.get(n) || null;
                return {
                    id: `table-${n}`,
                    label: `T${n}`,
                    orderNumber: n,
                    seats: null,
                    spaceId: null,
                    space: null,
                    status: session
                        ? session.status === client_1.TableSessionStatus.BILL_REQUESTED
                            ? 'bill_requested'
                            : 'occupied'
                        : 'free',
                    session: session ? (0, foodOrders_1.serializeTableSession)(session) : null,
                    waiterCallAt: callByTable.get(n) ?? null,
                };
            }),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/open-tab', async (req, res, next) => {
    try {
        const data = openTabSchema.parse(req.body);
        const table = data.tableId
            ? await prisma_1.prisma.cafeTable.findFirst({
                where: { id: data.tableId, active: true },
            })
            : null;
        if (data.tableId && !table) {
            return res.status(404).json({ error: 'Table not found or inactive' });
        }
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            let tableNumber = data.tableNumber;
            if (table) {
                if (table.orderNumber != null) {
                    tableNumber = table.orderNumber;
                }
                else {
                    tableNumber = await nextFreeOrderNumber(tx);
                    await tx.cafeTable.update({
                        where: { id: table.id },
                        data: { orderNumber: tableNumber },
                    });
                }
            }
            const coverCount = data.coverCount != null && data.coverCount > 0
                ? data.coverCount
                : table?.seats || 1;
            const opened = await (0, foodOrders_1.ensureDineSession)(tx, {
                tableNumber,
                customerName: data.customerName?.trim() || 'Guest',
                customerPhone: data.customerPhone || '0000000000',
                coverCount,
            });
            return tx.tableSession.findUniqueOrThrow({
                where: { id: opened.id },
                include: billing_1.billingSessionInclude,
            });
        });
        sessionEvent(session.id, 'opened');
        res.status(201).json({ session: (0, foodOrders_1.serializeTableSession)(session) });
    }
    catch (err) {
        next(err);
    }
});
/** Cancel / free an open dine-in tab from the floor map. */
router.post('/sessions/:id/cancel', async (req, res, next) => {
    try {
        const data = cancelSessionSchema.parse(req.body || {});
        const existing = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!existing)
            return res.status(404).json({ error: 'Session not found' });
        if (existing.status !== client_1.TableSessionStatus.OPEN &&
            existing.status !== client_1.TableSessionStatus.BILL_REQUESTED) {
            return res.status(409).json({ error: 'Only open tabs can be freed from the floor' });
        }
        const now = new Date();
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            const cancelling = await tx.foodOrder.findMany({
                where: {
                    sessionId: existing.id,
                    status: { in: [client_1.FoodOrderStatus.SENT, client_1.FoodOrderStatus.PREPARING, client_1.FoodOrderStatus.READY] },
                },
                select: { id: true },
            });
            await tx.foodOrder.updateMany({
                where: { id: { in: cancelling.map((o) => o.id) } },
                data: {
                    status: client_1.FoodOrderStatus.CANCELLED,
                    cancelledAt: now,
                },
            });
            await (0, stock_1.reverseStockForOrders)(tx, cancelling.map((o) => o.id), req.admin?.name);
            return tx.tableSession.update({
                where: { id: existing.id },
                data: {
                    status: client_1.TableSessionStatus.CANCELLED,
                    closedAt: now,
                    voidReason: data.reason,
                },
                include: billing_1.billingSessionInclude,
            });
        });
        sessionEvent(session.id, 'cancelled');
        (0, events_1.publishCafeEvent)('order.updated', { sessionId: session.id });
        res.json({ session: (0, foodOrders_1.serializeTableSession)(session) });
    }
    catch (err) {
        next(err);
    }
});
/** Merge source open tab into target so guests pay one bill. */
router.post('/sessions/merge', async (req, res, next) => {
    try {
        const body = mergeSessionsSchema.parse(req.body);
        if (body.sourceSessionId === body.targetSessionId) {
            return res.status(400).json({ error: 'Pick two different open tabs' });
        }
        const [source, target] = await Promise.all([
            prisma_1.prisma.tableSession.findUnique({
                where: { id: body.sourceSessionId },
                include: { orders: { include: { items: true } } },
            }),
            prisma_1.prisma.tableSession.findUnique({
                where: { id: body.targetSessionId },
                include: billing_1.billingSessionInclude,
            }),
        ]);
        if (!source || !target) {
            return res.status(404).json({ error: 'Session not found' });
        }
        if (!foodOrders_1.ACTIVE_SESSION_STATUSES.includes(source.status) ||
            !foodOrders_1.ACTIVE_SESSION_STATUSES.includes(target.status)) {
            return res.status(400).json({ error: 'Both sessions must be open' });
        }
        if (source.saleKind !== client_1.SaleKind.DINE_IN || target.saleKind !== client_1.SaleKind.DINE_IN) {
            return res.status(400).json({ error: 'Only dine-in tabs can be merged' });
        }
        const merged = await prisma_1.prisma.$transaction(async (tx) => {
            await tx.foodOrder.updateMany({
                where: { sessionId: source.id },
                data: {
                    sessionId: target.id,
                    tableNumber: target.tableNumber,
                },
            });
            await tx.tableSession.update({
                where: { id: source.id },
                data: {
                    status: client_1.TableSessionStatus.CANCELLED,
                    closedAt: new Date(),
                    voidReason: `Merged into ${target.code}`,
                },
            });
            return tx.tableSession.update({
                where: { id: target.id },
                data: {
                    status: client_1.TableSessionStatus.OPEN,
                    billRequestedAt: null,
                    coverCount: Math.max(target.coverCount || 0, source.coverCount || 0),
                },
                include: billing_1.billingSessionInclude,
            });
        });
        sessionEvent(merged.id, 'merged');
        sessionEvent(source.id, 'merged');
        res.json({ session: (0, foodOrders_1.serializeTableSession)(merged) });
    }
    catch (err) {
        next(err);
    }
});
router.post('/sessions/:id/items', async (req, res, next) => {
    try {
        const data = addItemsSchema.parse(req.body);
        const existing = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!existing)
            return res.status(404).json({ error: 'Session not found' });
        if (existing.status !== client_1.TableSessionStatus.OPEN &&
            existing.status !== client_1.TableSessionStatus.BILL_REQUESTED) {
            return res.status(409).json({ error: 'Can only add items to an open tab' });
        }
        if (existing.saleKind !== client_1.SaleKind.DINE_IN || existing.tableNumber == null) {
            return res.status(409).json({ error: 'Not a dine-in tab' });
        }
        const lines = await resolveCartItems(data.items);
        const orderTotal = (0, billing_1.grossRupees)((0, billing_1.toLineInputs)(lines));
        const customerName = data.customerName?.trim() || existing.customerName || 'Guest';
        const customerPhone = data.customerPhone || existing.customerPhone || '0000000000';
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            if (existing.status === client_1.TableSessionStatus.BILL_REQUESTED) {
                await tx.tableSession.update({
                    where: { id: existing.id },
                    data: {
                        status: client_1.TableSessionStatus.OPEN,
                        billRequestedAt: null,
                        customerName,
                        customerPhone,
                    },
                });
            }
            else {
                await tx.tableSession.update({
                    where: { id: existing.id },
                    data: { customerName, customerPhone },
                });
            }
            const maxRound = existing.orders.reduce((max, o) => Math.max(max, o.round || 0), 0);
            const number = await (0, foodOrders_1.nextFoodOrderNumber)(tx);
            const order = await tx.foodOrder.create({
                data: {
                    number,
                    mode: client_1.FoodOrderMode.DINE,
                    status: client_1.FoodOrderStatus.SENT,
                    customerName,
                    customerPhone,
                    tableNumber: existing.tableNumber,
                    total: orderTotal,
                    sessionId: existing.id,
                    round: maxRound + 1,
                    items: {
                        create: lines.map((line) => ({
                            name: line.name,
                            description: line.description,
                            quantity: line.quantity,
                            unitPrice: line.unitPrice,
                            lineTotal: line.lineTotal,
                            kind: line.kind,
                            catalogKey: line.catalogKey,
                            meta: line.meta ? line.meta : undefined,
                            gstRate: line.gstRate,
                            priceIncludesGst: line.priceIncludesGst,
                        })),
                    },
                },
            });
            const lowStock = await (0, stock_1.deductStockForOrder)(tx, order.id, (0, orderLines_1.stockUsesFor)(lines), req.admin?.name);
            const updated = await tx.tableSession.findUniqueOrThrow({
                where: { id: existing.id },
                include: billing_1.billingSessionInclude,
            });
            return { updated, lowStock, orderId: order.id };
        });
        sessionEvent(session.updated.id, 'round');
        const sentOrder = session.updated.orders.find((o) => o.id === session.orderId);
        (0, events_1.publishCafeEvent)('order.created', {
            orderId: session.orderId,
            order: sentOrder ? (0, foodOrders_1.serializeFoodOrder)(sentOrder) : undefined,
            source: 'pos',
        });
        lowStockEvents(session.lowStock);
        res.status(201).json({ session: (0, foodOrders_1.serializeTableSession)(session.updated) });
    }
    catch (err) {
        next(err);
    }
});
router.post('/takeaway', async (req, res, next) => {
    try {
        const data = takeawaySchema.parse(req.body);
        const method = (0, billing_1.parsePaymentMethod)(data.paymentMethod);
        if (!method)
            return res.status(400).json({ error: 'Invalid payment method' });
        const lines = await resolveCartItems(data.items);
        const totals = (0, billing_1.toRupeeTotals)((0, billing_1.calcOrderTotalsWithPercent)((0, billing_1.toLineInputs)(lines), data.discountPercent), data.tipAmount);
        const now = new Date();
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            let code = (0, foodOrders_1.takeawaySessionCode)();
            for (let attempt = 0; attempt < 8; attempt++) {
                try {
                    const billNo = await (0, billing_1.nextBillNo)(tx);
                    const number = await (0, foodOrders_1.nextFoodOrderNumber)(tx);
                    const created = await tx.tableSession.create({
                        data: {
                            code,
                            tableNumber: null,
                            saleKind: client_1.SaleKind.TAKEAWAY,
                            status: client_1.TableSessionStatus.PAID,
                            customerName: data.customerName?.trim() || null,
                            customerPhone: data.customerPhone || null,
                            billNo,
                            discountPercent: data.discountPercent,
                            discountAmount: totals.discountAmount,
                            tipAmount: totals.tipAmount,
                            taxable: totals.taxable,
                            cgst: totals.cgst,
                            sgst: totals.sgst,
                            grossTotal: totals.grossTotal,
                            payableTotal: totals.payableTotal,
                            paidAt: now,
                            closedAt: now,
                            orders: {
                                create: {
                                    number,
                                    mode: client_1.FoodOrderMode.PICKUP,
                                    status: client_1.FoodOrderStatus.SERVED,
                                    customerName: data.customerName?.trim() || 'Takeaway',
                                    customerPhone: data.customerPhone || '0000000000',
                                    tableNumber: null,
                                    total: totals.grossTotal,
                                    round: 1,
                                    servedAt: now,
                                    items: {
                                        create: lines.map((line) => ({
                                            name: line.name,
                                            description: line.description,
                                            quantity: line.quantity,
                                            unitPrice: line.unitPrice,
                                            lineTotal: line.lineTotal,
                                            kind: line.kind,
                                            catalogKey: line.catalogKey,
                                            meta: line.meta ? line.meta : undefined,
                                            gstRate: line.gstRate,
                                            priceIncludesGst: line.priceIncludesGst,
                                        })),
                                    },
                                },
                            },
                            payment: {
                                create: {
                                    method,
                                    reference: data.paymentReference?.trim() || null,
                                    amount: totals.payableTotal,
                                    paidAt: now,
                                },
                            },
                        },
                        include: billing_1.billingSessionInclude,
                    });
                    const lowStock = await (0, stock_1.deductStockForOrder)(tx, created.orders[0].id, (0, orderLines_1.stockUsesFor)(lines), req.admin?.name);
                    return { created, lowStock };
                }
                catch (err) {
                    if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
                        code = (0, foodOrders_1.takeawaySessionCode)();
                        continue;
                    }
                    throw err;
                }
            }
            throw new Error('Could not create takeaway sale');
        });
        sessionEvent(session.created.id, 'takeaway');
        lowStockEvents(session.lowStock);
        res.status(201).json({
            session: (0, foodOrders_1.serializeTableSession)(session.created),
            bill: (0, billing_1.billPayloadFromSession)(session.created),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/sessions/:id/settle', async (req, res, next) => {
    try {
        const data = settleSchema.parse(req.body);
        const method = (0, billing_1.parsePaymentMethod)(data.paymentMethod);
        if (!method)
            return res.status(400).json({ error: 'Invalid payment method' });
        const existing = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!existing)
            return res.status(404).json({ error: 'Session not found' });
        if (existing.status !== client_1.TableSessionStatus.OPEN &&
            existing.status !== client_1.TableSessionStatus.BILL_REQUESTED) {
            return res.status(409).json({ error: `Cannot settle a ${existing.status.toLowerCase()} tab` });
        }
        const billLines = (0, billing_1.linesFromSessionOrders)(existing.orders);
        if (!billLines.length) {
            return res.status(400).json({ error: 'Tab has no billable items' });
        }
        const totals = (0, billing_1.toRupeeTotals)((0, billing_1.calcOrderTotalsWithPercent)((0, billing_1.toLineInputs)(billLines), data.discountPercent), data.tipAmount);
        const now = new Date();
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            const billNo = existing.billNo || (await (0, billing_1.nextBillNo)(tx));
            const updated = await tx.tableSession.update({
                where: { id: existing.id },
                data: {
                    status: client_1.TableSessionStatus.PAID,
                    billNo,
                    discountPercent: data.discountPercent,
                    discountAmount: totals.discountAmount,
                    tipAmount: totals.tipAmount,
                    taxable: totals.taxable,
                    cgst: totals.cgst,
                    sgst: totals.sgst,
                    grossTotal: totals.grossTotal,
                    payableTotal: totals.payableTotal,
                    paidAt: now,
                    closedAt: now,
                    ...(data.customerName !== undefined
                        ? { customerName: data.customerName?.trim() || null }
                        : {}),
                    ...(data.customerPhone !== undefined ? { customerPhone: data.customerPhone || null } : {}),
                    payment: {
                        upsert: {
                            create: {
                                method,
                                reference: data.paymentReference?.trim() || null,
                                amount: totals.payableTotal,
                                paidAt: now,
                            },
                            update: {
                                method,
                                reference: data.paymentReference?.trim() || null,
                                amount: totals.payableTotal,
                                paidAt: now,
                            },
                        },
                    },
                },
                include: billing_1.billingSessionInclude,
            });
            return updated;
        });
        sessionEvent(session.id, 'paid');
        res.json({
            session: (0, foodOrders_1.serializeTableSession)(session),
            bill: (0, billing_1.billPayloadFromSession)(session),
        });
    }
    catch (err) {
        next(err);
    }
});
router.post('/sessions/:id/void', async (req, res, next) => {
    try {
        const data = voidSchema.parse(req.body);
        const existing = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!existing)
            return res.status(404).json({ error: 'Session not found' });
        if (existing.status !== client_1.TableSessionStatus.PAID && existing.status !== client_1.TableSessionStatus.CLOSED) {
            return res.status(409).json({ error: 'Only paid bills can be voided' });
        }
        const session = await prisma_1.prisma.tableSession.update({
            where: { id: existing.id },
            data: {
                status: client_1.TableSessionStatus.VOIDED,
                voidedAt: new Date(),
                voidReason: data.reason,
            },
            include: billing_1.billingSessionInclude,
        });
        sessionEvent(session.id, 'voided');
        res.json({
            session: (0, foodOrders_1.serializeTableSession)(session),
            bill: (0, billing_1.billPayloadFromSession)(session),
        });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/sessions/:id/payment', async (req, res, next) => {
    try {
        const data = changePaymentSchema.parse(req.body);
        const method = (0, billing_1.parsePaymentMethod)(data.paymentMethod);
        if (!method)
            return res.status(400).json({ error: 'Invalid payment method' });
        const existing = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!existing)
            return res.status(404).json({ error: 'Session not found' });
        if (existing.status !== client_1.TableSessionStatus.PAID && existing.status !== client_1.TableSessionStatus.CLOSED) {
            return res.status(409).json({ error: 'Only paid bills can change tender' });
        }
        if (!existing.payment) {
            return res.status(409).json({ error: 'No payment on this bill' });
        }
        await prisma_1.prisma.payment.update({
            where: { sessionId: existing.id },
            data: {
                method,
                reference: data.paymentReference !== undefined ? data.paymentReference?.trim() || null : existing.payment.reference,
            },
        });
        const session = await prisma_1.prisma.tableSession.findUniqueOrThrow({
            where: { id: existing.id },
            include: billing_1.billingSessionInclude,
        });
        sessionEvent(session.id, 'tender');
        res.json({
            session: (0, foodOrders_1.serializeTableSession)(session),
            bill: (0, billing_1.billPayloadFromSession)(session),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/today', async (req, res, next) => {
    try {
        const ymdRe = /^\d{4}-\d{2}-\d{2}$/;
        const today = (0, foodOrders_1.cafeToday)();
        const legacyDate = String(req.query.date || '').slice(0, 10);
        let from = String(req.query.from || legacyDate || today).slice(0, 10);
        let to = String(req.query.to || legacyDate || today).slice(0, 10);
        if (!ymdRe.test(from))
            from = today;
        if (!ymdRe.test(to))
            to = today;
        if (from > to) {
            const swap = from;
            from = to;
            to = swap;
        }
        const start = (0, foodOrders_1.startOfCafeDayUtc)(from);
        // Inclusive end date → exclusive upper bound (next cafe day)
        const rangeEnd = new Date((0, foodOrders_1.startOfCafeDayUtc)(to).getTime() + 24 * 60 * 60 * 1000);
        const sessions = await prisma_1.prisma.tableSession.findMany({
            where: {
                OR: [
                    { paidAt: { gte: start, lt: rangeEnd } },
                    { voidedAt: { gte: start, lt: rangeEnd } },
                ],
                status: { in: [client_1.TableSessionStatus.PAID, client_1.TableSessionStatus.CLOSED, client_1.TableSessionStatus.VOIDED] },
            },
            include: billing_1.billingSessionInclude,
            orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
            take: 2000,
        });
        let revenue = 0;
        let cash = 0;
        let upi = 0;
        let card = 0;
        let discounts = 0;
        let voids = 0;
        let billCount = 0;
        const itemTally = new Map();
        for (const s of sessions) {
            if (s.status === client_1.TableSessionStatus.VOIDED) {
                voids += 1;
                continue;
            }
            billCount += 1;
            revenue += s.payableTotal || 0;
            discounts += s.discountAmount || 0;
            for (const order of s.orders) {
                if (order.status === client_1.FoodOrderStatus.CANCELLED)
                    continue;
                for (const item of order.items) {
                    const key = item.name.trim().toLowerCase();
                    const row = itemTally.get(key) || { name: item.name, qty: 0, revenue: 0 };
                    row.qty += item.quantity;
                    row.revenue += item.lineTotal;
                    itemTally.set(key, row);
                }
            }
            const m = s.payment?.method;
            if (m === client_1.PaymentMethod.CASH)
                cash += s.payableTotal || 0;
            else if (m === client_1.PaymentMethod.UPI)
                upi += s.payableTotal || 0;
            else if (m === client_1.PaymentMethod.CARD)
                card += s.payableTotal || 0;
        }
        res.json({
            date: from === to ? from : undefined,
            from,
            to,
            shop: (0, billing_1.shopConfig)(),
            summary: {
                revenue,
                bills: billCount,
                cash,
                upi,
                card,
                discounts,
                voids,
            },
            topItems: [...itemTally.values()]
                .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
                .slice(0, 5),
            bills: sessions.map((s) => (0, billing_1.billPayloadFromSession)(s)),
        });
    }
    catch (err) {
        next(err);
    }
});
router.get('/sessions/:id/bill', async (req, res, next) => {
    try {
        const session = await prisma_1.prisma.tableSession.findUnique({
            where: { id: req.params.id },
            include: billing_1.billingSessionInclude,
        });
        if (!session)
            return res.status(404).json({ error: 'Session not found' });
        if (session.status !== client_1.TableSessionStatus.PAID &&
            session.status !== client_1.TableSessionStatus.CLOSED &&
            session.status !== client_1.TableSessionStatus.VOIDED) {
            // Preview unpaid tab totals
            const lines = (0, billing_1.linesFromSessionOrders)(session.orders);
            const totals = (0, billing_1.toRupeeTotals)((0, billing_1.calcOrderTotalsWithPercent)((0, billing_1.toLineInputs)(lines), session.discountPercent || 0));
            return res.json({
                bill: {
                    ...(0, billing_1.billPayloadFromSession)({
                        ...session,
                        taxable: totals.taxable,
                        cgst: totals.cgst,
                        sgst: totals.sgst,
                        discountAmount: totals.discountAmount,
                        grossTotal: totals.grossTotal,
                        payableTotal: totals.payableTotal,
                    }),
                    preview: true,
                },
            });
        }
        res.json({ bill: (0, billing_1.billPayloadFromSession)(session) });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
