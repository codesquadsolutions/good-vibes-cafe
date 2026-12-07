export const CAFE_INFO = {
  name: 'Good Vibes Cafe',
  tagline: 'Pizza · Patisserie · Coffee · Celebrations',
  phoneTel: '+919916087397',
  phoneLabel: '9916087397',
  whatsappNumber: (import.meta.env.VITE_WHATSAPP_NUMBER || '919916087397').replace(/[^\d]/g, ''),
  email: 'goodvibescafe.mysore@gmail.com',
  addressShort:
    'First floor, 972, Bhogadi Main Rd, opposite Nirmithi Kendra Road, Bhogadi 2nd Stage North, Mysuru 570006',
  addressLines: [
    'First floor, 972, Bhogadi Main Rd',
    'Opposite Nirmithi Kendra Road',
    'Bhogadi 2nd Stage North',
    'Mysuru, Karnataka 570006',
  ],
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=972+Bhogadi+Main+Rd+opposite+Nirmithi+Kendra+Road+Bhogadi+2nd+Stage+North+Bhogadi+Mysuru+Karnataka+570006',
  mapsEmbed:
    'https://www.google.com/maps?q=972+Bhogadi+Main+Rd+opposite+Nirmithi+Kendra+Road+Bhogadi+2nd+Stage+North+Bhogadi+Mysuru+570006&output=embed',
  openHour: 12, // 12:00 PM IST
  closeHour: 22, // 10:00 PM IST
  hoursLabel: '12:00 PM – 10:00 PM · Open Daily',
  instagramHandle: 'madan.shaiva',
  instagramUrl: 'https://www.instagram.com/madan.shaiva/',
};

export function isCafeOpenNow() {
  try {
    const istHour = Number(
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        hour12: false,
      }).format(new Date()),
    );
    return istHour >= CAFE_INFO.openHour && istHour < CAFE_INFO.closeHour;
  } catch {
    return true;
  }
}

export const CELEBRATION_SLIDES = [
  {
    src: '/media/interior/interior-8-1600.webp',
    alt: 'Good Vibes Cafe private celebration hall decorated with red floral table and golden birdcages',
  },
  {
    src: '/media/interior/party-hall-1600.webp',
    alt: 'Birthday party setup at Good Vibes with black and white balloon arch, neon Happy Birthday sign, and HBD letters',
  },
];

export const REAL_PHOTOS = [
  {
    src: '/media/real/real-1-1600.webp',
    srcSmall: '/media/real/real-1-800.webp',
    alt: 'Good Vibes Cafe at night with neon signboards, lit-up balcony, and parked bikes out front',
    caption: 'Evenings on Bhogadi Main Road',
    featured: true,
  },
  {
    src: '/media/real/real-4-1600.webp',
    srcSmall: '/media/real/real-4-800.webp',
    alt: 'Yellow dining hall at Good Vibes Cafe with wooden tables, benches, and a coffee menu board',
    caption: 'The yellow hall',
  },
  {
    src: '/media/real/real-3-1600.webp',
    srcSmall: '/media/real/real-3-800.webp',
    alt: 'Patisserie counter at Good Vibes Cafe with cookie jars and a glass cake display',
    caption: 'Fresh from the counter',
  },
  {
    src: '/media/real/real-2-1600.webp',
    srcSmall: '/media/real/real-2-800.webp',
    alt: 'Entrance of Good Vibes Cafe with the cake display case and warm yellow walls',
    caption: 'Walk in, pull up a chair',
  },
  {
    src: '/media/real/real-5-1600.webp',
    srcSmall: '/media/real/real-5-800.webp',
    alt: 'Carved wooden jali doors at the entrance of Good Vibes Cafe with a brick panel wall',
    caption: 'Wooden doors, brick walls',
  },
];

