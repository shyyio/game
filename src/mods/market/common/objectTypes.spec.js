import {test} from "node:test";
import assert from "node:assert/strict";
import {TradingTerminalType} from "./objectTypes.js";
import {MARKET_MODE_NONE, MARKET_MODE_SELL, MARKET_MODE_BUY} from "./constants.js";

/**
 * @param {number} mode
 * @returns {string[]}
 */
function getPadPortNamesByMode(mode) {
    return TradingTerminalType.getSymbolVariantOrNull({mode}).portNames;
}

test("an unconfigured trading terminal draws no pads", () => {
    assert.deepEqual(getPadPortNamesByMode(MARKET_MODE_NONE), []);
});

test("a buying trading terminal draws only its output pad", () => {
    assert.deepEqual(getPadPortNamesByMode(MARKET_MODE_BUY), ["outputPort"]);
});

test("a selling trading terminal draws only its input pad", () => {
    assert.deepEqual(getPadPortNamesByMode(MARKET_MODE_SELL), ["inputPort"]);
});

test("a trading terminal ghost draws as unconfigured", () => {
    assert.deepEqual(TradingTerminalType.getSymbolVariantOrNull(null).portNames, []);
});

test("a trading terminal declares a symbol variant for every mode", () => {
    const variants = [MARKET_MODE_NONE, MARKET_MODE_BUY, MARKET_MODE_SELL].map(mode => TradingTerminalType.getSymbolVariantOrNull({mode}));
    assert.deepEqual(TradingTerminalType.symbolVariants, variants);
});
