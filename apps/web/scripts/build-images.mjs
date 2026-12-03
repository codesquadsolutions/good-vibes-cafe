import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SRC = path.join(root, 'assets/img/image assets');
const INTERIORS = path.join(root, 'assets/img');
const OUT = path.join(root, 'apps/web/public/assets');

const src = (name) => path.join(SRC, name);
const interior = (n) => path.join(INTERIORS, `interior ${n}.png`);

// Each job: output folder/name, source file, optional crop, optional mask, output widths.
const jobs = [
  // hero
  { out: 'hero/dough', file: src('Floating Flour-Dusted Dough.png'), widths: [1920, 960] },
  {
    out: 'hero/dough-cutout',
    file: src('Floating Flour-Dusted Dough.png'),
    crop: { left: 620, top: 110, width: 860, height: 580 },
    mask: { type: 'ellipse', cx: 0.498, cy: 0.5, rx: 0.462, ry: 0.448, feather: 6 },
    widths: [1200, 700],
  },

  // pizza showpieces
  {
    out: 'pizza/margherita-top-cutout',
    file: src('Rustic Margherita Pizza Feast-1.png'),
    crop: { left: 383, top: 15, width: 888, height: 888 },
    mask: { type: 'circle', r: 0.492 },
    widths: [1200, 700],
  },
  {
    out: 'pizza/margherita-angle-cutout',
    file: src('Rustic Margherita Pizza Spread-3.png'),
    crop: { left: 440, top: 61, width: 850, height: 762 },
    mask: { type: 'ellipse', cx: 0.505, cy: 0.515, rx: 0.482, ry: 0.474 },
    widths: [1400, 800],
  },
  { out: 'pizza/margherita-spread', file: src('Rustic Margherita Pizza Feast-1.png'), widths: [1920, 960] },
  { out: 'pizza/neapolitan-spread', file: src('Rustic Neapolitan Pizza Spread-4.png'), widths: [1920, 960] },
  { out: 'pizza/oven-margherita', file: src('Wood-Fired Neapolitan Pizza-3.png'), widths: [1920, 960] },
  { out: 'pizza/oven-peel', file: src('Wood-Fired Neapolitan Pizza-2.png'), widths: [1920, 960] },
  { out: 'pizza/oven-glow', file: src('Wood-Fired Margherita Pizza Glow-1.png'), widths: [1920, 960] },

  // ingredients (portrait cells from the 4x2 collage)
  ...[
    ['basil', 0, 0, 380],
    ['tomatoes', 382, 0, 384],
    ['mozzarella', 768, 0, 388],
    ['parmesan', 1158, 0, 378],
    ['flour', 0, 513, 380],
    ['olive-oil', 382, 513, 384],
    ['sauce', 768, 513, 388],
    ['cheese-pull', 1158, 513, 378],
  ].map(([name, left, top, width]) => ({
    out: `ingredients/${name}`,
    file: src('Rustic Pizza Ingredients and Cheese Pull-1.png'),
    crop: { left: left + 3, top: top + 3, width: width - 6, height: 505 },
    widths: [760],
  })),
  {
    out: 'ingredients/crumb',
    file: src('Rustic Pizza Ingredients Collage-3.png'),
    crop: { left: 516, top: 661, width: 504, height: 360 },
    widths: [1000],
  },
  { out: 'ingredients/flatlay', file: src('Rustic Pizza Ingredients Flatlay-2.png'), widths: [1920, 960] },

  // menu thumbnails
  {
    out: 'food/margherita',
    file: src('Rustic Margherita Pizza Feast-1.png'),
    crop: { left: 336, top: 0, width: 941, height: 941 },
    widths: [600],
  },
  {
    out: 'food/neapolitan',
    file: src('Rustic Neapolitan Pizza Spread-4.png'),
    crop: { left: 340, top: 0, width: 941, height: 941 },
    widths: [600],
  },
  {
    out: 'food/margherita-basil',
    file: src('Rustic Margherita Pizza Spread-3.png'),
    crop: { left: 390, top: 0, width: 941, height: 941 },
    widths: [600],
  },
  {
    out: 'food/oven-pizza',
    file: src('Wood-Fired Margherita Pizza Glow-1.png'),
    crop: { left: 480, top: 0, width: 941, height: 941 },
    widths: [600],
  },
  {
    out: 'food/cheese-pull',
    file: src('Rustic Pizza Ingredients Collage-3.png'),
    crop: { left: 1031, top: 661, width: 502, height: 360 },
    widths: [600],
  },

  // cafe interiors
  { out: 'cafe/brick-terrace', file: interior(4), widths: [1920, 960] },
  { out: 'cafe/fairy-lights', file: interior(6), widths: [1400, 800] },
  { out: 'cafe/lamp-terrace', file: interior(9), widths: [1000, 600] },
  { out: 'cafe/garden-corner', file: interior(5), widths: [1000, 600] },
  { out: 'cafe/yellow-hall', file: interior(1), widths: [1000, 600] },
  { out: 'cafe/garden-court', file: interior(7), widths: [1400, 800] },

  // backgrounds
  {
    out: 'backgrounds/flour-dust',
    file: src('Floating Flour-Dusted Dough.png'),
    crop: { left: 0, top: 700, width: 1672, height: 241 },
    widths: [1920],
  },
];

function maskSvg(w, h, mask) {
  const shape =
    mask.type === 'circle'
      ? `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * mask.r}" />`
      : `<ellipse cx="${w * (mask.cx ?? 0.5)}" cy="${h * (mask.cy ?? 0.5)}" rx="${w * mask.rx}" ry="${h * mask.ry}" />`;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <defs><filter id="f"><feGaussianBlur stdDeviation="${mask.feather ?? 2.5}" /></filter></defs>
      <g fill="#fff" filter="url(#f)">${shape}</g>
    </svg>`,
  );
}

for (const job of jobs) {
  await mkdir(path.join(OUT, path.dirname(job.out)), { recursive: true });

  let base = sharp(job.file);
  if (job.crop) base = base.extract(job.crop);
  let buffer = await base.png().toBuffer();

  if (job.mask) {
    const { width, height } = await sharp(buffer).metadata();
    buffer = await sharp(buffer)
      .ensureAlpha()
      .composite([{ input: maskSvg(width, height, job.mask), blend: 'dest-in' }])
      .png()
      .toBuffer();
  }

  const { width: srcWidth } = await sharp(buffer).metadata();
  for (const [i, w] of job.widths.entries()) {
    const suffix = i === 0 ? '' : `-${w}`;
    const target = path.join(OUT, `${job.out}${suffix}.webp`);
    await sharp(buffer)
      .resize({ width: Math.min(w, srcWidth), withoutEnlargement: true })
      .webp({ quality: job.mask ? 88 : 80, alphaQuality: 90 })
      .toFile(target);
  }
  console.log('✓', job.out);
}
