import { FoodOrderStatus, PaymentMethod, Prisma, SaleKind, TableSessionStatus } from '@prisma/client';
import { prisma } from './prisma';

export type LineInput = {
  qty: number;
  unitPrice: number;
  gstRate: number;
  /** When false, unit price is exclusive and GST is added on top. Default true. */
  priceIncludesGst?: boolean;
};

export type LineTotals = {
  lineSubtotal: number;
  lineTax: number;
  lineTotal: number;
  cgst: number;
  sgst: number;
};

export type OrderTotals = {
  subtotal: number;
  tax: number;
  cgst: number;
  sgst: number;
  discount: number;
  gross: number;
  total: number;
};

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Round to nearest whole rupee for cafe Int money storage. */
export function roundRupee(n: number): number {
  return Math.round(n + Number.EPSILON);
}

/**
 * GST-inclusive (default): tax is extracted from the menu/MRP price.
 * GST-exclusive: tax is added on top of the unit price at billing.
 */
export function calcLine(input: LineInput): LineTotals {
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

export function calcOrderTotals(lines: LineInput[], discount = 0): OrderTotals {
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
export function discountAmountFromPercent(gross: number, percent: number): number {
  const p = Math.max(0, Math.min(100, percent));
  return roundMoney((gross * p) / 100);
}

export function calcOrderTotalsWithPercent(lines: LineInput[], discountPercent = 0): OrderTotals {
  const base = calcOrderTotals(lines, 0);
  const discount = discountAmountFromPercent(base.total, discountPercent);
  return calcOrderTotals(lines, discount);
}

export function toLineInputs(
  lines: Array<{
    quantity?: number;
    qty?: number;
    unitPrice: number;
    gstRate?: number | null;
    priceIncludesGst?: boolean | null;
  }>,
): LineInput[] {
  return lines.map((line) => ({
    qty: line.qty ?? line.quantity ?? 0,
    unitPrice: line.unitPrice,
    gstRate: line.gstRate ?? 5,
    priceIncludesGst: line.priceIncludesGst !== false,
  }));
}

/** Whole-rupee amount the guest pays for these lines, GST included. */
export function grossRupees(lines: LineInput[]): number {
  return roundRupee(lines.reduce((sum, line) => sum + calcLine(line).lineTotal, 0));
}

/** Whole-rupee snapshot for DB storage. Tip is added after discount. */
export function toRupeeTotals(totals: OrderTotals, tipAmount = 0) {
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

export function shopConfig() {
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

export async function nextBillNo(tx: Prisma.TransactionClient = prisma): Promise<string> {
  const prefix = shopConfig().billPrefix;
  const seq = await tx.billSequence.upsert({
    where: { id: 'default' },
    update: { nextValue: { increment: 1 } },
    create: { id: 'default', nextValue: 1 },
  });
  return `${prefix}-${String(seq.nextValue).padStart(5, '0')}`;
}

export function parsePaymentMethod(raw: string): PaymentMethod | null {
  const value = String(raw || '')
    .trim()
    .toUpperCase();
  if (value === 'CASH' || value === 'UPI' || value === 'CARD') return value as PaymentMethod;
  return null;
}

export function parseSaleKind(raw: string): SaleKind | null {
  const value = String(raw || '')
    .trim()
    .toUpperCase()
    .replace('-', '_');
  if (value === 'DINE_IN' || value === 'DINEIN' || value === 'DINE') return SaleKind.DINE_IN;
  if (value === 'TAKEAWAY' || value === 'TAKE_AWAY') return SaleKind.TAKEAWAY;
  return null;
}

export type BillLine = {
  name: string;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  gstRate: number;
  priceIncludesGst: boolean;
};

export function linesFromSessionOrders(
  orders: Array<{
    status: FoodOrderStatus;
    round?: number | null;
    items: Array<{
      name: string;
      description?: string | null;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
      gstRate?: number | null;
      priceIncludesGst?: boolean | null;
    }>;
  }>,
): BillLine[] {
  const lines: BillLine[] = [];
  for (const order of orders) {
    if (order.status === FoodOrderStatus.CANCELLED) continue;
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

export function billPayloadFromSession(
  session: {
    id: string;
    code: string;
    billNo: string | null;
    saleKind: SaleKind;
    tableNumber: number | null;
    customerName: string | null;
    customerPhone: string | null;
    discountPercent: number;
    discountAmount: number;
    tipAmount?: number;
    taxable: number;
    cgst: number;
    sgst: number;
    grossTotal: number;
    payableTotal: number;
    status: TableSessionStatus;
    paidAt: Date | null;
    voidedAt: Date | null;
    voidReason: string | null;
    createdAt: Date;
    payment?: {
      method: PaymentMethod;
      reference: string | null;
      amount: number;
      paidAt: Date;
    } | null;
    orders: Array<{
      status: FoodOrderStatus;
      round?: number | null;
      items: Array<{
        name: string;
        description?: string | null;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        gstRate?: number | null;
        priceIncludesGst?: boolean | null;
      }>;
    }>;
  },
) {
  const shop = shopConfig();
  const lines = linesFromSessionOrders(session.orders);
  return {
    id: session.id,
    code: session.code,
    billNo: session.billNo,
    saleKind: session.saleKind === SaleKind.TAKEAWAY ? 'takeaway' : 'dine_in',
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

export const billingSessionInclude = {
  payment: true,
  orders: {
    include: { items: true },
    orderBy: [{ round: 'asc' as const }, { createdAt: 'asc' as const }],
  },
} satisfies Prisma.TableSessionInclude;
