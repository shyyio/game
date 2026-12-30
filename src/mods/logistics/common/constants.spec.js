import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, DIRECTIONS, LANE_LEVEL_BURIED, LANE_LEVEL_SURFACE, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_2} from "@spup/sdk";
import {
    BELT_KIND_ENTRIES,
    BELT_NORMAL,
    BELT_BEND_LEFT,
    BELT_BEND_RIGHT,
    BELT_ELEVATED_1_BEND_RIGHT,
    getBeltKindByTravel,
    BELT_RAMP_UP_1,
    BELT_TUNNEL_DOWN,
    BELT_UNDERGROUND,
    getBeltKindByLevelsOrNull,
    getBeltShape,
    getBeltTextureName,
    getDrawLevelByBeltKind,
    getBeltShapes,
} from "./constants.js";


test("a belt's shape names its travel and the levels it enters and leaves at", () => {
    assert.equal(getBeltShape(Direction.LEFT, BELT_BEND_LEFT).name, "belt-up-left-surface-surface");
    assert.equal(getBeltShape(Direction.UP, BELT_UNDERGROUND).name, "belt-up-up-buried-buried");
});

test("a belt's texture is its shape, marked or not with a chevron", () => {
    assert.equal(getBeltTextureName(Direction.LEFT, BELT_BEND_LEFT, false), "belt-up-left-surface-surface");
    assert.equal(getBeltTextureName(Direction.LEFT, BELT_BEND_LEFT, true), "belt-up-left-surface-surface-chevron");
});

test("every kind and facing has a shape listed once", () => {
    const names = getBeltShapes().map(shape => shape.name);
    assert.equal(new Set(names).size, names.length);
    for (const entry of BELT_KIND_ENTRIES) {
        for (const direction of DIRECTIONS) {
            assert.ok(names.includes(getBeltShape(direction, entry.kind).name));
        }
    }
});

test("the travel into and out of a cell names its belt kind", () => {
    assert.equal(getBeltKindByTravel(Direction.RIGHT, Direction.RIGHT, LANE_LEVEL_SURFACE), BELT_NORMAL);
    assert.equal(getBeltKindByTravel(Direction.UP, Direction.LEFT, LANE_LEVEL_SURFACE), BELT_BEND_LEFT);
    assert.equal(getBeltKindByTravel(Direction.UP, Direction.RIGHT, LANE_LEVEL_SURFACE), BELT_BEND_RIGHT);
    assert.equal(getBeltKindByTravel(Direction.LEFT, Direction.UP, LANE_LEVEL_ELEVATED_1), BELT_ELEVATED_1_BEND_RIGHT);
});

test("a travel that doubles back has no belt kind", () => {
    assert.throws(() => getBeltKindByTravel(Direction.UP, Direction.DOWN, LANE_LEVEL_SURFACE), /No belt kind/);
});

test("a buried run draws on the buried level, its mouths on the surface", () => {
    assert.equal(getDrawLevelByBeltKind(BELT_UNDERGROUND), LANE_LEVEL_BURIED);
    assert.equal(getDrawLevelByBeltKind(BELT_TUNNEL_DOWN), LANE_LEVEL_SURFACE);
});

test("a step between levels names the belt kind that makes it", () => {
    assert.equal(getBeltKindByLevelsOrNull(LANE_LEVEL_SURFACE, LANE_LEVEL_SURFACE), BELT_NORMAL);
    assert.equal(getBeltKindByLevelsOrNull(LANE_LEVEL_SURFACE, LANE_LEVEL_ELEVATED_1), BELT_RAMP_UP_1);
    assert.equal(getBeltKindByLevelsOrNull(LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_2), null, "no belt climbs past the top level");
});
