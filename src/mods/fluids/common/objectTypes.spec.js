import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, ObjectType, PortDefinition, ObjectsView, ObjectPreviewEntry, ObjectClientEntry, CONVEYS_ITEM, EMPTY} from "@spup/sdk/client";
import {PipeType, TankType} from "./objectTypes.js";
import {THEME_DEFAULT, THEME_HIGH_CONTRAST} from "@spup/sdk";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";
import {FLUID_TYPE_WATER, TANK_CAPACITY, fluidColor} from "./constants.js";

// Takes from the tile to its left, so it joins a pipe there.
const MachineType = new ObjectType({
    name: "PipeTestMachine",
    geometry: "1x1",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.RIGHT})],
});

// Takes from below and hands up, so a pipe beside it meets no port.
const InlineType = new ObjectType({
    name: "PipeTestInline",
    geometry: "1x1",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP})],
});

const ConveyorType = new ObjectType({
    name: "PipeTestConveyor",
    geometry: "1x1",
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    conveys: CONVEYS_ITEM,
});

test("a tank's ports are fluid ports", () => {
    assert.deepEqual(TankType.inputPorts.concat(TankType.outputPorts).map(port => port.fluid), [true, true]);
});

test("a tank's body fills to its amount over capacity, in its fluid's color", () => {
    assert.deepEqual(TankType.getBodyFillOrNull({fluidType: FLUID_TYPE_WATER, amount: TANK_CAPACITY / 4}), {color: fluidColor(FLUID_TYPE_WATER), fraction: 0.25});
});

test("an empty tank's body shows no fill", () => {
    assert.equal(TankType.getBodyFillOrNull({fluidType: EMPTY, amount: 0}), null);
});

test("a pipe's texture names the pipes and ported objects beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 4, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: MachineType, tileX: 6, tileY: 5, direction: Direction.UP});

    assert.equal(PipeType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Pipe/3");
});

test("a pipe does not join an item conveyor beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: ConveyorType, tileX: 4, tileY: 5, direction: Direction.UP});

    assert.equal(PipeType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Pipe/0");
});

test("a pipe does not join an object beside it whose ports face elsewhere", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: InlineType, tileX: 6, tileY: 5, direction: Direction.UP});

    assert.equal(PipeType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Pipe/0");
});

test("a pipe joins the object whose output port hands onto it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: InlineType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.deepEqual(PipeType.getLineSidesAt(cache, 5, 5, Direction.UP, null), [Direction.DOWN]);
});

test("a pipe's map line runs to the pipes and ported objects beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 4, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: MachineType, tileX: 6, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 3, type: ConveyorType, tileX: 4, tileY: 5, direction: Direction.UP});

    assert.deepEqual(PipeType.getLineSidesAt(cache, 5, 5, Direction.UP, null), [Direction.UP, Direction.RIGHT]);
});

test("a pipe's line paths run from its center to each joined side", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 4, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: MachineType, tileX: 6, tileY: 5, direction: Direction.UP});

    assert.deepEqual(PipeType.getLinePathsAt(cache, 5, 5, Direction.UP, null), [
        [{x: 0, y: 0}, {x: 0, y: -0.5}],
        [{x: 0, y: 0}, {x: 0.5, y: 0}],
    ]);
});

test("a lone pipe's line path is its center", () => {
    assert.deepEqual(PipeType.getLinePathsAt(new ObjectsView(null), 5, 5, Direction.UP, null), [[{x: 0, y: 0}]]);
});

test("a pipe's map color follows the theme", () => {
    const mapColor = PipeType.mapColor;

    assert.notEqual(mapColor.getColorByThemeId(THEME_HIGH_CONTRAST), mapColor.getColorByThemeId(THEME_DEFAULT));
});

test("a pipe draws an arm toward a previewed pipe beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 5, direction: Direction.UP});
    cache.setPreview([new ObjectPreviewEntry(0, 5, 4, new ObjectClientEntry(PipeType, Direction.UP))], []);

    assert.equal(PipeType.getTextureNameAt(cache.getPreviewView(), 5, 5, Direction.UP, null), "object/Pipe/1");
});

test("a pipe draws no arm toward a pipe the preview replaces", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: PipeType, tileX: 5, tileY: 4, direction: Direction.UP});
    cache.setPreview([], [2]);

    assert.equal(PipeType.getTextureNameAt(cache.getPreviewView(), 5, 5, Direction.UP, null), "object/Pipe/0");
});

test("a pipe's line is every pipe joined to it, branches and all", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: PipeType, tileX: 6, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 3, type: PipeType, tileX: 7, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 4, type: PipeType, tileX: 6, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 5, type: MachineType, tileX: 8, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 6, type: PipeType, tileX: 10, tileY: 5, direction: Direction.UP});

    const line = PipeType.collectLineEntries(cache, cache.get(1));
    assert.deepEqual(line.map(entry => entry.id).sort(), [1, 2, 3, 4]);
});

test("a pipe's port sides are the ones an object joins it at", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: PipeType, tileX: 5, tileY: 4, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: MachineType, tileX: 6, tileY: 5, direction: Direction.UP});

    assert.deepEqual(PipeType.getPortSidesAt(cache, 5, 5), [Direction.RIGHT]);
});
