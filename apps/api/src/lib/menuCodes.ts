import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;
type CategoryCodes = { id: string; items: { id: string; code: number | null }[] };

async function loadCategoryCodes(db: Db): Promise<CategoryCodes[]> {
  return db.menuCategory.findMany({
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      items: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, code: true } },
    },
  });
}

function usedCodes(categories: CategoryCodes[]) {
  const used = new Set<number>();
  for (const cat of categories) for (const item of cat.items) if (item.code != null) used.add(item.code);
  return used;
}

/**
 * A category keeps the hundred-block most of its items already use (Burgers 1xx, Sandwich 2xx).
 * A category with no numbers yet takes its menu position, or the next block nobody uses.
 */
function pickCode(categories: CategoryCodes[], categoryId: string, used: Set<number>): number {
  const index = Math.max(0, categories.findIndex((c) => c.id === categoryId));
  const own = categories[index]?.items.map((i) => i.code).filter((c): c is number => c != null) ?? [];

  let block: number;
  if (own.length) {
    const counts = new Map<number, number>();
    for (const code of own) counts.set(Math.floor(code / 100), (counts.get(Math.floor(code / 100)) || 0) + 1);
    block = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  } else {
    const takenBlocks = new Set([...used].map((c) => Math.floor(c / 100)));
    block = index + 1;
    while (takenBlocks.has(block)) block++;
  }

  for (let n = block * 100 + 1; n <= 99999; n++) {
    if (n % 100 !== 0 && !used.has(n)) return n;
  }
  throw new Error('No free menu item numbers left');
}

export async function nextMenuCode(categoryId: string, db: Db = prisma) {
  const categories = await loadCategoryCodes(db);
  return pickCode(categories, categoryId, usedCodes(categories));
}

/** Give every item without a number one, in menu order. Existing numbers never change. */
export async function assignMissingMenuCodes(db: Db = prisma) {
  const categories = await loadCategoryCodes(db);
  const used = usedCodes(categories);
  let assigned = 0;
  for (const cat of categories) {
    for (const item of cat.items) {
      if (item.code != null) continue;
      const code = pickCode(categories, cat.id, used);
      await db.menuItem.update({ where: { id: item.id }, data: { code } });
      item.code = code;
      used.add(code);
      assigned++;
    }
  }
  return assigned;
}
