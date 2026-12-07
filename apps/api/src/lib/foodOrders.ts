import { FoodOrderMode, FoodOrderStatus, Prisma } from '@prisma/client';
import { prisma } from './prisma';

export const ACTIVE_KITCHEN_STATUSES: FoodOrderStatus[] = [
  FoodOrderStatus.SENT,
  FoodOrderStatus.PREPARING,
  FoodOrderStatus.READY,
];

export function serializeFoodOrder(
  order: Prisma.FoodOrderGetPayload<{ include: { items: true } }>,
) {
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
    adminNotes: order.adminNotes,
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
    })),
  };
}

export async function nextFoodOrderNumber(tx: Prisma.TransactionClient = prisma) {
  const last = await tx.foodOrder.aggregate({ _max: { number: true } });
  return (last._max.number || 356) + 1;
}

export function parseFoodOrderMode(raw: string): FoodOrderMode | null {
  const value = String(raw || '').trim().toUpperCase();
  if (value === 'DINE' || value === 'PICKUP' || value === 'DELIVERY') {
    return value as FoodOrderMode;
  }
  return null;
}

export function parseFoodOrderStatus(raw: string): FoodOrderStatus | null {
  const value = String(raw || '').trim().toUpperCase();
  if (
    value === 'SENT' ||
    value === 'PREPARING' ||
    value === 'READY' ||
    value === 'SERVED' ||
    value === 'CANCELLED'
  ) {
    return value as FoodOrderStatus;
  }
  return null;
}

export function statusTimestamps(
  next: FoodOrderStatus,
  now = new Date(),
): Partial<{
  preparingAt: Date | null;
  readyAt: Date | null;
  servedAt: Date | null;
  cancelledAt: Date | null;
}> {
  switch (next) {
    case FoodOrderStatus.PREPARING:
      return { preparingAt: now, cancelledAt: null };
    case FoodOrderStatus.READY:
      return { readyAt: now, cancelledAt: null };
    case FoodOrderStatus.SERVED:
      return { servedAt: now, cancelledAt: null };
    case FoodOrderStatus.CANCELLED:
      return { cancelledAt: now };
    case FoodOrderStatus.SENT:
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
export function cafeToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function startOfCafeDayUtc(dateYmd = cafeToday()): Date {
  // Midnight IST = previous day 18:30 UTC
  return new Date(`${dateYmd}T00:00:00+05:30`);
}
