import { Prisma, StockItem } from '@prisma/client';

type Db = Prisma.TransactionClient;

export type StockUse = { stockItemId: string; amount: number };

export function isOutOfStock(
  item: { stockItemId: string | null; stockPerUnit: number; stockItem?: Pick<StockItem, 'onHand' | 'active'> | null },
) {
  if (!item.stockItemId || !item.stockItem || item.stockItem.active === false) return false;
  return item.stockItem.onHand < Math.max(item.stockPerUnit || 0, 0.0001);
}

export function isLowStock(item: Pick<StockItem, 'onHand' | 'reorderLevel'>) {
  return item.onHand <= item.reorderLevel;
}

/**
 * Draw stock down for an order. Returns items that crossed their reorder level
 * so the caller can raise a low-stock alert after the transaction commits.
 */
export async function deductStockForOrder(
  tx: Db,
  orderId: string,
  uses: StockUse[],
  createdBy?: string | null,
) {
  const totals = new Map<string, number>();
  for (const use of uses) {
    if (!use.stockItemId || !(use.amount > 0)) continue;
    totals.set(use.stockItemId, (totals.get(use.stockItemId) || 0) + use.amount);
  }
  const crossed: StockItem[] = [];
  for (const [stockItemId, amount] of totals) {
    const before = await tx.stockItem.findUnique({ where: { id: stockItemId } });
    if (!before) continue;
    const after = await tx.stockItem.update({
      where: { id: stockItemId },
      data: { onHand: { decrement: amount } },
    });
    await tx.stockMovement.create({
      data: {
        stockItemId,
        delta: -amount,
        reason: 'sale',
        refType: 'food_order',
        refId: orderId,
        createdBy: createdBy || null,
      },
    });
    if (!isLowStock(before) && isLowStock(after)) crossed.push(after);
  }
  return crossed;
}

/** Put back whatever an order drew down. Safe to call more than once. */
export async function reverseStockForOrders(tx: Db, orderIds: string[], createdBy?: string | null) {
  if (!orderIds.length) return;
  const movements = await tx.stockMovement.findMany({
    where: { refType: 'food_order', refId: { in: orderIds } },
  });
  const net = new Map<string, number>();
  for (const m of movements) {
    const key = `${m.refId}|${m.stockItemId}`;
    net.set(key, (net.get(key) || 0) + m.delta);
  }
  for (const [key, delta] of net) {
    if (delta >= 0) continue;
    const [refId, stockItemId] = key.split('|');
    await tx.stockItem.update({
      where: { id: stockItemId },
      data: { onHand: { increment: -delta } },
    });
    await tx.stockMovement.create({
      data: {
        stockItemId,
        delta: -delta,
        reason: 'sale_reversal',
        refType: 'food_order',
        refId,
        createdBy: createdBy || null,
      },
    });
  }
}

/**
 * Put back stock for one removed order line. Restores only what this order
 * still has drawn down, so a later cancel cannot restock the same units twice.
 */
export async function restockOrderLine(
  tx: Db,
  opts: {
    orderId: string;
    catalogKey?: string | null;
    quantity: number;
    createdBy?: string | null;
  },
) {
  const key = String(opts.catalogKey || '').trim();
  if (!key || !(opts.quantity > 0)) return;
  const menu = await tx.menuItem.findFirst({
    where: { OR: [{ catalogKey: key }, { id: key }] },
    select: { stockItemId: true, stockPerUnit: true },
  });
  if (!menu?.stockItemId) return;
  const requested = (menu.stockPerUnit || 0) * opts.quantity;
  if (!(requested > 0)) return;

  const movements = await tx.stockMovement.findMany({
    where: { refType: 'food_order', refId: opts.orderId, stockItemId: menu.stockItemId },
    select: { delta: true },
  });
  const net = movements.reduce((sum, m) => sum + m.delta, 0);
  if (!(net < 0)) return;
  const amount = Math.min(requested, -net);

  await tx.stockItem.update({
    where: { id: menu.stockItemId },
    data: { onHand: { increment: amount } },
  });
  await tx.stockMovement.create({
    data: {
      stockItemId: menu.stockItemId,
      delta: amount,
      reason: 'sale_reversal',
      refType: 'food_order',
      refId: opts.orderId,
      createdBy: opts.createdBy || null,
    },
  });
}

export function serializeStockItem(
  item: StockItem & { menuItems?: Array<{ id: string; name: string; stockPerUnit: number }> },
) {
  return {
    id: item.id,
    name: item.name,
    unit: item.unit,
    onHand: item.onHand,
    reorderLevel: item.reorderLevel,
    active: item.active,
    low: item.active && isLowStock(item),
    out: item.active && item.onHand <= 0,
    menuItems: (item.menuItems || []).map((m) => ({
      id: m.id,
      name: m.name,
      stockPerUnit: m.stockPerUnit,
    })),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}
