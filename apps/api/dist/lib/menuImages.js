"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MENU_IMAGE_TYPES = exports.MENU_IMAGE_MAX_BYTES = void 0;
exports.menuItemImagePath = menuItemImagePath;
exports.MENU_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
exports.MENU_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Public path for a menu item's photo, or null when none is uploaded. */
function menuItemImagePath(item) {
    if (!item.imageUpdatedAt)
        return null;
    return `/api/menu/items/${item.id}/image?v=${item.imageUpdatedAt.getTime()}`;
}
