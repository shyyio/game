import {EMPTY, NO_EID} from "@/sim/AbstractComponent.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {ModPackage} from "@/common/ModPackage.js";
import {makeGameEngine} from "@/test/ecsSim.js";
import {TestMachineType, MachineFixtureDeclaration} from "@/test/machineFixture.js";
import {
    LaneFixtureDeclaration,
    TestLaneType,
    TestLaneBendLeftType,
    TestLaneBendRightType,
    ITEM_TYPE_TEST_CARGO,
    placeLane,
    deleteLane,
    getLaneRefAt,
    laneTiles,
} from "@/test/laneFixture.js";

const CARGO = ITEM_TYPE_TEST_CARGO;

async function setup() {
    return makeGameEngine([
        new ModPackage(new LaneFixtureDeclaration()),
        new ModPackage(new MachineFixtureDeclaration()),
    ]);
}

// A 3x3 ring of cells, clockwise from the top-left.
function buildRing3x3(engine) {
    const cells = [
        [0, 0, Direction.RIGHT, TestLaneBendRightType], [1, 0, Direction.RIGHT, TestLaneType],
        [2, 0, Direction.DOWN, TestLaneBendRightType], [2, 1, Direction.DOWN, TestLaneType],
        [2, 2, Direction.LEFT, TestLaneBendRightType], [1, 2, Direction.LEFT, TestLaneType],
        [0, 2, Direction.UP, TestLaneBendRightType], [0, 1, Direction.UP, TestLaneType],
    ];
    for (const cell of cells) {
        placeLane(engine, cell[0], cell[1], cell[2], cell[3]);
    }
}

// A straight run of same-direction cells is one lane; the head is the most upstream cell and the
// output port sits past the tail. Two slots per cell, less the tail's last slot (the port itself).
test("a straight run builds one lane of the right length", async () => {
    const engine = await setup();
    placeLane(engine, 0, 0, Direction.RIGHT);
    placeLane(engine, 1, 0, Direction.RIGHT);
    placeLane(engine, 2, 0, Direction.RIGHT);

    assert.equal(engine.lanes.getLaneRefs().length, 1);
    const lane = getLaneRefAt(engine, 0, 0);
    assert.deepEqual(laneTiles(engine, lane), [[0, 0], [1, 0], [2, 0]]);
    assert.equal(engine.lanes.getSlotCountByLaneRef(lane), 3 * 2 - 1);
});

test("a cell ending on a run's flank leaves the run whole", async () => {
    const engine = await setup();
    placeLane(engine, 0, 0, Direction.RIGHT);
    placeLane(engine, 1, 0, Direction.RIGHT);
    placeLane(engine, 2, 0, Direction.RIGHT);

    placeLane(engine, 1, 1, Direction.UP);

    assert.deepEqual(laneTiles(engine, getLaneRefAt(engine, 2, 0)), [[0, 0], [1, 0], [2, 0]]);
    assert.deepEqual(laneTiles(engine, getLaneRefAt(engine, 1, 1)), [[1, 1]]);
});

// A resting output port item belongs to whichever lane owns the tail, so a split hands it over.
test("a split hands a resting output port item to the downstream lane", async () => {
    const engine = await setup();
    placeLane(engine, 0, 0, Direction.RIGHT);
    placeLane(engine, 1, 0, Direction.RIGHT);
    placeLane(engine, 2, 0, Direction.RIGHT);
    engine.ports.setItem(engine.lanes.getOutputPortEidByLaneRef(getLaneRefAt(engine, 0, 0)), CARGO);

    deleteLane(engine, 1, 0);

    const downstream = getLaneRefAt(engine, 2, 0);
    const upstream = getLaneRefAt(engine, 0, 0);
    assert.equal(engine.ports.getItemByPortEid(engine.lanes.getOutputPortEidByLaneRef(downstream)), CARGO, "the item stays in the tail's output port");
    assert.equal(engine.ports.getItemByPortEid(engine.lanes.getOutputPortEidByLaneRef(upstream)), EMPTY, "the shortened lane's output port is empty");
});

// Prepending an upstream cell is a head extension: the output port does not move, so a resting item stays.
test("prepending an upstream cell keeps a resting output port item", async () => {
    const engine = await setup();
    placeLane(engine, 1, 0, Direction.RIGHT);
    engine.ports.setItem(engine.lanes.getOutputPortEidByLaneRef(getLaneRefAt(engine, 1, 0)), CARGO);

    placeLane(engine, 0, 0, Direction.RIGHT);

    const lane = getLaneRefAt(engine, 1, 0);
    assert.deepEqual(laneTiles(engine, lane), [[0, 0], [1, 0]]);
    assert.equal(engine.ports.getItemByPortEid(engine.lanes.getOutputPortEidByLaneRef(lane)), CARGO, "the output port item survives the prepend");
});

