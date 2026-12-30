import test from "node:test";
import assert from "node:assert/strict";
import {makeGameEngine} from "@/test/ecsSim.js";
import {CHUNK_SIZE, Direction, LAYER_SURFACE} from "@/common/constants.js";
import {CreateObjectMessage, DeleteBlueprintMessage, DeleteObjectMessage, PlaceBlueprintMessage} from "@/common/CoreMessages.js";
import {Blueprint, BlueprintEntry} from "@/common/Blueprint.js";
import {placeBelt} from "@/test/beltFixture.js";
import {
    BeltType,
    BeltBendLeftType,
    BeltBendRightType,
    BeltElevated1Type,
    BeltRampDown1Type,
    BeltRampUp1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
    GateType,
} from "@/mods/logistics/common/objectTypes.js";
import {PipeType} from "@/mods/fluids/common/objectTypes.js";

/**
 * @param {GameEngine} engine
 * @param {number} tileX
 * @param {number} tileY
 * @returns {Array} the surface object there as [type name, direction]
 */
function surfaceAt(engine, tileX, tileY) {
    const eid = engine.placed.getEidAt(tileX, tileY, LAYER_SURFACE);
    return [
        engine.placed.getObjectTypeByEid(eid).name,
        engine.Position.direction[eid],
    ];
}

// A gate facing right takes flow from its left tile and hands it to its right one.
function placeGate(engine, tileX, tileY, direction) {
    engine.applyMessage(new CreateObjectMessage(GateType.objectTypeId, tileX, tileY, direction));
}

test("a belt pointing at an output port turns around", async () => {
    const engine = await makeGameEngine();
    placeGate(engine, 5, 5, Direction.RIGHT);
    placeBelt(engine, 6, 5, Direction.LEFT);
    assert.deepEqual(surfaceAt(engine, 6, 5), ["Belt", Direction.RIGHT]);
});

test("an output port placed at a loose end turns the whole line, bends included", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 7, 6, Direction.UP);
    placeBelt(engine, 7, 5, Direction.LEFT, BeltBendLeftType);
    placeBelt(engine, 6, 5, Direction.LEFT);
    placeGate(engine, 5, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, 6, 5), ["Belt", Direction.RIGHT]);
    assert.deepEqual(surfaceAt(engine, 7, 5), ["BeltBendRight", Direction.DOWN]);
    assert.deepEqual(surfaceAt(engine, 7, 6), ["Belt", Direction.DOWN]);
});

test("an input port placed at a loose end turns the line toward it", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 4, 5, Direction.LEFT);
    placeGate(engine, 5, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, 4, 5), ["Belt", Direction.RIGHT]);
});

test("a line connected at one end keeps its direction when its other end meets the same port kind", async () => {
    const engine = await makeGameEngine();
    placeGate(engine, 5, 5, Direction.RIGHT);
    placeBelt(engine, 6, 5, Direction.RIGHT);
    placeGate(engine, 7, 5, Direction.LEFT);
    assert.deepEqual(surfaceAt(engine, 6, 5), ["Belt", Direction.RIGHT]);
});

test("a line turns to the port at its other end once the port holding it is deleted", async () => {
    const engine = await makeGameEngine();
    placeGate(engine, 5, 5, Direction.RIGHT);
    placeBelt(engine, 6, 5, Direction.RIGHT);
    placeGate(engine, 7, 5, Direction.LEFT);
    const gateEid = engine.placed.getEidAt(5, 5, LAYER_SURFACE);
    engine.applyMessage(new DeleteObjectMessage(engine.placed.getObjectRefByEid(gateEid)));
    assert.deepEqual(surfaceAt(engine, 6, 5), ["Belt", Direction.LEFT]);
});

test("a line facing away from a gate that carries fluid stays as it is", async () => {
    const engine = await makeGameEngine();
    engine.applyMessage(new CreateObjectMessage(PipeType.objectTypeId, 6, 5, Direction.UP));
    placeBelt(engine, 4, 5, Direction.LEFT);
    placeGate(engine, 5, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, 4, 5), ["Belt", Direction.LEFT]);
});

