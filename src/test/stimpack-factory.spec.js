import {test} from "node:test";
import assert from "node:assert/strict";
import {makeGame} from "@/test/ecsSim.js";
import {StimpackScenario} from "@/test/scenarios/StimpackScenario.js";
import {CabbageSeedSpawnerType, MushroomSporeSpawnerType} from "@/test/scenarios/seedSpawner.js";
import {STIMPACK_FACTORY_PLAYER_REF} from "@/test/stimpackLine.js";
import {
    ExtractorType,
    GreenhouseType,
    BlenderType,
    SpawningPoolType,
    TormentChamberType,
    BrewType,
    BakeType,
    BlastFurnaceType,
    FormingMachineType,
    DelicateAssemblyType,
    FillType,
    AirFilterType,
} from "@/mods/base-game/common/objectTypes.js";
import {ITEM_TYPE_STIMPACK} from "@/mods/base-game/common/constants.js";
import {StationType} from "@/mods/railway/common/objectTypes.js";
import {getRailNetworkBySeed} from "@/mods/railway/common/railNetwork.js";
import {
    SplitterType,
    GateType,
    LogicTerminalType,
    BeltRampUp1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
} from "@/mods/logistics/common/objectTypes.js";
import {TankType} from "@/mods/fluids/common/objectTypes.js";
import {LogicNetworkIndex} from "@/mods/logistics/sim/LogicNetworkIndex.js";
import {chunkKeyAt} from "@/common/util.js";
import {PLAYER_REF_NONE} from "@/common/constants.js";

// Ticks within which every copy's train has brought seeds and its chain has run to a Stimpack.
const PRODUCTION_TICKS = 3000;

/**
 * A game running the scenario's `copies` factories.
 * @param {number} copies
 * @returns {Promise<Game>}
 */
async function buildFactories(copies) {
    const scenario = new StimpackScenario();
    const game = await makeGame(scenario.modPackages());
    await scenario.apply(game, new URLSearchParams(`n=${copies}`));
    return game;
}

/**
 * @param {GameEngine} engine
 * @param {number} objectTypeId
 * @param {number} playerRef
 * @returns {number[]} the placed objects of the type standing on the player's claims
 */
function getEidsOwnedBy(game, objectTypeId, playerRef) {
    const engine = game.simEngine;
    const position = engine.Position;
    return engine.placed.getEidsByTypeId(objectTypeId)
        .filter(eid => game.claims.getOwnerByChunkKey(chunkKeyAt(position.x[eid], position.y[eid])) === playerRef);
}

const COUNT_PER_FACTORY = [
    [FillType, 1],
    [DelicateAssemblyType, 1],
    [FormingMachineType, 1],
    [BlastFurnaceType, 1],
    [BakeType, 2],
    [AirFilterType, 1],
    [BrewType, 2],
    [TormentChamberType, 1],
    [SpawningPoolType, 1],
    [BlenderType, 1],
    [GreenhouseType, 2],
    [ExtractorType, 8],
    [StationType, 2],
    [CabbageSeedSpawnerType, 1],
    [MushroomSporeSpawnerType, 1],
    [SplitterType, 1],
    [TankType, 1],
    [GateType, 2],
    [LogicTerminalType, 1],
    [BeltRampUp1Type, 1],
    [BeltRampDown1Type, 1],
    [BeltTunnelDownType, 1],
    [BeltTunnelUpType, 1],
];

/**
 * @param {GameEngine} engine
 * @param {number} factories
 * @returns {void}
 */
function assertPlacedCounts(engine, factories) {
    for (const [type, perFactory] of COUNT_PER_FACTORY) {
        const expected = perFactory * factories;
        const actual = engine.placed.getEidsByTypeId(type.objectTypeId).length;
        assert.equal(actual, expected, `${type.name}: expected ${expected} placed, found ${actual} (a collision silently dropped a placement)`);
    }
}

test("the Stimpack factory places every object with no tile collisions", async () => {
    const game = await buildFactories(1);
    assertPlacedCounts(game.simEngine, 1);
});

test("each factory has a station of its own and an unowned seed station", async () => {
    const game = await buildFactories(2);
    assert.equal(getEidsOwnedBy(game, StationType.objectTypeId, STIMPACK_FACTORY_PLAYER_REF).length, 2);
    assert.equal(getEidsOwnedBy(game, StationType.objectTypeId, PLAYER_REF_NONE).length, 2);
});

test("no factory crosses the rails", async () => {
    const game = await buildFactories(4);
    const engine = game.simEngine;
    const rails = getRailNetworkBySeed(engine.seed);
    const position = engine.Position;
    const placed = engine.placed.objects;
    for (let row = 0; row < placed.count; row += 1) {
        const eid = placed.eids[row];
        assert.equal(rails.isRailTileAt(position.x[eid], position.y[eid]), false);
    }
});

test("the Stimpack factory's logic terminal shares one network with both gates and the tank", async () => {
    const game = await buildFactories(1);
    const engine = game.simEngine;
    const [terminalEid] = engine.placed.getEidsByTypeId(LogicTerminalType.objectTypeId);
    const network = engine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(engine.placed.getObjectRefByEid(terminalEid));
    const deviceEids = [
        terminalEid,
        engine.placed.getEidsByTypeId(GateType.objectTypeId),
        engine.placed.getEidsByTypeId(TankType.objectTypeId),
    ].flat();
    const expected = deviceEids.map(eid => engine.placed.getObjectRefByEid(eid)).sort((a, b) => a - b);
    assert.deepEqual(network.deviceIds, expected);
});

test("the scenario tiles n factories, each producing a Stimpack", async () => {
    const copies = 4;
    const game = await buildFactories(copies);
    const engine = game.simEngine;
    const fillEids = engine.placed.getEidsByTypeId(FillType.objectTypeId);
    assert.equal(fillEids.length, copies, "one Fill per copy");
    assertPlacedCounts(engine, copies);

    const def = engine.components.getComponentByName("Machine");
    const outputPorts = fillEids.map(eid => def.store.outputPort[def.getRowByEid(eid)]);
    const produced = new Set();
    for (let i = 0; i < PRODUCTION_TICKS && produced.size < copies; i += 1) {
        game.runTick();
        for (const portEid of outputPorts) {
            if (engine.ports.getItemByPortEid(portEid) === ITEM_TYPE_STIMPACK) {
                produced.add(portEid);
            }
        }
    }
    assert.equal(produced.size, copies, "every copy produced a Stimpack within the tick budget");
});
