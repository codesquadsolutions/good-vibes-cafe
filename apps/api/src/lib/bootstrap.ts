import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

export const DEFAULT_SPACES = [
  {
    slug: 'yellow-hall',
    name: 'The Yellow Hall & Counter',
    tagline: 'Vintage tall windows, high-top tables, patisserie counter & Xbox wall.',
    capacity: 20,
    minGuests: 1,
    bookableForEvents: true,
    sortOrder: 1,
  },
  {
    slug: 'brick-terrace',
    name: 'Terracotta Brick Terrace',
    tagline: 'Warm pendant lamps, wooden picnic benches & breezy semi-open roof.',
    capacity: 32,
    minGuests: 2,
    bookableForEvents: true,
    sortOrder: 2,
  },
  {
    slug: 'courtyard',
    name: 'Fairy-Light Garden Courtyard',
    tagline: 'Stone pillars, lush bamboo & overhead string lights after dusk.',
    capacity: 18,
    minGuests: 2,
    bookableForEvents: true,
    sortOrder: 3,
  },
  {
    slug: 'celebration-room',
    name: 'Private Celebration Hall',
    tagline: 'Dedicated birthday & event setup with floral table, decor & long benches.',
    capacity: 35,
    minGuests: 6,
    bookableForEvents: true,
    sortOrder: 4,
  },
];

export const TIME_SLOTS = [
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
  '19:00',
  '20:00',
  '21:00',
];

export async function ensureDefaultData() {
  for (const space of DEFAULT_SPACES) {
    await prisma.space.upsert({
      where: { slug: space.slug },
      update: {
        name: space.name,
        tagline: space.tagline,
        capacity: space.capacity,
        minGuests: space.minGuests,
        bookableForEvents: space.bookableForEvents,
        sortOrder: space.sortOrder,
      },
      create: space,
    });
  }

  const adminCount = await prisma.adminUser.count();
  if (adminCount === 0) {
    const email = (process.env.ADMIN_EMAIL || 'admin@goodvibescafe.in').toLowerCase().trim();
    const password = process.env.ADMIN_PASSWORD || 'ChangeMe@2026';
    const name = process.env.ADMIN_NAME || 'Good Vibes Manager';
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.adminUser.create({
      data: { name, email, passwordHash, role: 'OWNER' },
    });
    console.log(`Seeded default admin user: ${email}`);
  }

  const offerDescription =
    'Show this code at the Bhogadi counter with any Thin-Crust Pizza or Pasta order.';
  const offerCount = await prisma.offer.count();
  if (offerCount === 0) {
    await prisma.offer.create({
      data: {
        code: 'VIBES20',
        title: 'Free Cold Coffee or Masala Fries on your first visit',
        description: offerDescription,
        validUntil: '2026-12-31',
        active: true,
      },
    });
  } else {
    await prisma.offer.updateMany({
      where: { description: { contains: 'JLB Road' } },
      data: { description: offerDescription },
    });
  }
}
