"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ruleDays = ruleDays;
exports.ruleCategories = ruleCategories;
exports.isRuleLive = isRuleLive;
exports.loadLiveHappyHours = loadLiveHappyHours;
exports.happyHourFor = happyHourFor;
exports.applyHappyHourPrice = applyHappyHourPrice;
exports.serializeHappyHourRule = serializeHappyHourRule;
exports.priceLineForHappyHour = priceLineForHappyHour;
const prisma_1 = require("./prisma");
const time_1 = require("./time");
function ruleDays(rule) {
    return Array.isArray(rule.daysOfWeek)
        ? rule.daysOfWeek.map(Number).filter((d) => d >= 0 && d <= 6)
        : [];
}
function ruleCategories(rule) {
    return Array.isArray(rule.categorySlugs)
        ? rule.categorySlugs.map(String).filter(Boolean)
        : [];
}
function isRuleLive(rule, at = new Date()) {
    if (!rule.active)
        return false;
    const { hm, weekday } = (0, time_1.nowIstParts)(at);
    const days = ruleDays(rule);
    if (days.length && !days.includes(weekday))
        return false;
    return (0, time_1.isTimeInRange)(hm, rule.startTime, rule.endTime);
}
async function loadLiveHappyHours(at = new Date()) {
    const rules = await prisma_1.prisma.happyHourRule.findMany({
        where: { active: true },
        orderBy: { discountPercent: 'desc' },
    });
    return rules.filter((rule) => isRuleLive(rule, at));
}
/** Best live rule for a category (rules arrive sorted by discount, highest first). */
function happyHourFor(liveRules, categorySlug) {
    for (const rule of liveRules) {
        const cats = ruleCategories(rule);
        if (!cats.length)
            return rule;
        if (categorySlug && cats.includes(categorySlug))
            return rule;
    }
    return null;
}
function applyHappyHourPrice(price, rule) {
    if (!rule)
        return price;
    const pct = Math.max(0, Math.min(100, rule.discountPercent));
    return Math.round(price * (1 - pct / 100));
}
function serializeHappyHourRule(rule, at = new Date()) {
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
/** Discount a line's unit price for the live happy hour and record the original. */
function priceLineForHappyHour(line, liveRules, categorySlug) {
    const rule = happyHourFor(liveRules, categorySlug);
    if (!rule || line.unitPrice <= 0)
        return line;
    const discounted = applyHappyHourPrice(line.unitPrice, rule);
    if (discounted === line.unitPrice)
        return line;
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
