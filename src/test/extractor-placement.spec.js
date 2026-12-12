import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {CreateObjectMessage, DeleteObjectMessage} from "@/common/CoreMessages.js";
import {ObjectInsertEvent, ObjectFieldsEvent} from "@/common/ObjectEvents.js";
import {ExtractorType} from "@/mods/base-game/common/objectTypes.js";
import {WaterResourceType} from "@/mods/base-game/common/resourceTypes.js";
import {ITEM_TYPE_WATER} from "@/mods/base-game/common/constants.js";
import {makeGameEngine} from "@/test/ecsSim.js";
import {EventCollector} from "@/test/EventCollector.js";
import {addResourcePatchAt} from "@/test/resourcePatchFixture.js";

async function setup() {
    return makeGameEngine();
}

test("an extractor on a water patch produces the water item into its output port", async () => {
    const engine = await setup();
    const collector = new EventCollector(engine);
    addResourcePatchAt(engine, WaterResourceType, 5, 5);
    assert.equal(engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, 5, 5, Direction.UP)), true);
    assert.equal(engine.placed.getEidsByTypeId(ExtractorType.objectTypeId).length, 1, "extractor placed on the patch");

    // The product is fixed by the resource, so the spawn tick's field delta already carries it.
    engine.tick();
    const events = collector.drain();
    const insert = events.find(event => event instanceof ObjectInsertEvent && event.objectTypeId === ExtractorType.objectTypeId);
    assert.equal(insert.lastOutput, undefined, "the insert carries no output slot");
    const fields = events.find(event => event instanceof ObjectFieldsEvent && event.objectRef === insert.objectRef);
    assert.deepEqual(fields.values, [ITEM_TYPE_WATER, 0], "lastOutput seeded at placement, running");

    const outputPort = engine.ports.getPortEidAt(5, 4, Direction.UP);
    let produced = false;
    for (let i = 0; i < 8 && !produced; i += 1) {
        engine.tick();
        produced = engine.ports.getItemByPortEid(outputPort) === ITEM_TYPE_WATER;
    }
    assert.ok(produced, "the extractor produced a water item");
});

test("an extractor cannot be placed off every patch", async () => {
    const engine = await setup();
    engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, 10, 10, Direction.UP));
    assert.equal(engine.placed.getEidsByTypeId(ExtractorType.objectTypeId).length, 0, "no extractor placed without a resource");
});

test("a deleted extractor leaves its patch for the next one", async () => {
    const engine = await setup();
    const collector = new EventCollector(engine);
    addResourcePatchAt(engine, WaterResourceType, 5, 5);
    engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, 5, 5, Direction.UP));
    const extractorRef = collector.drain().find(event => event instanceof ObjectInsertEvent).objectRef;

    engine.applyMessage(new DeleteObjectMessage(extractorRef));
    engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, 5, 5, Direction.UP));

    assert.equal(engine.placed.getEidsByTypeId(ExtractorType.objectTypeId).length, 1);
});

test("an extractor's inspect shows no input item and its resource's product as the output", async () => {
    const engine = await setup();
    addResourcePatchAt(engine, WaterResourceType, 5, 5);
    engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, 5, 5, Direction.UP));
    const [eid] = engine.placed.getEidsByTypeId(ExtractorType.objectTypeId);

    const snapshot = ExtractorType.behavior.inspect(engine, eid, engine.placed.getObjectRefByEid(eid));

    assert.deepEqual(snapshot.inputMemory, [0]);
    assert.equal(snapshot.recipeOutput, ITEM_TYPE_WATER);
});
