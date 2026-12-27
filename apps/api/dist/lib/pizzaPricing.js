"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customPizzaPrice = customPizzaPrice;
/**
 * Server copy of the order app's pizza builder prices (apps/booking-app/js/menu-data.js → window.PIZZA,
 * pizzaPrice() in app.js). Both must change together or builder pizzas will be refused.
 */
const SIZES = {
    L: { base: 329, factor: 1.25 },
};
const TOPPING_PRICES = {
    mozzarella: 40,
    mushroom: 40,
    olives: 35,
    basil: 30,
    peppers: 35,
    onion: 30,
    tomato: 30,
    zucchini: 40,
    corn: 35,
    babycorn: 40,
    paneer: 50,
    jalapeno: 35,
};
const MAX_PER_TOPPING = 3;
/** Unit price for a builder pizza line, or null when the size/toppings aren't valid. */
function customPizzaPrice(meta) {
    if (!meta || typeof meta !== 'object')
        return null;
    const { size, toppings } = meta;
    const sizeRow = typeof size === 'string' ? SIZES[size] : undefined;
    if (!sizeRow)
        return null;
    let price = sizeRow.base;
    if (toppings == null)
        return price;
    if (typeof toppings !== 'object' || Array.isArray(toppings))
        return null;
    for (const [id, raw] of Object.entries(toppings)) {
        const count = Number(raw);
        const each = TOPPING_PRICES[id];
        if (each == null || !Number.isInteger(count) || count < 0 || count > MAX_PER_TOPPING)
            return null;
        price += count * Math.round(each * sizeRow.factor);
    }
    return price;
}
