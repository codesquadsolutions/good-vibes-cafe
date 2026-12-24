import { FoodOrderMode, FoodOrderStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from './prisma';
import {
  ensureDineSession,
  nextFoodOrderNumber,
  serializeFoodOrder,
  serializeTableSession,
  sessionInclude,
} from './foodOrders';
import { publishCafeEvent } from './events';
import { grossRupees } from './billing';
import { loadLiveHappyHours, priceLineForHappyHour } from './pricing';
import { deductStockForOrder } from './stock';
import { lookupMenuRows, outOfStockRows, stockUsesFor, type MenuLookupRow } from './orderLines';
import { optionPicksSchema, parseMenuOptions, resolveOptionPicks } from './menuOptions';
import { customPizzaPrice } from './pizzaPricing';

const createFoodOrderItemSchema = z.object({
  name: z.string().trim().min(1).max(140),
  description: z.string().trim().max(400).optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(50),
  unitPrice: z.coerce.number().int().min(0).max(99999),
  kind: z.enum(['item', 'pizza']).optional().default('item'),
  catalogKey: z.string().trim().max(80).optional().nullable(),
  /** Menu category slug from the QR app, used for happy-hour matching when the item isn't linked by catalogKey. */
  category: z.string().trim().max(80).optional().nullable(),
  /** Picks for the menu item's option groups (Steamed / Fried…). */
  options: optionPicksSchema.optional().nullable(),
  meta: z.record(z.any()).optional().nullable(),
});

export const createFoodOrderSchema = z.object({
  mode: z.enum(['dine', 'pickup', 'delivery', 'DINE', 'PICKUP', 'DELIVERY']),
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ''))
    .transform((v) => (v.length === 12 && v.startsWith('91') ? v.slice(2) : v))
    .refine((v) => v.length === 10, 'Enter a valid 10-digit phone number'),
  tableNumber: z.coerce.number().int().min(1).max(99).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  customerNote: z.string().trim().max(400).optional().nullable(),
  items: z.array(createFoodOrderItemSchema).min(1).max(40),
});

export type CreateFoodOrderInput = z.infer<typeof createFoodOrderSchema>;

/** Pickup, and dine-in booked from outside without a table: paid online before the kitchen sees them. */
export function isPrepayOrder(mode: FoodOrderMode, tableNumber: number | null | undefined) {
  return mode === 'PICKUP' || (mode === 'DINE' && !tableNumber);
}

type PricedLine = {
  item: CreateFoodOrderInput['items'][number];
  menu: MenuLookupRow | undefined;
  priced: ReturnType<typeof priceLineForHappyHour>;
  /** Server unit price before happy hour; stored with online payments so checkout prices stick. */
  baseUnitPrice: number;
};

