"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFoodOrderSchema = void 0;
exports.isPrepayOrder = isPrepayOrder;
exports.priceQrOrder = priceQrOrder;
exports.placeQrOrder = placeQrOrder;
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("./prisma");
const foodOrders_1 = require("./foodOrders");
const events_1 = require("./events");
const billing_1 = require("./billing");
const pricing_1 = require("./pricing");
const stock_1 = require("./stock");
const orderLines_1 = require("./orderLines");
const menuOptions_1 = require("./menuOptions");
const pizzaPricing_1 = require("./pizzaPricing");
const createFoodOrderItemSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(140),
    description: zod_1.z.string().trim().max(400).optional().nullable(),
    quantity: zod_1.z.coerce.number().int().min(1).max(50),
    unitPrice: zod_1.z.coerce.number().int().min(0).max(99999),
    kind: zod_1.z.enum(['item', 'pizza']).optional().default('item'),
    catalogKey: zod_1.z.string().trim().max(80).optional().nullable(),
    /** Menu category slug from the QR app, used for happy-hour matching when the item isn't linked by catalogKey. */
    category: zod_1.z.string().trim().max(80).optional().nullable(),
    /** Picks for the menu item's option groups (Steamed / Fried…). */
    options: menuOptions_1.optionPicksSchema.optional().nullable(),
    meta: zod_1.z.record(zod_1.z.any()).optional().nullable(),
});
exports.createFoodOrderSchema = zod_1.z.object({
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
    customerNote: zod_1.z.string().trim().max(400).optional().nullable(),
    items: zod_1.z.array(createFoodOrderItemSchema).min(1).max(40),
});
/** Pickup, and dine-in booked from outside without a table: paid online before the kitchen sees them. */
function isPrepayOrder(mode, tableNumber) {
    return mode === 'PICKUP' || (mode === 'DINE' && !tableNumber);
}
/**
 * Sold-out check and server-side pricing: menu items from the database, builder pizzas from pizzaPricing,
 * then happy hour. The phone's unitPrice is ignored.
 * `at` prices with the happy hours live at that moment. `allowSoldOut` is for orders already paid online:
 * it skips the stock check and keeps the unit prices stored at checkout (set from this function's output).
 */
