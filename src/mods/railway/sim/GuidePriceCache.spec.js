import {test} from "node:test";
import assert from "node:assert/strict";
import {GuidePriceCache} from "./GuidePriceCache.js";

const ITEM = 1;
const INTERVAL_TICKS = 5;

function advance(cache, ticks) {
    for (let tick = 0; tick < ticks; tick++) {
        cache.advanceTick();
    }
}

test("an item never traded has no guide price", () => {
    assert.equal(new GuidePriceCache(INTERVAL_TICKS).getGuidePriceByItemTypeIdOrNull(ITEM), null);
});

test("the first trade sets the guide price", () => {
    const cache = new GuidePriceCache(INTERVAL_TICKS);
    cache.addTrade(ITEM, 50);
    assert.equal(cache.getGuidePriceByItemTypeIdOrNull(ITEM), 50);
});

test("the guide price holds until its interval elapses", () => {
    const cache = new GuidePriceCache(INTERVAL_TICKS);
    cache.addTrade(ITEM, 50);
    cache.addTrade(ITEM, 500);
    advance(cache, INTERVAL_TICKS - 1);
    assert.equal(cache.getGuidePriceByItemTypeIdOrNull(ITEM), 50);
});

test("the guide price moves toward the interval's average trade price, bounded", () => {
    const cache = new GuidePriceCache(INTERVAL_TICKS);
    cache.addTrade(ITEM, 100);
    advance(cache, INTERVAL_TICKS);
    for (let trade = 0; trade < 60; trade++) {
        cache.addTrade(ITEM, 200);
    }
    advance(cache, INTERVAL_TICKS);
    const price = cache.getGuidePriceByItemTypeIdOrNull(ITEM);
    assert.ok(price > 100);
    assert.ok(price <= 105);
});
