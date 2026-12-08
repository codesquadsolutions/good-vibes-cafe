const ORDER_BASE = (
  import.meta.env.VITE_ORDER_URL || 'https://order.cafegoodvibes.in'
).replace(/\/$/, '');

/** Floor number for QR ordering (1–99), parsed from labels like T5 / 12. */
export function orderTableNumber(table) {
  const match = String(table?.label || '').match(/(\d{1,2})/);
  if (!match) return null;
  const n = Number(match[1]);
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

/** Build a printable sticker PNG and trigger download. */
export async function downloadTableQr(table) {
  const n = orderTableNumber(table);
  const url = orderUrlForTable(table);
  if (!n || !url) {
    throw new Error(
      'Add a number to the table label (e.g. T5 or 12) so the order QR can target that table.',
    );
  }

  const QRCode = (await import('qrcode')).default;
  const size = 720;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size + 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create QR image');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: size - 96,
    color: { dark: '#101a2d', light: '#ffffff' },
  });
  ctx.drawImage(qrCanvas, 48, 72);

  ctx.fillStyle = '#ff5a14';
  ctx.font = '600 36px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.fillText('Good Vibes Cafe', size / 2, 48);

  ctx.fillStyle = '#101a2d';
  ctx.font = '700 42px system-ui, sans-serif';
  ctx.fillText(`Table ${n}`, size / 2, size + 48);

  ctx.fillStyle = '#5b6a85';
  ctx.font = '500 22px system-ui, sans-serif';
  ctx.fillText('Scan to order from your seat', size / 2, size + 92);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export QR'))), 'image/png');
  });

  const safeLabel = String(table.label || n)
    .replace(/[^\w\-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  downloadBlob(blob, `good-vibes-table-${safeLabel || n}-qr.png`);
}
