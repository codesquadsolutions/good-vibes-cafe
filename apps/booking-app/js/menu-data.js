/* ------------------------------------------------------------------
   Good Vibes Cafe - menu data
   Edit this file to change the menu, prices and pizza toppings.
   Prices are in rupees (whole numbers).
------------------------------------------------------------------- */
window.CAFE = {
  name: 'Good Vibes',
  tagline: 'Scan. Order. Good vibes.',
  currency: '\u20B9',
  tables: 12,
  // Offline fallback timings if the API is unreachable (seconds after place).
  prepAfter: 12,
  readyAfter: 55
};

/* Size toggle (S / M / L) used by the pizza builder and by sized drinks */
window.PIZZA = {
  sizes: {
    S: { label: 'Small',  base: 179, factor: 0.8,  scale: 0.84 },
    M: { label: 'Medium', base: 249, factor: 1,    scale: 0.92 },
    L: { label: 'Large',  base: 329, factor: 1.25, scale: 1 }
  },
  toppings: [
    { id: 'mozzarella', name: 'Mozzarella', price: 40, hint: 'Extra cheese' },
    { id: 'pepperoni',  name: 'Pepperoni',  price: 50 },
    { id: 'mushroom',   name: 'Mushroom',   price: 40 },
    { id: 'olives',     name: 'Olives',     price: 35 },
    { id: 'basil',      name: 'Basil',      price: 30 },
    { id: 'peppers',    name: 'Peppers',    price: 35 },
    { id: 'onion',      name: 'Red onion',  price: 30 },
    { id: 'tomato',     name: 'Tomato',     price: 30 }
  ],
  maxPerTopping: 3,
  // Ready-made pizzas: listed on the menu and quick-added; only "Build your pizza" opens the builder.
  presets: [
    { id: 'margherita', name: 'Margherita',  emoji: '\uD83C\uDF45', desc: 'Mozzarella, basil, tomato', size: 'M', toppings: { mozzarella: 1, basil: 1, tomato: 1 }, pairsWith: ['lemonade', 'brownie'] },
    { id: 'garden',     name: 'Garden Fresh', emoji: '\uD83E\uDD6C', desc: 'Mushroom, peppers, red onion, olives', size: 'M', toppings: { mozzarella: 1, mushroom: 1, peppers: 1, onion: 1, olives: 1 }, pairsWith: ['mojito', 'lemonade'] },
    { id: 'loaded',     name: 'Loaded Pepperoni', emoji: '\uD83C\uDF55', desc: 'Double mozzarella, double pepperoni, olives', size: 'M', toppings: { mozzarella: 2, pepperoni: 2, olives: 1 }, pairsWith: ['mojito', 'coldcoffee'] }
  ]
};

/* sizes: true => item shows S / M / L (price add-ons below) */
window.SIZE_ADDON = { S: 0, M: 30, L: 60 };

window.CATEGORIES = [
  { id: 'pizza',   name: 'Pizza' },
  { id: 'coffee',  name: 'Coffee' },
  { id: 'cold',    name: 'Cold drinks' },
  { id: 'bites',   name: 'Bites' },
  { id: 'dessert', name: 'Desserts' }
];

/* Category → preferred complement categories (order matters). */
window.PAIRS_BY_CAT = {
  pizza:   ['cold', 'coffee', 'dessert'],
  bites:   ['cold', 'coffee', 'dessert'],
  coffee:  ['dessert', 'bites'],
  cold:    ['bites', 'dessert'],
  dessert: ['coffee']
};

