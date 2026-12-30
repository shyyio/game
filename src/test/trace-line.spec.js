import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, ObjectsView} from "@spup/sdk/client";
import {LogicTerminalType, TraceType} from "@/mods/logistics/common/objectTypes.js";
import {isJoiningTerminals} from "@/mods/logistics/common/traceTerminals.js";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";

/**
 * A row of traces from tile 1 to `lastTileX`, a terminal's pin on its first.
 * @param {number} lastTileX
 * @returns {ObjectsView}
 */
function createTerminalTraces(lastTileX) {
    const cache = new ObjectsView(null);
    const pin = LogicTerminalType.getSignalPinAt(0, 0, Direction.UP);
    placeObjectInCache(cache, {id: 100, type: LogicTerminalType, tileX: 1 - pin.x, tileY: 5 - pin.y, direction: Direction.UP});
    for (let tileX = 1; tileX >= lastTileX; tileX -= 1) {
        placeObjectInCache(cache, {id: 10 - tileX, type: TraceType, tileX, tileY: 5, direction: Direction.UP});
    }
    return cache;
}

test("a trace's line is every trace joined to it", () => {
    const cache = createTerminalTraces(-2);
    placeObjectInCache(cache, {id: 50, type: TraceType, tileX: -5, tileY: 5, direction: Direction.UP});

    assert.deepEqual(TraceType.collectLineEntries(cache, cache.get(9)).map(entry => entry.tileX).sort((a, b) => a - b), [-2, -1, 0, 1]);
});

test("a trace's port side is the one toward the device whose pin it is", () => {
    const cache = createTerminalTraces(0);

    assert.deepEqual(TraceType.getPortSidesAt(cache, 1, 5), [Direction.RIGHT]);
    assert.deepEqual(TraceType.getPortSidesAt(cache, 0, 5), []);
});

test("traces that reach a second terminal join the two", () => {
    const cache = createTerminalTraces(-2);
    const pin = LogicTerminalType.getSignalPinAt(0, 0, Direction.UP);
    placeObjectInCache(cache, {id: 101, type: LogicTerminalType, tileX: -2 - pin.x, tileY: 9 - pin.y, direction: Direction.UP});
    const tiles = [{x: -2, y: 6}, {x: -2, y: 7}, {x: -2, y: 8}, {x: -2, y: 9}];

    assert.equal(isJoiningTerminals(cache, tiles), true);
    assert.equal(isJoiningTerminals(cache, tiles.slice(0, 3)), false);
});