async function priceQrOrder(data, opts = {}) {
    const catalogKeys = data.items
        .map((item) => item.catalogKey)
        .filter((key) => Boolean(key));
    // The order app sends the menu item id in catalogKey when an item has no QR key.
    const [{ byKey, byId }, holds, liveRules] = await Promise.all([
        (0, orderLines_1.lookupMenuRows)({ catalogKeys, ids: catalogKeys }),
        catalogKeys.length
            ? prisma_1.prisma.catalogHold.findMany({
                where: { key: { in: catalogKeys }, held: true },
                select: { key: true, name: true },
            })
            : Promise.resolve([]),
        (0, pricing_1.loadLiveHappyHours)(opts.at),
    ]);
    const menuFor = (key) => (key ? byKey.get(key) ?? byId.get(key) : undefined);
    const matched = catalogKeys.map(menuFor);
    const blocked = [
        ...holds,
        ...matched
            .filter((row) => row && !row.available)
            .map((row) => ({ key: row.catalogKey ?? row.id, name: row.name })),
        ...(0, orderLines_1.outOfStockRows)(matched).map((row) => ({ key: row.catalogKey ?? row.id, name: row.name })),
    ];
    if (blocked.length && !opts.allowSoldOut) {
        const keys = [...new Set(blocked.map((b) => b.key))];
        const names = [...new Set(blocked.map((b) => b.name))];
        return { ok: false, status: 409, body: { error: `Sold out: ${names.join(', ')}`, soldOut: keys } };
    }
    const paid = Boolean(opts.allowSoldOut);
    const lines = [];
    for (const item of data.items) {
        const menu = menuFor(item.catalogKey);
        let unitPrice;
        let name = item.name;
        let description = item.description ?? null;
        let meta = item.meta ?? null;
        if (item.kind === 'pizza') {
            const price = (0, pizzaPricing_1.customPizzaPrice)(item.meta);
            if (price == null && !paid) {
                return { ok: false, status: 400, body: { error: 'That pizza could not be priced. Please build it again.' } };
            }
            unitPrice = paid ? item.unitPrice : price;
        }
        else {
            const onMenu = menu && menu.active && menu.category?.active !== false && menu.price != null;
            if (!onMenu && !paid) {
                return {
                    ok: false,
                    status: 409,
                    body: { error: `${item.name} is no longer on the menu. Please refresh the menu.`, menuChanged: true },
                };
            }
            unitPrice = paid || !menu ? item.unitPrice : menu.price;
            if (menu)
                name = menu.name;
            const groups = menu ? (0, menuOptions_1.parseMenuOptions)(menu.options) : [];
            if (menu && groups.length) {
                const picked = (0, menuOptions_1.resolveOptionPicks)(menu.name, groups, item.options);
                if (picked.ok) {
                    if (!paid)
                        unitPrice += picked.extra;
                    description = [picked.label, description].filter(Boolean).join(' · ').slice(0, 400) || null;
                    meta = { ...(meta || {}), options: picked.picks };
                }
                else if (!paid) {
                    return { ok: false, status: 400, body: { error: picked.error } };
                }
            }
        }
        const priced = (0, pricing_1.priceLineForHappyHour)({
            name,
            description,
            quantity: item.quantity,
            unitPrice,
            lineTotal: item.quantity * unitPrice,
            meta,
        }, liveRules, menu?.category?.slug || item.category || null);
        lines.push({ item, menu, priced, baseUnitPrice: unitPrice });
    }
    return { ok: true, lines, total: linesTotal(lines) };
}
function gstFor(menu) {
    return { gstRate: menu?.gstRate ?? 5, priceIncludesGst: menu?.priceIncludesGst ?? false };
}
/** GST-inclusive rupees — also the amount charged online for prepaid orders. */
function linesTotal(lines) {
    return (0, billing_1.grossRupees)(lines.map(({ menu, priced }) => ({ qty: priced.quantity, unitPrice: priced.unitPrice, ...gstFor(menu) })));
}
/**
 * Creates the kitchen ticket (and dine-in tab round), deducts stock and notifies admin.
 * `inTx` runs inside the same transaction after the order row exists; throwing rolls everything back.
 */
async function placeQrOrder(data, mode, lines, opts = {}) {
    const total = linesTotal(lines);
    const customerNote = opts.customerNote !== undefined ? opts.customerNote : data.customerNote;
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
                        meta: priced.meta ?? undefined,
                        ...gstFor(menu),
                    })),
                },
            },
            include: {
                items: true,
                session: { select: { id: true, code: true, status: true } },
            },
        });
        if (opts.inTx)
            await opts.inTx(tx, order.id);
        const lowStock = await (0, stock_1.deductStockForOrder)(tx, order.id, (0, orderLines_1.stockUsesFor)(lines.map((l) => ({ quantity: l.item.quantity, menu: l.menu }))));
        if (sessionId) {
            session = await tx.tableSession.findUniqueOrThrow({
                where: { id: sessionId },
                include: foodOrders_1.sessionInclude,
            });
        }
        return { order, session, lowStock };
    });
    const orderPayload = (0, foodOrders_1.serializeFoodOrder)(result.order);
    (0, events_1.publishCafeEvent)('order.created', { order: orderPayload, source: 'qr' });
    if (result.session) {
        (0, events_1.publishCafeEvent)('session.updated', { sessionId: result.session.id });
    }
    for (const item of result.lowStock) {
        (0, events_1.publishCafeEvent)('stock.low', { id: item.id, name: item.name, onHand: item.onHand, unit: item.unit });
    }
    return {
        order: orderPayload,
        session: result.session ? (0, foodOrders_1.serializeTableSession)(result.session) : null,
    };
}
