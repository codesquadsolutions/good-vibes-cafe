import { Router } from 'express';
import { FoodOrderMode, FoodOrderStatus, PaymentMethod, Prisma, SaleKind, TableSessionStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  ACTIVE_SESSION_STATUSES,
  cafeToday,
  ensureDineSession,
  nextFoodOrderNumber,
  serializeTableSession,
  sessionInclude,
  startOfCafeDayUtc,
  takeawaySessionCode,
} from '../lib/foodOrders';
import {
  billPayloadFromSession,
  billingSessionInclude,
  calcOrderTotalsWithPercent,
  linesFromSessionOrders,
  nextBillNo,
  parsePaymentMethod,
  shopConfig,
  toLineInputs,
  toRupeeTotals,
} from '../lib/billing';

const router = Router();

const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .transform((v) => (v.length === 12 && v.startsWith('91') ? v.slice(2) : v))
  .refine((v) => !v || v.length === 10, 'Enter a valid 10-digit phone number')
  .optional()
  .nullable();

const cartLineSchema = z.object({
  menuItemId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(400).optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(50),
  unitPrice: z.coerce.number().int().min(0).max(99999),
  catalogKey: z.string().trim().max(80).optional().nullable(),
  gstRate: z.coerce.number().min(0).max(40).optional(),
  priceIncludesGst: z.boolean().optional(),
  kind: z.enum(['item', 'pizza']).optional().default('item'),
});

const takeawaySchema = z.object({
  customerName: z.string().trim().max(80).optional().nullable(),
  customerPhone: phoneSchema,
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  tipAmount: z.coerce.number().int().min(0).max(99999).optional().default(0),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
  paymentReference: z.string().trim().max(80).optional().nullable(),
  items: z.array(cartLineSchema).min(1).max(40),
});

const settleSchema = z.object({
  discountPercent: z.coerce.number().min(0).max(100).optional().default(0),
  tipAmount: z.coerce.number().int().min(0).max(99999).optional().default(0),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
  paymentReference: z.string().trim().max(80).optional().nullable(),
  customerName: z.string().trim().max(80).optional().nullable(),
  customerPhone: phoneSchema,
});

const voidSchema = z.object({
  reason: z.string().trim().min(2).max(200),
});

const changePaymentSchema = z.object({
  paymentMethod: z.enum(['cash', 'upi', 'card', 'CASH', 'UPI', 'CARD']),
  paymentReference: z.string().trim().max(80).optional().nullable(),
});

const openTabSchema = z
  .object({
    tableId: z.string().uuid().optional(),
    tableNumber: z.coerce.number().int().min(1).max(99).optional(),
    customerName: z.string().trim().max(80).optional().nullable(),
    customerPhone: phoneSchema,
    coverCount: z.coerce.number().int().min(0).max(50).optional().nullable(),
  })
  .refine((d) => Boolean(d.tableId || d.tableNumber), {
    message: 'Choose a table',
  });

const mergeSessionsSchema = z.object({
  sourceSessionId: z.string().uuid(),
  targetSessionId: z.string().uuid(),
});

const cancelSessionSchema = z.object({
  reason: z.string().trim().min(2).max(200).optional().default('Freed from floor map'),
});

async function nextFreeOrderNumber(tx: Prisma.TransactionClient): Promise<number> {
  const [tables, sessions] = await Promise.all([
    tx.cafeTable.findMany({
      where: { orderNumber: { not: null } },
      select: { orderNumber: true },
    }),
    tx.tableSession.findMany({
      where: {
        status: { in: ACTIVE_SESSION_STATUSES },
        tableNumber: { not: null },
      },
      select: { tableNumber: true },
    }),
  ]);
  const used = new Set<number>();
  for (const row of tables) {
    if (row.orderNumber != null) used.add(row.orderNumber);
  }
  for (const row of sessions) {
    if (row.tableNumber != null) used.add(row.tableNumber);
  }
  for (let n = 1; n <= 99; n++) {
    if (!used.has(n)) return n;
  }
  throw new Error('No free floor table numbers left (1–99)');
}

