"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.billingSessionInclude = void 0;
exports.roundMoney = roundMoney;
exports.roundRupee = roundRupee;
exports.calcLine = calcLine;
exports.calcOrderTotals = calcOrderTotals;
exports.discountAmountFromPercent = discountAmountFromPercent;
exports.calcOrderTotalsWithPercent = calcOrderTotalsWithPercent;
exports.toLineInputs = toLineInputs;
exports.grossRupees = grossRupees;
exports.toRupeeTotals = toRupeeTotals;
exports.shopConfig = shopConfig;
exports.nextBillNo = nextBillNo;
exports.parsePaymentMethod = parsePaymentMethod;
exports.parseSaleKind = parseSaleKind;
exports.linesFromSessionOrders = linesFromSessionOrders;
exports.billPayloadFromSession = billPayloadFromSession;
const client_1 = require("@prisma/client");
const prisma_1 = require("./prisma");
function roundMoney(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}
/** Round to nearest whole rupee for cafe Int money storage. */
function roundRupee(n) {
    return Math.round(n + Number.EPSILON);
}
/**
 * GST-inclusive (default): tax is extracted from the menu/MRP price.
 * GST-exclusive: tax is added on top of the unit price at billing.
 */
function calcLine(input) {
    const rate = input.gstRate / 100;
    const includesGst = input.priceIncludesGst !== false;
    const base = input.qty * input.unitPrice;
    if (includesGst) {
        const lineSubtotal = rate > 0 ? base / (1 + rate) : base;
        const lineTax = base - lineSubtotal;
        return {
            lineSubtotal: roundMoney(lineSubtotal),
            lineTax: roundMoney(lineTax),
            lineTotal: roundMoney(base),
            cgst: roundMoney(lineTax / 2),
            sgst: roundMoney(lineTax / 2),
        };
    }
    const lineSubtotal = base;
    const lineTax = lineSubtotal * rate;
    const lineTotal = lineSubtotal + lineTax;
    return {
        lineSubtotal: roundMoney(lineSubtotal),
        lineTax: roundMoney(lineTax),
        lineTotal: roundMoney(lineTotal),
        cgst: roundMoney(lineTax / 2),
        sgst: roundMoney(lineTax / 2),
    };
}
function calcOrderTotals(lines, discount = 0) {
    const parts = lines.map(calcLine);
    const subtotal = roundMoney(parts.reduce((s, p) => s + p.lineSubtotal, 0));
    const tax = roundMoney(parts.reduce((s, p) => s + p.lineTax, 0));
    const gross = roundMoney(parts.reduce((s, p) => s + p.lineTotal, 0));
    const disc = roundMoney(Math.max(0, Math.min(discount, gross)));
    const total = roundMoney(gross - disc);
    return {
        subtotal,
        tax,
        cgst: roundMoney(tax / 2),
        sgst: roundMoney(tax / 2),
        discount: disc,
        gross,
        total,
    };
}
/** Discount rupees from a percent of GST-inclusive gross. */
function discountAmountFromPercent(gross, percent) {
    const p = Math.max(0, Math.min(100, percent));
    return roundMoney((gross * p) / 100);
}
function calcOrderTotalsWithPercent(lines, discountPercent = 0) {
    const base = calcOrderTotals(lines, 0);
    const discount = discountAmountFromPercent(base.total, discountPercent);
    return calcOrderTotals(lines, discount);
}
function toLineInputs(lines) {
    return lines.map((line) => ({
        qty: line.qty ?? line.quantity ?? 0,
        unitPrice: line.unitPrice,
        gstRate: line.gstRate ?? 5,
        priceIncludesGst: line.priceIncludesGst !== false,
    }));
}
/** Whole-rupee amount the guest pays for these lines, GST included. */
function grossRupees(lines) {
    return roundRupee(lines.reduce((sum, line) => sum + calcLine(line).lineTotal, 0));
}
/** Whole-rupee snapshot for DB storage. Tip is added after discount. */
function toRupeeTotals(totals, tipAmount = 0) {
    const tip = roundRupee(Math.max(0, tipAmount || 0));
    return {
        taxable: roundRupee(totals.subtotal),
        cgst: roundRupee(totals.cgst),
        sgst: roundRupee(totals.sgst),
        discountAmount: roundRupee(totals.discount),
        tipAmount: tip,
        grossTotal: roundRupee(totals.gross),
        payableTotal: roundRupee(totals.total) + tip,
    };
}
function shopConfig() {
    return {
        name: process.env.SHOP_NAME?.trim() || 'The Cafe Good Vibes',
        address: process.env.SHOP_ADDRESS?.trim() || 'Bogadi · Mysuru',
        gstin: process.env.SHOP_GSTIN?.trim() || '',
        phone: process.env.SHOP_PHONE?.trim() || '',
        fssai: process.env.SHOP_FSSAI?.trim() || '',
        billPrefix: process.env.BILL_PREFIX?.trim() || 'GVC',
        upiId: process.env.SHOP_UPI_ID?.trim() || '9916087397-3@ybl',
        upiQrUrl: process.env.SHOP_UPI_QR_URL?.trim() || '/upi-qr.jpeg',
    };
}
async function nextBillNo(tx = prisma_1.prisma) {
    const prefix = shopConfig().billPrefix;
    const seq = await tx.billSequence.upsert({
        where: { id: 'default' },
        update: { nextValue: { increment: 1 } },
        create: { id: 'default', nextValue: 1 },
    });
    return `${prefix}-${String(seq.nextValue).padStart(5, '0')}`;
}
function parsePaymentMethod(raw) {
    const value = String(raw || '')
        .trim()
        .toUpperCase();
    if (value === 'CASH' || value === 'UPI' || value === 'CARD')
        return value;
    return null;
}
function parseSaleKind(raw) {
    const value = String(raw || '')
        .trim()
        .toUpperCase()
        .replace('-', '_');
    if (value === 'DINE_IN' || value === 'DINEIN' || value === 'DINE')
        return client_1.SaleKind.DINE_IN;
    if (value === 'TAKEAWAY' || value === 'TAKE_AWAY')
        return client_1.SaleKind.TAKEAWAY;
    return null;
}
function linesFromSessionOrders(orders) {
    const lines = [];
    for (const order of orders) {
        if (order.status === client_1.FoodOrderStatus.CANCELLED)
            continue;
        for (const item of order.items) {
            lines.push({
                name: item.name,
                description: [order.round ? `Round ${order.round}` : null, item.description || null]
                    .filter(Boolean)
                    .join(' · ') || null,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                lineTotal: item.lineTotal,
                gstRate: item.gstRate ?? 5,
                priceIncludesGst: item.priceIncludesGst !== false,
            });
        }
    }
    return lines;
}
function billPayloadFromSession(session) {
    const shop = shopConfig();
    const lines = linesFromSessionOrders(session.orders);
    return {
        id: session.id,
        code: session.code,
        billNo: session.billNo,
        saleKind: session.saleKind === client_1.SaleKind.TAKEAWAY ? 'takeaway' : 'dine_in',
        tableNumber: session.tableNumber,
        customerName: session.customerName,
        customerPhone: session.customerPhone,
        discountPercent: session.discountPercent,
        discountAmount: session.discountAmount,
        tipAmount: session.tipAmount ?? 0,
        taxable: session.taxable,
        cgst: session.cgst,
        sgst: session.sgst,
        grossTotal: session.grossTotal,
        payableTotal: session.payableTotal,
        status: session.status.toLowerCase(),
        paidAt: session.paidAt?.toISOString() ?? null,
        voidedAt: session.voidedAt?.toISOString() ?? null,
        voidReason: session.voidReason,
        createdAt: session.createdAt.toISOString(),
        shop,
        payment: session.payment
            ? {
                method: session.payment.method.toLowerCase(),
                reference: session.payment.reference,
                amount: session.payment.amount,
                paidAt: session.payment.paidAt.toISOString(),
            }
            : null,
        lines,
    };
}
exports.billingSessionInclude = {
    payment: true,
    orders: {
        include: { items: true },
        orderBy: [{ round: 'asc' }, { createdAt: 'asc' }],
    },
};
