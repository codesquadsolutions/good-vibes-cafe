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
  // Pick up and dine-in (booked ahead) orders are prepaid to this UPI ID.
  upiId: '9916087397-3@ybl',
  upiName: 'Good Vibes Cafe',
  // Offline fallback timings if the API is unreachable (seconds after place).
  prepAfter: 12,
  readyAfter: 55
};

/* Pizza size — cafe serves Large only */
window.PIZZA = {
  sizes: {
    L: { label: 'Large',  base: 329, factor: 1.25, scale: 1 }
  },
  toppings: [
    { id: 'mozzarella', name: 'Mozzarella', price: 40, hint: 'Extra cheese' },
    { id: 'mushroom',   name: 'Mushroom',   price: 40 },
    { id: 'olives',     name: 'Olives',     price: 35 },
    { id: 'basil',      name: 'Basil',      price: 30 },
    { id: 'peppers',    name: 'Capsicum',   price: 35 },
    { id: 'onion',      name: 'Onion',      price: 30 },
    { id: 'tomato',     name: 'Tomato',     price: 30 },
    { id: 'zucchini',   name: 'Zucchini',   price: 40 },
    { id: 'corn',       name: 'Corn',       price: 35 },
    { id: 'babycorn',   name: 'Baby Corn',  price: 40 },
    { id: 'paneer',     name: 'Paneer',     price: 50 },
    { id: 'jalapeno',   name: 'Jalape\u00F1o', price: 35 }
  ],
  maxPerTopping: 3,
  // Builder presets. Empty: the cafe's pizzas come from the live menu as regular items.
  // Presets only list under a category with id 'pizza'.
  presets: []
};

/* Live menu comes from /api/menu (js/menu-live.js), which fills these in place. */
window.CATEGORIES = [];
window.MENU = [];
window.ADDONS_BY_CAT = {};
window.PAIRS_BY_CAT = {};

