import {EMPTY} from "@/sim/AbstractComponent.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage, DeleteObjectMessage} from "@/common/CoreMessages.js";
import {SplitterType} from "@/mods/logistics/common/objectTypes.js";
import {makeGameEngine} from "@/test/ecsSim.js";
import {placeBelt} from "@/test/beltFixture.js";

const RED = 1;

/**
 * Places an UP-facing splitter at (5, 5), its outputs on (5, 4) and (6, 4).
 * @param {GameEngine} engine
 * @returns {{inputPortA: number, inputPortB: number, outputPortA: number, outputPortB: number}}
 */
function placeSplitter(engine) {
    engine.applyMessage(new CreateObjectMessage(SplitterType.objectTypeId, 5, 5, Direction.UP));
    const splitters = engine.components.getComponentByName("Splitter");
    const row = splitters.getRowByEid(splitters.eids[0]);
    return {
        inputPortA: splitters.store.inputPortA[row],
        inputPortB: splitters.store.inputPortB[row],
        outputPortA: splitters.store.outputPortA[row],
        outputPortB: splitters.store.outputPortB[row],
    };
}

/**
 * Feeds both inputs for `ticks` ticks and counts the ticks an item rested on outputPortB.
 * @param {GameEngine} engine
 * @param {{inputPortA: number, inputPortB: number, outputPortB: number}} ports
 * @param {number} ticks
 * @returns {number}
 */
function countItemsOnOutputB(engine, ports, ticks) {
    let count = 0;
    for (let i = 0; i < ticks; i += 1) {
        engine.ports.setItem(ports.inputPortA, RED);
        engine.ports.setItem(ports.inputPortB, RED);
        engine.tick();
        if (engine.ports.getItemByPortEid(ports.outputPortB) !== EMPTY) {
            count += 1;
        }
    }
    return count;
}

test("a splitter round-robins a single input stream across both outputs", async () => {
    const engine = await makeGameEngine();
    const ports = placeSplitter(engine);
    placeBelt(engine, 5, 4, Direction.UP);
    placeBelt(engine, 6, 4, Direction.UP);

    let toA = 0;
    let toB = 0;
    for (let i = 0; i < 24; i += 1) {
        engine.ports.setItem(ports.inputPortA, RED);
        engine.ports.setItem(ports.outputPortA, EMPTY);
        engine.ports.setItem(ports.outputPortB, EMPTY);
        engine.tick();
        if (engine.ports.getItemByPortEid(ports.outputPortA) === RED) {
            toA += 1;
        }
        if (engine.ports.getItemByPortEid(ports.outputPortB) === RED) {
            toB += 1;
        }
    }

    assert.ok(toA > 0, "some items exit outputPortA");
    assert.ok(toB > 0, "some items exit outputPortB");
    assert.ok(Math.abs(toA - toB) <= 1, `balanced within one (outputPortA=${toA}, outputPortB=${toB})`);
});

test("a splitter routes nothing to an output with no consumer", async () => {
    const engine = await makeGameEngine();
    const ports = placeSplitter(engine);
    placeBelt(engine, 5, 4, Direction.UP);

    assert.equal(countItemsOnOutputB(engine, ports, 24), 0);
});

test("a splitter routes to an output once a consumer is placed on it", async () => {
    const engine = await makeGameEngine();
    const ports = placeSplitter(engine);
    placeBelt(engine, 5, 4, Direction.UP);
    placeBelt(engine, 6, 4, Direction.UP);

    assert.ok(countItemsOnOutputB(engine, ports, 24) > 0);
});

test("a splitter stops routing to an output once its consumer is deleted", async () => {
    const engine = await makeGameEngine();
    const ports = placeSplitter(engine);
    placeBelt(engine, 5, 4, Direction.UP);
    placeBelt(engine, 6, 4, Direction.UP);
    countItemsOnOutputB(engine, ports, 24);
    const objects = engine.placed.objects;
    engine.applyMessage(new DeleteObjectMessage(objects.store.objectRef[objects.getRowByEid(objects.eids[objects.count - 1])]));
    engine.ports.setItem(ports.outputPortB, EMPTY);

    assert.equal(countItemsOnOutputB(engine, ports, 24), 0);
});
