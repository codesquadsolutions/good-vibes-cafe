import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AuthedRequest, requireMenuAccess } from '../middleware/auth';
import { publishCafeEvent } from '../lib/events';
import { serializeHappyHourRule } from '../lib/pricing';
import { isLowStock, serializeStockItem } from '../lib/stock';
import { diffFields, writeAudit } from '../lib/audit';

const router = Router();

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');

const happyHourSchema = z.object({
  name: z.string().trim().min(1).max(80),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  startTime: hhmm,
  endTime: hhmm,
  discountPercent: z.coerce.number().min(1).max(90),
  categorySlugs: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  active: z.boolean().optional().default(true),
});

const HAPPY_HOUR_AUDIT_FIELDS = ['name', 'daysOfWeek', 'startTime', 'endTime', 'discountPercent', 'categorySlugs', 'active'];

router.get('/happy-hours', requireMenuAccess('happyhour'), async (_req, res, next) => {
  try {
    const [rules, categories] = await Promise.all([
      prisma.happyHourRule.findMany({ orderBy: [{ active: 'desc' }, { startTime: 'asc' }] }),
      prisma.menuCategory.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, slug: true },
      }),
    ]);
    res.json({ rules: rules.map((r) => serializeHappyHourRule(r)), categories });
  } catch (err) {
    next(err);
  }
});

