const ORDER_BASE = (
  import.meta.env.VITE_ORDER_URL || 'https://order.cafegoodvibes.in'
).replace(/\/$/, '');

const LOGO_URL = `${import.meta.env.BASE_URL}logo-transparent.png`;

/**
 * Kitchen / QR floor number (1–99).
 * Prefers explicit orderNumber. Only auto-reads simple labels like "T5" or "12"
 * — never "Long Table 1" (that would collide with T1).
 */
export function orderTableNumber(table) {
  const explicit = Number(table?.orderNumber);
  if (Number.isInteger(explicit) && explicit >= 1 && explicit <= 99) return explicit;

  const label = String(table?.label || '').trim();
  const simple = label.match(/^t?\s*(\d{1,2})$/i);
  if (!simple) return null;
  const n = Number(simple[1]);
  return n >= 1 && n <= 99 ? n : null;
}

export function orderUrlForTable(table) {
  const n = orderTableNumber(table);
  if (!n) return null;
  return `${ORDER_BASE}/?table=${n}&lock=1`;
}

function downloadBlob(blob, filename) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load cafe logo'));
    img.src = src;
  });
}

function wrapCenteredText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let line = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const next = `${line} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) line = next;
    else {
      lines.push(line);
      line = words[i];
    }
  }
  lines.push(line);
  return lines.slice(0, 2);
}

/** Build a printable sticker PNG and trigger download. */
export async function downloadTableQr(table) {
  const n = orderTableNumber(table);
  const url = orderUrlForTable(table);
  if (!n || !url) {
    throw new Error(
      'Set an Order QR # (1–99) for this table. Simple labels like T5 work automatically; names like “Long Table 1” need their own number so they don’t clash with T1.',
    );
  }

  const QRCode = (await import('qrcode')).default;
  const size = 720;
  const headerH = 168;
  const footerH = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = headerH + size - 48 + footerH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create QR image');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const logoH = 124;
  const logoPad = 40;
  const logoY = 22;
  let logoW = logoH;
  try {
    const logo = await loadImage(LOGO_URL);
    logoW = Math.round((logo.width / logo.height) * logoH);
    ctx.drawImage(logo, logoPad, logoY, logoW, logoH);
  } catch {
    // text-only brand if logo fails
  }

  ctx.fillStyle = '#ff5a14';
  ctx.font = '600 38px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('The Cafe Good Vibes', logoPad + logoW + 22, logoY + logoH / 2);

  const qrCanvas = document.createElement('canvas');
  const qrSize = size - 96;
  await QRCode.toCanvas(qrCanvas, url, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: qrSize,
    color: { dark: '#101a2d', light: '#ffffff' },
  });
  const qrY = headerH;
  ctx.drawImage(qrCanvas, 48, qrY);

  const label = String(table.label || `Table ${n}`).trim();
  const footerY = qrY + qrSize;
  ctx.fillStyle = '#101a2d';
  ctx.font = '700 36px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const lines = wrapCenteredText(ctx, label, size - 80);
  lines.forEach((line, i) => {
    ctx.fillText(line, size / 2, footerY + 44 + i * 40);
  });

  ctx.fillStyle = '#5b6a85';
  ctx.font = '500 20px system-ui, sans-serif';
  const captionY = footerY + 44 + lines.length * 40 + 8;
  ctx.fillText(`Scan to order · Table ${n}`, size / 2, captionY);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export QR'))), 'image/png');
  });

  const safeLabel = String(table.label || n)
    .replace(/[^\w\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  downloadBlob(blob, `good-vibes-table-${safeLabel || n}-qr.png`);
}
