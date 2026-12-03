import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SRC = path.join(root, 'assets/img/image assets');
const OUT = path.join(root, 'apps/web/public/assets/pizza');

const src = (name) => path.join(SRC, name);

await mkdir(OUT, { recursive: true });

// 1. Raw hand-stretched circular dough base (900x900) built from real flour-dusted dough photography
{
  const S = 900;
  // Extract a smooth, warm cream patch of real dough surface
  const doughTex = await sharp(src('Floating Flour-Dusted Dough.png'))
    .extract({ left: 965, top: 365, width: 340, height: 230 })
    .resize(S, S, { fit: 'cover' })
    .modulate({ brightness: 1.07, saturation: 0.78 })
    .blur(0.6)
    .png()
    .toBuffer();

  // Shading overlay: soft recessed center, puffy outer cornicione rim, subtle oven-ready dimples & directional light
  const shadingSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
      <defs>
        <!-- Outer puffy rim highlight & recessed center shadow -->
        <radialGradient id="rim" cx="48%" cy="46%" r="50%">
          <stop offset="0%" stop-color="#f7f0e2" stop-opacity="0.16"/>
          <stop offset="56%" stop-color="#d8c3a5" stop-opacity="0.22"/>
          <stop offset="72%" stop-color="#bfa27e" stop-opacity="0.40"/>
          <stop offset="81%" stop-color="#fff9ee" stop-opacity="0.48"/>
          <stop offset="91%" stop-color="#e5d5bc" stop-opacity="0.25"/>
          <stop offset="97%" stop-color="#7c5d41" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#4e3522" stop-opacity="0.72"/>
        </radialGradient>
        <!-- Subtle top-left directional sunlight -->
        <linearGradient id="dir" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.26"/>
          <stop offset="45%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#3a2212" stop-opacity="0.34"/>
        </linearGradient>
        <filter id="soft"><feGaussianBlur stdDeviation="8"/></filter>
        <filter id="rimBlur"><feGaussianBlur stdDeviation="3.5"/></filter>
      </defs>
      <circle cx="${S / 2}" cy="${S / 2}" r="438" fill="url(#rim)"/>
      <circle cx="${S / 2}" cy="${S / 2}" r="438" fill="url(#dir)"/>
      <!-- Hand-pressed inner lip crease -->
      <circle cx="${S / 2}" cy="${S / 2}" r="335" fill="none" stroke="#8e6d4b" stroke-width="18" opacity="0.22" filter="url(#soft)"/>
      <circle cx="${S / 2 - 6}" cy="${S / 2 - 6}" r="365" fill="none" stroke="#fffaf0" stroke-width="16" opacity="0.26" filter="url(#soft)"/>
      <!-- Subtle dimples in the dough -->
      <g fill="#a6845e" opacity="0.22" filter="url(#soft)">
        <ellipse cx="360" cy="340" rx="22" ry="16" transform="rotate(-18 360 340)"/>
        <ellipse cx="520" cy="310" rx="18" ry="13" transform="rotate(24 520 310)"/>
        <ellipse cx="470" cy="490" rx="24" ry="18" transform="rotate(10 470 490)"/>
        <ellipse cx="330" cy="520" rx="20" ry="15" transform="rotate(-25 330 520)"/>
        <ellipse cx="565" cy="455" rx="19" ry="14" transform="rotate(15 565 455)"/>
        <ellipse cx="420" cy="580" rx="18" ry="12"/>
      </g>
    </svg>
  `);

  // Slightly organic circular mask (not mathematically sterile)
  const maskSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
      <defs><filter id="f"><feGaussianBlur stdDeviation="2.2"/></filter></defs>
      <path filter="url(#f)" fill="#fff" d="
        M 450,16
        C 575,14 695,62 778,150
        C 856,232 886,342 884,454
        C 882,576 838,690 752,772
        C 666,854 560,886 446,884
        C 326,882 214,838 130,754
        C 46,668 14,558 16,444
        C 18,324 62,212 146,128
        C 230,44 334,18 450,16 Z
      "/>
    </svg>
  `);

  const doughBuf = await sharp(doughTex)
    .ensureAlpha()
    .composite([
      { input: shadingSvg, blend: 'over' },
      { input: maskSvg, blend: 'dest-in' },
    ])
    .webp({ quality: 88, alphaQuality: 92 })
    .toFile(path.join(OUT, 'raw-dough-base.webp'));
  console.log('✓ pizza/raw-dough-base.webp', doughBuf.size);
}

// 2. Real photographic tomato sauce layer (900x900) from Rustic Pizza Ingredients Collage-3 bottom-left bowl
{
  const S = 900;
  // Crop the pure glossy red tomato sauce interior from the bowl in Rustic Pizza Ingredients and Cheese Pull-1 (col 2, row 1: x=768..1156, y=513..1024)
  const sauceTex = await sharp(src('Rustic Pizza Ingredients and Cheese Pull-1.png'))
    .extract({ left: 825, top: 690, width: 270, height: 215 })
    .resize(S, S, { fit: 'cover' })
    .modulate({ brightness: 1.02, saturation: 1.15 })
    .webp({ quality: 86 })
    .toFile(path.join(OUT, 'sauce-texture.webp'));
  console.log('✓ pizza/sauce-texture.webp', sauceTex.size);
}

