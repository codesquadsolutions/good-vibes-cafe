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
    slug: 'comet',
    index: '01',
    name: 'COMET',
    mood: 'Come Over, Make Every Time-count',
    capacity: 'Up to 20 guests',
    description:
      'Saffron-yellow walls, tall vintage Mysuru windows, freshly baked cakes in the glass counter, and Happy Hours specials — come over and make every visit count.',
    mainImg: '/media/real/real-4-1600.webp',
    mainImgSmall: '/media/real/real-4-800.webp',
    secondaryImg: '/media/real/real-3-800.webp',
    alt: 'COMET dining hall at Good Vibes Cafe with wooden tables, benches, and a coffee menu board',
    secondaryAlt: 'Patisserie counter at Good Vibes Cafe with cookie jars and a glass cake display',
    bestFor: 'Coffee dates, work sprints, dessert stops',
    defaultType: 'TABLE',
  },
  {
    slug: 'cosmo',
    index: '02',
    name: 'COSMO',
    mood: 'Come On, Stay, Make Occasions',
    capacity: 'Up to 32 guests',
    description:
      'Exposed red brick, yellow pendant lamps, hanging tyre planters, and long solid-wood picnic benches — come on in, stay awhile, and make the occasion.',
    mainImg: '/media/interior/interior-3-1600.webp',
    mainImgSmall: '/media/interior/interior-3-800.webp',
    secondaryImg: '/media/real/real-5-800.webp',
    alt: 'COSMO terrace at Good Vibes Cafe with wooden high-top tables and benches in daylight',
    secondaryAlt: 'Carved wooden jali doors beside the brick panel wall at the cafe entrance',
    bestFor: 'College gangs, evening hangouts, family dinners',
    defaultType: 'TABLE',
  },
  {
    slug: 'mars',
    index: '03',
    name: 'MARS',
    mood: 'Meet And Relax Socially',
    capacity: 'Up to 18 guests',
    description:
      'Step under a canopy of golden fairy lights framed by terracotta jali work, stone pillars, and tall bamboo — meet friends and relax socially.',
    mainImg: '/media/real/exterior-1-1600.webp',
    mainImgSmall: '/media/real/exterior-1-800.webp',
    secondaryImg: '/media/real/real-2-800.webp',
    alt: 'MARS outdoor space at Good Vibes Cafe lit up at night with neon signs and string lights',
    secondaryAlt: 'Cafe entrance with the cake display case and warm yellow walls',
    bestFor: 'Date nights, slow coffees, quiet catch-ups',
    defaultType: 'TABLE',
  },
  {
    slug: 'orbit',
    index: '04',
    name: 'ORBIT',
    mood: 'Open Retreat for Bites, Interaction & Togetherness',
    capacity: '6 to 35 guests',
    description:
      'A dedicated hall for bites, interaction, and togetherness — floral setups, birthday backdrops, team meetings, and private group events.',
    mainImg: '/media/interior/interior-8-1600.webp',
    mainImgSmall: '/media/interior/interior-8-800.webp',
    slides: CELEBRATION_SLIDES,
    secondaryImg: '/media/interior/party-hall-800.webp',
    alt: 'ORBIT celebration hall with red-draped birthday table, roses, golden birdcages, and wooden benches',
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
    price: 229,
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
    price: 109,
    tag: 'Freshly Pulled',
    note: 'Velvety micro-foam poured over a fresh espresso shot — honest cafe pricing at ₹109.',
    img: '/media/food/food-5-1200.webp',
    small: '/media/food/food-5-640.webp',
    alt: 'Latte art coffee served in a ceramic cup and saucer',
  },
];

