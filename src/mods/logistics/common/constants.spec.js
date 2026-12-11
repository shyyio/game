import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, DIRECTIONS, LANE_LEVEL_BURIED, LANE_LEVEL_SURFACE, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_2} from "@spup/sdk";
import {
    BELT_KIND_ENTRIES,
    BELT_NORMAL,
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
    assert.equal(getBeltShape(Direction.UP, Direction.LEFT, BELT_NORMAL).name, "belt-up-left-surface-surface");
    assert.equal(getBeltShape(Direction.UP, Direction.UP, BELT_UNDERGROUND).name, "belt-up-up-buried-buried");
});

test("a belt's texture is its shape, marked or not with a chevron", () => {
    assert.equal(getBeltTextureName(Direction.UP, Direction.LEFT, BELT_NORMAL, false), "belt-up-left-surface-surface");
    assert.equal(getBeltTextureName(Direction.UP, Direction.LEFT, BELT_NORMAL, true), "belt-up-left-surface-surface-chevron");
});

test("a level change runs straight whatever edge feeds it", () => {
    assert.equal(getBeltShape(Direction.LEFT, Direction.UP, BELT_RAMP_UP_1).name, "belt-up-up-surface-elevated");
});

test("every shape a belt can ask for is listed once", () => {
    const names = getBeltShapes().map(shape => shape.name);
    assert.equal(new Set(names).size, names.length);
    for (const entry of BELT_KIND_ENTRIES) {
        for (const direction of DIRECTIONS) {
            for (const incoming of DIRECTIONS) {
                if (incoming === Direction.invert(direction)) {
                    continue;
                }
                assert.ok(names.includes(getBeltShape(incoming, direction, entry.kind).name));
            }
        }
    }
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
