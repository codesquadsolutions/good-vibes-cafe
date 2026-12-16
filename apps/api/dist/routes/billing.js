"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const foodOrders_1 = require("../lib/foodOrders");
const billing_1 = require("../lib/billing");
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
});
const takeawaySchema = zod_1.z.object({
    customerName: zod_1.z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
    discountPercent: zod_1.z.coerce.number().min(0).max(100).optional().default(0),
    paymentMethod: zod_1.z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
    paymentReference: zod_1.z.string().trim().max(80).optional().nullable(),
    items: zod_1.z.array(cartLineSchema).min(1).max(40),
});
const settleSchema = zod_1.z.object({
    discountPercent: zod_1.z.coerce.number().min(0).max(100).optional().default(0),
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
})
    .refine((d) => Boolean(d.tableId || d.tableNumber), {
    message: 'Choose a table',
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
async function resolveCartItems(items) {
    const ids = items.map((i) => i.menuItemId).filter((id) => Boolean(id));
    const menuById = new Map();
    if (ids.length) {
        const rows = await prisma_1.prisma.menuItem.findMany({
            where: { id: { in: ids } },
            select: { id: true, gstRate: true, priceIncludesGst: true, price: true, name: true, catalogKey: true },
        });
        for (const row of rows)
            menuById.set(row.id, row);
    }
    return items.map((item) => {
        const menu = item.menuItemId ? menuById.get(item.menuItemId) : null;
        const unitPrice = item.unitPrice ?? menu?.price ?? 0;
        return {
            name: item.name || menu?.name || 'Item',
            description: item.description ?? null,
            quantity: item.quantity,
            unitPrice,
            lineTotal: item.quantity * unitPrice,
            kind: item.kind || 'item',
            catalogKey: item.catalogKey ?? menu?.catalogKey ?? null,
            gstRate: item.gstRate ?? menu?.gstRate ?? 5,
            priceIncludesGst: item.priceIncludesGst ?? menu?.priceIncludesGst ?? true,
        };
    });
}
router.get('/shop', (_req, res) => {
    res.json({ shop: (0, billing_1.shopConfig)() });
});
router.get('/menu', async (_req, res, next) => {
    try {
        const categories = await prisma_1.prisma.menuCategory.findMany({
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            include: {
                items: {
                    where: { active: true, available: true, price: { not: null } },
                    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                },
            },
        });
        res.json({
            categories: categories.map((cat) => ({
                id: cat.id,
                name: cat.name,
                slug: cat.slug,
                note: cat.note,
                items: cat.items.map((item) => ({
                    id: item.id,
                    name: item.name,
                    price: item.price,
                    note: item.note,
                    catalogKey: item.catalogKey,
                    gstRate: item.gstRate,
                    priceIncludesGst: item.priceIncludesGst,
                    hsn: item.hsn,
                })),
            })),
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
router.post('/open-tab', async (req, res, next) => {
    try {
        const data = openTabSchema.parse(req.body);
        const table = data.tableId
            ? await prisma_1.prisma.cafeTable.findFirst({
                where: { id: data.tableId, active: true },
            })
            : await prisma_1.prisma.cafeTable.findFirst({
                where: { active: true, orderNumber: data.tableNumber },
            });
        if (!table) {
            return res.status(404).json({ error: 'Table not found or inactive' });
        }
        const session = await prisma_1.prisma.$transaction(async (tx) => {
            let tableNumber = table.orderNumber;
            if (tableNumber == null) {
                tableNumber = await nextFreeOrderNumber(tx);
                await tx.cafeTable.update({
                    where: { id: table.id },
                    data: { orderNumber: tableNumber },
                });
            }
            const opened = await (0, foodOrders_1.ensureDineSession)(tx, {
                tableNumber,
                customerName: data.customerName?.trim() || 'Guest',
                customerPhone: data.customerPhone || '0000000000',
            });
            return tx.tableSession.findUniqueOrThrow({
                where: { id: opened.id },
                include: billing_1.billingSessionInclude,
            });
        });
        res.status(201).json({ session: (0, foodOrders_1.serializeTableSession)(session) });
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
        const orderTotal = lines.reduce((s, l) => s + l.lineTotal, 0);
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
            await tx.foodOrder.create({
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
                            gstRate: line.gstRate,
                            priceIncludesGst: line.priceIncludesGst,
                        })),
                    },
                },
            });
            return tx.tableSession.findUniqueOrThrow({
                where: { id: existing.id },
                include: billing_1.billingSessionInclude,
            });
        });
        res.status(201).json({ session: (0, foodOrders_1.serializeTableSession)(session) });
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
        const totals = (0, billing_1.toRupeeTotals)((0, billing_1.calcOrderTotalsWithPercent)((0, billing_1.toLineInputs)(lines), data.discountPercent));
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
                                    total: lines.reduce((s, l) => s + l.lineTotal, 0),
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
                    return created;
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
        res.status(201).json({
            session: (0, foodOrders_1.serializeTableSession)(session),
            bill: (0, billing_1.billPayloadFromSession)(session),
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
        const totals = (0, billing_1.toRupeeTotals)((0, billing_1.calcOrderTotalsWithPercent)((0, billing_1.toLineInputs)(billLines), data.discountPercent));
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
        const date = String(req.query.date || (0, foodOrders_1.cafeToday)()).slice(0, 10);
        const start = (0, foodOrders_1.startOfCafeDayUtc)(date);
        const dayEnd = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        const sessions = await prisma_1.prisma.tableSession.findMany({
            where: {
                OR: [
                    { paidAt: { gte: start, lt: dayEnd } },
                    { voidedAt: { gte: start, lt: dayEnd } },
                ],
                status: { in: [client_1.TableSessionStatus.PAID, client_1.TableSessionStatus.CLOSED, client_1.TableSessionStatus.VOIDED] },
            },
            include: billing_1.billingSessionInclude,
            orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
            take: 500,
        });
        let revenue = 0;
        let cash = 0;
        let upi = 0;
        let card = 0;
        let discounts = 0;
        let voids = 0;
        let billCount = 0;
        for (const s of sessions) {
            if (s.status === client_1.TableSessionStatus.VOIDED) {
                voids += 1;
                continue;
            }
            billCount += 1;
            revenue += s.payableTotal || 0;
            discounts += s.discountAmount || 0;
            const m = s.payment?.method;
            if (m === client_1.PaymentMethod.CASH)
                cash += s.payableTotal || 0;
            else if (m === client_1.PaymentMethod.UPI)
                upi += s.payableTotal || 0;
            else if (m === client_1.PaymentMethod.CARD)
                card += s.payableTotal || 0;
        }
        res.json({
            date,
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
