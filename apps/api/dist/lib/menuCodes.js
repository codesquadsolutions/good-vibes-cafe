"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nextMenuCode = nextMenuCode;
exports.assignMissingMenuCodes = assignMissingMenuCodes;
const prisma_1 = require("./prisma");
async function loadCategoryCodes(db) {
    return db.menuCategory.findMany({
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
            id: true,
            items: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, code: true } },
        },
    });
}
function usedCodes(categories) {
    const used = new Set();
    for (const cat of categories)
        for (const item of cat.items)
            if (item.code != null)
                used.add(item.code);
    return used;
}
/**
 * A category keeps the hundred-block most of its items already use (Burgers 1xx, Sandwich 2xx).
 * A category with no numbers yet takes its menu position, or the next block nobody uses.
 */
function pickCode(categories, categoryId, used) {
    const index = Math.max(0, categories.findIndex((c) => c.id === categoryId));
    const own = categories[index]?.items.map((i) => i.code).filter((c) => c != null) ?? [];
    let block;
    if (own.length) {
        const counts = new Map();
        for (const code of own)
            counts.set(Math.floor(code / 100), (counts.get(Math.floor(code / 100)) || 0) + 1);
        block = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    }
    else {
        const takenBlocks = new Set([...used].map((c) => Math.floor(c / 100)));
        block = index + 1;
        while (takenBlocks.has(block))
            block++;
    }
    for (let n = block * 100 + 1; n <= 99999; n++) {
        if (n % 100 !== 0 && !used.has(n))
            return n;
    }
    throw new Error('No free menu item numbers left');
}
async function nextMenuCode(categoryId, db = prisma_1.prisma) {
    const categories = await loadCategoryCodes(db);
    return pickCode(categories, categoryId, usedCodes(categories));
}
/** Give every item without a number one, in menu order. Existing numbers never change. */
async function assignMissingMenuCodes(db = prisma_1.prisma) {
    const categories = await loadCategoryCodes(db);
    const used = usedCodes(categories);
    let assigned = 0;
    for (const cat of categories) {
        for (const item of cat.items) {
            if (item.code != null)
                continue;
            const code = pickCode(categories, cat.id, used);
            await db.menuItem.update({ where: { id: item.id }, data: { code } });
            item.code = code;
            used.add(code);
            assigned++;
        }
    }
    return assigned;
}
