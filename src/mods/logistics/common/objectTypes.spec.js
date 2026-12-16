import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, ObjectsView} from "@spup/sdk/client";
import {RoadType, GateType, SplitterType, BeltType, BeltUndergroundType, BeltTunnelDownType} from "./objectTypes.js";
import {DRAW_LAYER_BELT} from "./constants.js";
import {THEME_DEFAULT, THEME_HIGH_CONTRAST} from "@spup/sdk";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";

test("a road's texture names the roads beside it", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: RoadType, tileX: 5, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: RoadType, tileX: 4, tileY: 5, direction: Direction.UP});
    placeObjectInCache(cache, {id: 3, type: GateType, tileX: 6, tileY: 5, direction: Direction.UP});

    assert.equal(RoadType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Road/12");
});

test("a splitter draws on the belts' layer", () => {
    assert.equal(SplitterType.drawLayerIndex, DRAW_LAYER_BELT);
});

test("a splitter fed on one input forks from that input alone", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.deepEqual(SplitterType.getLinePathsAt(cache, 5, 5, Direction.UP, null), [
        [{x: 0, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 0.5, y: 0}, {x: 0, y: -0.5}],
        [{x: 0.5, y: 0}, {x: 1, y: -0.5}],
    ]);
});

test("a splitter merging two inputs into one output draws that output alone", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: BeltType, tileX: 6, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 3, type: BeltType, tileX: 6, tileY: 4, direction: Direction.UP});

    assert.deepEqual(SplitterType.getLinePathsAt(cache, 5, 5, Direction.UP, null), [
        [{x: 0, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 1, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 0.5, y: 0}, {x: 1, y: -0.5}],
    ]);
});

test("a splitter with neither output connected draws both outputs", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});
    placeObjectInCache(cache, {id: 2, type: BeltType, tileX: 6, tileY: 6, direction: Direction.UP});

    assert.equal(SplitterType.getLinePathsAt(cache, 5, 5, Direction.UP, null).length, 4);
});

test("a splitter's texture names the arms it draws", () => {
    const cache = new ObjectsView(null);
    placeObjectInCache(cache, {id: 1, type: BeltType, tileX: 5, tileY: 6, direction: Direction.UP});

    assert.equal(SplitterType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Splitter/13");
});

test("a belt's map color follows the theme", () => {
    const mapColor = BeltType.mapColor;

    assert.notEqual(mapColor.getColorByThemeId(THEME_HIGH_CONTRAST), mapColor.getColorByThemeId(THEME_DEFAULT));
});

test("a splitter maps in its belts' color", () => {
    assert.equal(SplitterType.mapColor, BeltType.mapColor);
});

test("an underground belt maps in its tunnel's color", () => {
    assert.equal(BeltUndergroundType.mapColor, BeltTunnelDownType.mapColor);
});
