import { z } from 'zod';

/** Option groups on a menu item, e.g. Style: Steamed / Fried (pick one, required). */
export const menuOptionGroupsSchema = z
  .array(
    z.object({
      name: z.string().trim().min(1).max(40),
      required: z.boolean().optional().default(true),
      /** true = pick any number (add-ons); false = pick exactly one. */
      multi: z.boolean().optional().default(false),
      choices: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(40),
            price: z.coerce.number().int().min(0).max(9999).optional().default(0),
          }),
        )
        .min(1)
        .max(12),
    }),
  )
  .max(6);

export type MenuOptionGroup = z.infer<typeof menuOptionGroupsSchema>[number];

export const optionPicksSchema = z
  .array(z.object({ group: z.string().trim().max(40), choice: z.string().trim().max(40) }))
  .max(30);

export type OptionPick = z.infer<typeof optionPicksSchema>[number];

export function parseMenuOptions(raw: unknown): MenuOptionGroup[] {
  const parsed = menuOptionGroupsSchema.safeParse(raw ?? []);
  return parsed.success ? parsed.data : [];
}

/**
 * Checks a customer's picks against the item's groups.
 * Returns the extra price per unit and a kitchen label like "Fried" or "Fried, Extra mayo".
 */
export function resolveOptionPicks(
  itemName: string,
  groups: MenuOptionGroup[],
  picks: OptionPick[] | null | undefined,
): { ok: true; extra: number; label: string; picks: Array<OptionPick & { price: number }> } | { ok: false; error: string } {
  const out: Array<OptionPick & { price: number }> = [];
  for (const group of groups) {
    const chosen = (picks || []).filter((p) => p.group === group.name);
    if (group.required && !chosen.length) {
      return { ok: false, error: `Choose ${group.name.toLowerCase()} for ${itemName}` };
    }
    if (!group.multi && chosen.length > 1) {
      return { ok: false, error: `Pick only one ${group.name.toLowerCase()} for ${itemName}` };
    }
    const seen = new Set<string>();
    for (const pick of chosen) {
      const choice = group.choices.find((c) => c.name === pick.choice);
      if (!choice) return { ok: false, error: `"${pick.choice}" is not an option for ${itemName}` };
      if (seen.has(choice.name)) continue;
      seen.add(choice.name);
      out.push({ group: group.name, choice: choice.name, price: choice.price });
    }
  }
  const unknown = (picks || []).find((p) => !groups.some((g) => g.name === p.group));
  if (unknown) return { ok: false, error: `"${unknown.group}" is not an option for ${itemName}` };
  return {
    ok: true,
    extra: out.reduce((n, p) => n + p.price, 0),
    label: out.map((p) => p.choice).join(', '),
    picks: out,
  };
}