export const INSTAGRAM_REELS = [
  {
    id: 'DgWUHM_zWRK',
    url: 'https://www.instagram.com/reel/DgWUHM_zWRK/',
    embedUrl: 'https://www.instagram.com/reel/DgWUHM_zWRK/embed',
    title: 'Good Vibes Cafe Instagram reel',
  },
  {
    id: 'DcTY8KkSCat',
    url: 'https://www.instagram.com/reel/DcTY8KkSCat/',
    embedUrl: 'https://www.instagram.com/reel/DcTY8KkSCat/embed',
    title: 'Good Vibes Cafe Instagram reel',
  },
  {
    id: 'DeCJjzsM1E7',
    url: 'https://www.instagram.com/reel/DeCJjzsM1E7/',
    embedUrl: 'https://www.instagram.com/reel/DeCJjzsM1E7/embed',
    title: 'Good Vibes Cafe Instagram reel',
  },
  {
    id: 'DaknvHEJ685',
    url: 'https://www.instagram.com/reel/DaknvHEJ685/',
    embedUrl: 'https://www.instagram.com/reel/DaknvHEJ685/embed',
    title: 'Good Vibes Cafe Instagram reel',
  },
];

export const SPACES = [
  {
    slug: 'yellow-hall',
    index: '01',
    name: 'The Yellow Hall & Counter',
    mood: 'Sunlit · Patisserie · Counter Seating',
    capacity: 'Up to 20 guests',
    description:
      'Saffron-yellow walls, tall vintage Mysuru windows, freshly baked cakes in the glass counter, and Happy Hours specials.',
    mainImg: '/media/real/real-4-1600.webp',
    mainImgSmall: '/media/real/real-4-800.webp',
    secondaryImg: '/media/real/real-3-800.webp',
    alt: 'Yellow dining hall at Good Vibes Cafe with wooden tables, benches, and a coffee menu board',
    secondaryAlt: 'Patisserie counter at Good Vibes Cafe with cookie jars and a glass cake display',
    bestFor: 'Coffee dates, work sprints, dessert stops',
    defaultType: 'TABLE',
  },
  {
    slug: 'brick-terrace',
    index: '02',
    name: 'Terracotta Brick Terrace',
    mood: 'Breezy · Warm Lamps · Group Benches',
    capacity: 'Up to 32 guests',
    description:
      'Exposed red brick, yellow pendant lamps, hanging tyre planters, and long solid-wood picnic benches built for loud conversations and shared pizzas.',
    mainImg: '/media/interior/interior-3-1600.webp',
    mainImgSmall: '/media/interior/interior-3-800.webp',
    secondaryImg: '/media/real/real-5-800.webp',
    alt: 'Terracotta brick wall terrace at Good Vibes Cafe with wooden high-top tables and benches in daylight',
    secondaryAlt: 'Carved wooden jali doors beside the brick panel wall at the cafe entrance',
    bestFor: 'College gangs, evening hangouts, family dinners',
    defaultType: 'TABLE',
  },
  {
    slug: 'courtyard',
    index: '03',
    name: 'Fairy-Light Garden Courtyard',
    mood: 'After Dark · Bamboo · String Lights',
    capacity: 'Up to 18 guests',
    description:
      'Step under a canopy of golden fairy lights framed by terracotta jali work, stone pillars, and tall bamboo. Mysuru evenings hit different out here.',
    mainImg: '/media/real/exterior-1-1600.webp',
    mainImgSmall: '/media/real/exterior-1-800.webp',
    secondaryImg: '/media/real/real-2-800.webp',
    alt: 'Good Vibes Cafe facade lit up at night with neon signs and string lights along the balcony',
    secondaryAlt: 'Cafe entrance with the cake display case and warm yellow walls',
    bestFor: 'Date nights, slow coffees, quiet catch-ups',
    defaultType: 'TABLE',
  },
  {
    slug: 'celebration-room',
    index: '04',
    name: 'Private Celebration Hall',
    mood: 'Birthdays · Kitty Parties · Meetings',
    capacity: '6 to 35 guests',
    description:
      'A dedicated yellow-lit hall ready for floral table setups, golden birdcage centrepieces, birthday backdrops, team meetings, and private group events.',
    mainImg: '/media/interior/interior-8-1600.webp',
    mainImgSmall: '/media/interior/interior-8-800.webp',
    slides: CELEBRATION_SLIDES,
    secondaryImg: '/media/interior/party-hall-800.webp',
    alt: 'Yellow celebration hall with red-draped birthday table, roses, golden birdcages, and wooden benches',
    secondaryAlt: 'Birthday balloon arch with a neon Happy Birthday sign and HBD letters',
    bestFor: 'Birthdays, anniversaries, kitty parties, shoots',
    defaultType: 'CELEBRATION',
  },
];

