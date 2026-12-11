import {test} from "node:test";
import assert from "node:assert/strict";
import {ObjectType, PlacementRule} from "@/common/ObjectType.js";
import {Direction} from "@/common/constants.js";
import {ObjectsView} from "@/client/state/ObjectsState.js";
import {BeltType, BeltUndergroundType, BeltRampUp1Type, GateType} from "@/mods/logistics/common/objectTypes.js";
import {PipeType} from "@/mods/fluids/common/objectTypes.js";

test("a placement rule is copyable unless it opts out", () => {
    assert.equal(new PlacementRule().isCopyable, true);
    assert.equal(new PlacementRule({isCopyable: false}).isCopyable, false);
});

test("a buried belt span is not copyable; its mouths are", () => {
    assert.equal(BeltUndergroundType.placement.isCopyable, false);
    assert.equal(BeltType.placement.isCopyable, true);
});

test("a type's texture is named for the type, wherever it stands", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1"});
    assert.equal(type.textureName, "object/Kiln");
    assert.equal(type.getTextureNameAt(new ObjectsView(null), 5, 5, Direction.UP, null), "object/Kiln");
});

test("a type fills its whole footprint on the map", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1"});
    assert.equal(type.getMapSidesAt(new ObjectsView(null), 5, 5, Direction.UP, null), null);
});

test("a belt ghost names its UP-facing shape, marked with a chevron", () => {
    const objects = new ObjectsView(null);
    assert.equal(BeltType.getTextureNameAt(objects, 5, 5, Direction.RIGHT, null), "belt-up-up-surface-surface-chevron");
    assert.equal(BeltRampUp1Type.getTextureNameAt(objects, 5, 5, Direction.UP, null), "belt-up-up-surface-elevated-chevron");
});

test("a gate draws its kind and whether it is open; its ghost is an open item gate", () => {
    const objects = new ObjectsView(null);
    assert.equal(GateType.getTextureNameAt(objects, 0, 0, Direction.UP, null), "object/Gate");
    assert.equal(GateType.getTextureNameAt(objects, 0, 0, Direction.UP, {open: 0, fluid: 0}), "object/Gate/closed");
    assert.equal(GateType.getTextureNameAt(objects, 0, 0, Direction.UP, {open: 1, fluid: 1}), "object/Gate/fluid");
    assert.equal(GateType.getTextureNameAt(objects, 0, 0, Direction.UP, {open: 0, fluid: 1}), "object/Gate/fluid-closed");
});

test("a pipe placed over a pipe overwrites it", () => {
    assert.equal(PipeType.placement.shouldReplaceSameKind, true);
});