/* Offline fallback, same shape as /api/menu. Generated from DEFAULT_MENU in apps/api/src/lib/bootstrap.ts. */
window.MENU_FALLBACK = [
  { slug: 'burgers', name: 'Burgers', items: [
    { catalogKey: 'aloo-tikki-burger', name: 'Aloo Tikki Burger', price: 99 },
    { catalogKey: 'veg-fusion-burger', name: 'Veg Fusion Burger', price: 139 },
    { catalogKey: 'paneer-burger', name: 'Paneer Burger', price: 159 },
    { catalogKey: 'cheese-loaded-burger-with-fries', name: 'Cheese Loaded Burger with Fries', price: 199 },
    { catalogKey: 'extra-cheese', name: 'Extra Cheese', price: 39 },
  ] },
  { slug: 'sandwich', name: 'Sandwich', items: [
    { catalogKey: 'toc-tomato-onion-cucumber', name: 'TOC (Tomato, Onion, Cucumber)', price: 119 },
    { catalogKey: 'aloo-tikki-sandwich', name: 'Aloo Tikki Sandwich', price: 129 },
    { catalogKey: 'garlic-and-mushroom', name: 'Garlic and Mushroom', price: 149 },
    { catalogKey: 'mix-veg-sandwich', name: 'Mix Veg Sandwich', price: 149 },
    { catalogKey: 'cheesy-corn-mayo', name: 'Cheesy Corn Mayo', price: 169 },
    { catalogKey: 'spicy-paneer-sandwich', name: 'Spicy Paneer Sandwich', price: 169 },
    { catalogKey: 'grilled-veg-and-cheese', name: 'Grilled Veg and Cheese', price: 169 },
    { catalogKey: 'club-sandwich', name: 'Club Sandwich', price: 199, note: 'Ask us to customise the veggies / stuffing' },
  ] },
  { slug: 'momos', name: 'Momos (Fried / Steamed)', items: [
    { catalogKey: 'mix-veg', name: 'Mix Veg', price: 119 },
    { catalogKey: 'cheese-and-corn', name: 'Cheese & Corn', price: 129 },
    { catalogKey: 'paneer', name: 'Paneer', price: 129 },
  ] },
  { slug: 'my-start-off', name: 'My Start Off', items: [
    { catalogKey: 'smileys', name: 'Smileys', price: 99 },
    { catalogKey: 'french-fries', name: 'French Fries', price: 129 },
    { catalogKey: 'masala-fries', name: 'Masala Fries', price: 129 },
    { catalogKey: 'crispy-bites', name: 'Crispy Bites', price: 129 },
    { catalogKey: 'garlic-bread', name: 'Garlic Bread', price: 129 },
    { catalogKey: 'potato-wedges', name: 'Potato Wedges', price: 139 },
    { catalogKey: 'cheesy-shotz', name: 'Cheesy Shotz', price: 149 },
    { catalogKey: 'tomato-bruschetta', name: 'Tomato Bruschetta', price: 149 },
    { catalogKey: 'mushroom-bruschetta', name: 'Mushroom Bruschetta', price: 149 },
    { catalogKey: 'cheese-garlic-bread', name: 'Cheese Garlic Bread', price: 179 },
    { catalogKey: 'chilli-garlic-cheese-toast', name: 'Chilli Garlic Cheese Toast', price: 179 },
    { catalogKey: 'cheese-nachos', name: 'Cheese Nachos', price: 189 },
    { catalogKey: 'double-decker-cheese-nachos', name: 'Double Decker Cheese Nachos', price: 229 },
  ] },
  { slug: 'thin-crust-pizzas', name: 'Thin Crust Italian Pizzas', items: [
    { catalogKey: 'margherita-pizza', name: 'Margherita Pizza', price: 149, note: 'Cheese, oregano, chilli flakes' },
    { catalogKey: 'cheese-and-corn-pizza', name: 'Cheese and Corn Pizza', price: 179, note: 'Cheese, bell pepper, corn' },
    { catalogKey: 'oriental-magic', name: 'Oriental Magic', price: 199, note: 'Cheese, bell pepper, jalapeño' },
    { catalogKey: 'exotic-veggie-pizza', name: 'Exotic Veggie Pizza', price: 219, note: 'Cheese, bell pepper, zucchini, olives' },
    { catalogKey: 'classic-mushroom-pizza', name: 'Classic Mushroom Pizza', price: 219, note: 'Cheese, mushroom, onion, garlic' },
    { catalogKey: 'veggie-paradise-pizza', name: 'Veggie Paradise Pizza', price: 219, note: 'Cheese, bell pepper, olives, corn' },
    { catalogKey: 'hit-hot-pizza', name: 'Hit Hot Pizza', price: 219, note: 'Cheese, onion, green chilli, bell pepper, garlic' },
    { catalogKey: 'hawaiian-pizza', name: 'Hawaiian Pizza', price: 229, note: 'Cheese, pineapple, bell pepper, paneer, corn' },
    { catalogKey: 'cottage-house-pizza', name: 'Cottage House Pizza', price: 229, note: 'Cheese, bell pepper, jalapeño, paneer, corn' },
    { catalogKey: 'good-vibes-house-special-12-inch-6-slices', name: 'Good Vibes House Special 12 Inch (6 Slices)', price: 259, note: 'Cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn' },
  ] },
  { slug: 'pasta', name: 'Pasta', items: [
    { catalogKey: 'aglio-e-olio', name: 'Aglio e Olio', price: 199, note: 'Garlic, olive oil, red pepper flakes and parsley — a simple Italian classic, traditionally with spaghetti' },
    { catalogKey: 'mamarose-pink-sauce', name: 'Mamarose (Pink Sauce)', price: 229, note: 'Creamy and tangy tomato sauce — rich and comforting' },
    { catalogKey: 'arrabbiata', name: 'Arrabbiata', price: 229, note: 'Bold, spicy tomato sauce with garlic and red chillies — "arrabbiata" means angry' },
    { catalogKey: 'alfredo', name: 'Alfredo', price: 239, note: 'Rich, creamy sauce of butter, cream and cheese' },
    { catalogKey: 'pasta-lasagne', name: 'Pasta Lasagne', price: 249, note: 'Layers of pasta, rich tomato sauce, creamy cheese and seasoned vegetables, baked golden' },
    { catalogKey: 'creamy-pesto', name: 'Creamy Pesto', price: 249, note: 'Fresh basil, garlic, pine nuts, parmesan and olive oil, blended creamy' },
    { catalogKey: 'good-vibes-mafia-pasta', name: 'Good Vibes Mafia Pasta', price: 249, note: 'Our signature Indian-fusion pasta — spicy, sweet and tangy tomato sauce' },
  ] },
  { slug: 'coffee', name: 'Hot Coffee', items: [
    { catalogKey: 'espresso', name: 'Espresso', price: 59 },
    { catalogKey: 'americano', name: 'Americano', price: 79 },
    { catalogKey: 'cappuccino', name: 'Cappuccino', price: 109 },
    { catalogKey: 'latte', name: 'Latte', price: 109 },
    { catalogKey: 'hot-chocolate', name: 'Hot Chocolate', price: 129 },
    { catalogKey: 'mochaccino', name: 'Mochaccino', price: 149 },
  ] },
  { slug: 'tea', name: 'Hot Tea', items: [
    { catalogKey: 'masala-chai', name: 'Masala Chai', price: 59 },
    { catalogKey: 'green-tea-pot', name: 'Green Tea Pot', price: 89 },
    { catalogKey: 'black-tea-pot', name: 'Black Tea Pot', price: 89 },
    { catalogKey: 'hot-ginger-and-lemon-tea', name: 'Hot Ginger & Lemon Tea', price: 119 },
  ] },
  { slug: 'ice-cream-shakes', name: 'Ice Cream Shakes', items: [
    { catalogKey: 'vanilla-shake', name: 'Vanilla Shake', price: 89 },
    { catalogKey: 'chocolate-shake', name: 'Chocolate Shake', price: 99 },
    { catalogKey: 'strawberry-shake', name: 'Strawberry Shake', price: 99 },
    { catalogKey: 'blackcurrant-shake', name: 'Blackcurrant Shake', price: 109 },
    { catalogKey: 'butterscotch-shake', name: 'Butterscotch Shake', price: 109 },
  ] },
  { slug: 'iced-tea-coffee', name: 'Iced Tea / Coffee', items: [
    { catalogKey: 'iced-lime-tea', name: 'Iced Lime Tea', price: 89 },
    { catalogKey: 'iced-mint-tea', name: 'Iced Mint Tea', price: 89 },
    { catalogKey: 'iced-americano', name: 'Iced Americano', price: 89 },
    { catalogKey: 'iced-mocha', name: 'Iced Mocha', price: 129 },
    { catalogKey: 'iced-spanish-latte', name: 'Iced Spanish Latte', price: 129 },
    { catalogKey: 'cold-coffee', name: 'Cold Coffee', price: 139 },
  ] },
  { slug: 'thick-shakes-smoothies', name: 'Thick Milkshakes & Smoothies', items: [
    { catalogKey: 'oreo-thick-shake', name: 'Oreo Thick Shake', price: 129 },
    { catalogKey: 'kitkat-thick-shake', name: 'KitKat Thick Shake', price: 139 },
    { catalogKey: 'nutella-thick-shake', name: 'Nutella Thick Shake', price: 139 },
    { catalogKey: 'brownie-thick-shake', name: 'Brownie Thick Shake', price: 149 },
    { catalogKey: 'peanut-butter-smoothie', name: 'Peanut Butter Smoothie', price: 149 },
    { catalogKey: 'date-and-nut-smoothie', name: 'Date & Nut Smoothie', price: 149 },
  ] },
  { slug: 'lemonades', name: 'Lemonades', items: [
    { catalogKey: 'lime-cooler', name: 'Lime Cooler', price: 69 },
    { catalogKey: 'fresh-lime-soda', name: 'Fresh Lime Soda', price: 99 },
    { catalogKey: 'mint-lime-soda', name: 'Mint Lime Soda', price: 99 },
    { catalogKey: 'ginger-lime-soda', name: 'Ginger Lime Soda', price: 99 },
    { catalogKey: 'mint-mojito-mocktail', name: 'Mint Mojito Mocktail', price: 149 },
    { catalogKey: 'blue-ocean-mocktail', name: 'Blue Ocean Mocktail', price: 149 },
  ] },
  { slug: 'sweet-endings', name: 'Sweet Endings', items: [
    { catalogKey: 'organic-cookies', name: 'Organic Cookies', price: 20 },
    { catalogKey: 'mousse', name: 'Mousse', price: 79 },
    { catalogKey: 'choco-lava', name: 'Choco Lava', price: 89 },
    { catalogKey: 'jar-cake', name: 'Jar Cake', price: 99, note: 'Blueberry, strawberry, chocolate, red velvet' },
    { catalogKey: 'chocolate-brownie', name: 'Chocolate Brownie', price: 129 },
    { catalogKey: 'brownie-with-ice-cream-and-hot-chocolate-syrup', name: 'Brownie with Ice Cream & Hot Chocolate Syrup', price: 149 },
    { catalogKey: 'cheese-cake', name: 'Cheese Cake', price: 149, note: 'Blueberry, strawberry, mango' },
    { catalogKey: 'tiramisu', name: 'Tiramisu', price: 149 },
  ] },
];
