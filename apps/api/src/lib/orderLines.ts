import { prisma } from './prisma';
import { isOutOfStock } from './stock';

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
} as const;

export type MenuLookupRow = {
  id: string;
  name: string;
  price: number | null;
  options: unknown;
  catalogKey: string | null;
  gstRate: number;
  priceIncludesGst: boolean;
  available: boolean;
  stockItemId: string | null;
  stockPerUnit: number;
  active: boolean;
  stockItem: { onHand: number; active: boolean } | null;
  category: { slug: string; active: boolean } | null;
};

/** Menu rows keyed by id and by catalogKey, for pricing / GST / stock on order lines. */
export async function lookupMenuRows(opts: { ids?: string[]; catalogKeys?: string[] }) {
  const ids = [...new Set((opts.ids || []).filter(Boolean))];
  const keys = [...new Set((opts.catalogKeys || []).filter(Boolean))];
  const byId = new Map<string, MenuLookupRow>();
  const byKey = new Map<string, MenuLookupRow>();
  if (!ids.length && !keys.length) return { byId, byKey };
  const rows = (await prisma.menuItem.findMany({
    where: {
      OR: [
        ...(ids.length ? [{ id: { in: ids } }] : []),
        ...(keys.length ? [{ catalogKey: { in: keys } }] : []),
      ],
    },
    select: menuSelect,
  })) as MenuLookupRow[];
  for (const row of rows) {
    byId.set(row.id, row);
    if (row.catalogKey) byKey.set(row.catalogKey, row);
  }
  return { byId, byKey };
}

export function stockUsesFor(
  lines: Array<{ quantity: number; menu: MenuLookupRow | null | undefined }>,
) {
  return lines
    .filter((l) => l.menu?.stockItemId)
    .map((l) => ({
      stockItemId: l.menu!.stockItemId as string,
      amount: (l.menu!.stockPerUnit || 0) * l.quantity,
    }));
}

export function outOfStockRows(rows: Array<MenuLookupRow | null | undefined>) {
  const seen = new Set<string>();
  const out: MenuLookupRow[] = [];
  for (const row of rows) {
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    if (isOutOfStock(row)) out.push(row);
  }
  return out;
}
