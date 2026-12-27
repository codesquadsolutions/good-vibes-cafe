"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sessionInclude = exports.ACTIVE_SESSION_STATUSES = exports.ACTIVE_KITCHEN_STATUSES = void 0;
exports.serializeFoodOrder = serializeFoodOrder;
exports.serializeTableSession = serializeTableSession;
exports.nextFoodOrderNumber = nextFoodOrderNumber;
exports.ensureDineSession = ensureDineSession;
exports.parseFoodOrderMode = parseFoodOrderMode;
exports.parseFoodOrderStatus = parseFoodOrderStatus;
exports.parseTableSessionStatus = parseTableSessionStatus;
exports.takeawaySessionCode = takeawaySessionCode;
exports.statusTimestamps = statusTimestamps;
exports.cafeToday = cafeToday;
exports.startOfCafeDayUtc = startOfCafeDayUtc;
const client_1 = require("@prisma/client");
const prisma_1 = require("./prisma");
const billing_1 = require("./billing");
exports.ACTIVE_KITCHEN_STATUSES = [
    client_1.FoodOrderStatus.SENT,
    client_1.FoodOrderStatus.PREPARING,
    client_1.FoodOrderStatus.READY,
];
exports.ACTIVE_SESSION_STATUSES = [
    client_1.TableSessionStatus.OPEN,
    client_1.TableSessionStatus.BILL_REQUESTED,
];
function serializeFoodOrder(order) {
    return {
        id: order.id,
        number: order.number,
        status: order.status.toLowerCase(),
        mode: order.mode.toLowerCase(),
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        tableNumber: order.tableNumber,
        address: order.address,
        total: order.total,
        customerNote: order.customerNote,
        adminNotes: order.adminNotes,
        sessionId: order.sessionId,
        round: order.round,
        session: order.session
            ? {
                id: order.session.id,
                code: order.session.code,
                status: order.session.status.toLowerCase(),
            }
            : null,
        preparingAt: order.preparingAt?.toISOString() ?? null,
        readyAt: order.readyAt?.toISOString() ?? null,
        servedAt: order.servedAt?.toISOString() ?? null,
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        items: order.items.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            kind: item.kind,
            catalogKey: item.catalogKey,
            meta: item.meta,
            gstRate: item.gstRate ?? 5,
            priceIncludesGst: item.priceIncludesGst !== false,
        })),
    };
}
function serializeTableSession(session) {
    const activeOrders = session.orders.filter((o) => o.status !== client_1.FoodOrderStatus.CANCELLED);
    const billTotal = session.status === client_1.TableSessionStatus.PAID || session.status === client_1.TableSessionStatus.VOIDED
        ? session.payableTotal || activeOrders.reduce((sum, o) => sum + o.total, 0)
        : (0, billing_1.grossRupees)((0, billing_1.toLineInputs)(activeOrders.flatMap((o) => o.items)));
    const payment = 'payment' in session ? session.payment : null;
    return {
        id: session.id,
        code: session.code,
        tableNumber: session.tableNumber,
        saleKind: (session.saleKind || client_1.SaleKind.DINE_IN).toLowerCase(),
        status: session.status.toLowerCase(),
        customerName: session.customerName,
        customerPhone: session.customerPhone,
        coverCount: session.coverCount ?? 0,
        billNo: session.billNo ?? null,
        discountPercent: session.discountPercent ?? 0,
        discountAmount: session.discountAmount ?? 0,
        tipAmount: session.tipAmount ?? 0,
        taxable: session.taxable ?? 0,
        cgst: session.cgst ?? 0,
        sgst: session.sgst ?? 0,
        grossTotal: session.grossTotal ?? 0,
        payableTotal: session.payableTotal ?? billTotal,
        billTotal,
        roundCount: activeOrders.length,
        voidedAt: session.voidedAt?.toISOString() ?? null,
        voidReason: session.voidReason ?? null,
        billRequestedAt: session.billRequestedAt?.toISOString() ?? null,
        paidAt: session.paidAt?.toISOString() ?? null,
        closedAt: session.closedAt?.toISOString() ?? null,
        createdAt: session.createdAt.toISOString(),
        updatedAt: session.updatedAt.toISOString(),
        payment: payment
            ? {
                method: payment.method.toLowerCase(),
                reference: payment.reference,
                amount: payment.amount,
                paidAt: payment.paidAt.toISOString(),
            }
            : null,
        orders: session.orders
            .slice()
            .sort((a, b) => (a.round || 0) - (b.round || 0) || a.createdAt.getTime() - b.createdAt.getTime())
            .map((order) => serializeFoodOrder(order)),
    };
}
async function nextFoodOrderNumber(tx = prisma_1.prisma) {
    const last = await tx.foodOrder.aggregate({ _max: { number: true } });
    return (last._max.number || 356) + 1;
}
function sessionCode(tableNumber) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++)
        suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    return `T${tableNumber}-${suffix}`;
}
async function ensureDineSession(tx, opts) {
    const existing = await tx.tableSession.findFirst({
        where: {
            tableNumber: opts.tableNumber,
            saleKind: client_1.SaleKind.DINE_IN,
            status: { in: exports.ACTIVE_SESSION_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
        include: { orders: { include: { items: true } }, payment: true },
    });
    if (existing) {
        // New round after bill request re-opens the tab for kitchen
        const patch = {
            customerName: opts.customerName,
            customerPhone: opts.customerPhone,
        };
        if (opts.coverCount != null && opts.coverCount > 0) {
            patch.coverCount = opts.coverCount;
        }
        if (existing.status === client_1.TableSessionStatus.BILL_REQUESTED) {
            patch.status = client_1.TableSessionStatus.OPEN;
            patch.billRequestedAt = null;
        }
        return tx.tableSession.update({
            where: { id: existing.id },
            data: patch,
            include: { orders: { include: { items: true } }, payment: true },
        });
    }
    for (let attempt = 0; attempt < 6; attempt++) {
        const code = sessionCode(opts.tableNumber);
        try {
            return await tx.tableSession.create({
                data: {
                    code,
                    tableNumber: opts.tableNumber,
                    saleKind: client_1.SaleKind.DINE_IN,
                    status: client_1.TableSessionStatus.OPEN,
                    customerName: opts.customerName,
                    customerPhone: opts.customerPhone,
                    coverCount: opts.coverCount && opts.coverCount > 0 ? opts.coverCount : 0,
                },
                include: { orders: { include: { items: true } }, payment: true },
            });
        }
        catch (err) {
            if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
                continue;
            throw err;
        }
    }
    throw new Error('Could not allocate a table session code');
}
function parseFoodOrderMode(raw) {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'DINE' || value === 'PICKUP' || value === 'DELIVERY') {
        return value;
    }
    return null;
}
function parseFoodOrderStatus(raw) {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'SENT' ||
        value === 'PREPARING' ||
        value === 'READY' ||
        value === 'SERVED' ||
        value === 'CANCELLED') {
        return value;
    }
    return null;
}
function parseTableSessionStatus(raw) {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'OPEN' ||
        value === 'BILL_REQUESTED' ||
        value === 'PAID' ||
        value === 'CLOSED' ||
        value === 'CANCELLED' ||
        value === 'VOIDED') {
        return value;
    }
    return null;
}
function randomSuffix(len = 4) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < len; i++)
        suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    return suffix;
}
function takeawaySessionCode() {
    return `TW-${randomSuffix(5)}`;
}
function statusTimestamps(next, now = new Date()) {
    switch (next) {
        case client_1.FoodOrderStatus.PREPARING:
            return { preparingAt: now, cancelledAt: null };
        case client_1.FoodOrderStatus.READY:
            return { readyAt: now, cancelledAt: null };
        case client_1.FoodOrderStatus.SERVED:
            return { servedAt: now, cancelledAt: null };
        case client_1.FoodOrderStatus.CANCELLED:
            return { cancelledAt: now };
        case client_1.FoodOrderStatus.SENT:
            return {
                preparingAt: null,
                readyAt: null,
                servedAt: null,
                cancelledAt: null,
            };
        default:
            return {};
    }
}
/** IST cafe calendar day YYYY-MM-DD */
function cafeToday() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}
function startOfCafeDayUtc(dateYmd = cafeToday()) {
    return new Date(`${dateYmd}T00:00:00+05:30`);
}
exports.sessionInclude = {
    payment: true,
    orders: {
        include: { items: true },
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
    },
};
