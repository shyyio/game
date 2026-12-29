import {test} from "node:test";
import assert from "node:assert/strict";
import {EMPTY, chunkKeyAt} from "@spup/sdk";
import {
    ITEM_TYPE_RAIL_CARGO, makeRailwayGame, getStationSiteOrNull, placeStation, placeStationByTrack, configureSlot, getSlotPorts,
} from "@/test/railwayFixture.js";
import {SLOT_MODE_BUY, SLOT_MODE_NONE, SLOT_MODE_SELL, STATION_PLACEMENT_LIMIT, TRAIN_CAPACITY} from "../common/constants.js";
import {StationSnapshotRequestMessage} from "../common/messages.js";
import {StationSnapshotEvent} from "../common/events.js";


test("a station can stand beside a track", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const site = getStationSiteOrNull(game, rails, 0);
    assert.notEqual(placeStation(game, session, site.tileX, site.tileY), null);
});

test("a station touching no track is refused", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const junction = rails.junctions[rails.tracks[0].toJunctionId];
    assert.equal(placeStation(game, session, Math.floor(junction.x) + 40, Math.floor(junction.y) + 40), null);
});

test("a player may place five stations and no more", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const first = getStationSiteOrNull(game, rails, 0);
    const chunkKey = chunkKeyAt(first.tileX, first.tileY);
    let placed = 0;
    let attempts = 0;
    while (attempts < STATION_PLACEMENT_LIMIT + 1) {
        const site = getStationSiteOrNull(game, rails, 0);
        assert.equal(chunkKeyAt(site.tileX, site.tileY), chunkKey, "every site shares the first one's chunk");
        if (placeStation(game, session, site.tileX, site.tileY) !== null) {
            placed += 1;
        }
        attempts += 1;
    }
    assert.equal(placed, STATION_PLACEMENT_LIMIT);
});

test("a sell slot buffers the items its input port receives, up to a train load", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, stationEid, 1, SLOT_MODE_SELL);
    const {inputPort} = getSlotPorts(game, stationEid, 1);
    for (let tick = 0; tick < TRAIN_CAPACITY; tick++) {
        game.simEngine.ports.setItem(inputPort, ITEM_TYPE_RAIL_CARGO);
        game.runTick();
        assert.equal(game.simEngine.ports.getItemByPortEid(inputPort), EMPTY);
    }
    game.simEngine.ports.setItem(inputPort, ITEM_TYPE_RAIL_CARGO);
    game.runTick();
    assert.equal(game.simEngine.ports.getItemByPortEid(inputPort), ITEM_TYPE_RAIL_CARGO, "a full buffer takes no more");
});

test("a sell slot leaves an item it does not sell on its input port", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, stationEid, 0, SLOT_MODE_SELL);
    const {inputPort} = getSlotPorts(game, stationEid, 0);
    game.simEngine.ports.setItem(inputPort, ITEM_TYPE_RAIL_CARGO + 1);
    game.runTick();
    assert.equal(game.simEngine.ports.getItemByPortEid(inputPort), ITEM_TYPE_RAIL_CARGO + 1);
});

test("a buy slot with nothing buffered puts nothing out", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, stationEid, 2, SLOT_MODE_BUY);
    game.runTick();
    assert.equal(game.simEngine.ports.getItemByPortEid(getSlotPorts(game, stationEid, 2).outputPort), EMPTY);
});

test("a player who may not build in a station's chunk cannot set its slots", async () => {
    const {game, session, sellerSession, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, sellerSession, stationEid, 0, SLOT_MODE_SELL);
    const {inputPort} = getSlotPorts(game, stationEid, 0);
    game.simEngine.ports.setItem(inputPort, ITEM_TYPE_RAIL_CARGO);
    game.runTick();
    assert.equal(game.simEngine.ports.getItemByPortEid(inputPort), ITEM_TYPE_RAIL_CARGO);
});

test("a snapshot request answers with each slot's setting and stock", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, stationEid, 1, SLOT_MODE_SELL, 7, 3);
    session.events.length = 0;
    const objectRef = game.simEngine.placed.getObjectRefByEid(stationEid);
    game.dispatchMessage(new StationSnapshotRequestMessage(objectRef), session);
    const snapshot = session.events.find(event => event instanceof StationSnapshotEvent);
    assert.equal(snapshot.objectRef, objectRef);
    assert.deepEqual(snapshot.modes, [SLOT_MODE_NONE, SLOT_MODE_SELL, SLOT_MODE_NONE, SLOT_MODE_NONE]);
    assert.equal(snapshot.itemTypeIds[1], ITEM_TYPE_RAIL_CARGO);
    assert.equal(snapshot.prices[1], 7);
    assert.equal(snapshot.tripAmounts[1], 3);
    assert.deepEqual(snapshot.stocks, [0, 0, 0, 0]);
    assert.deepEqual(snapshot.guideItemTypeIds, []);
});

test("a sell slot whose item the loadout dropped takes in nothing", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, stationEid, 0, SLOT_MODE_SELL);
    const objectRef = game.simEngine.placed.getObjectRefByEid(stationEid);
    const snapshot = structuredClone(game.serialize());
    for (const row of snapshot.components.find(component => component.name === "StationSlot").rows) {
        row.itemTypeId = EMPTY;
    }
    game.loadSnapshot(snapshot);
    game.runTick();
    session.events.length = 0;
    game.dispatchMessage(new StationSnapshotRequestMessage(objectRef), session);
    const event = session.events.find(each => each instanceof StationSnapshotEvent);
    assert.equal(event.stocks[0], 0);
    assert.equal(event.modes[0], SLOT_MODE_NONE);
});