test("a loose line turns to join one that is connected", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 8, 5, Direction.LEFT);
    placeBelt(engine, 7, 5, Direction.LEFT);
    placeGate(engine, 5, 5, Direction.RIGHT);
    placeBelt(engine, 6, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, 7, 5), ["Belt", Direction.RIGHT]);
    assert.deepEqual(surfaceAt(engine, 8, 5), ["Belt", Direction.RIGHT]);
});

test("two loose lines drawn away from each other join as one", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 5, Direction.LEFT);
    placeBelt(engine, 6, 5, Direction.RIGHT);
    assert.equal(surfaceAt(engine, 5, 5)[1], surfaceAt(engine, 6, 5)[1]);
});

test("a line turns across a chunk edge", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, CHUNK_SIZE, 5, Direction.LEFT);
    placeBelt(engine, CHUNK_SIZE - 1, 5, Direction.LEFT);
    placeGate(engine, CHUNK_SIZE - 2, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, CHUNK_SIZE, 5), ["Belt", Direction.RIGHT]);
});

test("turning a line swaps its ramps and its tunnel mouths", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 14, 5, Direction.LEFT, BeltTunnelDownType);
    placeBelt(engine, 11, 5, Direction.LEFT, BeltTunnelUpType);
    placeBelt(engine, 10, 5, Direction.LEFT, BeltRampUp1Type);
    placeBelt(engine, 9, 5, Direction.LEFT, BeltElevated1Type);
    placeBelt(engine, 8, 5, Direction.LEFT, BeltRampDown1Type);
    placeGate(engine, 7, 5, Direction.RIGHT);
    assert.deepEqual(surfaceAt(engine, 8, 5), ["BeltRampUp1", Direction.RIGHT]);
    assert.deepEqual(surfaceAt(engine, 10, 5), ["BeltRampDown1", Direction.RIGHT]);
    assert.deepEqual(surfaceAt(engine, 11, 5), ["BeltTunnelDown", Direction.RIGHT]);
    assert.deepEqual(surfaceAt(engine, 14, 5), ["BeltTunnelUp", Direction.RIGHT]);
});

test("a turned line keeps its object refs", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 6, 5, Direction.LEFT);
    const objectRef = engine.placed.getObjectRefByEid(engine.placed.getEidAt(6, 5, LAYER_SURFACE));
    placeGate(engine, 5, 5, Direction.RIGHT);
    assert.equal(engine.placed.getObjectRefByEid(engine.placed.getEidAt(6, 5, LAYER_SURFACE)), objectRef);
});

test("a pasted line turns as one when it lands on a port", async () => {
    const engine = await makeGameEngine();
    placeGate(engine, 5, 5, Direction.RIGHT);
    engine.applyMessage(new PlaceBlueprintMessage(6, 5, new Blueprint([
        new BlueprintEntry(BeltType.objectTypeId, 2, 0, Direction.LEFT),
        new BlueprintEntry(BeltType.objectTypeId, 1, 0, Direction.LEFT),
        new BlueprintEntry(BeltType.objectTypeId, 0, 0, Direction.LEFT),
    ])));
    assert.deepEqual([6, 7, 8].map(tileX => surfaceAt(engine, tileX, 5)[1]), [Direction.RIGHT, Direction.RIGHT, Direction.RIGHT]);
});

test("deleting a blueprint deletes the bend it placed after the bend turned", async () => {
    const engine = await makeGameEngine();
    const blueprint = new Blueprint([new BlueprintEntry(BeltBendRightType.objectTypeId, 6, 5, Direction.LEFT)]);
    engine.applyMessage(new PlaceBlueprintMessage(0, 0, blueprint));
    placeGate(engine, 5, 5, Direction.RIGHT);
    engine.applyMessage(new DeleteBlueprintMessage(blueprint));
    assert.equal(engine.space.getOwnerAt(6, 5, LAYER_SURFACE), null);
});
