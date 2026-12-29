import {clamp, getOrAdd} from "@spup/sdk";
import {GUIDE_PRICE_FULL_WEIGHT_TRADES, GUIDE_PRICE_INTERVAL_TICKS, GUIDE_PRICE_MAX_STEP_FRACTION} from "../common/constants.js";

/**
 * One item's guide price and the trades accumulated toward its next recompute.
 */
class GuidePriceEntry {

    /**
     * @param {number} price
     * @param {number} lastUpdateTick
     */
    constructor(price, lastUpdateTick) {
        this.price = price;
        this.tradeCount = 0;
        this.priceSum = 0;
        this.lastUpdateTick = lastUpdateTick;
    }
}

/**
 * Each traded item's guide price: a UI default that drifts toward recent trade prices.
 */
export class GuidePriceCache {

    /**
     * @param {number} [intervalTicks]
     */
    constructor(intervalTicks = GUIDE_PRICE_INTERVAL_TICKS) {
        this._intervalTicks = intervalTicks;
        this._tick = 0;
        /** @type {Map<number, GuidePriceEntry>} */
        this._entries = new Map();
    }

    /**
     * Counts one trade toward the item's next recompute; the first trade sets the price outright.
     * @param {number} itemTypeId
     * @param {number} price
     * @returns {void}
     */
    addTrade(itemTypeId, price) {
        const entry = getOrAdd(this._entries, itemTypeId, () => new GuidePriceEntry(price, this._tick));
        entry.tradeCount += 1;
        entry.priceSum += price;
    }

    /**
     * @param {number} itemTypeId
     * @returns {number|null} the item's guide price; null until traded
     */
    getGuidePriceByItemTypeIdOrNull(itemTypeId) {
        const entry = this._entries.get(itemTypeId);
        if (entry === undefined) {
            return null;
        }
        return entry.price;
    }

    /**
     * @returns {number[]} every item traded so far
     */
    getItemTypeIds() {
        return Array.from(this._entries.keys());
    }

    /**
     * Moves every item whose interval elapsed a bounded step toward its interval's average trade price.
     * @returns {void}
     */
    advanceTick() {
        this._tick += 1;
        for (const entry of this._entries.values()) {
            if (this._tick - entry.lastUpdateTick < this._intervalTicks) {
                continue;
            }
            if (entry.tradeCount > 0) {
                const maxStep = Math.max(1, Math.round(entry.price * GUIDE_PRICE_MAX_STEP_FRACTION));
                const weight = Math.min(1, entry.tradeCount / GUIDE_PRICE_FULL_WEIGHT_TRADES);
                const step = Math.round((entry.priceSum / entry.tradeCount - entry.price) * weight);
                entry.price = Math.max(1, entry.price + clamp(step, -maxStep, maxStep));
            }
            entry.tradeCount = 0;
            entry.priceSum = 0;
            entry.lastUpdateTick = this._tick;
        }
    }
}