/** Static fallback when API menu is unavailable — mirrors printed flyers. */
export const MENU_CATEGORIES = [
  {
    id: 'burgers',
    name: 'Burgers',
    items: [
      { name: 'Aloo Tikki Burger', price: 99 },
      { name: 'Veg Fusion Burger', price: 139 },
      { name: 'Paneer Burger', price: 159 },
      { name: 'Cheese Loaded Burger with Fries', price: 199 },
      { name: 'Extra Cheese', price: 39 },
    ],
  },
  {
    id: 'sandwich',
    name: 'Sandwich',
    items: [
      { name: 'TOC (Tomato, Onion, Cucumber)', price: 119 },
      { name: 'Aloo Tikki Sandwich', price: 129 },
      { name: 'Garlic and Mushroom', price: 149 },
      { name: 'Mix Veg Sandwich', price: 149 },
      { name: 'Cheesy Corn Mayo', price: 169 },
      { name: 'Spicy Paneer Sandwich', price: 169 },
      { name: 'Grilled Veg and Cheese', price: 169 },
      { name: 'Club Sandwich', price: 199, note: 'Ask us to customise the veggies / stuffing' },
    ],
  },
  {
    id: 'momos',
    name: 'Momos (Fried / Steamed)',
    items: [
      { name: 'Mix Veg', price: 119 },
      { name: 'Cheese & Corn', price: 129 },
      { name: 'Paneer', price: 129 },
    ],
  },
  {
    id: 'my-start-off',
    name: 'My Start Off',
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
      { name: 'Double Decker Cheese Nachos', price: 229 },
    ],
  },
  {
    id: 'thin-crust-pizzas',
    name: 'Thin Crust Italian Pizzas',
    note: '100% Vegetarian · Thin crust, stretched to order',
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
      { name: 'Good Vibes House Special 12 Inch (6 Slices)', price: 259, note: 'Cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn' },
    ],
  },
  {
    id: 'pasta',
    name: 'Pasta',
    note: 'Choose your pasta: Penne / Spaghetti / Rotini',
    items: [
      { name: 'Aglio e Olio', price: 199, note: 'Garlic, olive oil, red pepper flakes and parsley — a simple Italian classic, traditionally with spaghetti' },
      { name: 'Mamarose (Pink Sauce)', price: 229, note: 'Creamy and tangy tomato sauce — rich and comforting' },
      { name: 'Arrabbiata', price: 229, note: 'Bold, spicy tomato sauce with garlic and red chillies — "arrabbiata" means angry' },
      { name: 'Alfredo', price: 239, note: 'Rich, creamy sauce of butter, cream and cheese' },
      { name: 'Pasta Lasagne', price: 249, note: 'Layers of pasta, rich tomato sauce, creamy cheese and seasoned vegetables, baked golden' },
      { name: 'Creamy Pesto', price: 249, note: 'Fresh basil, garlic, pine nuts, parmesan and olive oil, blended creamy' },
      { name: 'Good Vibes Mafia Pasta', price: 249, note: 'Our signature Indian-fusion pasta — spicy, sweet and tangy tomato sauce' },
    ],
  },
  {
    id: 'coffee',
    name: 'Hot Coffee',
    items: [
      { name: 'Espresso', price: 59 },
      { name: 'Americano', price: 79 },
      { name: 'Cappuccino', price: 109 },
      { name: 'Latte', price: 109 },
      { name: 'Hot Chocolate', price: 129 },
      { name: 'Mochaccino', price: 149 },
    ],
  },
  {
    id: 'tea',
    name: 'Hot Tea',
    items: [
      { name: 'Masala Chai', price: 59 },
      { name: 'Green Tea Pot', price: 89 },
      { name: 'Black Tea Pot', price: 89 },
      { name: 'Hot Ginger & Lemon Tea', price: 119 },
    ],
  },
  {
    id: 'ice-cream-shakes',
    name: 'Ice Cream Shakes',
    items: [
      { name: 'Vanilla Shake', price: 89 },
      { name: 'Chocolate Shake', price: 99 },
      { name: 'Strawberry Shake', price: 99 },
      { name: 'Blackcurrant Shake', price: 109 },
      { name: 'Butterscotch Shake', price: 109 },
    ],
  },
  {
    id: 'iced-tea-coffee',
    name: 'Iced Tea / Coffee',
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
    id: 'thick-shakes-smoothies',
    name: 'Thick Milkshakes & Smoothies',
    items: [
      { name: 'Oreo Thick Shake', price: 129 },
      { name: 'KitKat Thick Shake', price: 139 },
      { name: 'Nutella Thick Shake', price: 139 },
      { name: 'Brownie Thick Shake', price: 149 },
      { name: 'Peanut Butter Smoothie', price: 149 },
      { name: 'Date & Nut Smoothie', price: 149 },
    ],
  },
  {
    id: 'lemonades',
    name: 'Lemonades',
    items: [
      { name: 'Lime Cooler', price: 69 },
      { name: 'Fresh Lime Soda', price: 99 },
      { name: 'Mint Lime Soda', price: 99 },
      { name: 'Ginger Lime Soda', price: 99 },
      { name: 'Mint Mojito Mocktail', price: 149 },
      { name: 'Blue Ocean Mocktail', price: 149 },
    ],
  },
  {
    id: 'sweet-endings',
    name: 'Sweet Endings',
    note: 'Dolce vita — end on a sweet note',
    items: [
      { name: 'Organic Cookies', price: 20 },
      { name: 'Mousse', price: 79 },
      { name: 'Choco Lava', price: 89 },
      { name: 'Jar Cake', price: 99, note: 'Blueberry, strawberry, chocolate, red velvet' },
      { name: 'Chocolate Brownie', price: 129 },
      { name: 'Brownie with Ice Cream & Hot Chocolate Syrup', price: 149 },
      { name: 'Cheese Cake', price: 149, note: 'Blueberry, strawberry, mango' },
      { name: 'Tiramisu', price: 149 },
    ],
  },
];

export const EVENT_PACKAGES = [
  {
    id: 'birthday',
    type: 'CELEBRATION',
    spaceSlug: 'orbit',
    title: 'Birthdays & Anniversaries',
    guests: '6 – 35 guests',
    detail: 'ORBIT setups with floral table, golden birdcages, custom cake from our patisserie & zero hall rental on group food orders.',
    addons: ['Table Decor', 'Birthday Cake'],
  },
  {
    id: 'kitty',
    type: 'CELEBRATION',
    spaceSlug: 'orbit',
    title: 'Kitty Parties & Reunions',
    guests: '8 – 30 guests',
    detail: 'Reserved long wooden tables in ORBIT, curated pizza + pasta + mocktail platters, and private space to laugh without rush.',
    addons: ['Group Combo Menu', 'Table Decor'],
  },
  {
    id: 'meeting',
    type: 'MEETING',
    spaceSlug: 'comet',
    title: 'Team Meetings & Workshops',
    guests: '5 – 25 guests',
    detail: 'Bright daytime COMET seating or COSMO terrace with fresh coffee refills, snacks, and quiet weekday slots.',
    addons: ['Coffee Refills', 'Quiet Zone'],
  },
  {
    id: 'shoot',
    type: 'EVENT',
    spaceSlug: 'cosmo',
    title: 'Pre-Wedding & Short Film Shoots',
    guests: 'Flexible crew',
    detail: 'Book COMET, COSMO, and MARS by the hour for vibrant visual backdrops across the cafe.',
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
