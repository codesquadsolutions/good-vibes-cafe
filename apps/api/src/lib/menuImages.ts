export const MENU_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

export const MENU_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Public path for a menu item's photo, or null when none is uploaded. */
export function menuItemImagePath(item: { id: string; imageUpdatedAt?: Date | null }) {
  if (!item.imageUpdatedAt) return null;
  return `/api/menu/items/${item.id}/image?v=${item.imageUpdatedAt.getTime()}`;
}
