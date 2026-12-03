export const PHONE_TEL = '+918212978124';
export const PHONE_LABEL = '0821-2978124';
export const EMAIL = 'goodvibescafe.mysore@gmail.com';

export const ADDRESS = {
  lines: [
    'First floor, 972, Bogadi Main Rd',
    'Opposite Nirmithi Kendra Road, Bogadi 2nd Stage North',
    'Bhogadi, Mysuru, Karnataka 570006',
  ],
  maps: 'https://www.google.com/maps/search/?api=1&query=972+Bogadi+Main+Rd+opposite+Nirmithi+Kendra+Road+Bogadi+2nd+Stage+North+Bhogadi+Mysuru+Karnataka+570006',
};

export const HOURS = { label: 'Open daily', value: '12:00 PM – 10:00 PM' };

export const NAV = [
  { href: '#craft', label: 'Our Craft' },
  { href: '#menu', label: 'The Menu' },
];

export const SECTIONS = [
  { id: 'hero', label: 'Start' },
  { id: 'craft', label: 'Ingredients and craft' },
  { id: 'experience', label: 'The cafe' },
  { id: 'menu', label: 'The menu' },
  { id: 'visit', label: 'Visit' },
];

export const rupee = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
