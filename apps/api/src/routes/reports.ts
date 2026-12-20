import { Router } from 'express';
import { FoodOrderStatus, PaymentMethod, TableSessionStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { requireMenuAccess } from '../middleware/auth';
import { cafeToday, startOfCafeDayUtc } from '../lib/foodOrders';
import { nowIstParts } from '../lib/time';
import { isLowStock } from '../lib/stock';
import { buildMonthlyGstPack, GST_PACK_FILES, GstPackFile } from '../lib/gstPack';

const router = Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const ymdRe = /^\d{4}-\d{2}-\d{2}$/;

function parseRange(query: Record<string, unknown>) {
  const today = cafeToday();
  let from = String(query.from || today).slice(0, 10);
  let to = String(query.to || today).slice(0, 10);
  if (!ymdRe.test(from)) from = today;
  if (!ymdRe.test(to)) to = today;
  if (from > to) [from, to] = [to, from];
  const start = startOfCafeDayUtc(from);
  const end = new Date(startOfCafeDayUtc(to).getTime() + DAY_MS);
  return { from, to, start, end };
}

type HappyHourMeta = { happyHour?: { originalPrice?: number } };

router.get('/reports', requireMenuAccess('reports'), async (req, res, next) => {
  try {
    const { from, to, start, end } = parseRange(req.query as Record<string, unknown>);
    if (end.getTime() - start.getTime() > 370 * DAY_MS) {
      return res.status(400).json({ error: 'Pick a range of a year or less' });
    }

    const [paid, voided, cancelledOrders, readyOrders, stock] = await Promise.all([
      prisma.tableSession.findMany({
        where: {
          status: { in: [TableSessionStatus.PAID, TableSessionStatus.CLOSED] },
          paidAt: { gte: start, lt: end },
        },
        include: { payment: true, orders: { include: { items: true } } },
      }),
      prisma.tableSession.findMany({
        where: { status: TableSessionStatus.VOIDED, voidedAt: { gte: start, lt: end } },
        orderBy: { voidedAt: 'desc' },
        select: {
          id: true,
          billNo: true,
          code: true,
          tableNumber: true,
          payableTotal: true,
          voidReason: true,
          voidedAt: true,
        },
      }),
      prisma.foodOrder.findMany({
        where: { status: FoodOrderStatus.CANCELLED, cancelledAt: { gte: start, lt: end } },
        select: { id: true, number: true, total: true, tableNumber: true, cancelledAt: true },
        orderBy: { cancelledAt: 'desc' },
      }),
      prisma.foodOrder.findMany({
        where: { createdAt: { gte: start, lt: end }, readyAt: { not: null } },
        select: { createdAt: true, readyAt: true },
      }),
      prisma.stockItem.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    ]);

    const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, revenue: 0, bills: 0 }));
    const byDay = new Map<string, { date: string; revenue: number; bills: number }>();
    const items = new Map<string, { name: string; qty: number; revenue: number }>();
    const payments = { cash: 0, upi: 0, card: 0, other: 0 };
    let revenue = 0;
    let discounts = 0;
    let tips = 0;
    let dineIn = 0;
    let takeaway = 0;
    let happyHourSavings = 0;
    let happyHourLines = 0;
    let covers = 0;

    for (const s of paid) {
      const amount = s.payableTotal || 0;
      revenue += amount;
      discounts += s.discountAmount || 0;
      tips += s.tipAmount || 0;
      covers += s.coverCount || 0;
      if (s.saleKind === 'TAKEAWAY') takeaway += amount;
      else dineIn += amount;

      const at = nowIstParts(s.paidAt || s.createdAt);
      byHour[at.hour].revenue += amount;
      byHour[at.hour].bills += 1;
      const day = byDay.get(at.ymd) || { date: at.ymd, revenue: 0, bills: 0 };
      day.revenue += amount;
      day.bills += 1;
      byDay.set(at.ymd, day);

      const method = s.payment?.method;
      if (method === PaymentMethod.CASH) payments.cash += amount;
      else if (method === PaymentMethod.UPI) payments.upi += amount;
      else if (method === PaymentMethod.CARD) payments.card += amount;
      else payments.other += amount;

      for (const order of s.orders) {
        if (order.status === FoodOrderStatus.CANCELLED) continue;
        for (const item of order.items) {
          const key = item.name.trim().toLowerCase();
          const row = items.get(key) || { name: item.name, qty: 0, revenue: 0 };
          row.qty += item.quantity;
          row.revenue += item.lineTotal;
          items.set(key, row);
          const original = (item.meta as HappyHourMeta | null)?.happyHour?.originalPrice;
          if (typeof original === 'number' && original > item.unitPrice) {
            happyHourSavings += (original - item.unitPrice) * item.quantity;
            happyHourLines += 1;
          }
        }
      }
    }

    const prepMinutes = readyOrders
      .map((o) => (o.readyAt!.getTime() - o.createdAt.getTime()) / 60000)
      .filter((m) => m >= 0 && m < 240);
    const avgPrepMinutes = prepMinutes.length
      ? Math.round((prepMinutes.reduce((a, b) => a + b, 0) / prepMinutes.length) * 10) / 10
      : null;

    const ranked = [...items.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
    const peak = byHour.reduce((best, h) => (h.revenue > best.revenue ? h : best), byHour[0]);

    res.json({
      from,
      to,
      summary: {
        revenue,
        bills: paid.length,
        avgBill: paid.length ? Math.round(revenue / paid.length) : 0,
        covers,
        discounts,
        tips,
        dineIn,
        takeaway,
        happyHourSavings,
        happyHourLines,
        voids: voided.length,
        voidValue: voided.reduce((sum, v) => sum + (v.payableTotal || 0), 0),
        cancelledOrders: cancelledOrders.length,
        cancelledValue: cancelledOrders.reduce((sum, o) => sum + (o.total || 0), 0),
        avgPrepMinutes,
        peakHour: peak.revenue > 0 ? peak.hour : null,
      },
      payments,
      byHour,
      byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topItems: ranked.slice(0, 15),
      slowItems: ranked.length > 15 ? ranked.slice(-5).reverse() : [],
      voids: voided.map((v) => ({
        id: v.id,
        billNo: v.billNo || v.code,
        tableNumber: v.tableNumber,
        amount: v.payableTotal,
        reason: v.voidReason,
        voidedAt: v.voidedAt?.toISOString() ?? null,
      })),
      cancelled: cancelledOrders.map((o) => ({
        id: o.id,
        number: o.number,
        tableNumber: o.tableNumber,
        total: o.total,
        cancelledAt: o.cancelledAt?.toISOString() ?? null,
      })),
      lowStock: stock
        .filter((s) => isLowStock(s))
        .map((s) => ({ id: s.id, name: s.name, unit: s.unit, onHand: s.onHand, reorderLevel: s.reorderLevel })),
    });
  } catch (err) {
    next(err);
  }
});

