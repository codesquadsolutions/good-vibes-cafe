/**
 * Bring an existing database's menu in line with DEFAULT_MENU (bootstrap.ts).
 *
 *   npm run db:sync-menu              apply
 *   npm run db:sync-menu -- --dry-run preview only
 *
 * Items are matched by name (or an alias) so ids, catalog keys, stock links and
 * sold-out flags survive. Items no longer on the menu are hidden (active=false),
 * never deleted, so past orders and bills keep their lines.
 */
import dotenv from 'dotenv';
import path from 'path';
import { DEFAULT_MENU, RETIRED_MENU_CATEGORY_SLUGS, menuItemKey } from '../src/lib/bootstrap';
import { prisma } from '../src/lib/prisma';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const dryRun = process.argv.includes('--dry-run');
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function main() {
  const managedSlugs = new Set([
    ...DEFAULT_MENU.map((c) => c.slug),
    ...RETIRED_MENU_CATEGORY_SLUGS,
  ]);
  const items = await prisma.menuItem.findMany({
    include: { category: { select: { slug: true } } },
    orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
  });
  const claimed = new Set<string>();
  /** "slug|name" pairs each category will claim itself, so another category can't take them first. */
  const reserved = new Set(
    DEFAULT_MENU.flatMap((c) =>
      c.items.flatMap((i) => [i.name, ...(i.aliases || [])].map((n) => `${c.slug}|${norm(n)}`)),
    ),
  );
  const stats = { created: 0, updated: 0, hidden: 0 };
  const usedKeys = new Set(items.map((i) => i.catalogKey).filter((k): k is string => Boolean(k)));
  /** Keep an existing catalogKey (admin may have linked it); otherwise derive a free one. */
  function keyFor(name: string, catSlug: string, current?: string | null) {
    if (current) return current;
    for (const key of [menuItemKey(name), menuItemKey(`${catSlug} ${name}`)]) {
      if (!usedKeys.has(key)) {
        usedKeys.add(key);
        return key;
      }
    }
    return null;
  }

  for (const cat of DEFAULT_MENU) {
    const existingCat = await prisma.menuCategory.findUnique({ where: { slug: cat.slug } });
    const catData = {
      name: cat.name,
      groupName: cat.groupName || null,
      note: cat.note || null,
      sortOrder: cat.sortOrder,
      active: true,
    };
    let categoryId = existingCat?.id ?? null;
    if (!dryRun) {
      const row = await prisma.menuCategory.upsert({
        where: { slug: cat.slug },
        update: catData,
        create: { slug: cat.slug, ...catData },
      });
      categoryId = row.id;
    }
    console.log(`\n${existingCat ? 'Category' : 'NEW category'}: ${cat.name} (${cat.slug})`);

    for (const [index, item] of cat.items.entries()) {
      const names = new Set([item.name, ...(item.aliases || [])].map(norm));
      const candidates = items.filter((i) => !claimed.has(i.id) && names.has(norm(i.name)));
      const movable = candidates.filter((i) => !reserved.has(`${i.category.slug}|${norm(i.name)}`));
      const match =
        candidates.find((i) => i.category.slug === cat.slug) ??
        movable.find((i) => managedSlugs.has(i.category.slug)) ??
        movable[0];

      const data = {
        name: item.name,
        price: item.price ?? null,
        note: item.note || null,
        ...(item.options ? { options: item.options } : {}),
        sortOrder: index + 1,
        active: true,
      };

      if (match) {
        claimed.add(match.id);
        const changes: string[] = [];
        if (match.name !== item.name) changes.push(`renamed from "${match.name}"`);
        if (match.price !== data.price) changes.push(`₹${match.price ?? '-'} → ₹${data.price ?? '-'}`);
        if (match.category.slug !== cat.slug) changes.push(`moved from ${match.category.slug}`);
        if (!match.active) changes.push('re-shown');
        const catalogKey = keyFor(item.name, cat.slug, match.catalogKey);
        if (catalogKey !== match.catalogKey) changes.push(`key ${catalogKey}`);
        console.log(`  ${changes.length ? '~' : '='} ${item.name}${changes.length ? `  (${changes.join(', ')})` : ''}`);
        if (!dryRun && categoryId) {
          await prisma.menuItem.update({
            where: { id: match.id },
            data: { ...data, categoryId, catalogKey },
          });
        }
        stats.updated += 1;
      } else {
        const catalogKey = keyFor(item.name, cat.slug);
        console.log(`  + ${item.name}  ₹${data.price ?? '-'}`);
        if (!dryRun && categoryId) {
          await prisma.menuItem.create({
            data: { ...data, categoryId, catalogKey, gstRate: 5, priceIncludesGst: false },
          });
        }
        stats.created += 1;
      }
    }
  }

  const leftovers = items.filter(
    (i) => !claimed.has(i.id) && i.active && managedSlugs.has(i.category.slug),
  );
  if (leftovers.length) console.log('\nHidden (no longer on the menu):');
  for (const item of leftovers) {
    console.log(`  - ${item.name}  (${item.category.slug})`);
    if (!dryRun) await prisma.menuItem.update({ where: { id: item.id }, data: { active: false } });
    stats.hidden += 1;
  }

  for (const slug of RETIRED_MENU_CATEGORY_SLUGS) {
    const cat = await prisma.menuCategory.findUnique({ where: { slug } });
    if (!cat?.active) continue;
    console.log(`\nRetired category hidden: ${cat.name} (${slug})`);
    if (!dryRun) await prisma.menuCategory.update({ where: { id: cat.id }, data: { active: false } });
  }

  console.log(
    `\n${dryRun ? '[dry run] would apply' : 'Applied'}: ${stats.updated} matched, ${stats.created} added, ${stats.hidden} hidden.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
