import { HappyHourRule } from '@prisma/client';
import { prisma } from './prisma';
import { isTimeInRange, nowIstParts } from './time';

export function ruleDays(rule: Pick<HappyHourRule, 'daysOfWeek'>): number[] {
  return Array.isArray(rule.daysOfWeek)
    ? (rule.daysOfWeek as unknown[]).map(Number).filter((d) => d >= 0 && d <= 6)
    : [];
}

export function ruleCategories(rule: Pick<HappyHourRule, 'categorySlugs'>): string[] {
  return Array.isArray(rule.categorySlugs)
    ? (rule.categorySlugs as unknown[]).map(String).filter(Boolean)
    : [];
}

export function isRuleLive(rule: HappyHourRule, at = new Date()) {
  if (!rule.active) return false;
  const { hm, weekday } = nowIstParts(at);
  const days = ruleDays(rule);
  if (days.length && !days.includes(weekday)) return false;
  return isTimeInRange(hm, rule.startTime, rule.endTime);
}

export async function loadLiveHappyHours(at = new Date()) {
  const rules = await prisma.happyHourRule.findMany({
    where: { active: true },
    orderBy: { discountPercent: 'desc' },
  });
  return rules.filter((rule) => isRuleLive(rule, at));
}

/** Best live rule for a category (rules arrive sorted by discount, highest first). */
export function happyHourFor(liveRules: HappyHourRule[], categorySlug?: string | null) {
  for (const rule of liveRules) {
    const cats = ruleCategories(rule);
    if (!cats.length) return rule;
    if (categorySlug && cats.includes(categorySlug)) return rule;
  }
  return null;
}

export function applyHappyHourPrice(price: number, rule: HappyHourRule | null) {
  if (!rule) return price;
  const pct = Math.max(0, Math.min(100, rule.discountPercent));
  return Math.round(price * (1 - pct / 100));
}

export function serializeHappyHourRule(rule: HappyHourRule, at = new Date()) {
  return {
    id: rule.id,
    name: rule.name,
    daysOfWeek: ruleDays(rule),
    startTime: rule.startTime,
    endTime: rule.endTime,
    discountPercent: rule.discountPercent,
    categorySlugs: ruleCategories(rule),
    active: rule.active,
    live: isRuleLive(rule, at),
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}

export type PricedLine = {
  name: string;
  description: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  meta?: Record<string, unknown> | null;
};

/** Discount a line's unit price for the live happy hour and record the original. */
export function priceLineForHappyHour<T extends PricedLine>(
  line: T,
  liveRules: HappyHourRule[],
  categorySlug: string | null,
): T {
  const rule = happyHourFor(liveRules, categorySlug);
  if (!rule || line.unitPrice <= 0) return line;
  const discounted = applyHappyHourPrice(line.unitPrice, rule);
  if (discounted === line.unitPrice) return line;
  const tag = `Happy hour -${rule.discountPercent}%`;
  return {
    ...line,
    unitPrice: discounted,
    lineTotal: discounted * line.quantity,
    description: [line.description, tag].filter(Boolean).join(' · '),
    meta: {
      ...(line.meta || {}),
      happyHour: {
        ruleId: rule.id,
        name: rule.name,
        percent: rule.discountPercent,
        originalPrice: line.unitPrice,
      },
    },
  };
}