function parsePeriod(query: Record<string, unknown>) {
  const now = nowIstParts();
  const [curYear, curMonth] = now.ymd.split('-').map(Number);
  const year = Number(query.year) || curYear;
  const month = Number(query.month) || curMonth;
  if (year < 2020 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

router.get('/gst/pack', requireMenuAccess('gst'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query as Record<string, unknown>);
    if (!period) return res.status(400).json({ error: 'Invalid year or month' });
    const { fileContents: _contents, ...pack } = await buildMonthlyGstPack(period.year, period.month);
    res.json({ pack });
  } catch (err) {
    next(err);
  }
});

router.get('/gst/pack/file', requireMenuAccess('gst'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query as Record<string, unknown>);
    if (!period) return res.status(400).json({ error: 'Invalid year or month' });
    const name = String(req.query.name || '') as GstPackFile;
    if (!GST_PACK_FILES.includes(name)) return res.status(400).json({ error: 'Unknown file' });
    const pack = await buildMonthlyGstPack(period.year, period.month);
    const body = pack.fileContents[name];
    const isCsv = name.endsWith('.csv');
    res.setHeader('Content-Type', isCsv ? 'text/csv; charset=utf-8' : 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gst-${pack.period}-${name}"`);
    res.send(isCsv ? `\uFEFF${body}` : body);
  } catch (err) {
    next(err);
  }
});

export default router;
