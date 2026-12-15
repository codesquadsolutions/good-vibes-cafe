"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TABLES_BY_SPACE = exports.DEFAULT_MENU = exports.TIME_SLOTS = exports.DEFAULT_SPACES = void 0;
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
/** Seeded once from the printed cafe menu flyers (menu 1 + menu 2). */
exports.DEFAULT_MENU = [
    {
        slug: 'thin-crust-pizzas',
        name: 'Thin Crust Italian Pizzas',
        note: '100% Vegetarian · Medium · Add on veg Rs 29 · Extra cheese Rs 49',
        sortOrder: 1,
        items: [
            { name: 'Margherita Pizza', price: 149, note: 'Cheese, oregano, chilli flakes' },
            { name: 'Cheese and Corn Pizza', price: 189, note: 'Cheese, bell pepper, corn' },
            { name: 'Oriental Magic', price: 199, note: 'Cheese, bell pepper, jalapeño' },
            { name: 'Exotic Veggie Pizza', price: 199, note: 'Cheese, bell pepper, zucchini, olives' },
            { name: 'Classic Mushroom Pizza', price: 199, note: 'Cheese, mushroom, onion, garlic' },
            { name: 'Veggie Paradise Pizza', price: 199, note: 'Cheese, bell pepper, olives, corn' },
            { name: 'Hit Hot Pizza', price: 219, note: 'Cheese, onion, green chilli, bell pepper, garlic' },
            { name: 'Hawaiian Pizza', price: 229, note: 'Cheese, pineapple, bell pepper, paneer, corn' },
            { name: 'Cottage House Pizza', price: 229, note: 'Cheese, bell pepper, jalapeño, paneer, corn' },
            { name: 'Calzone Pizza', price: 249, note: 'Cheese, zucchini, mushroom, bell pepper, oregano' },
            {
                name: 'Good Vibes House Special 12 Inch',
                price: 249,
                note: 'Cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn',
            },
            { name: 'Add On Veg', price: 29 },
            { name: 'Extra Cheese', price: 49 },
        ],
    },
    {
        slug: 'coffee',
        name: 'Coffee',
        sortOrder: 2,
        items: [
            { name: 'Hot Chocolate Drink', price: 99 },
            { name: 'Latte', price: 99 },
            { name: 'Cappuccino', price: 99 },
            { name: 'Mochaccino', price: 149 },
        ],
    },
    {
        slug: 'tea',
        name: 'Tea',
        sortOrder: 3,
        items: [
            { name: 'Hot Green Tea Pot', price: 79 },
            { name: 'Darjeeling Black Tea', price: 79 },
            { name: 'Masala Chai', price: 69 },
            { name: 'Iced Mint Tea', price: 89 },
            { name: 'Iced Lime Tea', price: 89 },
            { name: 'Hot Ginger Honey Lemon Tea', price: 129 },
        ],
    },
    {
        slug: 'momos',
        name: 'Momos (Fried)',
        sortOrder: 4,
        items: [
            { name: 'Mix Veg', price: 99 },
            { name: 'Cheese & Corn', price: 99 },
            { name: 'Paneer', price: 99 },
            { name: 'Soup of the Day', price: 99 },
            { name: 'Extra Dip', price: 19 },
        ],
    },
    {
        slug: 'my-start-off',
        name: 'My Start Off',
        sortOrder: 5,
        items: [
            { name: 'Veggie Slider', price: 59 },
            { name: 'Smileys', price: 89 },
            { name: 'French Fries', price: 109 },
            { name: 'Garlic Bread', price: 109 },
            { name: 'Chilli Garlic Cheese Toast', price: 129 },
            { name: 'Masala Fries', price: 129 },
            { name: 'Potato Wedges', price: 129 },
            { name: 'Crispy Bites', price: 129 },
            { name: 'Cheesy Shotz', price: 149 },
            { name: 'Cheese Nachos', price: 179 },
            { name: 'Cheese Garlic Bread', price: 189 },
            { name: 'Tomato Bruschetta', price: 199 },
            { name: 'Double Decker Nachos', price: 229 },
        ],
    },
    {
        slug: 'pasta',
        name: 'Pasta',
        sortOrder: 6,
        items: [
            {
                name: 'Aglio Olio (Spaghetti)',
                price: 199,
                note: 'Tossed with olive oil, garlic & punch of chilli flakes',
            },
            { name: 'Pasta Arabiatta', price: 199, note: 'Made of red sauce & veggies' },
            { name: 'Pasta Alferdo', price: 229, note: 'Made of white sauce, babycorn & mushroom' },
            { name: 'Pasta Pink Sauce', price: 229, note: 'Fusion of white & red sauce & veggies' },
            {
                name: 'Pasta Lasagne',
                price: 249,
                note: 'Loads of layers of cheese & veggies baked to perfection',
            },
            {
                name: 'Pasta Good Vibes Mafia',
                price: 249,
                note: 'Fusion of Indian & oriental flavours',
            },
            { name: 'Pasta Pesto', price: 249, note: 'Fusion of basil, nuts & olive oil' },
        ],
    },
    {
        slug: 'thirst-quenchers',
        name: 'Thirst Quenchers',
        sortOrder: 7,
        items: [
            { name: 'Lime Cooler', price: 69 },
            { name: 'Fresh Lime Soda', price: 89 },
            { name: 'Mint Lime Soda', price: 89 },
            { name: 'Ginger Lime Soda', price: 99 },
            { name: 'Cold Coffee', price: 129 },
            { name: 'Seasonal Fresh Fruit Juice', price: 99 },
            { name: 'Mint Mojito Moctail', price: 149 },
            { name: 'Flavoured Ice Cream Shake', price: 149 },
            { name: 'Blue Pearl Moctail', price: 159 },
            { name: 'Oreo Shake', price: 159 },
            { name: 'KitKat Shake', price: 169 },
            { name: 'Nutella Shake', price: 169 },
            { name: 'Brownie Shake', price: 169 },
            { name: 'ABC Blend', price: 169 },
            { name: 'Yogic Drink', price: 199 },
            { name: 'Date and Nuts Smoothie', price: 189 },
            { name: 'Peanut Butter Smoothie', price: 189 },
        ],
    },
    {
        slug: 'burgers',
        name: 'Burgers',
        sortOrder: 8,
        items: [
            { name: 'Veg Fusion Burger', price: 99 },
            { name: 'Paneer Burger', price: 149 },
            { name: 'Thandoori Burger', price: 159 },
            { name: 'Loaded Burger with Cheese', price: 189 },
        ],
    },
    {
        slug: 'sandwich',
        name: 'Sandwich',
        sortOrder: 9,
        items: [
            { name: 'TOC (Tomato, Onion, Cucumber)', price: 109 },
            { name: 'Chilli Cheese', price: 109 },
            { name: 'Mix Veg Sandwich', price: 129 },
            { name: 'Aloo Tikki Sandwich', price: 129 },
            { name: 'Garlic and Mushroom', price: 139 },
            { name: 'Spicy Paneer Sandwich', price: 169 },
            { name: 'Cheesy Corn Mayo', price: 179 },
            { name: 'Grilled Veg', price: 189 },
            { name: 'Club Sandwich', price: 199 },
        ],
    },
    {
        slug: 'sweet-endings',
        name: 'Sweet Endings',
        note: 'Cheesecake, tres leches & other desserts on display · Special natural ice cream on display',
        sortOrder: 10,
        items: [
            { name: 'Organic Cookies', price: 20 },
            { name: 'Cohco Lava', price: 89 },
            { name: 'Cheese Cake', price: null, note: 'On display' },
            { name: 'Tres Leches & Other Desserts', price: null, note: 'On display' },
            { name: 'Special Natural Ice Cream', price: null, note: 'On display' },
        ],
    },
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
}
