import {test} from "node:test";
import assert from "node:assert/strict";
import {BrewType, ExtractorType, TormentChamberType} from "@/mods/base-game/common/objectTypes.js";
import {
    ITEM_TYPE_ADRENOCHROME,
    ITEM_TYPE_BASIC_POTION_BASE,
    ITEM_TYPE_COAL,
    ITEM_TYPE_IRON_ORE,
    ITEM_TYPE_MUSHROOM,
    ITEM_TYPE_OVERLOAD_MIX,
    ITEM_TYPE_SAND,
    ITEM_TYPE_SOUL,
    ITEM_TYPE_WATER,
} from "@/mods/base-game/common/constants.js";
import {TradingTerminalType} from "@/mods/market/common/objectTypes.js";
import {ecsModRegistry} from "@/test/ecsSim.js";

test("a machine input port carries its slot's item from every recipe", () => {
    const itemTypeIds = BrewType.behavior.getItemTypeIdsByPortName("inputPortA");

    assert.deepEqual(itemTypeIds, [ITEM_TYPE_MUSHROOM, ITEM_TYPE_ADRENOCHROME]);
});

test("a machine's first output port carries every recipe's product", () => {
    const itemTypeIds = BrewType.behavior.getItemTypeIdsByPortName("outputPortA");

    assert.deepEqual(itemTypeIds, [ITEM_TYPE_BASIC_POTION_BASE, ITEM_TYPE_OVERLOAD_MIX]);
});

test("a machine's second output port carries the recipes' byproducts", () => {
    const itemTypeIds = TormentChamberType.behavior.getItemTypeIdsByPortName("outputPortB");

    assert.deepEqual(itemTypeIds, [ITEM_TYPE_SOUL]);
});

test("a port of a type without recipes carries no named item", () => {
    const itemTypeIds = TradingTerminalType.behavior.getItemTypeIdsByPortName("inputPort");

    assert.deepEqual(itemTypeIds, []);
});

test("an extractor's output port carries every resource's product", () => {
    const itemTypeIds = ExtractorType.behavior.getItemTypeIdsByPortName("outputPort", ecsModRegistry());

    assert.deepEqual(itemTypeIds, [ITEM_TYPE_SOUL, ITEM_TYPE_WATER, ITEM_TYPE_IRON_ORE, ITEM_TYPE_COAL, ITEM_TYPE_SAND]);
});
