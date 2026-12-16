import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, ObjectType, PortDefinition, ObjectsView, ObjectPreviewEntry, ObjectClientEntry} from "@spup/sdk/client";
import {getBeltIncomingByEntry} from "./geometry.js";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";
import {
    BeltType,
    BeltTunnelDownType,
    BeltTunnelUpType,
    BeltElevated1Type,
    BeltRampUp1Type,
    SplitterType,
} from "./objectTypes.js";

// The belt a tool is about to place, for an incoming query.
function standIn(tileX, tileY, type, direction) {
    return new ObjectPreviewEntry(0, tileX, tileY, new ObjectClientEntry(type, direction));
}

test("an elevated belt takes items straight from the elevated cell behind it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 5, type: BeltElevated1Type, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltElevated1Type, Direction.UP)), Direction.UP);
});

test("an elevated belt takes a ramp up as a parent and ignores a surface belt", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 5, type: BeltRampUp1Type, tileX: 5, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 6, type: BeltType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltElevated1Type, Direction.UP)), Direction.UP);
});

test("an elevated belt ignores an elevated cell running away from the tile", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 5, type: BeltElevated1Type, tileX: 5, tileY: 6, direction: Direction.DOWN});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltElevated1Type, Direction.RIGHT)), Direction.RIGHT);
});

test("a belt bends out of the splitter parenting it", () => {
    const cache = new ObjectsView(null);
    // Splitter at (13,5) facing UP occupies (13,5) and (14,5).
    placeObjectInCache(cache, {id: 1, type: SplitterType, tileX: 13, tileY: 5, direction: Direction.UP});
    // Belt above the far cell, bending right — fed by the splitter's outputPortB.
    placeObjectInCache(cache, {id: 2, type: BeltType, tileX: 14, tileY: 4, direction: Direction.RIGHT});

    assert.equal(getBeltIncomingByEntry(cache, standIn(14, 4, BeltType, Direction.RIGHT)), Direction.UP);
});

test("a belt takes items from a belt parenting it from the side", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 5, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.LEFT)), Direction.UP);
});

test("a belt ignores a tunnel entrance beside it, whose output is buried", () => {
    const cache = new ObjectsView(null);
    // A tunnel-down behind faces UP but buries the flow, so it is not a parent.
    placeObjectInCache(cache, {id: 7, type: BeltTunnelDownType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.LEFT)), Direction.LEFT);
});

// A 1x1 machine facing UP: input on its tile, output one tile ahead.
const machineType = new ObjectType({
    name: "Machine",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP})],
    internalPorts: [],
    geometry: "1x1",
});

// A 1x1 tank-like object facing UP, handing fluid out one tile ahead.
const fluidMachineType = new ObjectType({
    name: "FluidMachine",
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP}, false, true)],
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
    // A normal belt would merge in from the side, but a mouth only takes a straight parent.
    placeObjectInCache(cache, {id: 1, type: BeltTunnelDownType, tileX: 5, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: machineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.deepEqual(cache.connectedPorts(cache.get(2)), []);
});

test("a belt bends from a machine parenting it", () => {
    // The belt must bend toward the machine without any belt-side knowledge of the machine's type.
    const cache = new ObjectsView(null);
    // Machine to the left of the belt, facing right — parents the belt from the side (a bend).
    placeObjectInCache(cache, {id: 9, type: machineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.UP)), Direction.RIGHT);
});

test("a belt ranks a newer machine beside it above an older belt behind it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: machineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.UP)), Direction.RIGHT);
});

test("a belt ranks a newer belt behind it above an older machine beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: machineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});
    placeObjectInCache(cache, {id: 2, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.UP)), Direction.UP);
});

test("a belt takes no parent from a fluid port beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: fluidMachineType, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.equal(getBeltIncomingByEntry(cache, standIn(5, 5, BeltType, Direction.UP)), Direction.UP);
});

test("a belt ghost bends from the belt parenting it, in its own UP-facing frame", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 4, direction: Direction.DOWN});

    assert.equal(BeltType.getTextureNameAt(cache, 5, 5, Direction.LEFT, null), "belt-left-up-surface-surface-chevron");
});

test("an elevated belt ghost bends from the elevated cell parenting it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltElevated1Type, tileX: 4, tileY: 5, direction: Direction.RIGHT});

    assert.equal(BeltElevated1Type.getTextureNameAt(cache, 5, 5, Direction.UP, null), "belt-right-up-elevated-elevated-chevron");
});

test("a belt ranks a previewed belt behind above a placed side belt", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 7, type: BeltType, tileX: 4, tileY: 5, direction: Direction.RIGHT});
    cache.setPreview([new ObjectPreviewEntry(0, 5, 6, new ObjectClientEntry(BeltType, Direction.UP))], []);

    assert.equal(getBeltIncomingByEntry(cache.getPreviewView(), standIn(5, 5, BeltType, Direction.UP)), Direction.UP);
});

test("a belt ranks a previewed side belt above a placed one behind", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 7, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});
    cache.setPreview([new ObjectPreviewEntry(0, 4, 5, new ObjectClientEntry(BeltType, Direction.RIGHT))], []);

    assert.equal(getBeltIncomingByEntry(cache.getPreviewView(), standIn(5, 5, BeltType, Direction.UP)), Direction.RIGHT);
});

test("a belt ranks the later of two previewed belts above the earlier", () => {
    const cache = new ObjectsView(null);
    cache.setPreview([
        new ObjectPreviewEntry(0, 4, 5, new ObjectClientEntry(BeltType, Direction.RIGHT)),
        new ObjectPreviewEntry(1, 6, 5, new ObjectClientEntry(BeltType, Direction.LEFT)),
    ], []);

    assert.equal(getBeltIncomingByEntry(cache.getPreviewView(), standIn(5, 5, BeltType, Direction.UP)), Direction.LEFT);
});

test("a belt takes no parent from a placed belt the preview replaces", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 7, type: BeltType, tileX: 4, tileY: 5, direction: Direction.RIGHT});
    cache.setPreview([], [7]);

    assert.equal(getBeltIncomingByEntry(cache.getPreviewView(), standIn(5, 5, BeltType, Direction.UP)), Direction.UP);
});