const addItemsSchema = z.object({
  items: z.array(cartLineSchema).min(1).max(40),
  customerName: z.string().trim().max(80).optional().nullable(),
  customerPhone: phoneSchema,
});

async function resolveCartItems(items: z.infer<typeof cartLineSchema>[]) {
  const ids = items.map((i) => i.menuItemId).filter((id): id is string => Boolean(id));
  const menuById = new Map<string, { gstRate: number; priceIncludesGst: boolean; price: number | null; name: string; catalogKey: string | null }>();
  if (ids.length) {
    const rows = await prisma.menuItem.findMany({
      where: { id: { in: ids } },
      select: { id: true, gstRate: true, priceIncludesGst: true, price: true, name: true, catalogKey: true },
    });
    for (const row of rows) menuById.set(row.id, row);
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
  res.json({ shop: shopConfig() });
});

router.get('/menu', async (_req, res, next) => {
  try {
    const categories = await prisma.menuCategory.findMany({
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
  } catch (err) {
    next(err);
  }
});

router.get('/open-tabs', async (_req, res, next) => {
  try {
    const sessions = await prisma.tableSession.findMany({
      where: {
        status: { in: ACTIVE_SESSION_STATUSES },
        saleKind: SaleKind.DINE_IN,
      },
      include: billingSessionInclude,
      orderBy: [{ updatedAt: 'desc' }],
      take: 100,
    });
    res.json({ sessions: sessions.map(serializeTableSession) });
  } catch (err) {
    next(err);
  }
});

/** Live floor map: active tables + open dine-in sessions by orderNumber. */
router.get('/floor', async (_req, res, next) => {
  try {
    const [tables, sessions] = await Promise.all([
      prisma.cafeTable.findMany({
        where: { active: true },
        include: { space: true },
        orderBy: [
          { space: { sortOrder: 'asc' } },
          { sortOrder: 'asc' },
          { orderNumber: 'asc' },
          { label: 'asc' },
        ],
      }),
      prisma.tableSession.findMany({
        where: {
          status: { in: ACTIVE_SESSION_STATUSES },
          saleKind: SaleKind.DINE_IN,
          tableNumber: { not: null },
        },
        include: billingSessionInclude,
      }),
    ]);

    const byTable = new Map(
      sessions
        .filter((s) => s.tableNumber != null)
        .map((s) => [s.tableNumber as number, s]),
    );

    res.json({
      tables: tables.map((t) => {
        const session =
          t.orderNumber != null ? byTable.get(t.orderNumber) || null : null;
        return {
          id: t.id,
          label: t.label,
          orderNumber: t.orderNumber,
          seats: t.seats,
          spaceId: t.spaceId,
          space: t.space?.name ?? null,
          status: session
            ? session.status === TableSessionStatus.BILL_REQUESTED
              ? 'bill_requested'
              : 'occupied'
            : 'free',
          session: session ? serializeTableSession(session) : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/open-tab', async (req, res, next) => {
  try {
    const data = openTabSchema.parse(req.body);

    const table = data.tableId
      ? await prisma.cafeTable.findFirst({
          where: { id: data.tableId, active: true },
        })
      : await prisma.cafeTable.findFirst({
          where: { active: true, orderNumber: data.tableNumber! },
        });

    if (!table) {
      return res.status(404).json({ error: 'Table not found or inactive' });
    }

    const session = await prisma.$transaction(async (tx) => {
      let tableNumber = table.orderNumber;
      if (tableNumber == null) {
        tableNumber = await nextFreeOrderNumber(tx);
        await tx.cafeTable.update({
          where: { id: table.id },
          data: { orderNumber: tableNumber },
        });
      }

      const coverCount =
        data.coverCount != null && data.coverCount > 0
          ? data.coverCount
          : table.seats || 1;

      const opened = await ensureDineSession(tx, {
        tableNumber,
        customerName: data.customerName?.trim() || 'Guest',
        customerPhone: data.customerPhone || '0000000000',
        coverCount,
      });
      return tx.tableSession.findUniqueOrThrow({
        where: { id: opened.id },
        include: billingSessionInclude,
      });
    });

    res.status(201).json({ session: serializeTableSession(session) });
  } catch (err) {
    next(err);
  }
});

/** Cancel / free an open dine-in tab from the floor map. */
router.post('/sessions/:id/cancel', async (req, res, next) => {
  try {
    const data = cancelSessionSchema.parse(req.body || {});
    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!existing) return res.status(404).json({ error: 'Session not found' });
    if (
      existing.status !== TableSessionStatus.OPEN &&
      existing.status !== TableSessionStatus.BILL_REQUESTED
    ) {
      return res.status(409).json({ error: 'Only open tabs can be freed from the floor' });
    }

    const now = new Date();
    const session = await prisma.$transaction(async (tx) => {
      await tx.foodOrder.updateMany({
        where: {
          sessionId: existing.id,
          status: {
            in: [
              FoodOrderStatus.SENT,
              FoodOrderStatus.PREPARING,
              FoodOrderStatus.READY,
            ],
          },
        },
        data: {
          status: FoodOrderStatus.CANCELLED,
          cancelledAt: now,
        },
      });

      return tx.tableSession.update({
        where: { id: existing.id },
        data: {
          status: TableSessionStatus.CANCELLED,
          closedAt: now,
          voidReason: data.reason,
        },
        include: billingSessionInclude,
      });
    });

    res.json({ session: serializeTableSession(session) });
  } catch (err) {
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
      prisma.tableSession.findUnique({
        where: { id: body.sourceSessionId },
        include: { orders: { include: { items: true } } },
      }),
      prisma.tableSession.findUnique({
        where: { id: body.targetSessionId },
        include: billingSessionInclude,
      }),
    ]);

    if (!source || !target) {
      return res.status(404).json({ error: 'Session not found' });
    }
    if (
      !ACTIVE_SESSION_STATUSES.includes(source.status) ||
      !ACTIVE_SESSION_STATUSES.includes(target.status)
    ) {
      return res.status(400).json({ error: 'Both sessions must be open' });
    }
    if (source.saleKind !== SaleKind.DINE_IN || target.saleKind !== SaleKind.DINE_IN) {
      return res.status(400).json({ error: 'Only dine-in tabs can be merged' });
    }

    const merged = await prisma.$transaction(async (tx) => {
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
          status: TableSessionStatus.CANCELLED,
          closedAt: new Date(),
          voidReason: `Merged into ${target.code}`,
        },
      });

      return tx.tableSession.update({
        where: { id: target.id },
        data: {
          status: TableSessionStatus.OPEN,
          billRequestedAt: null,
          coverCount: Math.max(target.coverCount || 0, source.coverCount || 0),
        },
        include: billingSessionInclude,
      });
    });

    res.json({ session: serializeTableSession(merged) });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/items', async (req, res, next) => {
  try {
    const data = addItemsSchema.parse(req.body);
    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!existing) return res.status(404).json({ error: 'Session not found' });
    if (
      existing.status !== TableSessionStatus.OPEN &&
      existing.status !== TableSessionStatus.BILL_REQUESTED
    ) {
      return res.status(409).json({ error: 'Can only add items to an open tab' });
    }
    if (existing.saleKind !== SaleKind.DINE_IN || existing.tableNumber == null) {
      return res.status(409).json({ error: 'Not a dine-in tab' });
    }

    const lines = await resolveCartItems(data.items);
    const orderTotal = lines.reduce((s, l) => s + l.lineTotal, 0);
    const customerName =
      data.customerName?.trim() || existing.customerName || 'Guest';
    const customerPhone =
      data.customerPhone || existing.customerPhone || '0000000000';

    const session = await prisma.$transaction(async (tx) => {
      if (existing.status === TableSessionStatus.BILL_REQUESTED) {
        await tx.tableSession.update({
          where: { id: existing.id },
          data: {
            status: TableSessionStatus.OPEN,
            billRequestedAt: null,
            customerName,
            customerPhone,
          },
        });
      } else {
        await tx.tableSession.update({
          where: { id: existing.id },
          data: { customerName, customerPhone },
        });
      }

      const maxRound = existing.orders.reduce((max, o) => Math.max(max, o.round || 0), 0);
      const number = await nextFoodOrderNumber(tx);
      await tx.foodOrder.create({
        data: {
          number,
          mode: FoodOrderMode.DINE,
          status: FoodOrderStatus.SENT,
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
        include: billingSessionInclude,
      });
    });

    res.status(201).json({ session: serializeTableSession(session) });
  } catch (err) {
    next(err);
  }
});

router.post('/takeaway', async (req, res, next) => {
  try {
    const data = takeawaySchema.parse(req.body);
    const method = parsePaymentMethod(data.paymentMethod);
    if (!method) return res.status(400).json({ error: 'Invalid payment method' });

    const lines = await resolveCartItems(data.items);
    const totals = toRupeeTotals(
      calcOrderTotalsWithPercent(toLineInputs(lines), data.discountPercent),
      data.tipAmount,
    );
    const now = new Date();

    const session = await prisma.$transaction(async (tx) => {
      let code = takeawaySessionCode();
      for (let attempt = 0; attempt < 8; attempt++) {
        try {
          const billNo = await nextBillNo(tx);
          const number = await nextFoodOrderNumber(tx);
          const created = await tx.tableSession.create({
            data: {
              code,
              tableNumber: null,
              saleKind: SaleKind.TAKEAWAY,
              status: TableSessionStatus.PAID,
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
                  mode: FoodOrderMode.PICKUP,
                  status: FoodOrderStatus.SERVED,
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
            include: billingSessionInclude,
          });
          return created;
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            code = takeawaySessionCode();
            continue;
          }
          throw err;
        }
      }
      throw new Error('Could not create takeaway sale');
    });

    res.status(201).json({
      session: serializeTableSession(session),
      bill: billPayloadFromSession(session),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/settle', async (req, res, next) => {
  try {
    const data = settleSchema.parse(req.body);
    const method = parsePaymentMethod(data.paymentMethod);
    if (!method) return res.status(400).json({ error: 'Invalid payment method' });

    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!existing) return res.status(404).json({ error: 'Session not found' });
    if (
      existing.status !== TableSessionStatus.OPEN &&
      existing.status !== TableSessionStatus.BILL_REQUESTED
    ) {
      return res.status(409).json({ error: `Cannot settle a ${existing.status.toLowerCase()} tab` });
    }

    const billLines = linesFromSessionOrders(existing.orders);
    if (!billLines.length) {
      return res.status(400).json({ error: 'Tab has no billable items' });
    }

    const totals = toRupeeTotals(
      calcOrderTotalsWithPercent(toLineInputs(billLines), data.discountPercent),
      data.tipAmount,
    );
    const now = new Date();

    const session = await prisma.$transaction(async (tx) => {
      const billNo = existing.billNo || (await nextBillNo(tx));
      const updated = await tx.tableSession.update({
        where: { id: existing.id },
        data: {
          status: TableSessionStatus.PAID,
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
        include: billingSessionInclude,
      });
      return updated;
    });

    res.json({
      session: serializeTableSession(session),
      bill: billPayloadFromSession(session),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:id/void', async (req, res, next) => {
  try {
    const data = voidSchema.parse(req.body);
    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!existing) return res.status(404).json({ error: 'Session not found' });
    if (existing.status !== TableSessionStatus.PAID && existing.status !== TableSessionStatus.CLOSED) {
      return res.status(409).json({ error: 'Only paid bills can be voided' });
    }

    const session = await prisma.tableSession.update({
      where: { id: existing.id },
      data: {
        status: TableSessionStatus.VOIDED,
        voidedAt: new Date(),
        voidReason: data.reason,
      },
      include: billingSessionInclude,
    });

    res.json({
      session: serializeTableSession(session),
      bill: billPayloadFromSession(session),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/sessions/:id/payment', async (req, res, next) => {
  try {
    const data = changePaymentSchema.parse(req.body);
    const method = parsePaymentMethod(data.paymentMethod);
    if (!method) return res.status(400).json({ error: 'Invalid payment method' });

    const existing = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!existing) return res.status(404).json({ error: 'Session not found' });
    if (existing.status !== TableSessionStatus.PAID && existing.status !== TableSessionStatus.CLOSED) {
      return res.status(409).json({ error: 'Only paid bills can change tender' });
    }
    if (!existing.payment) {
      return res.status(409).json({ error: 'No payment on this bill' });
    }

    await prisma.payment.update({
      where: { sessionId: existing.id },
      data: {
        method,
        reference: data.paymentReference !== undefined ? data.paymentReference?.trim() || null : existing.payment.reference,
      },
    });

    const session = await prisma.tableSession.findUniqueOrThrow({
      where: { id: existing.id },
      include: billingSessionInclude,
    });

    res.json({
      session: serializeTableSession(session),
      bill: billPayloadFromSession(session),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/today', async (req, res, next) => {
  try {
    const ymdRe = /^\d{4}-\d{2}-\d{2}$/;
    const today = cafeToday();
    const legacyDate = String(req.query.date || '').slice(0, 10);
    let from = String(req.query.from || legacyDate || today).slice(0, 10);
    let to = String(req.query.to || legacyDate || today).slice(0, 10);
    if (!ymdRe.test(from)) from = today;
    if (!ymdRe.test(to)) to = today;
    if (from > to) {
      const swap = from;
      from = to;
      to = swap;
    }

    const start = startOfCafeDayUtc(from);
    // Inclusive end date → exclusive upper bound (next cafe day)
    const rangeEnd = new Date(startOfCafeDayUtc(to).getTime() + 24 * 60 * 60 * 1000);

    const sessions = await prisma.tableSession.findMany({
      where: {
        OR: [
          { paidAt: { gte: start, lt: rangeEnd } },
          { voidedAt: { gte: start, lt: rangeEnd } },
        ],
        status: { in: [TableSessionStatus.PAID, TableSessionStatus.CLOSED, TableSessionStatus.VOIDED] },
      },
      include: billingSessionInclude,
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

    for (const s of sessions) {
      if (s.status === TableSessionStatus.VOIDED) {
        voids += 1;
        continue;
      }
      billCount += 1;
      revenue += s.payableTotal || 0;
      discounts += s.discountAmount || 0;
      const m = s.payment?.method;
      if (m === PaymentMethod.CASH) cash += s.payableTotal || 0;
      else if (m === PaymentMethod.UPI) upi += s.payableTotal || 0;
      else if (m === PaymentMethod.CARD) card += s.payableTotal || 0;
    }

    res.json({
      date: from === to ? from : undefined,
      from,
      to,
      shop: shopConfig(),
      summary: {
        revenue,
        bills: billCount,
        cash,
        upi,
        card,
        discounts,
        voids,
      },
      bills: sessions.map((s) => billPayloadFromSession(s)),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions/:id/bill', async (req, res, next) => {
  try {
    const session = await prisma.tableSession.findUnique({
      where: { id: req.params.id },
      include: billingSessionInclude,
    });
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (
      session.status !== TableSessionStatus.PAID &&
      session.status !== TableSessionStatus.CLOSED &&
      session.status !== TableSessionStatus.VOIDED
    ) {
      // Preview unpaid tab totals
      const lines = linesFromSessionOrders(session.orders);
      const totals = toRupeeTotals(
        calcOrderTotalsWithPercent(toLineInputs(lines), session.discountPercent || 0),
      );
      return res.json({
        bill: {
          ...billPayloadFromSession({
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
    res.json({ bill: billPayloadFromSession(session) });
  } catch (err) {
    next(err);
  }
});

export default router;
