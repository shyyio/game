import {test} from "node:test";
import assert from "node:assert/strict";
import {ObjectType, PlacementRule, SignalPinDefinition, SymbolVariantDefinition} from "@/common/ObjectType.js";
import {Direction} from "@/common/constants.js";
import {ObjectsView} from "@/client/state/ObjectsState.js";
import {BeltType, BeltUndergroundType, BeltRampUp1Type, GateType, SplitterType} from "@/mods/logistics/common/objectTypes.js";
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

test("a placed type draws the texture of its symbol variant", () => {
    const openVariant = new SymbolVariantDefinition("open", []);
    class ShutterType extends ObjectType {

        getSymbolVariantOrNull(data) {
            return openVariant;
        }
    }
    const type = new ShutterType({name: "Shutter", geometry: "1x1"});
    assert.equal(type.getTextureNameAt(new ObjectsView(null), 5, 5, Direction.UP, null), "object/Shutter/open");
});

test("a type draws as a box, not a line", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1"});
    assert.equal(type.getLineSidesAt(new ObjectsView(null), 5, 5, Direction.UP, null), null);
});

test("a box type has no line paths", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1"});
    assert.equal(type.getLinePathsAt(new ObjectsView(null), 5, 5, Direction.UP, null), null);
});

test("a splitter's line paths pinch both lanes through the node between them", () => {
    assert.deepEqual(SplitterType.getLinePathsAt(new ObjectsView(null), 5, 5, Direction.UP, null), [
        [{x: 0, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 1, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 0.5, y: 0}, {x: 0, y: -0.5}],
        [{x: 0.5, y: 0}, {x: 1, y: -0.5}],
    ]);
});

test("a turned splitter's line paths turn with it", () => {
    assert.deepEqual(SplitterType.getLinePathsAt(new ObjectsView(null), 5, 5, Direction.RIGHT, null), [
        [{x: -0.5, y: 0}, {x: 0, y: 0.5}],
        [{x: -0.5, y: 1}, {x: 0, y: 0.5}],
        [{x: 0, y: 0.5}, {x: 0.5, y: 0}],
        [{x: 0, y: 0.5}, {x: 0.5, y: 1}],
    ]);
});

test("a type's items pass straight through its ports", () => {
    assert.equal(new ObjectType({name: "Kiln", geometry: "1x1"}).shouldRouteItemsThroughCenter, false);
});

test("a splitter routes its items through its center", () => {
    assert.equal(SplitterType.shouldRouteItemsThroughCenter, true);
});

test("a type's body shows no fill", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1"});
    assert.equal(type.getBodyFillOrNull({}), null);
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

test("a signal pin turns with its object", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1", signalPin: new SignalPinDefinition(-1, 0)});

    assert.deepEqual(type.getSignalPinAt(5, 5, Direction.RIGHT), {x: 5, y: 4});
});

test("a type without a signal pin has none", () => {
    assert.equal(new ObjectType({name: "Kiln", geometry: "1x1"}).getSignalPinAt(5, 5, Direction.UP), null);
});

test("a type with a placement tool names the toolbar section it sits in", () => {
    const type = new ObjectType({name: "Kiln", geometry: "1x1", toolId: 900, toolSection: "Production"});
    assert.equal(type.toolSection, "Production");
});

test("a type with a placement tool and no toolbar section is refused", () => {
    assert.throws(() => new ObjectType({name: "Kiln", geometry: "1x1", toolId: 900}));
});
