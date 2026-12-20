import { API_BASE } from './api';

const MAX_SIDE = 1200;

export function menuItemImageUrl(item) {
  if (!item?.imageUpdatedAt) return '';
  const v = new Date(item.imageUpdatedAt).getTime();
  return `${API_BASE}/api/menu/items/${item.id}/image?v=${v}`;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Downscale a picked photo so uploads stay small; output is WebP, or JPEG where WebP encoding is unsupported. */
export async function shrinkMenuImage(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Pick an image file (JPEG, PNG or WebP)');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Could not read that image — try a JPEG or PNG');
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') {
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  }
  if (!blob) throw new Error('Could not process that image');
  return blob;
}
