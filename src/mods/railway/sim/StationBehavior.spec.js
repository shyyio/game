import {test} from "node:test";
import assert from "node:assert/strict";
import {CreateObjectMessage, DeleteObjectMessage, Direction, EMPTY, chunkKeyAt, rotate} from "@spup/sdk";
import {
    ITEM_TYPE_RAIL_CARGO, claimStationSite, makeRailwayGame, getSiteByStationEid, getStationSiteOrNull, placeStation, placeStationByTrack,
    placeStationOnClaims, configureSlot, getSlotPorts,
} from "@/test/railwayFixture.js";
import {getOpenSidingTiles, getSiteTiles, getStationSiteByTrackOrNull} from "@/test/stationSiteSearch.js";
import {StationSite, getStationSidingOrNull} from "../common/stationSite.js";
import {SLOT_MODE_BUY, SLOT_MODE_NONE, SLOT_MODE_SELL, STATION_PLACEMENT_LIMIT, TRAIN_CAPACITY} from "../common/constants.js";
import {StationSnapshotRequestMessage} from "../common/messages.js";
import {StationSnapshotEvent} from "../common/events.js";

/**
 * @param {Game} game
 * @returns {number} the type id of a plain one-tile object
 */
function getRoadTypeId(game) {
    return game.simEngine.modRegistry.getObjectTypeByName("Road").objectTypeId;
}

test("a station can stand beside a track, turned to it", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const site = getStationSiteOrNull(game, rails, 0, session.playerRef);
    const stationEid = placeStation(game, session, site);
    assert.equal(game.simEngine.Position.direction[stationEid], site.direction);
});

test("a station turned across its track is refused", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const site = getStationSiteOrNull(game, rails, 0, session.playerRef);
    claimStationSite(game, session, site);
    const turned = new StationSite(site.tileX, site.tileY, Direction.rotate(site.direction, 1));
    assert.equal(placeStationOnClaims(game, session, turned), null);
});

test("a station whose siding would cross a chunk border is refused, though the player holds both chunks", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const first = getStationSiteOrNull(game, rails, 0, session.playerRef);
    const along = rotate({x: 1, y: 0}, first.direction);
    let site = first;
    let siding = getStationSidingOrNull(rails, site);
    while (siding.tiles.every(tile => chunkKeyAt(tile.x, tile.y) === chunkKeyAt(site.tileX, site.tileY))) {
        site = new StationSite(site.tileX + along.x, site.tileY + along.y, site.direction);
        siding = getStationSidingOrNull(rails, site);
    }
    assert.equal(placeStation(game, session, site), null);
    assert.notEqual(placeStation(game, session, first), null);
});

test("nothing can be built on a station's siding until the station is gone", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    const [tile] = getOpenSidingTiles(rails, getSiteByStationEid(game, stationEid));
    const placeRoad = () => game.dispatchMessage(new CreateObjectMessage(getRoadTypeId(game), tile.x, tile.y, Direction.UP), session);
    placeRoad();
    assert.equal(game.simEngine.placed.getEidsByTypeId(getRoadTypeId(game)).length, 0);
    game.dispatchMessage(new DeleteObjectMessage(game.simEngine.placed.getObjectRefByEid(stationEid)), session);
    placeRoad();
    assert.equal(game.simEngine.placed.getEidsByTypeId(getRoadTypeId(game)).length, 1);
});

test("a station is refused where something stands in its siding's way", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const site = getStationSiteOrNull(game, rails, 0, session.playerRef);
    claimStationSite(game, session, site);
    const [tile] = getOpenSidingTiles(rails, site);
    game.dispatchMessage(new CreateObjectMessage(getRoadTypeId(game), tile.x, tile.y, Direction.UP), session);
    assert.equal(placeStationOnClaims(game, session, site), null);
});

test("a loaded station still keeps its siding clear", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const stationEid = placeStationByTrack(game, session, rails, 0);
    const [tile] = getOpenSidingTiles(rails, getSiteByStationEid(game, stationEid));
    game.loadSnapshot(structuredClone(game.serialize()));
    game.dispatchMessage(new CreateObjectMessage(getRoadTypeId(game), tile.x, tile.y, Direction.UP), session);
    assert.equal(game.simEngine.placed.getEidsByTypeId(getRoadTypeId(game)).length, 0);
});

/**
 * The sites for `count` stations by one track.
 * @param {RailNetworkIndex} rails
 * @param {number} count
 * @returns {StationSite[]}
 */
function getSitesByOneTrack(rails, count) {
    for (const track of rails.tracks) {
        const takenKeys = new Set();
        const sites = [];
        let site = getStationSiteByTrackOrNull(rails, track.trackId, () => true);
        while (site !== null && sites.length < count) {
            sites.push(site);
            for (const tile of getSiteTiles(rails, site)) {
                takenKeys.add(`${tile.x},${tile.y}`);
            }
            site = getStationSiteByTrackOrNull(rails, track.trackId, (tileX, tileY) => !takenKeys.has(`${tileX},${tileY}`));
        }
        if (sites.length === count) {
            return sites;
        }
    }
    throw new Error(`No track with ${count} sites`);
}

test("a player may place five stations and no more", async () => {
    const {game, session, rails} = await makeRailwayGame();
    const placedEids = getSitesByOneTrack(rails, STATION_PLACEMENT_LIMIT + 1)
        .map(site => placeStation(game, session, site))
        .filter(stationEid => stationEid !== null);
    assert.equal(placedEids.length, STATION_PLACEMENT_LIMIT);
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
