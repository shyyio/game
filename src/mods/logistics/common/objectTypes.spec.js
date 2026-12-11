import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, LAYER_SURFACE, ObjectsView} from "@spup/sdk/client";
import {RoadType, GateType} from "./objectTypes.js";

// Register a single-tile surface object in the cache.
function place(cache, id, x, y, type) {
    cache.set(id, x, y, [{x, y, layer: LAYER_SURFACE}], {}, {type, direction: Direction.UP});
}

test("a road's texture names the roads beside it", () => {
    const cache = new ObjectsView(null);
    place(cache, 1, 5, 6, RoadType);
    place(cache, 2, 4, 5, RoadType);
    place(cache, 3, 6, 5, GateType);

    assert.equal(RoadType.getTextureNameAt(cache, 5, 5, Direction.UP, null), "object/Road/12");
});
