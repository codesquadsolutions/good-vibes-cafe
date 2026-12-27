"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = __importDefault(require("crypto"));
const express_1 = require("express");
const razorpay_1 = __importDefault(require("razorpay"));
const zod_1 = require("zod");
const prisma_1 = require("../lib/prisma");
const foodOrders_1 = require("../lib/foodOrders");
const phoneAuth_1 = require("../lib/phoneAuth");
const qrOrders_1 = require("../lib/qrOrders");
const settings_1 = require("../lib/settings");
const router = (0, express_1.Router)();
const MIN_AMOUNT_PAISE = 100;
function razorpayKeys() {
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
    return keyId && keySecret ? { keyId, keySecret } : null;
}
let client = null;
function razorpay(keys) {
    if (!client)
        client = new razorpay_1.default({ key_id: keys.keyId, key_secret: keys.keySecret });
    return client;
}
/** Validates the cart like POST /orders, prices it server-side and opens a Razorpay order for that total. */
router.post('/create-order', async (req, res, next) => {
    try {
        const keys = razorpayKeys();
        if (!keys) {
            return res.status(503).json({ error: 'Online payment is not set up yet. Please pay at the counter.' });
        }
        const ordering = await (0, settings_1.qrOrderingState)();
        if (!ordering.open) {
            return res.status(503).json({ error: ordering.message, orderingPaused: true });
        }
        const data = qrOrders_1.createFoodOrderSchema.parse(req.body);
        const mode = (0, foodOrders_1.parseFoodOrderMode)(data.mode);
        if (!mode) {
            return res.status(400).json({ error: 'Invalid order mode' });
        }
        if (!(0, qrOrders_1.isPrepayOrder)(mode, data.tableNumber)) {
            return res.status(400).json({ error: 'Online payment is only for pickup and pre-booked dine-in orders' });
        }
        const check = await (0, phoneAuth_1.verifyPhoneToken)(req.get('authorization'));
        if (!check.ok) {
            return res.status(check.status).json({ error: check.error, otpRequired: check.otpRequired });
        }
        if (check.phone !== data.customerPhone) {
            return res.status(403).json({ error: 'Phone number does not match the verified number', otpRequired: true });
        }
        const priced = await (0, qrOrders_1.priceQrOrder)(data);
        if (!priced.ok)
            return res.status(priced.status).json(priced.body);
        const amount = priced.total * 100;
        if (amount < MIN_AMOUNT_PAISE) {
            return res.status(400).json({ error: 'Order total must be at least ₹1' });
        }
        let rzpOrder;
        try {
            rzpOrder = await razorpay(keys).orders.create({
                amount,
                currency: 'INR',
                receipt: `qr-${Date.now()}`,
                notes: { customerName: data.customerName, customerPhone: data.customerPhone, mode },
            });
        }
        catch (err) {
            const status = err?.statusCode;
            console.error('Razorpay order create failed', err);
            if (status === 401) {
                return res.status(401).json({ error: 'Payment gateway authentication failed' });
            }
            return res.status(500).json({ error: 'Could not start the payment. Please try again.' });
        }
        await prisma_1.prisma.onlinePayment.create({
            data: {
                razorpayOrderId: rzpOrder.id,
                amount,
                currency: rzpOrder.currency,
                customerPhone: data.customerPhone,
                orderPayload: {
                    ...data,
                    items: data.items.map((item, i) => ({ ...item, unitPrice: priced.lines[i].baseUnitPrice })),
                },
            },
        });
        res.status(201).json({
            order_id: rzpOrder.id,
            amount: Number(rzpOrder.amount),
            currency: rzpOrder.currency,
            key_id: keys.keyId,
        });
    }
    catch (err) {
        next(err);
    }
});
const verifySchema = zod_1.z.object({
    razorpay_order_id: zod_1.z.string().trim().min(1).max(64),
    razorpay_payment_id: zod_1.z.string().trim().min(1).max(64),
    razorpay_signature: zod_1.z.string().trim().min(1).max(256),
});
function signatureMatches(orderId, paymentId, signature, secret) {
    const expected = crypto_1.default.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    return a.length === b.length && crypto_1.default.timingSafeEqual(a, b);
}
class AlreadyClaimed extends Error {
}
async function placedOrderFor(foodOrderId) {
    const order = await prisma_1.prisma.foodOrder.findUnique({
        where: { id: foodOrderId },
        include: { items: true, session: { select: { id: true, code: true, status: true } } },
    });
    if (!order)
        return null;
    const session = order.sessionId
        ? await prisma_1.prisma.tableSession.findUnique({ where: { id: order.sessionId }, include: foodOrders_1.sessionInclude })
        : null;
    return { order: (0, foodOrders_1.serializeFoodOrder)(order), session: session ? (0, foodOrders_1.serializeTableSession)(session) : null };
}
/** Checks the Checkout signature, then sends the stored order to the kitchen. Safe to retry. */
router.post('/verify-payment', async (req, res, next) => {
    try {
        const keys = razorpayKeys();
        if (!keys) {
            return res.status(503).json({ error: 'Online payment is not set up yet' });
        }
        const parsed = verifySchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ error: 'Missing payment details' });
        }
        const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = parsed.data;
        if (!signatureMatches(orderId, paymentId, signature, keys.keySecret)) {
            return res.status(400).json({ error: 'Payment could not be verified' });
        }
        const payment = await prisma_1.prisma.onlinePayment.findUnique({ where: { razorpayOrderId: orderId } });
        if (!payment) {
            return res.status(404).json({ error: 'Payment not found' });
        }
        if (payment.foodOrderId) {
            const placed = await placedOrderFor(payment.foodOrderId);
            if (placed)
                return res.json({ ...placed, paymentId: payment.razorpayPaymentId });
        }
        const data = qrOrders_1.createFoodOrderSchema.parse(payment.orderPayload);
        const mode = (0, foodOrders_1.parseFoodOrderMode)(data.mode);
        // Already paid: price as at checkout and don't block on items that sold out since
        const priced = await (0, qrOrders_1.priceQrOrder)(data, { at: payment.createdAt, allowSoldOut: true });
        if (!priced.ok)
            return res.status(priced.status).json(priced.body);
        const paidNote = `PAID ONLINE ₹${payment.amount / 100} · Razorpay ${paymentId}`;
        try {
            const placed = await (0, qrOrders_1.placeQrOrder)(data, mode, priced.lines, {
                customerNote: [paidNote, data.customerNote].filter(Boolean).join('\n'),
                inTx: async (tx, foodOrderId) => {
                    const claimed = await tx.onlinePayment.updateMany({
                        where: { id: payment.id, foodOrderId: null },
                        data: { status: 'PAID', razorpayPaymentId: paymentId, paidAt: new Date(), foodOrderId },
                    });
                    if (!claimed.count)
                        throw new AlreadyClaimed();
                },
            });
            res.status(201).json({ ...placed, paymentId });
        }
        catch (err) {
            if (!(err instanceof AlreadyClaimed))
                throw err;
            // A parallel retry placed it first
            const fresh = await prisma_1.prisma.onlinePayment.findUnique({ where: { id: payment.id } });
            const placed = fresh?.foodOrderId ? await placedOrderFor(fresh.foodOrderId) : null;
            if (!placed)
                return res.status(409).json({ error: 'Payment is already being processed' });
            res.json({ ...placed, paymentId });
        }
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
