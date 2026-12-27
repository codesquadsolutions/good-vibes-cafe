"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.optionPicksSchema = exports.menuOptionGroupsSchema = void 0;
exports.parseMenuOptions = parseMenuOptions;
exports.resolveOptionPicks = resolveOptionPicks;
const zod_1 = require("zod");
/** Option groups on a menu item, e.g. Style: Steamed / Fried (pick one, required). */
exports.menuOptionGroupsSchema = zod_1.z
    .array(zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(40),
    required: zod_1.z.boolean().optional().default(true),
    /** true = pick any number (add-ons); false = pick exactly one. */
    multi: zod_1.z.boolean().optional().default(false),
    choices: zod_1.z
        .array(zod_1.z.object({
        name: zod_1.z.string().trim().min(1).max(40),
        price: zod_1.z.coerce.number().int().min(0).max(9999).optional().default(0),
    }))
        .min(1)
        .max(12),
}))
    .max(6);
exports.optionPicksSchema = zod_1.z
    .array(zod_1.z.object({ group: zod_1.z.string().trim().max(40), choice: zod_1.z.string().trim().max(40) }))
    .max(30);
function parseMenuOptions(raw) {
    const parsed = exports.menuOptionGroupsSchema.safeParse(raw ?? []);
    return parsed.success ? parsed.data : [];
}
/**
 * Checks a customer's picks against the item's groups.
 * Returns the extra price per unit and a kitchen label like "Fried" or "Fried, Extra mayo".
 */
function resolveOptionPicks(itemName, groups, picks) {
    const out = [];
    for (const group of groups) {
        const chosen = (picks || []).filter((p) => p.group === group.name);
        if (group.required && !chosen.length) {
            return { ok: false, error: `Choose ${group.name.toLowerCase()} for ${itemName}` };
        }
        if (!group.multi && chosen.length > 1) {
            return { ok: false, error: `Pick only one ${group.name.toLowerCase()} for ${itemName}` };
        }
        const seen = new Set();
        for (const pick of chosen) {
            const choice = group.choices.find((c) => c.name === pick.choice);
            if (!choice)
                return { ok: false, error: `"${pick.choice}" is not an option for ${itemName}` };
            if (seen.has(choice.name))
                continue;
            seen.add(choice.name);
            out.push({ group: group.name, choice: choice.name, price: choice.price });
        }
    }
    const unknown = (picks || []).find((p) => !groups.some((g) => g.name === p.group));
    if (unknown)
        return { ok: false, error: `"${unknown.group}" is not an option for ${itemName}` };
    return {
        ok: true,
        extra: out.reduce((n, p) => n + p.price, 0),
        label: out.map((p) => p.choice).join(', '),
        picks: out,
    };
}
