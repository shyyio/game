import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, LAYER_SURFACE} from "@/common/constants.js";
import {ObjectType, PlacementRule, StaticBehavior} from "@/sdk/common.js";
import {PlacementBlockEntry} from "@/client/input/PlacementBlockEntry.js";
import {evaluatePlacement} from "@/client/input/placementEvaluation.js";

const WideType = new ObjectType({name: "Wide", geometry: "4x2", placement: new PlacementRule(), behavior: new StaticBehavior()});
const OCCUPANT = {id: 9, tileX: 2, tileY: 1, data: {type: {placement: {isConveyor: false}, objectTypeId: 5}, direction: Direction.UP}};

function evaluateAt(block, occupiedTileX = null) {
    const getObjectsAt = (x, y, layer) => (x === occupiedTileX && y === 1 && layer === LAYER_SURFACE ? [OCCUPANT] : []);
    const objects = {
        getObjectsAt,
        getObjectAtOrNull: (x, y, layer) => getObjectsAt(x, y, layer)[0] || null,
    };
    return evaluatePlacement({objects, getPlacementBlockOrNull: () => block}, WideType, 1, 1, Direction.UP);
}

test("only the tile another object stands on is blocked", () => {
    const placement = evaluateAt(null, 2);
    assert.deepEqual(placement.blockedCells, [{x: 2, y: 1}]);
    assert.equal(placement.clearCells.length, 7);
});

test("a block with no tiles of its own blocks every tile", () => {
    const placement = evaluateAt(new PlacementBlockEntry("No", null));
    assert.equal(placement.blockedCells.length, 8);
    assert.deepEqual(placement.clearCells, []);
});

test("a block naming its tiles blocks those, in the footprint and beyond", () => {
    const placement = evaluateAt(new PlacementBlockEntry("No", [{x: 1, y: 1}, {x: 7, y: 1}]));
    assert.equal(placement.blockedReason, "No");
    assert.deepEqual(placement.blockedCells, [{x: 1, y: 1}]);
    assert.deepEqual(placement.blockedOutsideCells, [{x: 7, y: 1}]);
    assert.equal(placement.clearCells.length, 7);
});