export const REAL_DISHES = [
  {
    id: 'pizza',
    name: 'Oriental Magic Thin-Crust Pizza',
    price: 199,
    tag: 'Oven Bestseller',
    note: 'Hand-stretched thin crust loaded with melted cheese, jalapeños, olives, and bell peppers.',
    img: '/media/food/food-6-1200.webp',
    small: '/media/food/food-6-640.webp',
    alt: 'Freshly baked vegetarian thin-crust pizza with jalapeños, olives, and melted cheese',
  },
  {
    id: 'pasta',
    name: 'Pasta Arrabbiata',
    price: 199,
    tag: 'Made to Order',
    note: 'Penne tossed in slow-cooked spiced tomato sauce, sautéed veggies, herbs, and grated cheese.',
    img: '/media/food/food-3-1200.webp',
    small: '/media/food/food-3-640.webp',
    alt: 'Penne pasta arrabbiata topped with cheese and herbs in a white bowl',
  },
  {
    id: 'nachos',
    name: 'Double Decker Cheesy Nachos',
    price: 229,
    tag: 'Crowd Favourite',
    note: 'Crunchy tortilla layers stacked with tangy salsa, diced cheese cubes, veggies, and creamy drizzle.',
    img: '/media/food/food-1-1200.webp',
    small: '/media/food/food-1-640.webp',
    alt: 'Loaded cheesy nachos with salsa, peppers, and cream drizzle on a white platter',
  },
  {
    id: 'hot-choc',
    name: 'Signature Mochaccino',
    price: 149,
    tag: 'House Pour',
    note: 'Rich espresso and dark chocolate finished with our signature spiderweb cocoa swirl.',
    img: '/media/food/food-2-1200.webp',
    small: '/media/food/food-2-640.webp',
    alt: 'Cup of spiderweb chocolate art mochaccino served on the Good Vibes Cafe table',
  },
  {
    id: 'fries',
    name: 'Masala Fries',
    price: 129,
    tag: 'Table Starter',
    note: 'Crisp golden fries dusted with house chilli-herb seasoning and served hot with dip.',
    img: '/media/food/food-4-1200.webp',
    small: '/media/food/food-4-640.webp',
    alt: 'Plate of seasoned masala fries with ketchup on a yellow-rimmed ceramic plate',
  },
  {
    id: 'latte',
    name: 'Café Latte / Cappuccino',
    price: 99,
    tag: 'Freshly Pulled',
    note: 'Velvety micro-foam poured over a fresh espresso shot — honest cafe pricing at ₹99.',
    img: '/media/food/food-5-1200.webp',
    small: '/media/food/food-5-640.webp',
    alt: 'Latte art coffee served in a ceramic cup and saucer',
  },
];

/** Static fallback when API menu is unavailable — mirrors printed flyers. */
export const MENU_CATEGORIES = [
  {
    id: 'thin-crust-pizzas',
    name: 'Thin Crust Italian Pizzas',
    note: '100% Vegetarian · Medium · Add on veg ₹29 · Extra cheese ₹49',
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
    id: 'coffee',
    name: 'Coffee',
    items: [
      { name: 'Hot Chocolate Drink', price: 99 },
      { name: 'Latte', price: 99 },
      { name: 'Cappuccino', price: 99 },
      { name: 'Mochaccino', price: 149 },
    ],
  },
  {
    id: 'tea',
    name: 'Tea',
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
    id: 'momos',
    name: 'Momos (Fried)',
    items: [
      { name: 'Mix Veg', price: 99 },
      { name: 'Cheese & Corn', price: 99 },
      { name: 'Paneer', price: 99 },
      { name: 'Soup of the Day', price: 99 },
      { name: 'Extra Dip', price: 19 },
    ],
  },
  {
    id: 'my-start-off',
    name: 'My Start Off',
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
    id: 'pasta',
    name: 'Pasta',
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
    id: 'thirst-quenchers',
    name: 'Thirst Quenchers',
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
    id: 'burgers',
    name: 'Burgers',
    items: [
      { name: 'Veg Fusion Burger', price: 99 },
      { name: 'Paneer Burger', price: 149 },
      { name: 'Thandoori Burger', price: 159 },
      { name: 'Loaded Burger with Cheese', price: 189 },
    ],
  },
  {
    id: 'sandwich',
    name: 'Sandwich',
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
    id: 'sweet-endings',
    name: 'Sweet Endings',
    note: 'Cheesecake, tres leches & other desserts on display · Special natural ice cream on display',
    items: [
      { name: 'Organic Cookies', price: 20 },
      { name: 'Cohco Lava', price: 89 },
      { name: 'Cheese Cake', price: null, note: 'On display' },
      { name: 'Tres Leches & Other Desserts', price: null, note: 'On display' },
      { name: 'Special Natural Ice Cream', price: null, note: 'On display' },
    ],
  },
];

