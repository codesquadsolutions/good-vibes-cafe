"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TABLES_BY_SPACE = exports.TIME_SLOTS = exports.DEFAULT_SPACES = void 0;
exports.ensureDefaultData = ensureDefaultData;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./prisma");
exports.DEFAULT_SPACES = [
    {
        slug: 'yellow-hall',
        name: 'The Yellow Hall & Counter',
        tagline: 'Vintage tall windows, high-top tables & patisserie counter.',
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
exports.TIME_SLOTS = [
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
/** Default dining tables per space slug (only seeded when that space has zero tables). */
exports.DEFAULT_TABLES_BY_SPACE = {
    'yellow-hall': [
        { label: 'T1', seats: 2 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 4 },
        { label: 'T5', seats: 6 },
    ],
    'brick-terrace': [
        { label: 'T1', seats: 4 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 4 },
        { label: 'T5', seats: 6 },
        { label: 'T6', seats: 6 },
        { label: 'T7', seats: 8 },
        { label: 'T8', seats: 8 },
    ],
    courtyard: [
        { label: 'T1', seats: 2 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 6 },
    ],
    'celebration-room': [
        { label: 'Long Table A', seats: 12 },
        { label: 'Long Table B', seats: 12 },
        { label: 'Kids Corner', seats: 6 },
    ],
};
async function ensureDefaultData() {
    for (const space of exports.DEFAULT_SPACES) {
        // Only seed missing spaces — never overwrite admin edits on restart.
        await prisma_1.prisma.space.upsert({
            where: { slug: space.slug },
            update: {},
            create: space,
        });
    }
    // Seed default tables once per space (skip spaces that already have any tables).
    const spaces = await prisma_1.prisma.space.findMany({
        select: { id: true, slug: true, _count: { select: { tables: true } } },
    });
    for (const space of spaces) {
        const defaults = exports.DEFAULT_TABLES_BY_SPACE[space.slug];
        if (!defaults || space._count.tables > 0)
            continue;
        await prisma_1.prisma.cafeTable.createMany({
            data: defaults.map((table, index) => ({
                spaceId: space.id,
                label: table.label,
                seats: table.seats,
                sortOrder: index + 1,
                active: true,
            })),
        });
    }
    const adminCount = await prisma_1.prisma.adminUser.count();
    if (adminCount === 0) {
        const email = (process.env.ADMIN_EMAIL || 'admin@goodvibescafe.in').toLowerCase().trim();
        const password = process.env.ADMIN_PASSWORD || 'ChangeMe@2026';
        const name = process.env.ADMIN_NAME || 'Good Vibes Manager';
        const passwordHash = await bcryptjs_1.default.hash(password, 10);
        await prisma_1.prisma.adminUser.create({
            data: { name, email, passwordHash, role: 'OWNER' },
        });
        console.log(`Seeded default admin user: ${email}`);
    }
    const offerDescription = 'Show this code at the Bhogadi counter with any Thin-Crust Pizza or Pasta order.';
    const offerCount = await prisma_1.prisma.offer.count();
    if (offerCount === 0) {
        await prisma_1.prisma.offer.create({
            data: {
                code: 'VIBES20',
                title: 'Free Cold Coffee or Masala Fries on your first visit',
                description: offerDescription,
                validUntil: '2026-12-31',
                active: true,
            },
        });
    }
    else {
        await prisma_1.prisma.offer.updateMany({
            where: { description: { contains: 'JLB Road' } },
            data: { description: offerDescription },
        });
    }
}
