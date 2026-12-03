// Menu transcribed from the Good Vibes menu card (prices in INR, excl. GST).

export type MenuItem = { name: string; price: number; note?: string };
export type MenuCategory = {
  id: string;
  name: string;
  intro?: string;
  addOns?: MenuItem[];
  items: MenuItem[];
};

export const MENU: MenuCategory[] = [
  {
    id: 'pizza',
    name: 'Thin Crust Pizzas',
    intro: 'Medium size. Thin crust, Italian style.',
    addOns: [
      { name: 'Add on veg', price: 29 },
      { name: 'Extra cheese', price: 39 },
    ],
    items: [
      { name: 'Margherita', price: 129, note: 'Tomato sauce, cheese, oregano, chilli flakes' },
      { name: 'Cheese and Corn', price: 149, note: 'Tomato sauce, cheese, corn, bell pepper' },
      { name: 'Oriental Magic', price: 149, note: 'Tomato sauce, cheese, bell pepper, jalapeño' },
      { name: 'Exotic Veggie', price: 159, note: 'Tomato sauce, cheese, bell pepper, zucchini, olives' },
      { name: 'Classic Mushroom', price: 159, note: 'Tomato sauce, cheese, mushroom, onion, garlic' },
      { name: 'Veggie Paradise', price: 159, note: 'Tomato sauce, cheese, bell pepper, olives, corn' },
      { name: 'Hit Hot', price: 159, note: 'Tomato sauce, cheese, onion, green chilli, bell pepper, garlic' },
      { name: 'Hawaiian', price: 169, note: 'Tomato sauce, cheese, pineapple, bell pepper, paneer, corn' },
      { name: 'Cottage House', price: 169, note: 'Tomato sauce, cheese, bell pepper, jalapeño, paneer, corn' },
      { name: 'Calzone', price: 189, note: 'Tomato sauce, cheese, zucchini, mushroom, bell pepper, oregano, olive oil' },
      { name: 'Good Vibes House Special', price: 199, note: 'Tomato sauce, cheese, onion, bell pepper, garlic, mushroom, jalapeño, corn' },
    ],
  },
  {
    id: 'pasta',
    name: 'Pasta',
    addOns: [{ name: 'Add on veg', price: 29 }],
    items: [
      { name: 'Aglio Aglio (Spaghetti)', price: 139, note: 'Olive oil, garlic and a punch of chilli flakes' },
      { name: 'Pasta Arrabiatta', price: 149, note: 'Red sauce and veggies' },
      { name: 'Pasta Pink Sauce', price: 159, note: 'Fusion of white and red sauce, veggies' },
      { name: 'Pasta Alfredo', price: 169, note: 'White sauce, babycorn, mushroom' },
      { name: 'Pasta Good Vibes Mafia', price: 169, note: 'Fusion of Indian and oriental flavours' },
      { name: 'Pasta Lasagne', price: 179, note: 'Loads of layers of cheese and veggies, baked to perfection' },
    ],
  },
  {
    id: 'start-off',
    name: 'My Start Off',
    items: [
      { name: 'Veggie Slider', price: 49 },
      { name: 'Smileys', price: 69 },
      { name: 'Garlic Bread', price: 79 },
      { name: 'Freaky Fries', price: 89 },
      { name: 'Chilli Garlic Cheese Toast', price: 99 },
      { name: 'Masala Fries', price: 99 },
      { name: 'Potato Wedges', price: 99 },
      { name: 'Crispy Bites', price: 99 },
      { name: 'Cheesy Shotz', price: 129 },
      { name: 'Nachos with Salsa', price: 149 },
      { name: 'Cheese Garlic Bread', price: 149 },
      { name: "Aunty's Nacho's", price: 159 },
      { name: 'Double Decker Cheesy Nachos', price: 189 },
    ],
  },
  {
    id: 'sandwich',
    name: 'Sandwiches',
    items: [
      { name: 'TOC (Tomato, Onion, Cucumber)', price: 89 },
      { name: 'Chilli Cheese', price: 89 },
      { name: 'Mix Veg', price: 99 },
      { name: 'Aloo Tikki', price: 99 },
      { name: 'Garlic and Mushroom', price: 99 },
      { name: 'Spicy Paneer', price: 129 },
      { name: 'Cheesy Corn Mayo', price: 139 },
      { name: 'Grilled Veg', price: 149 },
      { name: 'Club', price: 169 },
    ],
  },
  {
    id: 'burgers',
    name: 'Burgers',
    items: [
      { name: 'Veg Fusion Burger', price: 99 },
      { name: 'Paneer Burger', price: 129 },
      { name: 'Loaded Burger with Cheese and Fries', price: 149 },
    ],
  },
  {
    id: 'coffee-tea',
    name: 'Coffee and Tea',
    items: [
      { name: 'Hot Chocolate Drink', price: 89 },
      { name: 'Latte', price: 89 },
      { name: 'Cappuccino', price: 89 },
      { name: 'Mochaccino', price: 129 },
      { name: 'Masala Chai', price: 59 },
      { name: 'Hot Green Tea Pot', price: 69 },
      { name: 'Darjeeling Black Tea', price: 69 },
      { name: 'Iced Mint Tea', price: 79 },
      { name: 'Iced Lime Tea', price: 79 },
      { name: 'Hot Ginger Honey Lemon Tea', price: 99 },
    ],
  },
  {
    id: 'thirst',
    name: 'Thirst Quenchers and Shakes',
    items: [
      { name: 'Lime Cooler', price: 59 },
      { name: 'Fresh Lime Soda', price: 79 },
      { name: 'Mint Lime Soda', price: 79 },
      { name: 'Ginger Lime Soda', price: 89 },
      { name: 'Cold Coffee', price: 99 },
      { name: 'Seasonal Fresh Fruit Juice', price: 99 },
      { name: 'Mint Mojito Mocktail', price: 129 },
      { name: 'Flavoured Icecream Shake', price: 129 },
      { name: 'Blue Pearl Mocktail', price: 139 },
      { name: 'Oreo Shake', price: 139 },
      { name: 'KitKat Shake', price: 149 },
      { name: 'Nutella Shake', price: 149 },
      { name: 'Brownie Shake', price: 149 },
      { name: 'Red Velvet Shake', price: 149 },
      { name: 'Fruits and Veg Blend', price: 149 },
      { name: 'Date and Nuts Smoothie', price: 159 },
      { name: 'Peanut Butter Smoothie', price: 159 },
      { name: 'Good Vibes Fruit Punch', price: 179 },
    ],
  },
  {
    id: 'sweet',
    name: 'Sweet Endings',
    items: [
      { name: 'Organic Cookies', price: 15 },
      { name: 'Cup Cake of the Day', price: 39 },
      { name: 'Mousse of the Day', price: 49 },
      { name: 'Choco Lava', price: 69 },
      { name: 'Chocolate Brownie', price: 99 },
      { name: 'Jar Cake of the Day', price: 99 },
      { name: 'Cheese Cake', price: 129 },
      { name: 'Apple Pie', price: 129 },
      { name: 'Brownie with Ice Cream', price: 149 },
    ],
  },
  {
    id: 'dips',
    name: 'Dips',
    intro: 'Add a dip to anything.',
    items: [
      { name: 'Mint Mayo Sauce', price: 20 },
      { name: 'Garlic Mayo Sauce', price: 20 },
      { name: 'Chilli Mayo', price: 20 },
      { name: 'Thousand Island', price: 20 },
      { name: 'Eggless Mayo', price: 20 },
      { name: 'Tandoori Mayo', price: 20 },
    ],
  },
];
