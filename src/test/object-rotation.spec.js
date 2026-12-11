import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {BeltType, SplitterType} from "@/mods/logistics/common/objectTypes.js";
import {ModPackage} from "@/common/ModPackage.js";
import {
    TestMachineType,
    ITEM_TYPE_TEST_MACHINE_INPUT,
    ITEM_TYPE_TEST_MACHINE_OUTPUT,
    MachineFixtureDeclaration,
} from "@/test/machineFixture.js";
import {makeGameEngine} from "@/test/ecsSim.js";
import {beltLaneAt} from "@/test/beltFixture.js";

async function setup() {
    return makeGameEngine([new ModPackage(new MachineFixtureDeclaration())]);
}

test("a RIGHT-facing machine adopts a RIGHT belt and cooks", async () => {
    const engine = await setup();
    // Belt (5,5) RIGHT parents (6,5); machine at (6,5) facing RIGHT.
    engine.applyMessage(new CreateObjectMessage(TestMachineType.objectTypeId, 6, 5, Direction.RIGHT));
    engine.applyMessage(new CreateObjectMessage(BeltType.objectTypeId, 5, 5, Direction.RIGHT));
    const belt = beltLaneAt(engine, 5, 5);
    assert.equal(belt.outputPort, engine.ports.getPortEidAt(6, 5, Direction.RIGHT), "belt out adopted as machine input");

    engine.ports.setItem(belt.inputPort, ITEM_TYPE_TEST_MACHINE_INPUT);
    const machineOut = engine.ports.getPortEidAt(7, 5, Direction.RIGHT);
    let cooked = false;
    for (let i = 0; i < 16 && !cooked; i += 1) {
        engine.tick();
        cooked = engine.ports.getItemByPortEid(machineOut) === ITEM_TYPE_TEST_MACHINE_OUTPUT;
    }
    assert.ok(cooked, "RIGHT machine cooked the belt-fed input");
});

test("a RIGHT-facing splitter adopts a RIGHT belt on its inputPortA", async () => {
    const engine = await setup();
    // Splitter at (6,5) facing RIGHT; inputPortA is its own tile edge. Belt (5,5) RIGHT parents it.
    engine.applyMessage(new CreateObjectMessage(SplitterType.objectTypeId, 6, 5, Direction.RIGHT));
    engine.applyMessage(new CreateObjectMessage(BeltType.objectTypeId, 5, 5, Direction.RIGHT));
    engine.applyMessage(new CreateObjectMessage(BeltType.objectTypeId, 7, 5, Direction.RIGHT));
    const belt = beltLaneAt(engine, 5, 5);
    assert.equal(belt.outputPort, engine.ports.getPortEidAt(6, 5, Direction.RIGHT), "belt out adopted as splitter inputPortA");

    engine.ports.setItem(belt.inputPort, 1);
    let arrived = false;
    // outputPortA for RIGHT splitter is one tile right of inputPortA tile.
    const outA = engine.ports.getPortEidAt(7, 5, Direction.RIGHT);
    const outB = engine.ports.getPortEidAt(7, 6, Direction.RIGHT);
    for (let i = 0; i < 10 && !arrived; i += 1) {
        engine.tick();
        arrived = engine.ports.getItemByPortEid(outA) === 1 || engine.ports.getItemByPortEid(outB) === 1;
    }
    assert.ok(arrived, "item flowed through the RIGHT splitter");
});
