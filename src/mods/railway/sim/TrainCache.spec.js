import {test} from "node:test";
import assert from "node:assert/strict";
import {DeleteObjectMessage, EMPTY} from "@spup/sdk";
import {
    BUYER_PLAYER_REF, ITEM_TYPE_RAIL_CARGO, SELLER_PLAYER_REF, configureSlot, feedSlot, getBalance, getSiteByStationEid, getSlotPorts,
    getTrackIdNear, makeRailwayGame, placeStationByTrack, runTicks, runTicksUntil,
} from "@/test/railwayFixture.js";
import {
    RAILWAY_STARTING_BALANCE, SLOT_MODE_BUY, SLOT_MODE_SELL, TRAIN_CAPACITY, TRAIN_SPEED_TILES, TRAIN_STATE_TO_HOME,
} from "../common/constants.js";
import {TrainMovedBatchEvent, TrainRouteSetEvent} from "../common/events.js";
import {getRailNetworkBySeed} from "../common/railNetwork.js";
import {SIDING_TILES} from "../common/railSiding.js";
import {getStationSidingOrNull} from "../common/stationSite.js";
import {TRAIN_TABLE} from "./TrainCache.js";
import {CapturingSession} from "@/test/CapturingSession.js";

const TRIP_AMOUNT = 5;
const SELLER_PRICE = 10;
const BUYER_PRICE = 12;
const MAX_TRIP_TICKS = 3000;
const SELLER_TRACK_DISTANCE = 300;
const LATE_PLAYER_REF = 3;
const TICKS_UNDER_WAY = 5;

/**
 * A buyer station by track 0 and a stocked seller station some way off, each with one slot set.
 * @returns {Promise<Object>}
 */
async function makeTrade(sellerPrice = SELLER_PRICE) {
    const {game, session, sellerSession, rails} = await makeRailwayGame();
    const sellerTrackId = getTrackIdNear(rails, 0, SELLER_TRACK_DISTANCE);
    const sellerEid = placeStationByTrack(game, sellerSession, rails, sellerTrackId);
    configureSlot(game, sellerSession, sellerEid, 0, SLOT_MODE_SELL, sellerPrice);
    feedSlot(game, sellerEid, 0, TRAIN_CAPACITY);
    const buyerEid = placeStationByTrack(game, session, rails, 0);
    return {game, session, sellerSession, rails, sellerEid, buyerEid, sellerTrackId};
}

function getOutputItem(game, stationEid, slotIndex) {
    return game.simEngine.ports.getItemByPortEid(getSlotPorts(game, stationEid, slotIndex).outputPort);
}

/**
 * @param {Game} game
 * @param {number} stationEid
 * @returns {Object} the station's train as saved
 */
function getTrainRow(game, stationEid) {
    const trainRef = game.simEngine.placed.getObjectRefByEid(stationEid);
    return game.serialize().tables.find(table => table.name === TRAIN_TABLE).rows.find(row => row.homeRef === trainRef);
}

/**
 * Sends the buyer's train out for slot 2 and runs it a few ticks along its way.
 * @returns {void}
 */
function sendTrainOut(game, session, buyerEid) {
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, TICKS_UNDER_WAY);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE - TRIP_AMOUNT * SELLER_PRICE);
}

test("a buy slot's train fetches a seller's stock and puts it out", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
});

test("the buyer pays the seller's price for each item fetched", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE - TRIP_AMOUNT * SELLER_PRICE);
    assert.equal(getBalance(game, SELLER_PLAYER_REF), RAILWAY_STARTING_BALANCE + TRIP_AMOUNT * SELLER_PRICE);
});

test("a seller asking more than the buyer's price is passed over", async () => {
    const {game, session, buyerEid} = await makeTrade(BUYER_PRICE + 1);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, MAX_TRIP_TICKS / 10);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE);
});

test("the cheapest seller in the buyer's price wins", async () => {
    const {game, session, sellerSession, rails, sellerTrackId, buyerEid} = await makeTrade();
    const cheapEid = placeStationByTrack(game, sellerSession, rails, sellerTrackId);
    configureSlot(game, sellerSession, cheapEid, 0, SLOT_MODE_SELL, SELLER_PRICE - 2);
    feedSlot(game, cheapEid, 0, TRAIN_CAPACITY);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE - TRIP_AMOUNT * (SELLER_PRICE - 2));
});

