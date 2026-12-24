import crypto from 'crypto';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import Razorpay from 'razorpay';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { parseFoodOrderMode, serializeFoodOrder, serializeTableSession, sessionInclude } from '../lib/foodOrders';
import { verifyPhoneToken } from '../lib/phoneAuth';
import {
  createFoodOrderSchema,
  isPrepayOrder,
  placeQrOrder,
  priceQrOrder,
} from '../lib/qrOrders';
import { isQrOrderingEnabled, QR_ORDERING_PAUSED_MESSAGE } from '../lib/settings';

const router = Router();

const MIN_AMOUNT_PAISE = 100;

function razorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  return keyId && keySecret ? { keyId, keySecret } : null;
}

let client: Razorpay | null = null;
function razorpay(keys: { keyId: string; keySecret: string }) {
  if (!client) client = new Razorpay({ key_id: keys.keyId, key_secret: keys.keySecret });
  return client;
}

/** Validates the cart like POST /orders, prices it server-side and opens a Razorpay order for that total. */
router.post('/create-order', async (req, res, next) => {
  try {
    const keys = razorpayKeys();
    if (!keys) {
      return res.status(503).json({ error: 'Online payment is not set up yet. Please pay at the counter.' });
    }
    if (!(await isQrOrderingEnabled())) {
      return res.status(503).json({ error: QR_ORDERING_PAUSED_MESSAGE, orderingPaused: true });
    }

    const data = createFoodOrderSchema.parse(req.body);
    const mode = parseFoodOrderMode(data.mode);
    if (!mode) {
      return res.status(400).json({ error: 'Invalid order mode' });
    }
    if (!isPrepayOrder(mode, data.tableNumber)) {
      return res.status(400).json({ error: 'Online payment is only for pickup and pre-booked dine-in orders' });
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

    const amount = priced.total * 100;
    if (amount < MIN_AMOUNT_PAISE) {
      return res.status(400).json({ error: 'Order total must be at least ₹1' });
    }

    let rzpOrder: { id: string; amount: number | string; currency: string };
    try {
      rzpOrder = await razorpay(keys).orders.create({
        amount,
        currency: 'INR',
        receipt: `qr-${Date.now()}`,
        notes: { customerName: data.customerName, customerPhone: data.customerPhone, mode },
      });
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode;
      console.error('Razorpay order create failed', err);
      if (status === 401) {
        return res.status(401).json({ error: 'Payment gateway authentication failed' });
      }
      return res.status(500).json({ error: 'Could not start the payment. Please try again.' });
    }

    await prisma.onlinePayment.create({
      data: {
        razorpayOrderId: rzpOrder.id,
        amount,
        currency: rzpOrder.currency,
        customerPhone: data.customerPhone,
        orderPayload: {
          ...data,
          items: data.items.map((item, i) => ({ ...item, unitPrice: priced.lines[i].baseUnitPrice })),
        } as unknown as Prisma.InputJsonValue,
      },
    });

    res.status(201).json({
      order_id: rzpOrder.id,
      amount: Number(rzpOrder.amount),
      currency: rzpOrder.currency,
      key_id: keys.keyId,
    });
  } catch (err) {
    next(err);
  }
});

const verifySchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(64),
  razorpay_payment_id: z.string().trim().min(1).max(64),
  razorpay_signature: z.string().trim().min(1).max(256),
});

function signatureMatches(orderId: string, paymentId: string, signature: string, secret: string) {
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

class AlreadyClaimed extends Error {}

async function placedOrderFor(foodOrderId: string) {
  const order = await prisma.foodOrder.findUnique({
    where: { id: foodOrderId },
    include: { items: true, session: { select: { id: true, code: true, status: true } } },
  });
  if (!order) return null;
  const session = order.sessionId
    ? await prisma.tableSession.findUnique({ where: { id: order.sessionId }, include: sessionInclude })
    : null;
  return { order: serializeFoodOrder(order), session: session ? serializeTableSession(session) : null };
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
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } =
      parsed.data;

    if (!signatureMatches(orderId, paymentId, signature, keys.keySecret)) {
      return res.status(400).json({ error: 'Payment could not be verified' });
    }

    const payment = await prisma.onlinePayment.findUnique({ where: { razorpayOrderId: orderId } });
    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }
    if (payment.foodOrderId) {
      const placed = await placedOrderFor(payment.foodOrderId);
      if (placed) return res.json({ ...placed, paymentId: payment.razorpayPaymentId });
    }

    const data = createFoodOrderSchema.parse(payment.orderPayload);
    const mode = parseFoodOrderMode(data.mode)!;
    // Already paid: price as at checkout and don't block on items that sold out since
    const priced = await priceQrOrder(data, { at: payment.createdAt, allowSoldOut: true });
    if (!priced.ok) return res.status(priced.status).json(priced.body);

    const paidNote = `PAID ONLINE ₹${payment.amount / 100} · Razorpay ${paymentId}`;
    try {
      const placed = await placeQrOrder(data, mode, priced.lines, {
        customerNote: [paidNote, data.customerNote].filter(Boolean).join('\n'),
        inTx: async (tx, foodOrderId) => {
          const claimed = await tx.onlinePayment.updateMany({
            where: { id: payment.id, foodOrderId: null },
            data: { status: 'PAID', razorpayPaymentId: paymentId, paidAt: new Date(), foodOrderId },
          });
          if (!claimed.count) throw new AlreadyClaimed();
        },
      });
      res.status(201).json({ ...placed, paymentId });
    } catch (err) {
      if (!(err instanceof AlreadyClaimed)) throw err;
      // A parallel retry placed it first
      const fresh = await prisma.onlinePayment.findUnique({ where: { id: payment.id } });
      const placed = fresh?.foodOrderId ? await placedOrderFor(fresh.foodOrderId) : null;
      if (!placed) return res.status(409).json({ error: 'Payment is already being processed' });
      res.json({ ...placed, paymentId });
    }
  } catch (err) {
    next(err);
  }
});

export default router;
