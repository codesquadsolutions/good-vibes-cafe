import { Router } from 'express';
import { bannerPublic } from './orderBanners';
import { loadCafePicks } from '../lib/cafePicks';
import { BookingType, FoodOrderStatus, TableSessionStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { TIME_SLOTS } from '../lib/bootstrap';
import {
  parseFoodOrderMode,
  serializeFoodOrder,
  serializeTableSession,
  sessionInclude,
} from '../lib/foodOrders';
import { publishCafeEvent } from '../lib/events';
import { serializeHappyHourRule } from '../lib/pricing';
import { reverseStockForOrders } from '../lib/stock';
import { nowIstParts } from '../lib/time';
import { verifyPhoneToken } from '../lib/phoneAuth';
import { createFoodOrderSchema, isPrepayOrder, placeQrOrder, priceQrOrder } from '../lib/qrOrders';
import { serializeWaiterCall } from '../lib/waiterCalls';
import { menuItemImagePath } from '../lib/menuImages';
import { parseMenuOptions } from '../lib/menuOptions';
import { qrOrderingState } from '../lib/settings';

const router = Router();
router.use(bannerPublic);

const createBookingSchema = z.object({
  type: z.nativeEnum(BookingType).default(BookingType.TABLE),
  spaceSlug: z.string().optional(),
  tableId: z.string().uuid().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  timeSlot: z.string().min(4).max(16),
  guestCount: z.coerce.number().int().min(1).max(80),
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[^\d+]/g, ''))
    .refine((v) => v.length >= 10 && v.length <= 15, 'Enter a valid 10-digit phone number'),
  occasionNotes: z.string().trim().max(500).optional().default(''),
  addons: z.array(z.string().trim().max(60)).max(10).optional().default([]),
  utmSource: z.string().trim().max(80).optional().nullable(),
  utmCampaign: z.string().trim().max(120).optional().nullable(),
  utmContent: z.string().trim().max(120).optional().nullable(),
});

function generateBookingCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const suffix = letters[Math.floor(Math.random() * letters.length)];
  return `GV-${num}${suffix}`;
}

