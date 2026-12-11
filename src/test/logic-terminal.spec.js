import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage, DeleteObjectMessage} from "@/common/CoreMessages.js";
import {ClaimChunkMessage} from "@/common/ClaimMessages.js";
import {chunkKeyAt} from "@/common/util.js";
import {makeGame} from "@/test/ecsSim.js";
import {CapturingSession} from "@/test/CapturingSession.js";
import {GateType, LogicTerminalType} from "@/mods/logistics/common/objectTypes.js";
import {LogicSnapshotRequestMessage} from "@/mods/logistics/common/messages.js";
import {joinOnTraces, layTrace} from "@/test/logicTraces.js";
import {LogicSnapshotEvent} from "@/mods/logistics/common/events.js";
import {LogicNetworkIndex} from "@/mods/logistics/sim/LogicNetworkIndex.js";
import {LOGIC_TIER_BASE} from "@/mods/logistics/common/constants.js";

/**
 * Places an object and returns its objectRef (the newest placed row's).
 */
function place(engine, type, x, y, direction=Direction.UP) {
    assert.equal(engine.applyMessage(new CreateObjectMessage(type.objectTypeId, x, y, direction)), true);
    const def = engine.placed.objects;
    return def.store.objectRef[def.getRowByEid(def.eids[def.count - 1])];
}

/**
 * A connected session holding build rights on the chunk at (5, 5).
 */
function claimedPlayer(game) {
    const player = new CapturingSession(1);
    game.connect(player);
    game.dispatchMessage(new ClaimChunkMessage(chunkKeyAt(5, 5)), player);
    return player;
}

test("removing a terminal frees its network for a new one", async () => {
    const game = await makeGame();
    const engine = game.simEngine;
    const terminalA = place(engine, LogicTerminalType, 6, 5);
    const gate = place(engine, GateType, 8, 5, Direction.UP);
    joinOnTraces(engine, [terminalA, gate]);
    for (const tileX of [8, 9]) {
        layTrace(engine, tileX, 4);
    }
    layTrace(engine, 9, 5);

    engine.applyMessage(new DeleteObjectMessage(terminalA));
    const terminalB = place(engine, LogicTerminalType, 10, 5);

    assert.equal(engine.resolve(LogicNetworkIndex).getNetworkByObjectRefOrNull(gate).deviceIds.includes(terminalB), true);
});

test("the snapshot lists the network's devices, excluding the terminal itself", async () => {
    const game = await makeGame();
    const player = claimedPlayer(game);
    const engine = game.simEngine;
    const terminal = place(engine, LogicTerminalType, 6, 5);
    const gate = place(engine, GateType, 8, 5, Direction.UP);
    joinOnTraces(engine, [terminal, gate]);

    player.events.length = 0;
    game.dispatchMessage(new LogicSnapshotRequestMessage(terminal), player);
    const snapshot = player.events.find(event => event instanceof LogicSnapshotEvent);
    assert.ok(snapshot, "the snapshot answered the requesting session");
    assert.equal(snapshot.objectRef, terminal);
    assert.equal(snapshot.linked, 1);
    assert.equal(snapshot.tier, LOGIC_TIER_BASE);
    assert.deepEqual(snapshot.deviceObjectRefs, [gate]);
    assert.deepEqual(snapshot.deviceTypeIds, [GateType.objectTypeId]);
    assert.deepEqual(snapshot.deviceTileXs, [8]);
    assert.deepEqual(snapshot.deviceTileYs, [5]);
});

test("a terminal with no trace on its pin reports unlinked and empty", async () => {
    const game = await makeGame();
    const player = claimedPlayer(game);
    const engine = game.simEngine;
    const terminal = place(engine, LogicTerminalType, 6, 5);

    game.dispatchMessage(new LogicSnapshotRequestMessage(terminal), player);
    const snapshot = player.events.find(event => event instanceof LogicSnapshotEvent);
    assert.ok(snapshot);
    assert.equal(snapshot.linked, 0);
    assert.deepEqual(snapshot.deviceObjectRefs, []);

    player.events.length = 0;
    game.dispatchMessage(new LogicSnapshotRequestMessage(999999), player);
    assert.equal(
        player.events.find(event => event instanceof LogicSnapshotEvent), undefined,
        "an unknown target is ignored",
    );
});
