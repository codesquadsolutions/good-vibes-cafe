import { prisma } from './prisma';

// Preserve the original featured menu until staff change individual selections.
const defaults = new Set([
  'oriental-magic', 'double-decker-cheese-nachos', 'cappuccino',
  'arrabbiata', 'masala-fries', 'mochaccino',
]);
const prefix = 'cafePick.';
export const pickKey = (id: string) => prefix + id;

export async function loadCafePicks() {
  const rows = await prisma.appSetting.findMany({
    where: { key: { startsWith: prefix } }, select: { key: true, value: true },
  });
  const saved = new Map(rows.map(row => [row.key, row.value === true]));
  return (item: { id: string; catalogKey: string | null }) =>
    saved.get(pickKey(item.id)) ?? defaults.has(item.catalogKey ?? '');
}
