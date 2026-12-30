import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, ObjectType, PortDefinition, ObjectsView} from "@spup/sdk/client";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";
import {BeltTunnelDownType, BeltTunnelUpType} from "./objectTypes.js";

// A 1x1 machine facing UP: input on its tile, output one tile ahead.
const machineType = new ObjectType({
    name: "Machine",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP})],
    internalPorts: [],
    geometry: "1x1",
});

test("a machine between a tunnel's mouths connects to neither buried end", () => {
    const cache = new ObjectsView(null);
    // A vertical tunnel: TUNNEL_DOWN entrance below, TUNNEL_UP exit above, both facing UP. The
    // machine sits between them; the mouths' surface ports face away from it (both buried).
    placeObjectInCache(cache, {id: 1, type: BeltTunnelDownType, tileX: 14, tileY: 8, direction: Direction.UP});
    placeObjectInCache(cache, {id: 3, type: BeltTunnelUpType, tileX: 14, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 4, type: machineType, tileX: 14, tileY: 7, direction: Direction.UP});

    assert.deepEqual(cache.connectedPorts(cache.get(4)), []);
});

test("a machine connects to a mouth's exposed surface ports along its axis", () => {
    const cache = new ObjectsView(null);
    // TUNNEL_DOWN entrance takes a straight parent from behind (its output is buried, not its input).
    placeObjectInCache(cache, {id: 1, type: BeltTunnelDownType, tileX: 5, tileY: 4, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: machineType, tileX: 5, tileY: 5, direction: Direction.UP});
    // TUNNEL_UP exit emits forward onto the surface (its input is buried, not its output).
    placeObjectInCache(cache, {id: 3, type: BeltTunnelUpType, tileX: 5, tileY: 6, direction: Direction.UP});

    const connections = cache.connectedPorts(cache.get(2));
    assert.deepEqual(connections.map(connection => connection.neighbor.id).sort(), [1, 3]);
});

test("a machine beside a mouth does not connect from the side", () => {
    const cache = new ObjectsView(null);
    // TUNNEL_DOWN entrance facing UP; a machine to its left points right into the mouth's tile.
    placeObjectInCache(cache, {id: 1, type: BeltTunnelDownType, tileX: 5, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: machineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.deepEqual(cache.connectedPorts(cache.get(2)), []);
});
