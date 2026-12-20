"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const auth_1 = require("../middleware/auth");
const events_1 = require("../lib/events");
const pricing_1 = require("../lib/pricing");
const stock_1 = require("../lib/stock");
const audit_1 = require("../lib/audit");
const router = (0, express_1.Router)();
const hhmm = zod_1.z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const happyHourSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(80),
    daysOfWeek: zod_1.z.array(zod_1.z.number().int().min(0).max(6)).max(7).default([]),
    startTime: hhmm,
    endTime: hhmm,
    discountPercent: zod_1.z.coerce.number().min(1).max(90),
    categorySlugs: zod_1.z.array(zod_1.z.string().trim().min(1).max(80)).max(30).default([]),
    active: zod_1.z.boolean().optional().default(true),
});
const HAPPY_HOUR_AUDIT_FIELDS = ['name', 'daysOfWeek', 'startTime', 'endTime', 'discountPercent', 'categorySlugs', 'active'];
router.get('/happy-hours', (0, auth_1.requireMenuAccess)('happyhour'), async (_req, res, next) => {
    try {
        const [rules, categories] = await Promise.all([
            prisma_1.prisma.happyHourRule.findMany({ orderBy: [{ active: 'desc' }, { startTime: 'asc' }] }),
            prisma_1.prisma.menuCategory.findMany({
                orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
                select: { id: true, name: true, slug: true },
            }),
        ]);
        res.json({ rules: rules.map((r) => (0, pricing_1.serializeHappyHourRule)(r)), categories });
    }
    catch (err) {
        next(err);
    }
});
router.post('/happy-hours', (0, auth_1.requireMenuAccess)('happyhour'), async (req, res, next) => {
    try {
        const data = happyHourSchema.parse(req.body);
        if (data.startTime === data.endTime) {
            return res.status(400).json({ error: 'Start and end time cannot be the same' });
        }
        const rule = await prisma_1.prisma.happyHourRule.create({
            data: {
                name: data.name,
                daysOfWeek: data.daysOfWeek,
                startTime: data.startTime,
                endTime: data.endTime,
                discountPercent: data.discountPercent,
                categorySlugs: data.categorySlugs,
                active: data.active,
            },
        });
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: 'created',
            entity: 'happy_hour',
            entityId: rule.id,
            meta: { name: rule.name, discountPercent: rule.discountPercent },
        });
        (0, events_1.publishCafeEvent)('menu.updated', { happyHour: rule.id });
        res.status(201).json({ rule: (0, pricing_1.serializeHappyHourRule)(rule) });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/happy-hours/:id', (0, auth_1.requireMenuAccess)('happyhour'), async (req, res, next) => {
    try {
        const data = happyHourSchema.partial().parse(req.body);
        const existing = await prisma_1.prisma.happyHourRule.findUnique({ where: { id: req.params.id } });
        if (!existing)
            return res.status(404).json({ error: 'Rule not found' });
        const start = data.startTime ?? existing.startTime;
        const end = data.endTime ?? existing.endTime;
        if (start === end) {
            return res.status(400).json({ error: 'Start and end time cannot be the same' });
        }
        const rule = await prisma_1.prisma.happyHourRule.update({
            where: { id: existing.id },
            data: {
                ...(data.name !== undefined ? { name: data.name } : {}),
                ...(data.daysOfWeek !== undefined ? { daysOfWeek: data.daysOfWeek } : {}),
                ...(data.startTime !== undefined ? { startTime: data.startTime } : {}),
                ...(data.endTime !== undefined ? { endTime: data.endTime } : {}),
                ...(data.discountPercent !== undefined ? { discountPercent: data.discountPercent } : {}),
                ...(data.categorySlugs !== undefined ? { categorySlugs: data.categorySlugs } : {}),
                ...(data.active !== undefined ? { active: data.active } : {}),
            },
        });
        const changes = (0, audit_1.diffFields)(existing, rule, HAPPY_HOUR_AUDIT_FIELDS);
        if (Object.keys(changes).length) {
            await (0, audit_1.writeAudit)({
                actor: req.admin,
                action: 'updated',
                entity: 'happy_hour',
                entityId: rule.id,
                meta: { name: rule.name, changes },
            });
            (0, events_1.publishCafeEvent)('menu.updated', { happyHour: rule.id });
        }
        res.json({ rule: (0, pricing_1.serializeHappyHourRule)(rule) });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/happy-hours/:id', (0, auth_1.requireMenuAccess)('happyhour'), async (req, res, next) => {
    try {
        const existing = await prisma_1.prisma.happyHourRule.findUnique({ where: { id: req.params.id } });
        if (!existing)
            return res.status(404).json({ error: 'Rule not found' });
        await prisma_1.prisma.happyHourRule.delete({ where: { id: existing.id } });
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: 'deleted',
            entity: 'happy_hour',
            entityId: existing.id,
            meta: { name: existing.name },
        });
        (0, events_1.publishCafeEvent)('menu.updated', { happyHour: existing.id });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */
const stockItemSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(80),
    unit: zod_1.z.string().trim().min(1).max(16).default('pcs'),
    onHand: zod_1.z.coerce.number().min(-100000).max(1000000).default(0),
    reorderLevel: zod_1.z.coerce.number().min(0).max(1000000).default(0),
    active: zod_1.z.boolean().optional().default(true),
});
const adjustSchema = zod_1.z.object({
    reason: zod_1.z.enum(['restock', 'wastage', 'count', 'adjust']),
    /** restock/wastage/adjust: amount to add (wastage is subtracted). count: the counted on-hand figure. */
    amount: zod_1.z.coerce.number().min(-1000000).max(1000000),
    note: zod_1.z.string().trim().max(200).optional().nullable(),
});
const stockInclude = {
    menuItems: { select: { id: true, name: true, stockPerUnit: true }, orderBy: { name: 'asc' } },
};
router.get('/inventory', (0, auth_1.requireMenuAccess)('inventory'), async (_req, res, next) => {
    try {
        const items = await prisma_1.prisma.stockItem.findMany({
            orderBy: [{ active: 'desc' }, { name: 'asc' }],
            include: stockInclude,
        });
        const serialized = items.map(stock_1.serializeStockItem);
        res.json({
            items: serialized,
            lowCount: serialized.filter((i) => i.low).length,
        });
    }
    catch (err) {
        next(err);
    }
});
/** Lightweight list for the menu item form (no access gate beyond the menu tab itself). */
router.get('/inventory/options', async (_req, res, next) => {
    try {
        const items = await prisma_1.prisma.stockItem.findMany({
            where: { active: true },
            orderBy: { name: 'asc' },
            select: { id: true, name: true, unit: true, onHand: true },
        });
        res.json({ items });
    }
    catch (err) {
        next(err);
    }
});
router.post('/inventory', (0, auth_1.requireMenuAccess)('inventory'), async (req, res, next) => {
    try {
        const data = stockItemSchema.parse(req.body);
        const clash = await prisma_1.prisma.stockItem.findUnique({ where: { name: data.name } });
        if (clash)
            return res.status(409).json({ error: `"${data.name}" already exists` });
        const item = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.stockItem.create({ data, include: stockInclude });
            if (data.onHand) {
                await tx.stockMovement.create({
                    data: {
                        stockItemId: created.id,
                        delta: data.onHand,
                        reason: 'opening',
                        createdBy: req.admin?.name || null,
                    },
                });
            }
            return created;
        });
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: 'created',
            entity: 'stock_item',
            entityId: item.id,
            meta: { name: item.name, onHand: item.onHand, unit: item.unit },
        });
        res.status(201).json({ item: (0, stock_1.serializeStockItem)(item) });
    }
    catch (err) {
        next(err);
    }
});
router.patch('/inventory/:id', (0, auth_1.requireMenuAccess)('inventory'), async (req, res, next) => {
    try {
        const data = stockItemSchema.omit({ onHand: true }).partial().parse(req.body);
        const existing = await prisma_1.prisma.stockItem.findUnique({ where: { id: req.params.id } });
        if (!existing)
            return res.status(404).json({ error: 'Stock item not found' });
        if (data.name && data.name !== existing.name) {
            const clash = await prisma_1.prisma.stockItem.findUnique({ where: { name: data.name } });
            if (clash)
                return res.status(409).json({ error: `"${data.name}" already exists` });
        }
        const item = await prisma_1.prisma.stockItem.update({
            where: { id: existing.id },
            data,
            include: stockInclude,
        });
        const changes = (0, audit_1.diffFields)(existing, item, ['name', 'unit', 'reorderLevel', 'active']);
        if (Object.keys(changes).length) {
            await (0, audit_1.writeAudit)({
                actor: req.admin,
                action: 'updated',
                entity: 'stock_item',
                entityId: item.id,
                meta: { name: item.name, changes },
            });
            (0, events_1.publishCafeEvent)('menu.updated', { stockItemId: item.id });
        }
        res.json({ item: (0, stock_1.serializeStockItem)(item) });
    }
    catch (err) {
        next(err);
    }
});
router.delete('/inventory/:id', (0, auth_1.requireMenuAccess)('inventory'), async (req, res, next) => {
    try {
        const existing = await prisma_1.prisma.stockItem.findUnique({ where: { id: req.params.id } });
        if (!existing)
            return res.status(404).json({ error: 'Stock item not found' });
        await prisma_1.prisma.stockItem.delete({ where: { id: existing.id } });
        await (0, audit_1.writeAudit)({
            actor: req.admin,
            action: 'deleted',
            entity: 'stock_item',
            entityId: existing.id,
            meta: { name: existing.name },
        });
        (0, events_1.publishCafeEvent)('menu.updated', { stockItemId: existing.id });
        res.json({ ok: true });
    }
    catch (err) {
        next(err);
    }
});
router.post('/inventory/:id/adjust', (0, auth_1.requireMenuAccess)('inventory'), async (req, res, next) => {
    try {
        const data = adjustSchema.parse(req.body);
        const existing = await prisma_1.prisma.stockItem.findUnique({ where: { id: req.params.id } });
        if (!existing)
            return res.status(404).json({ error: 'Stock item not found' });
        let delta;
        if (data.reason === 'count') {
            if (data.amount < 0)
                return res.status(400).json({ error: 'Counted stock cannot be negative' });
            delta = data.amount - existing.onHand;
        }
        else if (data.reason === 'wastage') {
            delta = -Math.abs(data.amount);
        }
        else if (data.reason === 'restock') {
            delta = Math.abs(data.amount);
        }
        else {
            delta = data.amount;
        }
        if (delta === 0) {
            const item = await prisma_1.prisma.stockItem.findUniqueOrThrow({ where: { id: existing.id }, include: stockInclude });
            return res.json({ item: (0, stock_1.serializeStockItem)(item) });
        }
        const item = await prisma_1.prisma.$transaction(async (tx) => {
            await tx.stockMovement.create({
                data: {
                    stockItemId: existing.id,
                    delta,
                    reason: data.reason,
                    note: data.note || null,
                    createdBy: req.admin?.name || null,
                },
            });
            return tx.stockItem.update({
                where: { id: existing.id },
                data: { onHand: { increment: delta } },
                include: stockInclude,
            });
        });
        const wasOut = existing.onHand <= 0;
        if (delta > 0 && wasOut)
            (0, events_1.publishCafeEvent)('menu.updated', { stockItemId: item.id });
        if (delta < 0 && item.onHand <= 0)
            (0, events_1.publishCafeEvent)('menu.updated', { stockItemId: item.id });
        if (!(0, stock_1.isLowStock)(existing) && (0, stock_1.isLowStock)(item) && item.active) {
            (0, events_1.publishCafeEvent)('stock.low', { item: (0, stock_1.serializeStockItem)(item) });
        }
        res.json({ item: (0, stock_1.serializeStockItem)(item) });
    }
    catch (err) {
        next(err);
    }
});
router.get('/inventory/:id/movements', (0, auth_1.requireMenuAccess)('inventory'), async (req, res, next) => {
    try {
        const movements = await prisma_1.prisma.stockMovement.findMany({
            where: { stockItemId: req.params.id },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json({
            movements: movements.map((m) => ({
                id: m.id,
                delta: m.delta,
                reason: m.reason,
                note: m.note,
                refType: m.refType,
                refId: m.refId,
                createdBy: m.createdBy,
                createdAt: m.createdAt.toISOString(),
            })),
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
