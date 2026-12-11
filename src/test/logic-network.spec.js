import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage, DeleteObjectMessage} from "@/common/CoreMessages.js";
import {ClaimChunkMessage} from "@/common/ClaimMessages.js";
import {chunkKeyAt} from "@/common/util.js";
import {NodeSaveStore} from "@/server/NodeSaveStore.js";
import {makeGameEngine, makeGame} from "@/test/ecsSim.js";
import {CapturingSession} from "@/test/CapturingSession.js";
import {GateType, LogicTerminalType, TraceType} from "@/mods/logistics/common/objectTypes.js";
import {LogicNetworkIndex} from "@/mods/logistics/sim/LogicNetworkIndex.js";

/**
 * Places an object and returns its objectRef (the newest placed row's).
 */
function place(engine, type, x, y, direction=Direction.UP) {
    assert.equal(engine.applyMessage(new CreateObjectMessage(type.objectTypeId, x, y, direction)), true);
    const objects = engine.placed.objects;
    return objects.store.objectRef[objects.getRowByEid(objects.eids[objects.count - 1])];
}

/**
 * Lays a trace on every tile of a vertical run, from fromTileY to toTileY inclusive.
 */
function layTraceColumn(engine, tileX, fromTileY, toTileY) {
    for (let tileY = fromTileY; tileY <= toTileY; tileY += 1) {
        place(engine, TraceType, tileX, tileY);
    }
}

test("a trace joins the devices whose pins it lies on", async () => {
    const engine = await makeGameEngine();
    const networks = engine.resolve(LogicNetworkIndex);
    const gate = place(engine, GateType, 5, 5);
    const terminal = place(engine, LogicTerminalType, 5, 8);
    layTraceColumn(engine, 4, 5, 8);

    assert.deepEqual(networks.getNetworkByObjectRefOrNull(gate).deviceIds, [gate, terminal].sort((a, b) => a - b));
});

test("a device placed on an existing trace joins its network", async () => {
    const engine = await makeGameEngine();
    const networks = engine.resolve(LogicNetworkIndex);
    layTraceColumn(engine, 4, 5, 8);
    const gate = place(engine, GateType, 5, 5);
    const terminal = place(engine, LogicTerminalType, 5, 8);

    assert.equal(networks.getNetworkByObjectRefOrNull(gate), networks.getNetworkByObjectRefOrNull(terminal));
});

test("a device whose pin holds no trace is on no network", async () => {
    const engine = await makeGameEngine();
    const gate = place(engine, GateType, 5, 5);

    assert.equal(engine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(gate), null);
});

test("a trace touching a device anywhere but its pin does not join it", async () => {
    const engine = await makeGameEngine();
    const gate = place(engine, GateType, 5, 5);
    place(engine, TraceType, 6, 5);

    assert.equal(engine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(gate), null);
});

test("deleting a trace splits its network", async () => {
    const engine = await makeGameEngine();
    const networks = engine.resolve(LogicNetworkIndex);
    const gate = place(engine, GateType, 5, 5);
    const terminal = place(engine, LogicTerminalType, 5, 8);
    place(engine, TraceType, 4, 5);
    const bridge = place(engine, TraceType, 4, 6);
    layTraceColumn(engine, 4, 7, 8);

    engine.applyMessage(new DeleteObjectMessage(bridge));

    assert.notEqual(networks.getNetworkByObjectRefOrNull(gate), networks.getNetworkByObjectRefOrNull(terminal));
});

test("a trace network spans chunk seams", async () => {
    const engine = await makeGameEngine();
    const networks = engine.resolve(LogicNetworkIndex);
    const gate = place(engine, GateType, 5, 60);
    const terminal = place(engine, LogicTerminalType, 5, 68);
    layTraceColumn(engine, 4, 60, 68);

    assert.notEqual(chunkKeyAt(5, 60), chunkKeyAt(5, 68));
    assert.equal(networks.getNetworkByObjectRefOrNull(gate), networks.getNetworkByObjectRefOrNull(terminal));
});

test("a trace that would join two terminals cannot be placed", async () => {
    const engine = await makeGameEngine();
    const networks = engine.resolve(LogicNetworkIndex);
    const first = place(engine, LogicTerminalType, 5, 5);
    const second = place(engine, LogicTerminalType, 5, 7);
    place(engine, TraceType, 4, 5);
    place(engine, TraceType, 4, 7);

    engine.applyMessage(new CreateObjectMessage(TraceType.objectTypeId, 4, 6, Direction.UP));

    assert.notEqual(networks.getNetworkByObjectRefOrNull(first), networks.getNetworkByObjectRefOrNull(second));
});

test("a terminal cannot be placed onto a network that has one", async () => {
    const engine = await makeGameEngine();
    const terminal = place(engine, LogicTerminalType, 5, 5);
    layTraceColumn(engine, 4, 5, 7);

    engine.applyMessage(new CreateObjectMessage(LogicTerminalType.objectTypeId, 5, 7, Direction.UP));

    assert.deepEqual(engine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(terminal).deviceIds, [terminal]);
});

test("trace networks survive a save/load", async () => {
    const store = new NodeSaveStore(":memory:");
    const game = await makeGame([], store);
    const player = new CapturingSession(1);
    game.connect(player);
    game.dispatchMessage(new ClaimChunkMessage(chunkKeyAt(5, 5)), player);
    const gate = place(game.simEngine, GateType, 5, 5);
    const terminal = place(game.simEngine, LogicTerminalType, 5, 8);
    layTraceColumn(game.simEngine, 4, 5, 8);
    await game.save();

    const restored = await makeGame([], store);
    await restored.load();

    const network = restored.simEngine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(gate);
    assert.deepEqual(network.deviceIds, [gate, terminal].sort((a, b) => a - b));
});

test("loading a world without traces drops the networks held before", async () => {
    const store = new NodeSaveStore(":memory:");
    await (await makeGame([], store)).save();
    const game = await makeGame([], store);
    const gate = place(game.simEngine, GateType, 5, 5);
    layTraceColumn(game.simEngine, 4, 5, 5);
    const networks = game.simEngine.resolve(LogicNetworkIndex);
    networks.getNetworkByObjectRefOrNull(gate);

    await game.load();

    assert.equal(networks.getNetworkByObjectRefOrNull(gate), null);
});
