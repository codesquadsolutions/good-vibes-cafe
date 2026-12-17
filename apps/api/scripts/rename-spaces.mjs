import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const SPACES = [
  {
    from: ['yellow-hall', 'comet'],
    slug: 'comet',
    name: 'COMET',
    tagline: 'Come Over, Make Every Time-count',
    sortOrder: 1,
  },
  {
    from: ['brick-terrace', 'cosmo'],
    slug: 'cosmo',
    name: 'COSMO',
    tagline: 'Come On, Stay, Make Occasions',
    sortOrder: 2,
  },
  {
    from: ['courtyard', 'mars'],
    slug: 'mars',
    name: 'MARS',
    tagline: 'Meet And Relax Socially',
    sortOrder: 3,
  },
  {
    from: ['celebration-room', 'orbit'],
    slug: 'orbit',
    name: 'ORBIT',
    tagline: 'Open Retreat for Bites, Interaction & Togetherness',
    sortOrder: 4,
  },
];

async function main() {
  for (const space of SPACES) {
    let row = null;
    for (const slug of space.from) {
      row = await prisma.space.findUnique({ where: { slug } });
      if (row) break;
    }
    if (!row) {
      row = await prisma.space.create({
        data: {
          slug: space.slug,
          name: space.name,
          tagline: space.tagline,
          capacity: 20,
          minGuests: 1,
          bookableForEvents: true,
          sortOrder: space.sortOrder,
        },
      });
      console.log('created', space.slug);
      continue;
    }
    const updated = await prisma.space.update({
      where: { id: row.id },
      data: {
        slug: space.slug,
        name: space.name,
        tagline: space.tagline,
        sortOrder: space.sortOrder,
      },
    });
    console.log('updated', updated.slug, '→', updated.name, '|', updated.tagline);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