// A bent lane is one contiguous run through the corner; an item flows around it to the output port.
test("an item flows around a bend to the output port", async () => {
    const engine = await setup();
    placeLane(engine, 0, 0, Direction.RIGHT);
    placeLane(engine, 1, 0, Direction.RIGHT);
    placeLane(engine, 2, 0, Direction.UP, TestLaneBendLeftType);
    const lane = getLaneRefAt(engine, 0, 0);
    assert.deepEqual(laneTiles(engine, lane), [[0, 0], [1, 0], [2, 0]], "the corner cell joins the same lane");

    engine.ports.setItem(engine.lanes.getInputPortEidByLaneRef(lane), CARGO);
    let delivered = 0;
    for (let i = 0; i < 12; i += 1) {
        engine.ports.setItem(engine.lanes.getOutputPortEidByLaneRef(lane), EMPTY);
        engine.tick();
        if (engine.ports.getItemByPortEid(engine.lanes.getOutputPortEidByLaneRef(lane)) === CARGO) {
            delivered += 1;
        }
    }
    assert.equal(delivered, 1, "the item is delivered around the bend");
});

// A closed loop is one lane whose two ends are the same port, and an item laps it forever.
test("a closed loop is one lane sharing one port, and an item circulates", async () => {
    const engine = await setup();
    placeLane(engine, 0, 0, Direction.RIGHT, TestLaneBendRightType);
    placeLane(engine, 1, 0, Direction.DOWN, TestLaneBendRightType);
    placeLane(engine, 1, 1, Direction.LEFT, TestLaneBendRightType);
    placeLane(engine, 0, 1, Direction.UP, TestLaneBendRightType);

    assert.equal(engine.lanes.getLaneRefs().length, 1);
    const lane = getLaneRefAt(engine, 0, 0);
    assert.equal(engine.lanes.getSlotCountByLaneRef(lane), 4 * 2 - 1);
    const port = engine.lanes.getOutputPortEidByLaneRef(lane);
    assert.equal(engine.lanes.getInputPortEidByLaneRef(lane), port, "the loop shares one port for both ends");

    engine.ports.setItem(port, CARGO);
    let rests = 0;
    for (let i = 0; i < 16; i += 1) {
        engine.tick();
        const inputPort = engine.ports.getItemByPortEid(port) === CARGO ? 1 : 0;
        const onLane = engine.lanes.getItemCountByLaneRef(lane);
        assert.equal(inputPort + onLane, 1, "exactly one item exists at all times");
        rests += inputPort;
    }
    assert.ok(rests >= 2, `the item laps (rested in the port ${rests} ticks)`);
});

// Deleting any ring cell opens the loop into one connected run of the rest.
test("deleting a ring cell opens the loop into one lane", async () => {
    const engine = await setup();
    buildRing3x3(engine);
    assert.equal(engine.lanes.getLaneRefs().length, 1);

    deleteLane(engine, 2, 2);

    assert.equal(engine.lanes.getLaneRefs().length, 1);
    assert.equal(engine.lanes.getSlotCountByLaneRef(engine.lanes.getLaneRefs()[0]), 7 * 2 - 1, "the seven survivors form one open run");
});

// One cell per tile per layer: a second surface cell is refused, and a delete frees the tile.
test("a second surface cell cannot occupy the same tile, and delete frees it", async () => {
    const engine = await setup();
    assert.notEqual(placeLane(engine, 5, 5, Direction.UP), NO_EID, "first cell placed");
    assert.equal(placeLane(engine, 5, 5, Direction.RIGHT), NO_EID, "second surface cell on the tile is refused");

    deleteLane(engine, 5, 5);

    assert.notEqual(placeLane(engine, 5, 5, Direction.RIGHT), NO_EID, "the tile is free after the delete");
});

test("a bend heading a lane takes its input port from the machine on that flank", async () => {
    const engine = await setup();
    placeLane(engine, 5, 5, Direction.UP, TestLaneBendLeftType);
    placeLane(engine, 5, 4, Direction.UP);
    engine.applyMessage(new CreateObjectMessage(TestMachineType.objectTypeId, 4, 5, Direction.RIGHT));

    const lane = getLaneRefAt(engine, 5, 5);
    const machineOutputPort = engine.getPlacedPortAt(TestMachineType.outputPorts[0], 4, 5, Direction.RIGHT).port;
    assert.equal(engine.lanes.getInputPortEidByLaneRef(lane), machineOutputPort);
});

test("a machine handing into a straight cell's flank leaves its lane whole", async () => {
    const engine = await setup();
    placeLane(engine, 5, 6, Direction.UP);
    placeLane(engine, 5, 5, Direction.UP);
    placeLane(engine, 5, 4, Direction.UP);
    engine.applyMessage(new CreateObjectMessage(TestMachineType.objectTypeId, 4, 5, Direction.RIGHT));

    assert.deepEqual(laneTiles(engine, getLaneRefAt(engine, 5, 5)), [[5, 6], [5, 5], [5, 4]]);
});

// Re-laying a cell (delete then place) fires the port sweep; a bend earlier in the run survives it.
test("re-laying a far cell keeps an earlier bend linked", async () => {
    const engine = await setup();
    placeLane(engine, 33, 35, Direction.UP);
    placeLane(engine, 33, 34, Direction.RIGHT, TestLaneBendRightType);
    placeLane(engine, 34, 34, Direction.RIGHT);
    placeLane(engine, 35, 34, Direction.RIGHT);
    deleteLane(engine, 35, 34);
    placeLane(engine, 35, 34, Direction.UP, TestLaneBendLeftType);

    assert.deepEqual(
        laneTiles(engine, getLaneRefAt(engine, 33, 35)),
        [[33, 35], [33, 34], [34, 34], [35, 34]],
    );
});
