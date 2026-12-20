"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TABLES_BY_SPACE = exports.RETIRED_MENU_CATEGORY_SLUGS = exports.DEFAULT_MENU = exports.TIME_SLOTS = exports.DEFAULT_SPACES = void 0;
exports.menuItemKey = menuItemKey;
exports.ensureDefaultData = ensureDefaultData;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("./prisma");
const audit_1 = require("./audit");
/** Legacy slugs → current brand spaces (COMET / COSMO / MARS / ORBIT). */
const SPACE_SLUG_ALIASES = {
    'yellow-hall': 'comet',
    'brick-terrace': 'cosmo',
    courtyard: 'mars',
    'celebration-room': 'orbit',
};
exports.DEFAULT_SPACES = [
    {
        slug: 'comet',
        name: 'COMET',
        tagline: 'Come Over, Make Every Time-count',
        capacity: 20,
        minGuests: 1,
        bookableForEvents: true,
        sortOrder: 1,
    },
    {
        slug: 'cosmo',
        name: 'COSMO',
        tagline: 'Come On, Stay, Make Occasions',
        capacity: 32,
        minGuests: 2,
        bookableForEvents: true,
        sortOrder: 2,
    },
    {
        slug: 'mars',
        name: 'MARS',
        tagline: 'Meet And Relax Socially',
        capacity: 18,
        minGuests: 2,
        bookableForEvents: true,
        sortOrder: 3,
    },
    {
        slug: 'orbit',
        name: 'ORBIT',
        tagline: 'Open Retreat for Bites, Interaction & Togetherness',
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
/** catalogKey the QR order app uses for sold-out, stock and happy-hour lookups. */
function menuItemKey(name) {
    return name
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
}
exports.DEFAULT_MENU = [
    {
        slug: 'burgers',
        name: 'Burgers',
        sortOrder: 1,
        items: [
            { name: 'Aloo Tikki Burger', price: 99 },
            { name: 'Veg Fusion Burger', price: 139 },
            { name: 'Paneer Burger', price: 159 },
            {
                name: 'Cheese Loaded Burger with Fries',
                price: 199,
                aliases: ['Loaded Burger with Cheese'],
            },
            { name: 'Extra Cheese', price: 39 },
        ],
    },
    {
        slug: 'sandwich',
        name: 'Sandwich',
        sortOrder: 2,
        items: [
            { name: 'TOC (Tomato, Onion, Cucumber)', price: 119 },
            { name: 'Aloo Tikki Sandwich', price: 129 },
            { name: 'Garlic and Mushroom', price: 149 },
            { name: 'Mix Veg Sandwich', price: 149 },
            { name: 'Cheesy Corn Mayo', price: 169 },
            { name: 'Spicy Paneer Sandwich', price: 169 },
            { name: 'Grilled Veg and Cheese', price: 169, aliases: ['Grilled Veg'] },
            { name: 'Club Sandwich', price: 199, note: 'Ask us to customise the veggies / stuffing' },
        ],
    },
    {
        slug: 'momos',
        name: 'Momos (Fried / Steamed)',
        sortOrder: 3,
        items: [
            { name: 'Mix Veg', price: 119 },
            { name: 'Cheese & Corn', price: 129 },
            { name: 'Paneer', price: 129 },
        ],
    },
    {
        slug: 'my-start-off',
        name: 'My Start Off',
        sortOrder: 4,
        items: [
            { name: 'Smileys', price: 99 },
            { name: 'French Fries', price: 129 },
            { name: 'Masala Fries', price: 129 },
            { name: 'Crispy Bites', price: 129 },
            { name: 'Garlic Bread', price: 129 },
            { name: 'Potato Wedges', price: 139 },
            { name: 'Cheesy Shotz', price: 149 },
            { name: 'Tomato Bruschetta', price: 149 },
            { name: 'Mushroom Bruschetta', price: 149 },
            { name: 'Cheese Garlic Bread', price: 179 },
            { name: 'Chilli Garlic Cheese Toast', price: 179 },
            { name: 'Cheese Nachos', price: 189 },
            { name: 'Double Decker Cheese Nachos', price: 229, aliases: ['Double Decker Nachos'] },
        ],
    },
    {
        slug: 'thin-crust-pizzas',
        name: 'Thin Crust Italian Pizzas',
        note: '100% Vegetarian · Thin crust, stretched to order',
        sortOrder: 5,
        items: [
            { name: 'Margherita Pizza', price: 149, note: 'Cheese, oregano, chilli flakes' },
            { name: 'Cheese and Corn Pizza', price: 179, note: 'Cheese, bell pepper, corn' },
            { name: 'Oriental Magic', price: 199, note: 'Cheese, bell pepper, jalapeño' },
            { name: 'Exotic Veggie Pizza', price: 219, note: 'Cheese, bell pepper, zucchini, olives' },
            { name: 'Classic Mushroom Pizza', price: 219, note: 'Cheese, mushroom, onion, garlic' },
            { name: 'Veggie Paradise Pizza', price: 219, note: 'Cheese, bell pepper, olives, corn' },
            { name: 'Hit Hot Pizza', price: 219, note: 'Cheese, onion, green chilli, bell pepper, garlic' },
            { name: 'Hawaiian Pizza', price: 229, note: 'Cheese, pineapple, bell pepper, paneer, corn' },
            { name: 'Cottage House Pizza', price: 229, note: 'Cheese, bell pepper, jalapeño, paneer, corn' },
            {
                name: 'Good Vibes House Special 12 Inch (6 Slices)',
                price: 259,
                note: 'Cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn',
                aliases: ['Good Vibes House Special 12 Inch'],
            },
        ],
    },
    {
        slug: 'pasta',
        name: 'Pasta',
        note: 'Choose your pasta: Penne / Spaghetti / Rotini',
        sortOrder: 6,
        items: [
            {
                name: 'Aglio e Olio',
                price: 199,
                note: 'Garlic, olive oil, red pepper flakes and parsley — a simple Italian classic, traditionally with spaghetti',
                aliases: ['Aglio Olio (Spaghetti)'],
            },
            {
                name: 'Mamarose (Pink Sauce)',
                price: 229,
                note: 'Creamy and tangy tomato sauce — rich and comforting',
                aliases: ['Pasta Pink Sauce'],
            },
            {
                name: 'Arrabbiata',
                price: 229,
                note: 'Bold, spicy tomato sauce with garlic and red chillies — "arrabbiata" means angry',
                aliases: ['Pasta Arabiatta'],
            },
            {
                name: 'Alfredo',
                price: 239,
                note: 'Rich, creamy sauce of butter, cream and cheese',
                aliases: ['Pasta Alferdo'],
            },
            {
                name: 'Pasta Lasagne',
                price: 249,
                note: 'Layers of pasta, rich tomato sauce, creamy cheese and seasoned vegetables, baked golden',
            },
            {
                name: 'Creamy Pesto',
                price: 249,
                note: 'Fresh basil, garlic, pine nuts, parmesan and olive oil, blended creamy',
                aliases: ['Pasta Pesto'],
            },
            {
                name: 'Good Vibes Mafia Pasta',
                price: 249,
                note: 'Our signature Indian-fusion pasta — spicy, sweet and tangy tomato sauce',
                aliases: ['Pasta Good Vibes Mafia'],
            },
        ],
    },
    {
        slug: 'coffee',
        name: 'Hot Coffee',
        sortOrder: 7,
        items: [
            { name: 'Espresso', price: 59 },
            { name: 'Americano', price: 79 },
            { name: 'Cappuccino', price: 109 },
            { name: 'Latte', price: 109 },
            { name: 'Hot Chocolate', price: 129, aliases: ['Hot Chocolate Drink'] },
            { name: 'Mochaccino', price: 149 },
        ],
    },
    {
        slug: 'tea',
        name: 'Hot Tea',
        sortOrder: 8,
        items: [
            { name: 'Masala Chai', price: 59 },
            { name: 'Green Tea Pot', price: 89, aliases: ['Hot Green Tea Pot'] },
            { name: 'Black Tea Pot', price: 89, aliases: ['Darjeeling Black Tea'] },
            { name: 'Hot Ginger & Lemon Tea', price: 119, aliases: ['Hot Ginger Honey Lemon Tea'] },
        ],
    },
    {
        slug: 'ice-cream-shakes',
        name: 'Ice Cream Shakes',
        sortOrder: 9,
        items: [
            { name: 'Vanilla Shake', price: 89 },
            { name: 'Chocolate Shake', price: 99 },
            { name: 'Strawberry Shake', price: 99 },
            { name: 'Blackcurrant Shake', price: 109 },
            { name: 'Butterscotch Shake', price: 109 },
        ],
    },
    {
        slug: 'iced-tea-coffee',
        name: 'Iced Tea / Coffee',
        sortOrder: 10,
        items: [
            { name: 'Iced Lime Tea', price: 89 },
            { name: 'Iced Mint Tea', price: 89 },
            { name: 'Iced Americano', price: 89 },
            { name: 'Iced Mocha', price: 129 },
            { name: 'Iced Spanish Latte', price: 129 },
            { name: 'Cold Coffee', price: 139 },
        ],
    },
    {
        slug: 'thick-shakes-smoothies',
        name: 'Thick Milkshakes & Smoothies',
        sortOrder: 11,
        items: [
            { name: 'Oreo Thick Shake', price: 129, aliases: ['Oreo Shake'] },
            { name: 'KitKat Thick Shake', price: 139, aliases: ['KitKat Shake'] },
            { name: 'Nutella Thick Shake', price: 139, aliases: ['Nutella Shake'] },
            { name: 'Brownie Thick Shake', price: 149, aliases: ['Brownie Shake'] },
            { name: 'Peanut Butter Smoothie', price: 149 },
            { name: 'Date & Nut Smoothie', price: 149, aliases: ['Date and Nuts Smoothie'] },
        ],
    },
    {
        slug: 'lemonades',
        name: 'Lemonades',
        sortOrder: 12,
        items: [
            { name: 'Lime Cooler', price: 69 },
            { name: 'Fresh Lime Soda', price: 99 },
            { name: 'Mint Lime Soda', price: 99 },
            { name: 'Ginger Lime Soda', price: 99 },
            { name: 'Mint Mojito Mocktail', price: 149, aliases: ['Mint Mojito Moctail'] },
            { name: 'Blue Ocean Mocktail', price: 149, aliases: ['Blue Pearl Moctail'] },
        ],
    },
    {
        slug: 'sweet-endings',
        name: 'Sweet Endings',
        note: 'Dolce vita — end on a sweet note',
        sortOrder: 13,
        items: [
            { name: 'Organic Cookies', price: 20 },
            { name: 'Mousse', price: 79 },
            { name: 'Choco Lava', price: 89, aliases: ['Cohco Lava'] },
            { name: 'Jar Cake', price: 99, note: 'Blueberry, strawberry, chocolate, red velvet' },
            { name: 'Chocolate Brownie', price: 129 },
            { name: 'Brownie with Ice Cream & Hot Chocolate Syrup', price: 149 },
            { name: 'Cheese Cake', price: 149, note: 'Blueberry, strawberry, mango' },
            { name: 'Tiramisu', price: 149 },
        ],
    },
];
/** Dishes added after the first seed; each is inserted into an existing menu once. */
const ADDED_MENU_ITEMS = [
    { categorySlug: 'burgers', name: 'Aloo Tikki Burger', sortOrder: 0 },
];
/** Category slugs from the earlier flyer menu that the deck no longer uses. */
exports.RETIRED_MENU_CATEGORY_SLUGS = ['thirst-quenchers'];
/** Default dining tables per space slug (only seeded when that space has zero tables). */
exports.DEFAULT_TABLES_BY_SPACE = {
    comet: [
        { label: 'T1', seats: 2 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 4 },
        { label: 'T5', seats: 6 },
    ],
    cosmo: [
        { label: 'T1', seats: 4 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 4 },
        { label: 'T5', seats: 6 },
        { label: 'T6', seats: 6 },
        { label: 'T7', seats: 8 },
        { label: 'T8', seats: 8 },
    ],
    mars: [
        { label: 'T1', seats: 2 },
        { label: 'T2', seats: 4 },
        { label: 'T3', seats: 4 },
        { label: 'T4', seats: 6 },
    ],
    orbit: [
        { label: 'Long Table A', seats: 12 },
        { label: 'Long Table B', seats: 12 },
        { label: 'Kids Corner', seats: 6 },
    ],
};
async function ensureDefaultData() {
    // Rename legacy space slugs → COMET / COSMO / MARS / ORBIT (idempotent).
    for (const [fromSlug, toSlug] of Object.entries(SPACE_SLUG_ALIASES)) {
        const legacy = await prisma_1.prisma.space.findUnique({ where: { slug: fromSlug } });
        if (!legacy)
            continue;
        const clash = await prisma_1.prisma.space.findUnique({ where: { slug: toSlug } });
        if (clash && clash.id !== legacy.id)
            continue;
        const next = exports.DEFAULT_SPACES.find((s) => s.slug === toSlug);
        await prisma_1.prisma.space.update({
            where: { id: legacy.id },
            data: {
                slug: toSlug,
                ...(next
                    ? {
                        name: next.name,
                        tagline: next.tagline,
                        sortOrder: next.sortOrder,
                    }
                    : {}),
            },
        });
    }
    for (const space of exports.DEFAULT_SPACES) {
        await prisma_1.prisma.space.upsert({
            where: { slug: space.slug },
            update: {
                name: space.name,
                tagline: space.tagline,
                sortOrder: space.sortOrder,
            },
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
    // Seed printed flyer menu once — never overwrite admin edits on restart.
    const menuCategoryCount = await prisma_1.prisma.menuCategory.count();
    if (menuCategoryCount === 0) {
        for (const category of exports.DEFAULT_MENU) {
            await prisma_1.prisma.menuCategory.create({
                data: {
                    slug: category.slug,
                    name: category.name,
                    note: category.note || null,
                    sortOrder: category.sortOrder,
                    active: true,
                    items: {
                        create: category.items.map((item, index) => ({
                            name: item.name,
                            catalogKey: menuItemKey(item.name),
                            price: item.price ?? null,
                            note: item.note || null,
                            sortOrder: index + 1,
                            active: true,
                            gstRate: 5,
                            priceIncludesGst: true,
                        })),
                    },
                },
            });
        }
        console.log(`Seeded ${exports.DEFAULT_MENU.length} menu categories from cafe flyers`);
    }
    // The audit row marks an addition as done, so an admin delete isn't undone on restart.
    for (const added of ADDED_MENU_ITEMS) {
        const catalogKey = menuItemKey(added.name);
        const done = await prisma_1.prisma.auditLog.findFirst({
            where: { action: 'menu.seed_add', entity: 'menu_item', entityId: catalogKey },
            select: { id: true },
        });
        if (done)
            continue;
        const existing = await prisma_1.prisma.menuItem.findUnique({ where: { catalogKey }, select: { id: true } });
        if (!existing) {
            const category = await prisma_1.prisma.menuCategory.findUnique({ where: { slug: added.categorySlug } });
            if (!category)
                continue;
            const item = exports.DEFAULT_MENU.find((c) => c.slug === added.categorySlug)?.items.find((i) => i.name === added.name);
            await prisma_1.prisma.menuItem.create({
                data: {
                    categoryId: category.id,
                    name: added.name,
                    catalogKey,
                    price: item?.price ?? null,
                    note: item?.note || null,
                    sortOrder: added.sortOrder,
                    active: true,
                    gstRate: 5,
                    priceIncludesGst: true,
                },
            });
            console.log(`Added ${added.name} to the menu`);
        }
        await (0, audit_1.writeAudit)({ action: 'menu.seed_add', entity: 'menu_item', entityId: catalogKey });
    }
}
