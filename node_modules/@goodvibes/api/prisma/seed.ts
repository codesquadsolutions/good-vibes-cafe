import dotenv from 'dotenv';
import path from 'path';
import { ensureDefaultData } from '../src/lib/bootstrap';
import { prisma } from '../src/lib/prisma';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

async function main() {
  await ensureDefaultData();
  console.log('Good Vibes Cafe database seed complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
