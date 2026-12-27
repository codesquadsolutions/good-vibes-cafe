"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TABLE_SEATS = exports.DEFAULT_TABLE_COUNT = exports.RETIRED_MENU_CATEGORY_SLUGS = exports.DEFAULT_MENU = exports.TIME_SLOTS = exports.DEFAULT_SPACES = void 0;
exports.menuItemKey = menuItemKey;
exports.ensureDefaultData = ensureDefaultData;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const client_1 = require("@prisma/client");
const prisma_1 = require("./prisma");
const audit_1 = require("./audit");
const menuCodes_1 = require("./menuCodes");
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
const MOMO_STYLE = [
    {
        name: 'Style',
        required: true,
        multi: false,
        choices: [
            { name: 'Steamed', price: 0 },
            { name: 'Fried', price: 0 },
        ],
    },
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
            { name: 'Aloo Tikki Burger', price: 89, aliases: ['Aloo Tikkie Burger'] },
            { name: 'Veg Fusion Burger', price: 109 },
            { name: 'Paneer Burger', price: 159 },
            { name: 'Tandoori Burger', price: 159 },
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
            {
                name: 'TOC (Tomato, Onion, Cucumber)',
                price: 109,
                aliases: ['TOC (Tomato Onion Cucumber)'],
            },
            { name: 'Aloo Tikki Sandwich', price: 139 },
            { name: 'Garlic and Mushroom', price: 159 },
            { name: 'Mix Veg Sandwich', price: 149 },
            { name: 'Peri Peri Veg Sandwich', price: 149 },
            { name: 'Chilli Cheese Sandwich', price: 149 },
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
            { name: 'Mix Veg', price: 119, options: MOMO_STYLE },
            { name: 'Cheese & Corn', price: 129, options: MOMO_STYLE },
            { name: 'Paneer', price: 129, options: MOMO_STYLE },
        ],
    },
    {
        slug: 'my-start-off',
        name: 'My Start Off',
        sortOrder: 4,
        items: [
            { name: 'Smileys', price: 99 },
            { name: 'French Fries', price: 129 },
            { name: 'Peri Peri Fries', price: 139 },
            { name: 'Cheese Fries', price: 149 },
            { name: 'Masala Fries', price: 139 },
            { name: 'Crispy Bites', price: 129 },
            { name: 'Garlic Bread', price: 129 },
            { name: 'Potato Wedges', price: 139 },
            { name: 'Cheesy Balls (10 Nos)', price: 149, aliases: ['Cheesy Shotz'] },
            { name: 'Tomato Bruschetta', price: 149 },
            { name: 'Mushroom Bruschetta', price: 149 },
            { name: 'Cheese Garlic Bread', price: 179 },
            { name: 'Chilli Garlic Cheese Toast', price: 179 },
            { name: 'Veg Cheese Toast', price: 179 },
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
                name: 'Good Vibes House Special 10 Inch (6 Slices)',
                price: 259,
                note: 'Cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn',
                aliases: ['Good Vibes House Special 12 Inch (6 Slices)', 'Good Vibes House Special 12 Inch'],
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
                name: 'Aglio Olio (Spaghetti)',
                price: 199,
                note: 'A simple yet flavourful Italian classic made with garlic',
                aliases: ['Aglio e Olio'],
            },
            {
                name: 'Mamarose Sauce (Pink Sauce)',
                price: 229,
                note: 'A delicious blend of creamy and tangy tomato flavours, also known as Pink Sauce, perfect for a rich and comforting pasta.',
                aliases: ['Mamarose (Pink Sauce)', 'Pasta Pink Sauce'],
            },
            {
                name: 'Arrabbiata (Red Sauce)',
                price: 229,
                note: 'A bold and spicy Italian tomato sauce made with tomatoes, garlic, and red chillies. The name means "angry," referring to its fiery heat.',
                aliases: ['Arrabbiata', 'Pasta Arabiatta'],
            },
            {
                name: 'Al Fredo Sauce (White Sauce)',
                price: 239,
                note: 'Rich and creamy Italian sauce made with butter, cream, and cheese, creating a smooth and indulgent flavour',
                aliases: ['Alfredo', 'Pasta Alferdo'],
            },
            {
                name: 'Pasta Lasagne',
                price: 249,
                note: 'Layers of perfectly cooked pasta, rich tomato sauce, creamy cheese & seasoned vegetables, baked to golden perfection',
            },
            {
                name: 'Creamy Pesto',
                price: 249,
                note: 'A rich and flavourful sauce made with fresh basil, garlic, pine nuts, cheese, and olive oil, blended into a creamy Italian favourite.',
                aliases: ['Pasta Pesto'],
            },
            {
                name: 'Good Vibes Mafia Pasta',
                price: 249,
                note: 'Our signature Indian-fusion pasta with a spicy, sweet & tangy tomato sauce - bold, vibrant & seriously addictive.',
                aliases: ['Pasta Good Vibes Mafia'],
            },
        ],
    },
    {
        slug: 'coffee',
        name: 'Hot Coffee',
        groupName: 'Beverages',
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
        groupName: 'Beverages',
        sortOrder: 8,
        items: [
            { name: 'Masala Chai', price: 59 },
            { name: 'Green Tea Pot', price: 99, aliases: ['Hot Green Tea Pot'] },
            { name: 'Hot Ginger & Lemon Tea', price: 119, aliases: ['Hot Ginger Honey Lemon Tea'] },
        ],
    },
    {
        slug: 'iced-tea-coffee',
        name: 'Iced Tea / Coffee',
        groupName: 'Beverages',
        sortOrder: 9,
        items: [
            { name: 'Ice Lime Tea', price: 89, aliases: ['Iced Lime Tea'] },
            { name: 'Ice Mint Tea', price: 89, aliases: ['Iced Mint Tea'] },
            { name: 'Iced Americano', price: 89 },
            { name: 'Ice Mocha', price: 129, aliases: ['Iced Mocha'] },
            { name: 'Iced Spanish Latte', price: 129 },
            { name: 'Cold Coffee (Freshly Brewed Coffee)', price: 139, aliases: ['Cold Coffee'] },
            { name: 'Classic Cold Coffee with Vanilla Icecream', price: 139 },
            { name: 'Caramel Cold Coffee', price: 139 },
            { name: 'Nutella Cold Coffee', price: null },
            { name: 'Hazel Nut Cold Coffee', price: null },
        ],
    },
    {
        slug: 'lemonades',
        name: 'Lemonades',
        groupName: 'Beverages',
        sortOrder: 10,
        items: [
            { name: 'Lime Cooler', price: 79 },
            { name: 'Fresh Lime Soda', price: 99 },
            { name: 'Mint Lime Soda', price: 99 },
            { name: 'Ginger Lime Soda', price: 99 },
            { name: 'Pineapple Mojito', price: 129, aliases: ['Pinapple Mojito'] },
            { name: 'Watermelon Mojito', price: 149 },
            { name: 'Mint Mojito Mocktail', price: 149, aliases: ['Mint Mojito Moctail'] },
        ],
    },
    {
        slug: 'thick-shakes-smoothies',
        name: 'Thick Milkshakes & Smoothies',
        groupName: 'Beverages',
        sortOrder: 11,
        items: [
            { name: 'Oreo', price: 129, aliases: ['Oreo Thick Shake', 'Oreo Shake'] },
            { name: 'KitKat', price: 139, aliases: ['KitKat Thick Shake', 'KitKat Shake'] },
            { name: 'Nutella', price: 139, aliases: ['Nutella Thick Shake', 'Nutella Shake'] },
            { name: 'Chocolate Brownie', price: 149, aliases: ['Brownie Thick Shake', 'Brownie Shake'] },
            { name: 'Peanut Butter Smoothie', price: 149 },
            { name: 'Date & Nut Smoothie', price: 149, aliases: ['Date and Nuts Smoothie'] },
        ],
    },
    {
        slug: 'ice-cream-shakes',
        name: 'Ice Cream Shakes',
        groupName: 'Beverages',
        sortOrder: 12,
        items: [
            { name: 'Vanilla', price: 89, aliases: ['Vanilla Shake'] },
            { name: 'Chocolate', price: 89, aliases: ['Chocolate Shake'] },
            { name: 'Strawberry', price: 89, aliases: ['Strawberry Shake'] },
            { name: 'Blackcurrant', price: 99, aliases: ['Blackcurrant Shake'] },
            { name: 'Butterscotch', price: 99, aliases: ['Butterscotch Shake'] },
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
/** Default floor: T1–T15 (QR #1–15, no space). Only seeded when the cafe has no tables at all. */
exports.DEFAULT_TABLE_COUNT = 15;
exports.DEFAULT_TABLE_SEATS = 4;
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
    if ((await prisma_1.prisma.cafeTable.count()) === 0) {
        await prisma_1.prisma.cafeTable.createMany({
            data: Array.from({ length: exports.DEFAULT_TABLE_COUNT }, (_, index) => ({
                spaceId: null,
                label: `T${index + 1}`,
                orderNumber: index + 1,
                seats: exports.DEFAULT_TABLE_SEATS,
                sortOrder: index + 1,
                active: true,
            })),
        });
    }
    const adminCount = await prisma_1.prisma.adminUser.count();
    if (adminCount === 0 && process.env.NODE_ENV !== 'development' && !process.env.ADMIN_PASSWORD) {
        console.warn('No admin users and ADMIN_PASSWORD is not set: skipped creating the first admin.');
    }
    else if (adminCount === 0) {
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
                    groupName: category.groupName || null,
                    note: category.note || null,
                    sortOrder: category.sortOrder,
                    active: true,
                    items: {
                        create: category.items.map((item, index) => ({
                            name: item.name,
                            catalogKey: menuItemKey(item.name),
                            price: item.price ?? null,
                            note: item.note || null,
                            options: item.options ?? client_1.Prisma.DbNull,
                            sortOrder: index + 1,
                            active: true,
                            gstRate: 5,
                            priceIncludesGst: false,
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
                    priceIncludesGst: false,
                },
            });
            console.log(`Added ${added.name} to the menu`);
        }
        await (0, audit_1.writeAudit)({ action: 'menu.seed_add', entity: 'menu_item', entityId: catalogKey });
    }
    // Menu prices are pre-GST; 5% is added on the bill. Runs once so admins can still mark items inclusive.
    const gstOnTopDone = await prisma_1.prisma.auditLog.findFirst({
        where: { action: 'menu.gst_on_top', entity: 'menu_item' },
        select: { id: true },
    });
    if (!gstOnTopDone) {
        const { count } = await prisma_1.prisma.menuItem.updateMany({
            where: { priceIncludesGst: true },
            data: { priceIncludesGst: false },
        });
        await (0, audit_1.writeAudit)({ action: 'menu.gst_on_top', entity: 'menu_item', entityId: 'all', meta: { count } });
        console.log(`Switched ${count} menu items to GST added on top`);
    }
    // Runs once so an admin can later move a category out of its group.
    const groupsDone = await prisma_1.prisma.auditLog.findFirst({
        where: { action: 'menu.seed_groups', entity: 'menu_category' },
        select: { id: true },
    });
    if (!groupsDone) {
        let count = 0;
        for (const category of exports.DEFAULT_MENU) {
            if (!category.groupName)
                continue;
            const res = await prisma_1.prisma.menuCategory.updateMany({
                where: { slug: category.slug, groupName: null },
                data: { groupName: category.groupName },
            });
            count += res.count;
        }
        await (0, audit_1.writeAudit)({ action: 'menu.seed_groups', entity: 'menu_category', entityId: 'all', meta: { count } });
        if (count)
            console.log(`Grouped ${count} menu categories`);
    }
    // Runs once so an admin can later remove or change an item's options.
    const optionsDone = await prisma_1.prisma.auditLog.findFirst({
        where: { action: 'menu.seed_options', entity: 'menu_item' },
        select: { id: true },
    });
    if (!optionsDone) {
        let count = 0;
        for (const category of exports.DEFAULT_MENU) {
            for (const item of category.items) {
                if (!item.options?.length)
                    continue;
                const res = await prisma_1.prisma.menuItem.updateMany({
                    where: {
                        category: { slug: category.slug },
                        name: { in: [item.name, ...(item.aliases || [])], mode: 'insensitive' },
                        options: { equals: client_1.Prisma.DbNull },
                    },
                    data: { options: item.options },
                });
                count += res.count;
            }
        }
        await (0, audit_1.writeAudit)({ action: 'menu.seed_options', entity: 'menu_item', entityId: 'all', meta: { count } });
        if (count)
            console.log(`Added options to ${count} menu items`);
    }
    const numbered = await (0, menuCodes_1.assignMissingMenuCodes)();
    if (numbered)
        console.log(`Numbered ${numbered} menu items`);
}
