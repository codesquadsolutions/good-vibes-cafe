"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TIME_SLOTS = exports.DEFAULT_SPACES = void 0;
exports.ensureDefaultData = ensureDefaultData;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./prisma");
exports.DEFAULT_SPACES = [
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
async function ensureDefaultData() {
    for (const space of exports.DEFAULT_SPACES) {
        await prisma_1.prisma.space.upsert({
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
    const offerCount = await prisma_1.prisma.offer.count();
    if (offerCount === 0) {
        await prisma_1.prisma.offer.create({
            data: {
                code: 'VIBES20',
                title: 'Free Cold Coffee or Masala Fries on your first visit',
                description: 'Show this code at the JLB Road counter with any Thin-Crust Pizza or Pasta order.',
                validUntil: '2026-12-31',
                active: true,
            },
        });
    }
}