test("stock one train holds is never sold to another", async () => {
    const {game, session, rails, buyerEid} = await makeTrade();
    const secondBuyerEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRAIN_CAPACITY);
    configureSlot(game, session, secondBuyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRAIN_CAPACITY);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 2) !== EMPTY || getOutputItem(game, secondBuyerEid, 2) !== EMPTY, MAX_TRIP_TICKS);
    runTicks(game, MAX_TRIP_TICKS / 10);
    assert.equal(getBalance(game, SELLER_PLAYER_REF), RAILWAY_STARTING_BALANCE + TRAIN_CAPACITY * SELLER_PRICE);
});

test("deleting a station whose train is out refunds what it put up", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    game.dispatchMessage(new DeleteObjectMessage(game.simEngine.placed.getObjectRefByEid(buyerEid)), session);
    runTicks(game, 1);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE);
});

test("clearing a buy slot whose train is out refunds what it put up", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_SELL, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE);
});

test("a cancelled trade frees the seller's stock for the next buyer", async () => {
    const {game, session, rails, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRAIN_CAPACITY);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    game.dispatchMessage(new DeleteObjectMessage(game.simEngine.placed.getObjectRefByEid(buyerEid)), session);
    const secondBuyerEid = placeStationByTrack(game, session, rails, 0);
    configureSlot(game, session, secondBuyerEid, 1, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, secondBuyerEid, 1) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
});

test("a train out on a trip finishes it after a save and load", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    runTicks(game, 3);
    const buyerRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    const {game: restored} = await makeRailwayGame();
    restored.loadSnapshot(structuredClone(game.serialize()));
    const restoredBuyerEid = restored.simEngine.placed.getEidByObjectRefOrNull(buyerRef);
    runTicksUntil(restored, () => getOutputItem(restored, restoredBuyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
    assert.equal(getBalance(restored, SELLER_PLAYER_REF), RAILWAY_STARTING_BALANCE + TRIP_AMOUNT * SELLER_PRICE);
});

test("a moving train is saved exactly where it is", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    const late = new CapturingSession(LATE_PLAYER_REF);
    game.connect(late);
    const trainRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    const route = late.events.find(event => event instanceof TrainRouteSetEvent && event.trainRef === trainRef);
    const moved = late.events.find(event => event instanceof TrainMovedBatchEvent);
    const row = game.serialize().tables.find(table => table.name === TRAIN_TABLE).rows.find(each => each.homeRef === trainRef);
    assert.equal(row.trackId, route.trackIds[0]);
    const siding = getSiding(game, buyerEid);
    const extraTiles = siding.length - SIDING_TILES;
    const distance = route.fromDistance + moved.distances[moved.trainRefs.indexOf(trainRef)] - extraTiles;
    assert.equal(row.sidingStart, -1);
    assert.ok(Math.abs(row.trackDistance - distance) < 1e-6);
});

test("a session connecting while a train is out is told its route and where it is", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    const late = new CapturingSession(LATE_PLAYER_REF);
    game.connect(late);
    const trainRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    assert.ok(late.events.some(event => event instanceof TrainRouteSetEvent && event.trainRef === trainRef));
    assert.ok(late.events.some(event => event instanceof TrainMovedBatchEvent && event.trainRefs.includes(trainRef)));
});

test("a session may connect to a loaded world before its first tick", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getBalance(game, BUYER_PLAYER_REF) < RAILWAY_STARTING_BALANCE, MAX_TRIP_TICKS);
    const trainRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    const {game: restored} = await makeRailwayGame();
    restored.loadSnapshot(structuredClone(game.serialize()));
    const early = new CapturingSession(LATE_PLAYER_REF);
    restored.connect(early);
    runTicks(restored, 1);
    assert.ok(early.events.some(event => event instanceof TrainRouteSetEvent && event.trainRef === trainRef));
});

test("a buy slot with no seller holds up no other slot", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 1, SLOT_MODE_BUY, SELLER_PRICE - 1, TRIP_AMOUNT);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE - TRIP_AMOUNT * SELLER_PRICE);
});

test("clearing a buy slot turns its train home at once", async () => {
    const {game, session, buyerEid} = await makeTrade();
    sendTrainOut(game, session, buyerEid);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_SELL, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    assert.equal(getTrainRow(game, buyerEid).state, TRAIN_STATE_TO_HOME);
});

test("deleting the only seller turns the train home at once", async () => {
    const {game, session, sellerSession, buyerEid, sellerEid} = await makeTrade();
    sendTrainOut(game, session, buyerEid);
    game.dispatchMessage(new DeleteObjectMessage(game.simEngine.placed.getObjectRefByEid(sellerEid)), sellerSession);
    runTicks(game, 1);
    assert.equal(getTrainRow(game, buyerEid).state, TRAIN_STATE_TO_HOME);
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE);
});

