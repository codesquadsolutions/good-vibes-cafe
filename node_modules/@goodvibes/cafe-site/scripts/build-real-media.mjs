import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const IMG_DIR = path.join(ROOT, 'assets', 'img');
const PHOTOS_DIR = path.join(IMG_DIR, 'real cafe photos');
const OUT_DIR = path.resolve(import.meta.dirname, '..', 'public', 'media');

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function processImage(srcPath, outBase, widths, quality = 82) {
  for (const width of widths) {
    const outPath = `${outBase}-${width}.webp`;
    await sharp(srcPath)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toFile(outPath);
  }
}

async function main() {
  const interiorOut = path.join(OUT_DIR, 'interior');
  const foodOut = path.join(OUT_DIR, 'food');
  const realOut = path.join(OUT_DIR, 'real');
  const brandOut = path.join(OUT_DIR, 'brand');
  await Promise.all([interiorOut, foodOut, realOut, brandOut].map(ensureDir));

  // Cafe photos from assets/img/real cafe photos
  await processImage(path.join(PHOTOS_DIR, 'interior 3.png'), path.join(interiorOut, 'interior-3'), [1600, 800], 82);
  await processImage(path.join(PHOTOS_DIR, 'interior 8.png'), path.join(interiorOut, 'interior-8'), [1600, 800], 82);
  await processImage(path.join(PHOTOS_DIR, 'party hall.jpeg'), path.join(interiorOut, 'party-hall'), [1600, 800], 84);
  await processImage(path.join(PHOTOS_DIR, 'exterior 1.png'), path.join(realOut, 'exterior-1'), [1600, 800], 82);

  for (let i = 1; i <= 5; i++) {
    await processImage(path.join(PHOTOS_DIR, `${i}.jpeg`), path.join(realOut, `real-${i}`), [1600, 800], 82);
  }

  // Food and brand assets
  for (let i = 1; i <= 6; i++) {
    await processImage(path.join(IMG_DIR, 'food', `${i}.png`), path.join(foodOut, `food-${i}`), [1200, 640], 84);
  }

  const logoSrc = path.join(IMG_DIR, 'logo.jpg');
  await sharp(logoSrc).resize(512, 512).webp({ quality: 92 }).toFile(path.join(brandOut, 'logo-512.webp'));
  await sharp(logoSrc).resize(256, 256).webp({ quality: 92 }).toFile(path.join(brandOut, 'logo-256.webp'));
  await sharp(logoSrc).resize(64, 64).png().toFile(path.join(brandOut, 'favicon-64.png'));

  console.log('Generated responsive WebP media in public/media/{interior,real,food,brand}');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