// 3. Real mozzarella slice cut-outs (two organic shapes from ingredients/mozzarella)
{
  const S = 220;
  const mozzTex = await sharp(src('Rustic Pizza Ingredients and Cheese Pull-1.png'))
    .extract({ left: 820, top: 185, width: 180, height: 160 })
    .resize(S, S, { fit: 'cover' })
    .modulate({ brightness: 1.12, saturation: 0.65 })
    .png()
    .toBuffer();

  const shapes = [
    // Half-moon fresh mozzarella slice
    `M 36,128 C 30,72 78,28 136,36 C 176,42 198,82 184,126 C 170,168 122,186 76,174 C 48,166 38,148 36,128 Z`,
    // Tear-drop / organic torn fior di latte piece
    `M 44,112 C 42,60 92,34 148,46 C 186,54 196,98 176,140 C 156,178 96,184 62,158 C 46,146 44,128 44,112 Z`,
  ];

  for (let i = 0; i < shapes.length; i++) {
    const shade = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
        <defs>
          <radialGradient id="g" cx="38%" cy="35%" r="62%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>
            <stop offset="68%" stop-color="#f3ead9" stop-opacity="0.06"/>
            <stop offset="100%" stop-color="#8b7355" stop-opacity="0.36"/>
          </radialGradient>
          <filter id="b"><feGaussianBlur stdDeviation="2"/></filter>
        </defs>
        <path d="${shapes[i]}" fill="url(#g)"/>
      </svg>
    `);
    const mask = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
        <defs><filter id="b"><feGaussianBlur stdDeviation="2"/></filter></defs>
        <path d="${shapes[i]}" fill="#fff" filter="url(#b)"/>
      </svg>
    `);
    const res = await sharp(mozzTex)
      .ensureAlpha()
      .composite([
        { input: shade, blend: 'over' },
        { input: mask, blend: 'dest-in' },
      ])
      .webp({ quality: 90, alphaQuality: 92 })
      .toFile(path.join(OUT, `mozzarella-${i + 1}.webp`));
    console.log(`✓ pizza/mozzarella-${i + 1}.webp`, res.size);
  }
}

// 4. Real basil leaf cut-outs from real basil photography
{
  const S = 220;
  const basilTex = await sharp(src('Rustic Pizza Ingredients Collage-3.png'))
    .extract({ left: 105, top: 25, width: 220, height: 220 })
    .resize(S, S, { fit: 'cover' })
    .modulate({ brightness: 1.06, saturation: 1.12 })
    .png()
    .toBuffer();

  const leafPath = `M 110,18 C 156,42 182,88 176,136 C 170,174 140,196 110,204 C 80,196 50,174 44,136 C 38,88 64,42 110,18 Z`;
  const veinSvg = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
      <defs>
        <linearGradient id="leafLight" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#c9f08a" stop-opacity="0.24"/>
          <stop offset="50%" stop-color="#2f661d" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#0f2908" stop-opacity="0.38"/>
        </linearGradient>
      </defs>
      <path d="${leafPath}" fill="url(#leafLight)"/>
      <path d="M110,28 L110,194" stroke="#b9e27e" stroke-width="2.2" opacity="0.45" fill="none"/>
      <path d="M110,72 Q138,62 152,78 M110,108 Q144,98 160,118 M110,144 Q138,136 150,152" stroke="#b9e27e" stroke-width="1.4" opacity="0.32" fill="none"/>
      <path d="M110,72 Q82,62 68,78 M110,108 Q76,98 60,118 M110,144 Q82,136 70,152" stroke="#b9e27e" stroke-width="1.4" opacity="0.32" fill="none"/>
    </svg>
  `);
  const leafMask = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
      <defs><filter id="b"><feGaussianBlur stdDeviation="1.6"/></filter></defs>
      <path d="${leafPath}" fill="#fff" filter="url(#b)"/>
    </svg>
  `);

  const res = await sharp(basilTex)
    .ensureAlpha()
    .composite([
      { input: veinSvg, blend: 'over' },
      { input: leafMask, blend: 'dest-in' },
    ])
    .webp({ quality: 90, alphaQuality: 92 })
    .toFile(path.join(OUT, 'basil-leaf.webp'));
  console.log('✓ pizza/basil-leaf.webp', res.size);
}

// 5. Wide oven interior crop (shows the fire & stone hearth with baked pizza right in center)
{
  const res = await sharp(src('Wood-Fired Neapolitan Pizza-3.png'))
    .extract({ left: 100, top: 180, width: 1472, height: 610 })
    .resize(1400)
    .webp({ quality: 84 })
    .toFile(path.join(OUT, 'oven-slot.webp'));
  console.log('✓ pizza/oven-slot.webp', res.size);
}
