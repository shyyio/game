// The scenario-only seed sources an NPC station sells from: each makes its seed out of nothing,
// into the station slot it faces.

import {
    AbstractModDeclaration,
    Direction,
    GeneratorBehavior,
    ModPackage,
    ObjectType,
    PlacementRule,
    PortDefinition,
} from "@/sdk/common.js";
import {ITEM_TYPE_CABBAGE_SEED, ITEM_TYPE_MUSHROOM_SPORE} from "@/mods/base-game/common/constants.js";

// One seed every other tick.
const SEED_PROCESSING_TICKS = 1;

const SPAWNER_OUTPUT_PORT = new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP});

/**
 * @param {Object} config
 * @param {string} config.name
 * @param {number} config.toolId
 * @param {string} config.label
 * @param {number} config.itemTypeId
 * @param {number} config.processingTicks
 * @returns {ObjectType} a scenario source making `itemTypeId` out of nothing
 */
export function buildSpawnerType({
    name,
    toolId,
    label,
    itemTypeId,
    processingTicks,
}) {
    return new ObjectType({
        name,
        toolId,
        toolSection: "Scenario",
        outputPorts: [SPAWNER_OUTPUT_PORT],
        geometry: "1x1",
        label,
        placement: new PlacementRule({shouldReplaceSameKind: true}),
        behavior: new GeneratorBehavior({processingTicks, output: itemTypeId}),
    });
}

export const CabbageSeedSpawnerType = buildSpawnerType({
    name: "CabbageSeedSpawner",
    toolId: 93,
    label: "Cabbage Seed Spawner",
    itemTypeId: ITEM_TYPE_CABBAGE_SEED,
    processingTicks: SEED_PROCESSING_TICKS,
});

export const MushroomSporeSpawnerType = buildSpawnerType({
    name: "MushroomSporeSpawner",
    toolId: 94,
    label: "Mushroom Spore Spawner",
    itemTypeId: ITEM_TYPE_MUSHROOM_SPORE,
    processingTicks: SEED_PROCESSING_TICKS,
});

class SeedSpawnerDeclaration extends AbstractModDeclaration {

    /**
     * @returns {string}
     */
    get name() {
        return "SeedSpawner";
    }

    get objectTypes() {
        return [CabbageSeedSpawnerType, MushroomSporeSpawnerType];
    }
}

/**
 * @returns {ModPackage}
 */
export function buildSeedSpawnerPackage() {
    return new ModPackage(new SeedSpawnerDeclaration());
}
