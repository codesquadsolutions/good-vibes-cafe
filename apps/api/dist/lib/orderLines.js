"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lookupMenuRows = lookupMenuRows;
exports.stockUsesFor = stockUsesFor;
exports.outOfStockRows = outOfStockRows;
const prisma_1 = require("./prisma");
const stock_1 = require("./stock");
const menuSelect = {
    id: true,
    name: true,
    price: true,
    options: true,
    catalogKey: true,
    gstRate: true,
    priceIncludesGst: true,
    available: true,
    stockItemId: true,
    stockPerUnit: true,
    active: true,
    stockItem: { select: { onHand: true, active: true } },
    category: { select: { slug: true, active: true } },
};
/** Menu rows keyed by id and by catalogKey, for pricing / GST / stock on order lines. */
async function lookupMenuRows(opts) {
    const ids = [...new Set((opts.ids || []).filter(Boolean))];
    const keys = [...new Set((opts.catalogKeys || []).filter(Boolean))];
    const byId = new Map();
    const byKey = new Map();
    if (!ids.length && !keys.length)
        return { byId, byKey };
    const rows = (await prisma_1.prisma.menuItem.findMany({
        where: {
            OR: [
                ...(ids.length ? [{ id: { in: ids } }] : []),
                ...(keys.length ? [{ catalogKey: { in: keys } }] : []),
            ],
        },
        select: menuSelect,
    }));
    for (const row of rows) {
        byId.set(row.id, row);
        if (row.catalogKey)
            byKey.set(row.catalogKey, row);
    }
    return { byId, byKey };
}
function stockUsesFor(lines) {
    return lines
        .filter((l) => l.menu?.stockItemId)
        .map((l) => ({
        stockItemId: l.menu.stockItemId,
        amount: (l.menu.stockPerUnit || 0) * l.quantity,
    }));
}
function outOfStockRows(rows) {
    const seen = new Set();
    const out = [];
    for (const row of rows) {
        if (!row || seen.has(row.id))
            continue;
        seen.add(row.id);
        if ((0, stock_1.isOutOfStock)(row))
            out.push(row);
    }
    return out;
}