router.get('/spaces', async (_req, res, next) => {
  try {
    const spaces = await prisma.space.findMany({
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
  } catch (err) {
    next(err);
  }
});

router.get('/menu', async (_req, res, next) => {
  try {
    const categories = await prisma.menuCategory.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        slug: true,
        name: true,
        groupName: true,
        note: true,
        sortOrder: true,
        items: {
          where: { active: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          select: {
            id: true,
            name: true,
            code: true,
            price: true,
            note: true,
            options: true,
            sortOrder: true,
            available: true,
            catalogKey: true,
            gstRate: true,
            priceIncludesGst: true,
            imageUpdatedAt: true,
          },
        },
      },
    });
    const isPick = await loadCafePicks();
    res.json({
      categories: categories.map((cat) => ({
        ...cat,
        items: cat.items.map(({ imageUpdatedAt, ...item }) => ({
          ...item,
          cafePick: isPick(item),
          options: parseMenuOptions(item.options),
          imageUrl: menuItemImagePath({ id: item.id, imageUpdatedAt }),
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/menu/items/:id/image', async (req, res, next) => {
  try {
    const image = await prisma.menuItemImage.findUnique({ where: { menuItemId: req.params.id } });
    if (!image) {
      return res.status(404).json({ error: 'No image for this menu item' });
    }
    res.set('Content-Type', image.mimeType);
    res.set(
      'Cache-Control',
      req.query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    );
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(Buffer.from(image.data));
  } catch (err) {
    next(err);
  }
});

/** Sold-out catalog keys for QR booking-app (CatalogHold + MenuItem.available=false + out of stock) */
router.get('/sold-out', async (_req, res, next) => {
  try {
    const [holds, unavailable, stocked] = await Promise.all([
      prisma.catalogHold.findMany({ where: { held: true }, select: { key: true, name: true } }),
      prisma.menuItem.findMany({
        where: { available: false, active: true, catalogKey: { not: null } },
        select: { catalogKey: true, name: true },
      }),
      prisma.menuItem.findMany({
        where: { active: true, catalogKey: { not: null }, stockItemId: { not: null } },
        select: {
          id: true,
          catalogKey: true,
          name: true,
          stockItemId: true,
          stockPerUnit: true,
          stockItem: { select: { onHand: true, active: true } },
        },
      }),
    ]);
    const map = new Map<string, string>();
    for (const row of holds) map.set(row.key, row.name);
    for (const row of unavailable) {
      if (row.catalogKey) map.set(row.catalogKey, row.name);
    }
    for (const row of stocked) {
      const out =
        row.stockItem &&
        row.stockItem.active !== false &&
        row.stockItem.onHand < Math.max(row.stockPerUnit || 0, 0.0001);
      if (out && row.catalogKey) map.set(row.catalogKey, row.name);
    }
    res.json({
      keys: Array.from(map.keys()),
      items: Array.from(map.entries()).map(([key, name]) => ({ key, name })),
    });
  } catch (err) {
    next(err);
  }
});

/** Live happy hours + today's schedule for the QR app and site. */
router.get('/happy-hour', async (_req, res, next) => {
  try {
    const now = new Date();
    const { weekday } = nowIstParts(now);
    const rules = await prisma.happyHourRule.findMany({
      where: { active: true },
      orderBy: [{ startTime: 'asc' }],
    });
    const serialized = rules.map((rule) => serializeHappyHourRule(rule, now));
    res.json({
      now: now.toISOString(),
      live: serialized.filter((r) => r.live),
      today: serialized.filter((r) => !r.daysOfWeek.length || r.daysOfWeek.includes(weekday)),
    });
  } catch (err) {
    next(err);
  }
});

const waiterCallSchema = z.object({
  tableNumber: z.coerce.number().int().min(1).max(99),
  sessionCode: z.string().trim().max(40).optional().nullable(),
  customerName: z.string().trim().max(80).optional().nullable(),
  message: z.string().trim().max(200).optional().nullable(),
});

/** Guest taps "Call staff". One pending call per table — repeat taps re-ring it. */
router.post('/waiter-calls', async (req, res, next) => {
  try {
    const data = waiterCallSchema.parse(req.body);
    const existing = await prisma.waiterCall.findFirst({
      where: { tableNumber: data.tableNumber, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });
    const call =
      existing ||
      (await prisma.waiterCall.create({
        data: {
          tableNumber: data.tableNumber,
          sessionCode: data.sessionCode?.toUpperCase() || null,
          customerName: data.customerName || null,
          message: data.message || null,
        },
      }));
    const payload = serializeWaiterCall(call);
    publishCafeEvent('waiter.call', { call: payload, repeat: Boolean(existing) });
    res.status(existing ? 200 : 201).json({ call: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/waiter-calls/:id', async (req, res, next) => {
  try {
    const call = await prisma.waiterCall.findUnique({ where: { id: req.params.id } });
    if (!call) return res.status(404).json({ error: 'Call not found' });
    res.json({ call: serializeWaiterCall(call) });
  } catch (err) {
    next(err);
  }
});

router.post('/waiter-calls/:id/cancel', async (req, res, next) => {
  try {
    const call = await prisma.waiterCall.findUnique({ where: { id: req.params.id } });
    if (!call) return res.status(404).json({ error: 'Call not found' });
    if (call.status !== 'PENDING') return res.json({ call: serializeWaiterCall(call) });
    const updated = await prisma.waiterCall.update({
      where: { id: call.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    const payload = serializeWaiterCall(updated);
    publishCafeEvent('waiter.updated', { call: payload });
    res.json({ call: payload });
  } catch (err) {
    next(err);
  }
});

/** Whether the QR order app is taking orders (staff toggle on the Billing page). */
router.get('/ordering', async (_req, res, next) => {
  try {
    const state = await qrOrderingState();
    res.json({ enabled: state.open, message: state.message });
  } catch (err) {
    next(err);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    const ordering = await qrOrderingState();
    if (!ordering.open) {
      return res.status(503).json({ error: ordering.message, orderingPaused: true });
    }
    const data = createFoodOrderSchema.parse(req.body);
    const mode = parseFoodOrderMode(data.mode);
    if (!mode) {
      return res.status(400).json({ error: 'Invalid order mode' });
    }
    if (mode === 'DELIVERY' && !String(data.address || '').trim()) {
      return res.status(400).json({ error: 'Address is required for delivery' });
    }
    if (isPrepayOrder(mode, data.tableNumber)) {
      return res.status(402).json({ error: 'Pay online to place this order', paymentRequired: true });
    }

    const check = await verifyPhoneToken(req.get('authorization'));
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error, otpRequired: check.otpRequired });
    }
    if (check.phone !== data.customerPhone) {
      return res.status(403).json({ error: 'Phone number does not match the verified number', otpRequired: true });
    }

    const priced = await priceQrOrder(data);
    if (!priced.ok) return res.status(priced.status).json(priced.body);

    res.status(201).json(await placeQrOrder(data, mode, priced.lines));
  } catch (err) {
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

    const session = await prisma.tableSession.findFirst({
      where: {
        tableNumber,
        status: { in: [TableSessionStatus.OPEN, TableSessionStatus.BILL_REQUESTED] },
        ...(phone.length === 10 ? { customerPhone: phone } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: sessionInclude,
    });

    if (!session) {
      return res.status(404).json({ error: 'No open tab for this table' });
    }
    res.json({ session: serializeTableSession(session) });
  } catch (err) {
    next(err);
  }
});

router.get('/sessions/:idOrCode', async (req, res, next) => {
  try {
    const raw = String(req.params.idOrCode || '').trim();
    const session = await prisma.tableSession.findFirst({
      where: { OR: [{ id: raw }, { code: raw.toUpperCase() }] },
      include: sessionInclude,
    });
    if (!session) {
      return res.status(404).json({ error: 'Table session not found' });
    }
    res.json({ session: serializeTableSession(session) });
  } catch (err) {
    next(err);
  }
});

router.post('/sessions/:idOrCode/request-bill', async (req, res, next) => {
  try {
    const raw = String(req.params.idOrCode || '').trim();
    const session = await prisma.tableSession.findFirst({
      where: { OR: [{ id: raw }, { code: raw.toUpperCase() }] },
      include: sessionInclude,
    });
    if (!session) {
      return res.status(404).json({ error: 'Table session not found' });
    }
    if (session.status === TableSessionStatus.PAID || session.status === TableSessionStatus.CLOSED) {
      return res.status(409).json({ error: 'This table tab is already closed' });
    }
    if (session.status === TableSessionStatus.CANCELLED) {
      return res.status(409).json({ error: 'This table tab was cancelled' });
    }

    const active = session.orders.filter((o) => o.status !== FoodOrderStatus.CANCELLED);
    if (!active.length) {
      return res.status(409).json({ error: 'Nothing to bill yet — order something first' });
    }

    const updated = await prisma.tableSession.update({
      where: { id: session.id },
      data: {
        status: TableSessionStatus.BILL_REQUESTED,
        billRequestedAt: new Date(),
      },
      include: sessionInclude,
    });
    const payload = serializeTableSession(updated);
    publishCafeEvent('bill.requested', {
      sessionId: payload.id,
      code: payload.code,
      tableNumber: payload.tableNumber,
      billTotal: payload.billTotal,
      customerName: payload.customerName,
    });
    res.json({ session: payload });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/:idOrNumber', async (req, res, next) => {
  try {
    const raw = String(req.params.idOrNumber || '').trim();
    const asNumber = /^\d+$/.test(raw) ? Number(raw) : null;
    const order = await prisma.foodOrder.findFirst({
      where: asNumber != null ? { number: asNumber } : { id: raw },
      include: {
        items: true,
        session: { select: { id: true, code: true, status: true } },
      },
    });
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ order: serializeFoodOrder(order) });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:idOrNumber/cancel', async (req, res, next) => {
  try {
    const raw = String(req.params.idOrNumber || '').trim();
    const asNumber = /^\d+$/.test(raw) ? Number(raw) : null;
    const order = await prisma.foodOrder.findFirst({
      where: asNumber != null ? { number: asNumber } : { id: raw },
      include: {
        items: true,
        session: { select: { id: true, code: true, status: true } },
      },
    });
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.status !== FoodOrderStatus.SENT) {
      return res.status(409).json({ error: 'Order can only be cancelled before the kitchen starts' });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.foodOrder.update({
        where: { id: order.id },
        data: { status: FoodOrderStatus.CANCELLED, cancelledAt: new Date() },
        include: {
          items: true,
          session: { select: { id: true, code: true, status: true } },
        },
      });
      await reverseStockForOrders(tx, [order.id], 'guest');
      return row;
    });
    const payload = serializeFoodOrder(updated);
    publishCafeEvent('order.updated', { order: payload, source: 'qr' });
    res.json({ order: payload });
  } catch (err) {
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
      ? await prisma.space.findUnique({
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
      prisma.blockedSlot.findMany({
        where: {
          date,
          ...(space ? { spaceId: space.id } : {}),
        },
        include: { space: { select: { slug: true, name: true } } },
      }),
      prisma.booking.findMany({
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

    const slots = TIME_SLOTS.map((slot) => {
      const blocked = blockedSlots.find(
        (b) => (!space || b.spaceId === space.id) && (b.timeSlot === null || b.timeSlot === slot),
      );
      const slotBookings = bookings.filter((b) => b.timeSlot === slot);
      const hasPrivateEvent = slotBookings.some(
        (b) => b.type === 'CELEBRATION' || b.type === 'EVENT' || b.type === 'MEETING',
      );

      if (hasTables) {
        const spaceBlockedForEvents = Boolean(blocked) || hasPrivateEvent;
        const takenTableIds = new Set(
          slotBookings.filter((b) => b.tableId).map((b) => b.tableId as string),
        );
        const availableTables = spaceBlockedForEvents
          ? []
          : activeTables
              .filter((t) => !takenTableIds.has(t.id) && t.seats >= guests)
              .map((t) => ({ id: t.id, label: t.label, seats: t.seats }));

        const freeAny =
          !spaceBlockedForEvents && activeTables.some((t) => !takenTableIds.has(t.id));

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
        available:
          !blocked && remaining > 0 && !(space?.slug === 'orbit' && hasPrivateEvent),
        blockedReason:
          blocked?.reason ||
          (space?.slug === 'orbit' && hasPrivateEvent ? 'Private event booked' : null),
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
  } catch (err) {
    next(err);
  }
});

router.get('/offers/active', async (_req, res, next) => {
  try {
    const offer = await prisma.offer.findFirst({
      where: { active: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ offer });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings', async (req, res, next) => {
  try {
    const data = createBookingSchema.parse(req.body);

    const space = data.spaceSlug
      ? await prisma.space.findUnique({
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
      const blocked = await prisma.blockedSlot.findFirst({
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

      if (data.type === BookingType.TABLE) {
        const privateEvent = await prisma.booking.findFirst({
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

    let assignedTableId: string | null = null;

    // TABLE bookings use individual tables when the space has them.
    if (data.type === BookingType.TABLE && space && space.tables.length > 0) {
      const taken = await prisma.booking.findMany({
        where: {
          spaceId: space.id,
          date: data.date,
          timeSlot: data.timeSlot,
          status: { in: ['PENDING', 'CONFIRMED', 'SEATED'] },
          tableId: { not: null },
        },
        select: { tableId: true },
      });
      const takenIds = new Set(taken.map((b) => b.tableId as string));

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
      } else {
        const auto = space.tables.find(
          (t) => !takenIds.has(t.id) && t.seats >= data.guestCount,
        );
        if (!auto) {
          return res.status(409).json({
            error: `No free table in ${space.name} seats ${data.guestCount}+ guests for that slot.`,
          });
        }
        assignedTableId = auto.id;
      }
    } else if (data.tableId) {
      // Non-table booking types (or spaces without tables) ignore/reject explicit table picks.
      const cafeTable = await prisma.cafeTable.findUnique({ where: { id: data.tableId } });
      if (!cafeTable || (space && cafeTable.spaceId !== space.id)) {
        return res.status(400).json({ error: 'Invalid table for this booking' });
      }
      assignedTableId = cafeTable.id;
    }

    let code = generateBookingCode();
    for (let i = 0; i < 5; i++) {
      const exists = await prisma.booking.findUnique({ where: { code } });
      if (!exists) break;
      code = generateBookingCode();
    }

    const booking = await prisma.booking.create({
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
  } catch (err) {
    next(err);
  }
});

export default router;