export const EVENT_PACKAGES = [
  {
    id: 'birthday',
    type: 'CELEBRATION',
    spaceSlug: 'celebration-room',
    title: 'Birthdays & Anniversaries',
    guests: '6 – 35 guests',
    detail: 'Red floral celebration table, golden birdcages, custom cake from our patisserie & zero hall rental on group food orders.',
    addons: ['Table Decor', 'Birthday Cake'],
  },
  {
    id: 'kitty',
    type: 'CELEBRATION',
    spaceSlug: 'celebration-room',
    title: 'Kitty Parties & Reunions',
    guests: '8 – 30 guests',
    detail: 'Reserved long wooden tables, curated pizza + pasta + mocktail platters, and private space to laugh without rush.',
    addons: ['Group Combo Menu', 'Table Decor'],
  },
  {
    id: 'meeting',
    type: 'MEETING',
    spaceSlug: 'yellow-hall',
    title: 'Team Meetings & Workshops',
    guests: '5 – 25 guests',
    detail: 'Bright daytime Yellow Hall or covered terrace seating with fresh coffee refills, snacks, and quiet weekday slots.',
    addons: ['Coffee Refills', 'Quiet Zone'],
  },
  {
    id: 'shoot',
    type: 'EVENT',
    spaceSlug: 'brick-terrace',
    title: 'Pre-Wedding & Short Film Shoots',
    guests: 'Flexible crew',
    detail: 'Book our yellow walls, terracotta brick terrace, and fairy-light bamboo courtyard by the hour for vibrant visual backdrops.',
    addons: ['Private Zone Block'],
  },
];

export const GUEST_REVIEWS = [
  {
    quote:
      'Walked in for a quick coffee and stayed three hours. The brick terrace under the yellow lamps feels like a hidden Mysuru gem, and the pizza crust is properly crisp.',
    author: 'Ananya R.',
    tag: 'Evening Terrace · Google Review',
  },
  {
    quote:
      'Hosted my sister’s birthday in the celebration room — they set up the floral table and cake right on time. Super pocket-friendly for college groups too.',
    author: 'Karthik M.',
    tag: 'Birthday Booking · Mysuru',
  },
  {
    quote:
      '100% veg, Jain options available, and ₹99 for a proper cappuccino in this ambience is unbeatable on Bhogadi Main Road. Double Decker Nachos are a must.',
    author: 'Divya S.',
    tag: 'Regular Guest · Bhogadi',
  },
];

export const TIME_SLOTS = [
  { value: '12:00', label: '12:00 PM' },
  { value: '13:00', label: '1:00 PM' },
  { value: '14:00', label: '2:00 PM' },
  { value: '15:00', label: '3:00 PM' },
  { value: '16:00', label: '4:00 PM' },
  { value: '17:00', label: '5:00 PM' },
  { value: '18:00', label: '6:00 PM' },
  { value: '19:00', label: '7:00 PM' },
  { value: '20:00', label: '8:00 PM' },
  { value: '21:00', label: '9:00 PM' },
];

export const BOOKING_ADDONS = [
  'Table Decor',
  'Birthday Cake',
  'Group Combo Menu',
  'Coffee Refills',
  'Jain Food Required',
];

export const DEFAULT_OFFER = {
  code: 'VIBES20',
  title: 'Free Cold Coffee or Masala Fries on your first visit',
  description: 'Show this code at the Bhogadi counter with any Thin-Crust Pizza or Pasta order.',
  validUntil: '2026-12-31',
};