router.post('/happy-hours', requireMenuAccess('happyhour'), async (req: AuthedRequest, res, next) => {
  try {
    const data = happyHourSchema.parse(req.body);
    if (data.startTime === data.endTime) {
      return res.status(400).json({ error: 'Start and end time cannot be the same' });
    }
    const rule = await prisma.happyHourRule.create({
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
    await writeAudit({
      actor: req.admin,
      action: 'created',
      entity: 'happy_hour',
      entityId: rule.id,
      meta: { name: rule.name, discountPercent: rule.discountPercent },
    });
    publishCafeEvent('menu.updated', { happyHour: rule.id });
    res.status(201).json({ rule: serializeHappyHourRule(rule) });
  } catch (err) {
    next(err);
  }
});

router.patch('/happy-hours/:id', requireMenuAccess('happyhour'), async (req: AuthedRequest, res, next) => {
  try {
    const data = happyHourSchema.partial().parse(req.body);
    const existing = await prisma.happyHourRule.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Rule not found' });
    const start = data.startTime ?? existing.startTime;
    const end = data.endTime ?? existing.endTime;
    if (start === end) {
      return res.status(400).json({ error: 'Start and end time cannot be the same' });
    }
    const rule = await prisma.happyHourRule.update({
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
    const changes = diffFields(existing, rule, HAPPY_HOUR_AUDIT_FIELDS);
    if (Object.keys(changes).length) {
      await writeAudit({
        actor: req.admin,
        action: 'updated',
        entity: 'happy_hour',
        entityId: rule.id,
        meta: { name: rule.name, changes } as Prisma.InputJsonValue,
      });
      publishCafeEvent('menu.updated', { happyHour: rule.id });
    }
    res.json({ rule: serializeHappyHourRule(rule) });
  } catch (err) {
    next(err);
  }
});

router.delete('/happy-hours/:id', requireMenuAccess('happyhour'), async (req: AuthedRequest, res, next) => {
  try {
    const existing = await prisma.happyHourRule.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Rule not found' });
    await prisma.happyHourRule.delete({ where: { id: existing.id } });
    await writeAudit({
      actor: req.admin,
      action: 'deleted',
      entity: 'happy_hour',
      entityId: existing.id,
      meta: { name: existing.name },
    });
    publishCafeEvent('menu.updated', { happyHour: existing.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

const stockItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(16).default('pcs'),
  onHand: z.coerce.number().min(-100000).max(1000000).default(0),
  reorderLevel: z.coerce.number().min(0).max(1000000).default(0),
  active: z.boolean().optional().default(true),
});

const adjustSchema = z.object({
  reason: z.enum(['restock', 'wastage', 'count', 'adjust']),
  /** restock/wastage/adjust: amount to add (wastage is subtracted). count: the counted on-hand figure. */
  amount: z.coerce.number().min(-1000000).max(1000000),
  note: z.string().trim().max(200).optional().nullable(),
});

const stockInclude = {
  menuItems: { select: { id: true, name: true, stockPerUnit: true }, orderBy: { name: 'asc' as const } },
} satisfies Prisma.StockItemInclude;

router.get('/inventory', requireMenuAccess('inventory'), async (_req, res, next) => {
  try {
    const items = await prisma.stockItem.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
      include: stockInclude,
    });
    const serialized = items.map(serializeStockItem);
    res.json({
      items: serialized,
      lowCount: serialized.filter((i) => i.low).length,
    });
  } catch (err) {
    next(err);
  }
});

/** Lightweight list for the menu item form (no access gate beyond the menu tab itself). */
router.get('/inventory/options', async (_req, res, next) => {
  try {
    const items = await prisma.stockItem.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, unit: true, onHand: true },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/inventory', requireMenuAccess('inventory'), async (req: AuthedRequest, res, next) => {
  try {
    const data = stockItemSchema.parse(req.body);
    const clash = await prisma.stockItem.findUnique({ where: { name: data.name } });
    if (clash) return res.status(409).json({ error: `"${data.name}" already exists` });
    const item = await prisma.$transaction(async (tx) => {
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
    await writeAudit({
      actor: req.admin,
      action: 'created',
      entity: 'stock_item',
      entityId: item.id,
      meta: { name: item.name, onHand: item.onHand, unit: item.unit },
    });
    res.status(201).json({ item: serializeStockItem(item) });
  } catch (err) {
    next(err);
  }
});

router.patch('/inventory/:id', requireMenuAccess('inventory'), async (req: AuthedRequest, res, next) => {
  try {
    const data = stockItemSchema.omit({ onHand: true }).partial().parse(req.body);
    const existing = await prisma.stockItem.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Stock item not found' });
    if (data.name && data.name !== existing.name) {
      const clash = await prisma.stockItem.findUnique({ where: { name: data.name } });
      if (clash) return res.status(409).json({ error: `"${data.name}" already exists` });
    }
    const item = await prisma.stockItem.update({
      where: { id: existing.id },
      data,
      include: stockInclude,
    });
    const changes = diffFields(existing, item, ['name', 'unit', 'reorderLevel', 'active']);
    if (Object.keys(changes).length) {
      await writeAudit({
        actor: req.admin,
        action: 'updated',
        entity: 'stock_item',
        entityId: item.id,
        meta: { name: item.name, changes } as Prisma.InputJsonValue,
      });
      publishCafeEvent('menu.updated', { stockItemId: item.id });
    }
    res.json({ item: serializeStockItem(item) });
  } catch (err) {
    next(err);
  }
});

router.delete('/inventory/:id', requireMenuAccess('inventory'), async (req: AuthedRequest, res, next) => {
  try {
    const existing = await prisma.stockItem.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Stock item not found' });
    await prisma.stockItem.delete({ where: { id: existing.id } });
    await writeAudit({
      actor: req.admin,
      action: 'deleted',
      entity: 'stock_item',
      entityId: existing.id,
      meta: { name: existing.name },
    });
    publishCafeEvent('menu.updated', { stockItemId: existing.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/inventory/:id/adjust', requireMenuAccess('inventory'), async (req: AuthedRequest, res, next) => {
  try {
    const data = adjustSchema.parse(req.body);
    const existing = await prisma.stockItem.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Stock item not found' });

    let delta: number;
    if (data.reason === 'count') {
      if (data.amount < 0) return res.status(400).json({ error: 'Counted stock cannot be negative' });
      delta = data.amount - existing.onHand;
    } else if (data.reason === 'wastage') {
      delta = -Math.abs(data.amount);
    } else if (data.reason === 'restock') {
      delta = Math.abs(data.amount);
    } else {
      delta = data.amount;
    }
    if (delta === 0) {
      const item = await prisma.stockItem.findUniqueOrThrow({ where: { id: existing.id }, include: stockInclude });
      return res.json({ item: serializeStockItem(item) });
    }

    const item = await prisma.$transaction(async (tx) => {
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
    if (delta > 0 && wasOut) publishCafeEvent('menu.updated', { stockItemId: item.id });
    if (delta < 0 && item.onHand <= 0) publishCafeEvent('menu.updated', { stockItemId: item.id });
    if (!isLowStock(existing) && isLowStock(item) && item.active) {
      publishCafeEvent('stock.low', { item: serializeStockItem(item) });
    }
    res.json({ item: serializeStockItem(item) });
  } catch (err) {
    next(err);
  }
});

router.get('/inventory/:id/movements', requireMenuAccess('inventory'), async (req, res, next) => {
  try {
    const movements = await prisma.stockMovement.findMany({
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
  } catch (err) {
    next(err);
  }
});

export default router;
