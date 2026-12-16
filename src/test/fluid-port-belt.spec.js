import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, LAYER_SURFACE} from "@/common/constants.js";
import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {TankType} from "@/mods/fluids/common/objectTypes.js";
import {makeGameEngine} from "@/test/ecsSim.js";
import {placeBelt, beltLaneAt, laneItemCount} from "@/test/beltFixture.js";
import {ITEM_TYPE_IRON_ORE} from "@/mods/base-game/common/constants.js";

// A 2x2 tank at (5,5) facing up.
function placeTank(engine) {
    engine.applyMessage(new CreateObjectMessage(TankType.objectTypeId, 5, 5, Direction.UP));
}

test("a belt takes no parent from the fluid port of a tank beside it", async () => {
    const engine = await makeGameEngine();
    // The tank hands out across (6,4) going up: the flank of a belt facing right.
    placeTank(engine);
    placeBelt(engine, 6, 4, Direction.RIGHT);

    const belt = engine.placed.getEidAt(6, 4, LAYER_SURFACE);
    assert.equal(engine.lanes.getParentEdgeByCellEid(belt), Direction.UP, "the belt stays on its straight back edge");
});

test("a belt into the fluid input of a tank keeps its item", async () => {
    const engine = await makeGameEngine();
    // The tank takes in across (5,6) going up: the tail edge of a belt at (5,7).
    placeTank(engine);
    placeBelt(engine, 5, 7, Direction.UP);
    const lane = beltLaneAt(engine, 5, 7);
    engine.ports.setItem(lane.inputPort, ITEM_TYPE_IRON_ORE);

    for (let i = 0; i < 20; i += 1) {
        engine.tick();
    }

    assert.equal(laneItemCount(engine), 1);
});
