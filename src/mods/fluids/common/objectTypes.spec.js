import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, LAYER_SURFACE, ObjectType, PortDefinition, ObjectsView, CONVEYS_ITEM} from "@spup/sdk/client";
import {PipeType} from "./objectTypes.js";

const MachineType = new ObjectType({
    name: "PipeTestMachine",
    geometry: "1x1",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
});

const ConveyorType = new ObjectType({
    name: "PipeTestConveyor",
    geometry: "1x1",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    conveys: CONVEYS_ITEM,
});

// Register a single-tile surface object in the cache.
function place(cache, id, x, y, type) {
    cache.set(id, x, y, [{x, y, layer: LAYER_SURFACE}], {}, {type, direction: Direction.UP});
}

test("a pipe's texture names the pipes and ported objects beside it", () => {
    const cache = new ObjectsView(null);
    place(cache, 1, 5, 4, PipeType);
    place(cache, 2, 6, 5, MachineType);

    assert.equal(PipeType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Pipe/3");
});

test("a pipe does not join an item conveyor beside it", () => {
    const cache = new ObjectsView(null);
    place(cache, 1, 4, 5, ConveyorType);

    assert.equal(PipeType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Pipe/0");
});

test("a pipe's map line runs to the pipes and ported objects beside it", () => {
    const cache = new ObjectsView(null);
    place(cache, 1, 5, 4, PipeType);
    place(cache, 2, 6, 5, MachineType);
    place(cache, 3, 4, 5, ConveyorType);

    assert.deepEqual(PipeType.getMapSidesAt(cache, 5, 5, Direction.UP, null), [Direction.UP, Direction.RIGHT]);
});