test("a seller changing its slot sends the train on to the next seller", async () => {
    const {game, session, sellerSession, rails, sellerTrackId, buyerEid, sellerEid} = await makeTrade();
    const dearEid = placeStationByTrack(game, sellerSession, rails, sellerTrackId);
    configureSlot(game, sellerSession, dearEid, 0, SLOT_MODE_SELL, BUYER_PRICE);
    feedSlot(game, dearEid, 0, TRAIN_CAPACITY);
    sendTrainOut(game, session, buyerEid);
    configureSlot(game, sellerSession, sellerEid, 0, SLOT_MODE_BUY, 1);
    runTicks(game, 1);
    assert.equal(getTrainRow(game, buyerEid).sellerRef, game.simEngine.placed.getObjectRefByEid(dearEid));
    assert.equal(getBalance(game, BUYER_PLAYER_REF), RAILWAY_STARTING_BALANCE - TRIP_AMOUNT * BUYER_PRICE);
});

test("a train turned home runs on from where it was", async () => {
    const {game, session, buyerEid} = await makeTrade();
    sendTrainOut(game, session, buyerEid);
    const trainRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    const getLastDistance = () => {
        const moved = session.events.findLast(event => event instanceof TrainMovedBatchEvent && event.trainRefs.includes(trainRef));
        return moved.distances[moved.trainRefs.indexOf(trainRef)];
    };
    const distance = getLastDistance();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_SELL, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    assert.ok(getLastDistance() >= distance && getLastDistance() <= distance + TRAIN_SPEED_TILES);
});

test("a train turned home parks there and serves its next slot", async () => {
    const {game, session, buyerEid} = await makeTrade();
    sendTrainOut(game, session, buyerEid);
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_SELL, BUYER_PRICE, TRIP_AMOUNT);
    configureSlot(game, session, buyerEid, 1, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 1) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
});

/**
 * @param {Game} game
 * @param {number} stationEid
 * @returns {RailSidingEntry}
 */
function getSiding(game, stationEid) {
    return getStationSidingOrNull(getRailNetworkBySeed(game.seed), getSiteByStationEid(game, stationEid));
}

test("a train's trip turns into its seller's siding and ends in its own", async () => {
    const {game, session, buyerEid, sellerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicksUntil(game, () => getOutputItem(game, buyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
    const routes = session.events.filter(event => event instanceof TrainRouteSetEvent);
    assert.equal(routes[0].sidingStarts.at(-1), getSiding(game, sellerEid).start);
    assert.equal(routes.at(-1).sidingStarts.at(-1), getSiding(game, buyerEid).start);
});

test("a train setting out starts from inside its station", async () => {
    const {game, session, buyerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    const route = session.events.find(event => event instanceof TrainRouteSetEvent);
    const moved = session.events.find(event => event instanceof TrainMovedBatchEvent);
    assert.ok(Math.abs(route.fromDistance + moved.distances[0] - getSiding(game, buyerEid).stopDistance) < 1e-6);
});

test("a train saved inside a siding goes on from there", async () => {
    const {game, session, buyerEid, sellerEid} = await makeTrade();
    configureSlot(game, session, buyerEid, 2, SLOT_MODE_BUY, BUYER_PRICE, TRIP_AMOUNT);
    runTicks(game, 1);
    runTicksUntil(game, () => getTrainRow(game, buyerEid).state === TRAIN_STATE_TO_HOME, MAX_TRIP_TICKS);
    const sellerSiding = getSiding(game, sellerEid);
    const row = getTrainRow(game, buyerEid);
    assert.equal(row.sidingStart, sellerSiding.start);
    const buyerRef = game.simEngine.placed.getObjectRefByEid(buyerEid);
    const {game: restored} = await makeRailwayGame();
    restored.loadSnapshot(structuredClone(game.serialize()));
    const watcher = new CapturingSession(LATE_PLAYER_REF);
    restored.connect(watcher);
    runTicks(restored, 1);
    assert.equal(watcher.events.find(event => event instanceof TrainRouteSetEvent).sidingStarts[0], sellerSiding.start);
    const restoredBuyerEid = restored.simEngine.placed.getEidByObjectRefOrNull(buyerRef);
    runTicksUntil(restored, () => getOutputItem(restored, restoredBuyerEid, 2) === ITEM_TYPE_RAIL_CARGO, MAX_TRIP_TICKS);
});