window.MENU = [
  // Coffee
  { id: 'espresso',   cat: 'coffee', name: 'Espresso',          emoji: '\u2615',         desc: 'Double shot, strong and smooth',          price: 110, veg: true, pairsWith: ['brownie'] },
  { id: 'cappuccino', cat: 'coffee', name: 'Cappuccino',        emoji: '\u2615',         desc: 'Espresso, steamed milk, thick foam',      price: 150, veg: true, sizes: true, popular: true, pairsWith: ['brownie', 'waffle'] },
  { id: 'latte',      cat: 'coffee', name: 'Café Latte',        emoji: '\uD83E\uDD5B',   desc: 'Silky milk, a gentle espresso kick',      price: 160, veg: true, sizes: true, pairsWith: ['cheesecake'] },
  { id: 'filter',     cat: 'coffee', name: 'Filter Coffee',     emoji: '\u2615',         desc: 'South Indian style, frothy and sweet',    price: 80,  veg: true, pairsWith: ['maggi'] },
  { id: 'mocha',      cat: 'coffee', name: 'Mocha',             emoji: '\uD83C\uDF6B',   desc: 'Espresso meets dark chocolate',           price: 180, veg: true, sizes: true, pairsWith: ['brownie'] },
  { id: 'coldcoffee', cat: 'coffee', name: 'Cold Coffee',       emoji: '\uD83E\uDDCA',   desc: 'Blended with ice cream, thick and cold',  price: 170, veg: true, sizes: true, popular: true, pairsWith: ['waffle', 'fries'] },

  // Cold drinks
  { id: 'lemonade',   cat: 'cold',   name: 'Fresh Lemonade',    emoji: '\uD83C\uDF4B',   desc: 'Sweet, salty or mixed',                   price: 90,  veg: true, sizes: true, pairsWith: ['fries', 'sandwich'] },
  { id: 'mojito',     cat: 'cold',   name: 'Mint Mojito',       emoji: '\uD83C\uDF3F',   desc: 'Lime, mint, soda, lots of ice',           price: 130, veg: true, sizes: true, pairsWith: ['wrap', 'fries'] },
  { id: 'icedtea',    cat: 'cold',   name: 'Peach Iced Tea',    emoji: '\uD83C\uDF51',   desc: 'Brewed black tea, peach, ice',            price: 120, veg: true, sizes: true, pairsWith: ['sandwich'] },
  { id: 'smoothie',   cat: 'cold',   name: 'Berry Smoothie',    emoji: '\uD83C\uDF53',   desc: 'Strawberry, blueberry, yoghurt',          price: 170, veg: true, sizes: true, pairsWith: ['waffle'] },
  { id: 'mango',      cat: 'cold',   name: 'Mango Shake',       emoji: '\uD83E\uDD6D',   desc: 'Alphonso mango, milk, a pinch of cardamom', price: 160, veg: true, sizes: true, pairsWith: ['brownie'] },

  // Bites
  { id: 'sandwich',   cat: 'bites',  name: 'Grilled Veg Sandwich', emoji: '\uD83E\uDD6A', desc: 'Grilled veggies, cheese, green chutney',  price: 140, veg: true, pairsWith: ['lemonade', 'icedtea'] },
  { id: 'maggi',      cat: 'bites',  name: 'Cheese Maggi',      emoji: '\uD83C\uDF5C',   desc: 'Classic masala noodles, loaded with cheese', price: 120, veg: true, popular: true, pairsWith: ['filter', 'lemonade'] },
  { id: 'fries',      cat: 'bites',  name: 'Peri Peri Fries',   emoji: '\uD83C\uDF5F',   desc: 'Crisp fries, peri peri seasoning, dip',   price: 130, veg: true, pairsWith: ['mojito', 'lemonade'] },
  { id: 'burger',     cat: 'bites',  name: 'Crispy Veg Burger', emoji: '\uD83C\uDF54',   desc: 'Crunchy patty, lettuce, house sauce',     price: 160, veg: true, pairsWith: ['fries', 'mojito'] },
  { id: 'wrap',       cat: 'bites',  name: 'Paneer Tikka Wrap', emoji: '\uD83C\uDF2F',   desc: 'Smoky paneer, onions, mint mayo',         price: 180, veg: true, pairsWith: ['mojito', 'lemonade'] },
  { id: 'garlic',     cat: 'bites',  name: 'Cheesy Garlic Bread', emoji: '\uD83E\uDD56', desc: 'Baked with garlic butter and mozzarella', price: 140, veg: true, pairsWith: ['lemonade', 'cappuccino'] },

  // Desserts
  { id: 'brownie',    cat: 'dessert', name: 'Walnut Brownie',   emoji: '\uD83C\uDF6B',   desc: 'Warm, with a scoop of vanilla',           price: 140, veg: true, popular: true, pairsWith: ['cappuccino', 'espresso'] },
  { id: 'cheesecake', cat: 'dessert', name: 'Blueberry Cheesecake', emoji: '\uD83C\uDF70', desc: 'Baked, creamy, with berry compote',      price: 180, veg: true, pairsWith: ['latte', 'cappuccino'] },
  { id: 'waffle',     cat: 'dessert', name: 'Nutella Waffle',   emoji: '\uD83E\uDDC7',   desc: 'Crisp waffle, Nutella, banana',           price: 160, veg: true, pairsWith: ['cappuccino', 'coldcoffee'] }
];
