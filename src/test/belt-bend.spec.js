import test from "node:test";
import assert from "node:assert/strict";
import {makeGameEngine} from "@/test/ecsSim.js";
import {Direction, LAYER_LANE_ELEVATED_1} from "@/common/constants.js";
import {placeBelt, beltLaneAt} from "@/test/beltFixture.js";
import {laneTiles} from "@/test/laneFixture.js";
import {
    BeltBendLeftType,
    BeltBendRightType,
    BeltElevated1Type,
    BeltType,
    BeltElevated1BendRightType,
    BeltRampUp1Type,
} from "@/mods/logistics/common/objectTypes.js";

test("a right bend carries a lane around a clockwise corner", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 6, Direction.UP);
    placeBelt(engine, 5, 5, Direction.RIGHT, BeltBendRightType);
    placeBelt(engine, 6, 5, Direction.RIGHT);
    assert.deepEqual(laneTiles(engine, beltLaneAt(engine, 6, 5).laneRef), [[5, 6], [5, 5], [6, 5]]);
});

test("a left bend carries a lane around a counterclockwise corner", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 6, Direction.UP);
    placeBelt(engine, 5, 5, Direction.LEFT, BeltBendLeftType);
    placeBelt(engine, 4, 5, Direction.LEFT);
    assert.deepEqual(laneTiles(engine, beltLaneAt(engine, 4, 5).laneRef), [[5, 6], [5, 5], [4, 5]]);
});

test("an elevated bend carries an elevated lane around a corner", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 7, Direction.UP, BeltRampUp1Type);
    placeBelt(engine, 5, 6, Direction.UP, BeltElevated1Type);
    placeBelt(engine, 5, 5, Direction.RIGHT, BeltElevated1BendRightType);
    assert.deepEqual(
        laneTiles(engine, beltLaneAt(engine, 5, 5, LAYER_LANE_ELEVATED_1).laneRef),
        [[5, 7], [5, 6], [5, 5]],
    );
});

test("a belt ending on a straight belt's flank leaves its lane whole", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 6, Direction.UP);
    placeBelt(engine, 5, 5, Direction.UP);
    placeBelt(engine, 5, 4, Direction.UP);
    placeBelt(engine, 4, 5, Direction.RIGHT);
    assert.deepEqual(laneTiles(engine, beltLaneAt(engine, 5, 4).laneRef), [[5, 6], [5, 5], [5, 4]]);
    assert.deepEqual(laneTiles(engine, beltLaneAt(engine, 4, 5).laneRef), [[4, 5]]);
});

test("a belt behind a bend's back edge does not enter it", async () => {
    const engine = await makeGameEngine();
    placeBelt(engine, 5, 5, Direction.RIGHT, BeltBendRightType);
    placeBelt(engine, 4, 5, Direction.RIGHT);
    assert.deepEqual(laneTiles(engine, beltLaneAt(engine, 5, 5).laneRef), [[5, 5]]);
});

test("ground bends count toward the belt limit", async () => {
    const engine = await makeGameEngine();
    const placedBy = 7;
    for (const [tileX, type] of [BeltType, BeltBendLeftType, BeltBendRightType].entries()) {
        engine.placed.spawn({objectTypeId: type.objectTypeId, tileX, tileY: 0, direction: Direction.UP, placedBy});
    }
    assert.equal(engine.limits.getCountByPlayerRef(placedBy, BeltType.objectTypeId), 3);
});
