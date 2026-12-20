"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GST_PACK_FILES = void 0;
exports.toCsv = toCsv;
exports.buildMonthlyGstPack = buildMonthlyGstPack;
const client_1 = require("@prisma/client");
const prisma_1 = require("./prisma");
const time_1 = require("./time");
const billing_1 = require("./billing");
const PLACE_OF_SUPPLY = process.env.GST_PLACE_OF_SUPPLY?.trim() || '29-Karnataka';
function csvEscape(value) {
    const s = String(value ?? '');
    if (/[",\n]/.test(s))
        return `"${s.replace(/"/g, '""')}"`;
    return s;
}
function toCsv(headers, rows) {
    return [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n');
}
exports.GST_PACK_FILES = [
    'gstr1-b2cs.csv',
    'gstr1-documents.csv',
    'gstr3b-summary.csv',
    'bills.csv',
    'SUMMARY.txt',
];
async function buildMonthlyGstPack(year, month) {
    const { period, start, endExclusive, from, to } = (0, time_1.istMonthBounds)(year, month);
    const shop = (0, billing_1.shopConfig)();
    const [sessions, voided] = await Promise.all([
        prisma_1.prisma.tableSession.findMany({
            where: {
                status: { in: [client_1.TableSessionStatus.PAID, client_1.TableSessionStatus.CLOSED] },
                paidAt: { gte: start, lt: endExclusive },
            },
            include: { payment: true, orders: { include: { items: true } } },
            orderBy: [{ paidAt: 'asc' }],
        }),
        prisma_1.prisma.tableSession.findMany({
            where: {
                status: client_1.TableSessionStatus.VOIDED,
                billNo: { not: null },
                voidedAt: { gte: start, lt: endExclusive },
            },
            select: { billNo: true },
        }),
    ]);
    const bills = [];
    const rateBuckets = new Map();
    let taxable = 0;
    let cgst = 0;
    let sgst = 0;
    let discounts = 0;
    let tips = 0;
    let payable = 0;
    for (const session of sessions) {
        const ratesUsed = new Set();
        for (const order of session.orders) {
            if (order.status === client_1.FoodOrderStatus.CANCELLED)
                continue;
            for (const item of order.items) {
                const rate = item.gstRate ?? 5;
                const line = (0, billing_1.calcLine)({
                    qty: item.quantity,
                    unitPrice: item.unitPrice,
                    gstRate: rate,
                    priceIncludesGst: item.priceIncludesGst !== false,
                });
                const bucket = rateBuckets.get(rate) || { taxable: 0, cgst: 0, sgst: 0, invoiceCount: 0 };
                bucket.taxable += line.lineSubtotal;
                bucket.cgst += line.cgst;
                bucket.sgst += line.sgst;
                rateBuckets.set(rate, bucket);
                ratesUsed.add(rate);
            }
        }
        for (const rate of ratesUsed)
            rateBuckets.get(rate).invoiceCount += 1;
        const row = {
            billNo: session.billNo || session.code,
            date: (0, time_1.istYmd)(session.paidAt || session.createdAt),
            saleKind: session.saleKind === 'TAKEAWAY' ? 'takeaway' : 'dine_in',
            table: session.tableNumber != null ? String(session.tableNumber) : '',
            customer: session.customerName || '',
            taxable: session.taxable,
            cgst: session.cgst,
            sgst: session.sgst,
            discount: session.discountAmount,
            tip: session.tipAmount,
            gross: session.grossTotal,
            payable: session.payableTotal,
            payment: session.payment ? session.payment.method.toLowerCase() : '',
        };
        bills.push(row);
        taxable += row.taxable;
        cgst += row.cgst;
        sgst += row.sgst;
        discounts += row.discount;
        tips += row.tip;
        payable += row.payable;
    }
    const b2cs = [...rateBuckets.entries()]
        .map(([rate, v]) => ({
        type: 'B2CS',
        placeOfSupply: PLACE_OF_SUPPLY,
        rate,
        taxableValue: Math.round(v.taxable),
        cgst: Math.round(v.cgst),
        sgst: Math.round(v.sgst),
        invoiceCount: v.invoiceCount,
    }))
        .sort((a, b) => a.rate - b.rate);
    const numbered = bills.map((b) => b.billNo).sort();
    const documents = {
        nature: 'Invoices for outward supply',
        from: numbered[0] || '',
        to: numbered[numbered.length - 1] || '',
        totalNumber: bills.length + voided.length,
        cancelled: voided.length,
        net: bills.length,
    };
    const gstr3b = {
        outwardTaxable: {
            section: '3.1(a)',
            label: 'Outward taxable supplies (other than zero rated, nil rated and exempted)',
            taxableValue: Math.round(taxable),
            integratedTax: 0,
            centralTax: Math.round(cgst),
            stateTax: Math.round(sgst),
            cess: 0,
        },
        discountsRecorded: Math.round(discounts),
        tipsRecorded: Math.round(tips),
    };
    const billHeaders = [
        'bill_no',
        'date',
        'sale_kind',
        'table',
        'customer',
        'taxable',
        'cgst',
        'sgst',
        'discount',
        'tip',
        'gross',
        'payable',
        'payment',
    ];
    const summaryText = [
        `${shop.name} — monthly GST working papers`,
        `GSTIN: ${shop.gstin || '(not set — add SHOP_GSTIN)'}`,
        `Period (IST): ${period} (${from} → ${to})`,
        '',
        '=== GSTR-1 (B2C small, by rate) ===',
        ...(b2cs.length
            ? b2cs.map((r) => `B2CS @ ${r.rate}% · taxable ₹${r.taxableValue} · CGST ₹${r.cgst} · SGST ₹${r.sgst} · invoices ${r.invoiceCount}`)
            : ['No paid bills this month.']),
        `Documents issued: ${documents.totalNumber} (${documents.from || '—'} → ${documents.to || '—'}), cancelled ${documents.cancelled}`,
        '',
        '=== GSTR-3B ===',
        `3.1(a) taxable ₹${gstr3b.outwardTaxable.taxableValue} · CGST ₹${gstr3b.outwardTaxable.centralTax} · SGST ₹${gstr3b.outwardTaxable.stateTax}`,
        `Bill discounts recorded: ₹${gstr3b.discountsRecorded} · Tips recorded: ₹${gstr3b.tipsRecorded}`,
        '',
        'These are working papers for your CA — not a substitute for the official GSTR JSON upload.',
        'Tax is taken from each bill as printed. Confirm treatment of discounts and tips with your accountant.',
    ].join('\n');
    const files = {
        'gstr1-b2cs.csv': toCsv(['type', 'place_of_supply', 'rate', 'taxable_value', 'cgst', 'sgst', 'invoice_count'], b2cs.map((r) => [r.type, r.placeOfSupply, r.rate, r.taxableValue, r.cgst, r.sgst, r.invoiceCount])),
        'gstr1-documents.csv': toCsv(['nature', 'from', 'to', 'total_number', 'cancelled', 'net_issued'], [[documents.nature, documents.from, documents.to, documents.totalNumber, documents.cancelled, documents.net]]),
        'gstr3b-summary.csv': toCsv(['section', 'label', 'taxable_value', 'igst', 'cgst', 'sgst', 'cess'], [
            [
                gstr3b.outwardTaxable.section,
                gstr3b.outwardTaxable.label,
                gstr3b.outwardTaxable.taxableValue,
                0,
                gstr3b.outwardTaxable.centralTax,
                gstr3b.outwardTaxable.stateTax,
                0,
            ],
        ]),
        'bills.csv': toCsv(billHeaders, bills.map((b) => [
            b.billNo,
            b.date,
            b.saleKind,
            b.table,
            b.customer,
            b.taxable,
            b.cgst,
            b.sgst,
            b.discount,
            b.tip,
            b.gross,
            b.payable,
            b.payment,
        ])),
        'SUMMARY.txt': summaryText,
    };
    return {
        shop: { name: shop.name, gstin: shop.gstin },
        period,
        year,
        month,
        from,
        to,
        totals: {
            bills: bills.length,
            taxable: Math.round(taxable),
            cgst: Math.round(cgst),
            sgst: Math.round(sgst),
            tax: Math.round(cgst + sgst),
            discounts: Math.round(discounts),
            tips: Math.round(tips),
            payable: Math.round(payable),
        },
        gstr1: { b2cs, documents },
        gstr3b,
        bills,
        files: Object.fromEntries(exports.GST_PACK_FILES.map((name) => [name, { name, bytes: Buffer.byteLength(files[name], 'utf8') }])),
        fileContents: files,
        generatedAt: new Date().toISOString(),
    };
}
