import {test} from "node:test";
import assert from "node:assert/strict";
import {ObjectGeometries} from "@/common/ObjectGeometry.js";
import {Direction} from "@/common/constants.js";

test("a 4x2 covers four tiles across and two down, facing up", () => {
    const tiles = ObjectGeometries["4x2"].getTilesByDirection(Direction.UP);
    assert.equal(tiles.length, 8);
    assert.deepEqual(tiles.at(-1), {x: 3, y: 1});
});