export type PricedQrOrder =
  | { ok: true; lines: PricedLine[]; total: number }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Sold-out check and server-side pricing: menu items from the database, builder pizzas from pizzaPricing,
 * then happy hour. The phone's unitPrice is ignored.
 * `at` prices with the happy hours live at that moment. `allowSoldOut` is for orders already paid online:
 * it skips the stock check and keeps the unit prices stored at checkout (set from this function's output).
 */
export async function priceQrOrder(
  data: CreateFoodOrderInput,
  opts: { at?: Date; allowSoldOut?: boolean } = {},
): Promise<PricedQrOrder> {
  const catalogKeys = data.items
    .map((item) => item.catalogKey)
    .filter((key): key is string => Boolean(key));

  // The order app sends the menu item id in catalogKey when an item has no QR key.
  const [{ byKey, byId }, holds, liveRules] = await Promise.all([
    lookupMenuRows({ catalogKeys, ids: catalogKeys }),
    catalogKeys.length
      ? prisma.catalogHold.findMany({
          where: { key: { in: catalogKeys }, held: true },
          select: { key: true, name: true },
        })
      : Promise.resolve([] as Array<{ key: string; name: string }>),
    loadLiveHappyHours(opts.at),
  ]);

  const menuFor = (key: string | null | undefined) => (key ? byKey.get(key) ?? byId.get(key) : undefined);
  const matched = catalogKeys.map(menuFor);
  const blocked = [
    ...holds,
    ...matched
      .filter((row) => row && !row.available)
      .map((row) => ({ key: row!.catalogKey ?? row!.id, name: row!.name })),
    ...outOfStockRows(matched).map((row) => ({ key: row.catalogKey ?? row.id, name: row.name })),
  ];
  if (blocked.length && !opts.allowSoldOut) {
    const keys = [...new Set(blocked.map((b) => b.key))];
    const names = [...new Set(blocked.map((b) => b.name))];
    return { ok: false, status: 409, body: { error: `Sold out: ${names.join(', ')}`, soldOut: keys } };
  }

  const paid = Boolean(opts.allowSoldOut);
  const lines: PricedLine[] = [];
  for (const item of data.items) {
    const menu = menuFor(item.catalogKey);
    let unitPrice: number;
    let name = item.name;
    let description = item.description ?? null;
    let meta = item.meta ?? null;

    if (item.kind === 'pizza') {
      const price = customPizzaPrice(item.meta);
      if (price == null && !paid) {
        return { ok: false, status: 400, body: { error: 'That pizza could not be priced. Please build it again.' } };
      }
      unitPrice = paid ? item.unitPrice : price!;
    } else {
      const onMenu = menu && menu.active && menu.category?.active !== false && menu.price != null;
      if (!onMenu && !paid) {
        return {
          ok: false,
          status: 409,
          body: { error: `${item.name} is no longer on the menu. Please refresh the menu.`, menuChanged: true },
        };
      }
      unitPrice = paid || !menu ? item.unitPrice : menu.price!;
      if (menu) name = menu.name;
      const groups = menu ? parseMenuOptions(menu.options) : [];
      if (menu && groups.length) {
        const picked = resolveOptionPicks(menu.name, groups, item.options);
        if (picked.ok) {
          if (!paid) unitPrice += picked.extra;
          description = [picked.label, description].filter(Boolean).join(' · ').slice(0, 400) || null;
          meta = { ...(meta || {}), options: picked.picks };
        } else if (!paid) {
          return { ok: false, status: 400, body: { error: picked.error } };
        }
      }
    }

    const priced = priceLineForHappyHour(
      {
        name,
        description,
        quantity: item.quantity,
        unitPrice,
        lineTotal: item.quantity * unitPrice,
        meta,
      },
      liveRules,
      menu?.category?.slug || item.category || null,
    );
    lines.push({ item, menu, priced, baseUnitPrice: unitPrice });
  }

  return { ok: true, lines, total: linesTotal(lines) };
}

function gstFor(menu: MenuLookupRow | undefined) {
  return { gstRate: menu?.gstRate ?? 5, priceIncludesGst: menu?.priceIncludesGst ?? false };
}

/** GST-inclusive rupees — also the amount charged online for prepaid orders. */
function linesTotal(lines: PricedLine[]) {
  return grossRupees(
    lines.map(({ menu, priced }) => ({ qty: priced.quantity, unitPrice: priced.unitPrice, ...gstFor(menu) })),
  );
}

/**
 * Creates the kitchen ticket (and dine-in tab round), deducts stock and notifies admin.
 * `inTx` runs inside the same transaction after the order row exists; throwing rolls everything back.
 */
export async function placeQrOrder(
  data: CreateFoodOrderInput,
  mode: FoodOrderMode,
  lines: PricedLine[],
  opts: { customerNote?: string | null; inTx?: (tx: Prisma.TransactionClient, orderId: string) => Promise<void> } = {},
) {
  const total = linesTotal(lines);
  const customerNote = opts.customerNote !== undefined ? opts.customerNote : data.customerNote;

  const result = await prisma.$transaction(async (tx) => {
    let sessionId: string | null = null;
    let round: number | null = null;
    let session = null as Awaited<ReturnType<typeof ensureDineSession>> | null;

    if (mode === 'DINE' && data.tableNumber) {
      session = await ensureDineSession(tx, {
        tableNumber: data.tableNumber,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
      });
      sessionId = session.id;
      const maxRound = session.orders.reduce((max, o) => Math.max(max, o.round || 0), 0);
      round = maxRound + 1;
    }

    const number = await nextFoodOrderNumber(tx);
    const order = await tx.foodOrder.create({
      data: {
        number,
        mode,
        status: FoodOrderStatus.SENT,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        tableNumber: mode === 'DINE' ? data.tableNumber ?? null : null,
        address: mode === 'DELIVERY' ? String(data.address || '').trim() : null,
        customerNote: String(customerNote || '').trim().slice(0, 400) || null,
        total,
        sessionId,
        round,
        items: {
          create: lines.map(({ item, menu, priced }) => ({
            name: priced.name,
            description: priced.description,
            quantity: priced.quantity,
            unitPrice: priced.unitPrice,
            lineTotal: priced.lineTotal,
            kind: item.kind,
            catalogKey: item.catalogKey ?? null,
            meta: (priced.meta as Prisma.InputJsonValue) ?? undefined,
            ...gstFor(menu),
          })),
        },
      },
      include: {
        items: true,
        session: { select: { id: true, code: true, status: true } },
      },
    });

    if (opts.inTx) await opts.inTx(tx, order.id);

    const lowStock = await deductStockForOrder(
      tx,
      order.id,
      stockUsesFor(lines.map((l) => ({ quantity: l.item.quantity, menu: l.menu }))),
    );

    if (sessionId) {
      session = await tx.tableSession.findUniqueOrThrow({
        where: { id: sessionId },
        include: sessionInclude,
      });
    }

    return { order, session, lowStock };
  });

  const orderPayload = serializeFoodOrder(result.order);
  publishCafeEvent('order.created', { order: orderPayload, source: 'qr' });
  if (result.session) {
    publishCafeEvent('session.updated', { sessionId: result.session.id });
  }
  for (const item of result.lowStock) {
    publishCafeEvent('stock.low', { id: item.id, name: item.name, onHand: item.onHand, unit: item.unit });
  }

  return {
    order: orderPayload,
    session: result.session ? serializeTableSession(result.session) : null,
  };
}
