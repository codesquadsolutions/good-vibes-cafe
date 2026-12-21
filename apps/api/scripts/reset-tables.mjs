/**
 * Replace every cafe table with T1–T15 (QR #1–15, 4 seats, no space).
 * Bookings on removed tables keep their space and lose only the table link.
 *
 *   node scripts/reset-tables.mjs          # dry run: shows what would change
 *   node scripts/reset-tables.mjs --apply  # writes to the database
 */
import { PrismaClient } from '@prisma/client';

const TABLE_COUNT = 15;
const SEATS = 4;
const apply = process.argv.includes('--apply');

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.cafeTable.findMany({
    include: { space: { select: { name: true } }, _count: { select: { bookings: true } } },
    orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
  });

  console.log(`Current tables (${existing.length}):`);
  for (const t of existing) {
    console.log(
      `  ${t.label.padEnd(14)} QR #${String(t.orderNumber ?? '-').padEnd(3)} ${t.seats} seats  ` +
        `${t.space?.name || 'no space'}  bookings: ${t._count.bookings}`,
    );
  }

  const strandedTabs = await prisma.tableSession.findMany({
    where: {
      status: { in: ['OPEN', 'BILL_REQUESTED'] },
      tableNumber: { gt: TABLE_COUNT },
    },
    select: { code: true, tableNumber: true, status: true },
  });
  if (strandedTabs.length) {
    console.error('\nOpen tabs on table numbers above 15 — settle or free them first:');
    for (const s of strandedTabs) console.error(`  ${s.code}  table #${s.tableNumber}  ${s.status}`);
    process.exitCode = 1;
    return;
  }

  console.log(`\nNew tables: T1–T${TABLE_COUNT}, QR #1–${TABLE_COUNT}, ${SEATS} seats, no space.`);
  if (!apply) {
    console.log('Dry run only. Re-run with --apply to write.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.cafeTable.deleteMany({});
    await tx.cafeTable.createMany({
      data: Array.from({ length: TABLE_COUNT }, (_, i) => ({
        spaceId: null,
        label: `T${i + 1}`,
        orderNumber: i + 1,
        seats: SEATS,
        sortOrder: i + 1,
        active: true,
      })),
    });
  });

  const count = await prisma.cafeTable.count();
  console.log(`Done. ${count} tables now in the database.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
