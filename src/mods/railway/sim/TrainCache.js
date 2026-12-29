import {NO_EID, PLAYER_REF_NONE, PlayerSettingsUpdateEvent} from "@spup/sdk";
import {getRailNetworkBySeed} from "../common/railNetwork.js";
import {buildSidingOrNull} from "../common/railSiding.js";
import {StationSidingCache} from "../common/StationSidingCache.js";
import {getTrainRouteOrNull, getDistancesFrom, isStopAhead, joinTrainRoutes} from "../common/trainRoute.js";
import {TradeSettledEvent, TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "../common/events.js";
import {
    METRICS_ENTRY_TYPE_TRADE_EXECUTED, METRICS_TRADE_SIDE_BUY, METRICS_TRADE_SIDE_SELL, RAILWAY_SETTING_BALANCE, SLOT_MODE_BUY, SLOT_MODE_SELL, STATION_SLOT_COUNT, TRAIN_SPEED_TILES,
    TRAIN_STATE_PARKED, TRAIN_STATE_TO_HOME, TRAIN_STATE_TO_SELLER,
} from "../common/constants.js";
import {NO_TRAIN_REF, TrackClaimCache, isInWaitCycle} from "./TrackClaimCache.js";

export const TRAIN_TABLE = "Train";

// Ticks a parked train waits before it looks for a seller again.
const SELLER_RETRY_TICKS = 10;

// Ticks a train in a wait cycle waits before it runs through the trains it waits on.
const TRAIN_STUCK_TICKS = 30;

// The siding start saved for a front in no siding.
const NO_SIDING_START = -1;

/**
 * Where a moving train's front is saved.
 */
class SavedFrontEntry {

    /**
     * @param {number} trackId
     * @param {number} distance
     * @param {number} sidingStart NO_SIDING_START off a siding
     */
    constructor(trackId, distance, sidingStart) {
        this.trackId = trackId;
        this.distance = distance;
        this.sidingStart = sidingStart;
    }
}

// The front a parked train is saved with; it stands on no track.
const PARKED_FRONT = new SavedFrontEntry(-1, 0, NO_SIDING_START);

// The train fields saved under their own names.
const TRAIN_SAVED_FIELDS = [
    "homeRef", "state", "slotIndex", "slotVersion", "cargoCount", "buyerRef", "sellerRef", "sellerSlotIndex",
    "sellerVersion", "lockedCount", "price",
];
const TRAIN_TABLE_FIELDS = [
    ...TRAIN_SAVED_FIELDS.map(name => ({name, kind: "integer"})),
    {name: "trackId", kind: "integer"},
    {name: "trackDistance", kind: "real"},
    {name: "sidingStart", kind: "real"},
];

/**
 * One station's train: where it is, what it carries, and the trade it is out on.
 */
class TrainEntry {

    /**
     * @param {number} homeRef its station's objectRef, and the train's ref
     */
    constructor(homeRef) {
        this.homeRef = homeRef;
        /** @type {TrainState} */
        this.state = TRAIN_STATE_PARKED;
        /** @type {TrainRouteEntry|null} */
        this.route = null;
        this.distance = 0;
        this.waitTicks = 0;
        this.retryTicks = 0;
        // The buy slot being served, and its version when the train set out for it.
        this.slotIndex = 0;
        this.slotVersion = 0;
        this.cargoCount = 0;
        // The player whose credits the trade holds.
        this.buyerRef = PLAYER_REF_NONE;
        // The sell slot the train is on its way to, NO_EID when none.
        this.sellerRef = NO_EID;
        this.sellerSlotIndex = 0;
        this.sellerVersion = 0;
        this.lockedCount = 0;
        this.price = 0;
        // Where a loaded train's front stood when saved, until it is routed on from there.
        /** @type {SavedFrontEntry|null} */
        this.savedFront = null;
    }

    /**
     * @returns {boolean}
     */
    get isMoving() {
        return this.state !== TRAIN_STATE_PARKED;
    }

    /**
     * @returns {boolean}
     */
    get hasContract() {
        return this.sellerRef !== NO_EID;
    }
}

/**
 * A sell slot a buyer's train can trade with.
 */
class SellerOfferEntry {

    /**
     * @param {number} stationEid
     * @param {number} slotRow
     * @param {number} price
     */
    constructor(stationEid, slotRow, price) {
        this.stationEid = stationEid;
        this.slotRow = slotRow;
        this.price = price;
        // Where the train stops for it, set once the offer is among the cheapest.
        /** @type {RailStop|null} */
        this.stop = null;
    }
}

/**
 * Every station's train: the buying loop, the trades, and the moves along the rails.
 */
export class TrainCache {

    /**
     * @param {GuidePriceCache} guidePrices
     */
    constructor(guidePrices) {
        this._guidePrices = guidePrices;
        /** @type {Map<number, TrainEntry>} */
        this._trains = new Map();
        this._claims = null;
        this._seed = null;
        /**
         * The train each moving train last waited on, NO_TRAIN_REF when none.
         * @type {Map<number, number>}
         */
        this._blockerRefByTrainRef = new Map();
    }

    /**
     * @param {Game} game
     * @returns {void}
     */
    tick(game) {
        const rails = this._getRails(game);
        this._addAndRemoveTrains(game);
        for (const train of this._trains.values()) {
            if (train.savedFront !== null) {
                this._routeFromSavedFront(game, rails, train);
            }
        }
        for (const train of this._trains.values()) {
            this._cancelVoidedTrades(game, rails, train);
        }
        for (const train of this._trains.values()) {
            if (!train.isMoving) {
                this._planTrip(game, rails, train);
            }
        }
        this._moveTrains(game);
    }

    /**
     * The events that put every routed train where it is, for a session that just connected.
     * @returns {AbstractEvent[]}
     */
    collectSyncEvents() {
        const events = [];
        const trainRefs = [];
        const distances = [];
        for (const train of this._trains.values()) {
            if (train.route === null) {
                continue;
            }
            events.push(this._buildRouteSetEvent(train));
            trainRefs.push(train.homeRef);
            distances.push(train.distance);
        }
        if (trainRefs.length > 0) {
            events.push(new TrainMovedBatchEvent(trainRefs, distances));
        }
        return events;
    }

    /**
     * @returns {object[]}
     */
    serializeTables() {
        const rows = [];
        for (const train of this._trains.values()) {
            let front = PARKED_FRONT;
            if (train.savedFront !== null) {
                front = train.savedFront;
            } else if (train.isMoving) {
                front = buildSavedFront(train.route.getStopAt(train.distance));
            }
            const row = {};
            for (const name of TRAIN_SAVED_FIELDS) {
                row[name] = train[name];
            }
            row.trackId = front.trackId;
            row.trackDistance = front.distance;
            row.sidingStart = front.sidingStart;
            rows.push(row);
        }
        return [{name: TRAIN_TABLE, fields: TRAIN_TABLE_FIELDS, rows}];
    }

    /**
     * Restores the trains; a moving one is routed on from its saved front on the next tick.
     * @param {object|undefined} table
     * @returns {void}
     */
    deserializeTables(table) {
        this._trains.clear();
        this._seed = null;
        if (table === undefined) {
            return;
        }
        for (const row of table.rows) {
            const train = new TrainEntry(row.homeRef);
            for (const name of TRAIN_SAVED_FIELDS) {
                train[name] = row[name];
            }
            if (train.isMoving) {
                train.savedFront = new SavedFrontEntry(row.trackId, row.trackDistance, row.sidingStart);
            }
            this._trains.set(train.homeRef, train);
        }
    }

    /**
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @returns {void}
     */
    _routeFromSavedFront(game, rails, train) {
        const front = getStopBySavedFront(rails, train.savedFront);
        train.savedFront = null;
        let destinationRef = train.homeRef;
        if (train.state === TRAIN_STATE_TO_SELLER) {
            destinationRef = train.sellerRef;
        }
        if (game.simEngine.placed.getEidByObjectRefOrNull(destinationRef) === null) {
            this._sendHome(game, rails, train, front);
            return;
        }
        this._setRoute(game, train, getTrainRouteOrNull(rails, front, this._getStopByObjectRef(game, destinationRef)), front);
    }

    /**
     * @private
     * @param {Game} game
     * @returns {RailNetworkIndex}
     */
    _getRails(game) {
        const rails = getRailNetworkBySeed(game.simEngine.seed);
        if (this._seed !== game.simEngine.seed) {
            this._seed = game.simEngine.seed;
            this._claims = new TrackClaimCache(rails);
            this._blockerRefByTrainRef.clear();
        }
        return rails;
    }

    /**
     * Gives every new station a parked train and drops the trains of deleted ones, voiding their trades.
     * @private
     * @param {Game} game
     * @returns {void}
     */
    _addAndRemoveTrains(game) {
        const placed = game.simEngine.placed;
        const stations = this._getStations(game);
        for (let row = 0; row < stations.count; row++) {
            const objectRef = placed.getObjectRefByEid(stations.eids[row]);
            if (!this._trains.has(objectRef)) {
                this._trains.set(objectRef, new TrainEntry(objectRef));
            }
        }
        for (const train of Array.from(this._trains.values())) {
            if (placed.getEidByObjectRefOrNull(train.homeRef) !== null) {
                continue;
            }
            this._cancelTrade(game, train);
            this._claims.remove(train.homeRef);
            this._blockerRefByTrainRef.delete(train.homeRef);
            this._trains.delete(train.homeRef);
            if (train.isMoving) {
                game.bus.publishToAll(new TrainParkedEvent(train.homeRef));
            }
        }
    }

    /**
     * Voids the trade of a train whose buy slot or seller changed, refunding it: an emptied buy slot
     * drops the cargo and calls the train home, a lost seller sends it on to the next.
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @returns {void}
     */
    _cancelVoidedTrades(game, rails, train) {
        if (!train.isMoving) {
            return;
        }
        if (!this._isBuySlotCurrent(game, train)) {
            this._cancelTrade(game, train);
            train.cargoCount = 0;
            if (train.state === TRAIN_STATE_TO_SELLER) {
                this._sendHome(game, rails, train, train.route.getStopAt(train.distance));
            }
            return;
        }
        if (train.hasContract && !this._isSellerCurrent(game, train)) {
            this._cancelTrade(game, train);
            this._continueTrip(game, rails, train);
        }
    }

    /**
     * @private
     * @returns {boolean} whether the slot the train buys for still trades what it did when it set out
     */
    _isBuySlotCurrent(game, train) {
        return this._getSlots(game).store.version[this._getBuySlotRow(game, train)] === train.slotVersion;
    }

    /**
     * @private
     * @returns {boolean} whether the train's seller still stands and sells what it did at the trade
     */
    _isSellerCurrent(game, train) {
        const sellerEid = game.simEngine.placed.getEidByObjectRefOrNull(train.sellerRef);
        if (sellerEid === null) {
            return false;
        }
        const row = this._getSlotRow(game, sellerEid, train.sellerSlotIndex);
        return this._getSlots(game).store.version[row] === train.sellerVersion;
    }

    /**
     * Gives back the buyer's escrow and the seller's locked stock, if the seller still stands.
     * @private
     * @param {Game} game
     * @param {TrainEntry} train
     * @returns {void}
     */
    _cancelTrade(game, train) {
        if (!train.hasContract) {
            return;
        }
        this._addCredits(game, train.buyerRef, train.homeRef, train.lockedCount * train.price);
        if (this._isSellerCurrent(game, train)) {
            this._getSlots(game).store.lockedCount[this._getSellSlotRow(game, train)] -= train.lockedCount;
        }
        train.sellerRef = NO_EID;
        train.lockedCount = 0;
    }

    /**
     * A parked train: unloads what it brought, then sets out for the next empty buy slot's seller.
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @returns {void}
     */
    _planTrip(game, rails, train) {
        if (train.retryTicks > 0) {
            train.retryTicks -= 1;
            return;
        }
        const homeEid = this._getStationEid(game, train.homeRef);
        const homeStop = this._getStopByObjectRef(game, train.homeRef);
        const slots = this._getSlots(game).store;
        const firstSlotIndex = train.slotIndex;
        for (let step = 0; step < STATION_SLOT_COUNT; step++) {
            const slotIndex = (firstSlotIndex + step) % STATION_SLOT_COUNT;
            const row = this._getSlotRow(game, homeEid, slotIndex);
            if (slots.mode[row] !== SLOT_MODE_BUY || slots.stock[row] > 0) {
                continue;
            }
            train.slotIndex = slotIndex;
            train.slotVersion = slots.version[row];
            if (this._sendToSeller(game, rails, train, homeStop)) {
                return;
            }
        }
        train.slotIndex = (firstSlotIndex + 1) % STATION_SLOT_COUNT;
        train.retryTicks = SELLER_RETRY_TICKS;
    }

    /**
     * Takes the cheapest offer the train's buy slot accepts, locking its stock and the buyer's
     * credits, and routes the train there.
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @param {RailStop} fromStop
     * @returns {boolean} whether the train set out
     */
    _sendToSeller(game, rails, train, fromStop) {
        const engine = game.simEngine;
        const homeEid = this._getStationEid(game, train.homeRef);
        const slotComponent = this._getSlots(game);
        const slots = slotComponent.store;
        const buyRow = this._getBuySlotRow(game, train);
        const need = slots.tripAmount[buyRow] - train.cargoCount;
        const balance = this._getBalanceByStationEid(game, homeEid);
        const offer = this._getBestOfferOrNull({
            game,
            rails,
            homeEid,
            itemTypeId: slots.itemTypeId[buyRow],
            maxPrice: Math.min(slots.price[buyRow], balance),
            fromStop,
        });
        if (offer === null) {
            return false;
        }
        const sellRow = offer.slotRow;
        const count = Math.min(need, slotComponent.getUnlockedCountByRow(sellRow), Math.floor(balance / offer.price));
        const route = getTrainRouteOrNull(rails, fromStop, offer.stop);
        if (route === null) {
            return false;
        }
        slots.lockedCount[sellRow] += count;
        train.sellerRef = engine.placed.getObjectRefByEid(offer.stationEid);
        train.sellerSlotIndex = this._getStations(game).getSlotEidsByStationEid(offer.stationEid).indexOf(slotComponent.eids[sellRow]);
        train.sellerVersion = slots.version[sellRow];
        train.lockedCount = count;
        train.price = offer.price;
        train.buyerRef = engine.placed.getClaimOwnerByEid(homeEid);
        this._addCredits(game, train.buyerRef, train.homeRef, -count * offer.price);
        train.state = TRAIN_STATE_TO_SELLER;
        this._setRoute(game, train, route, fromStop);
        return true;
    }

    /**
     * The cheapest sell slot with unlocked stock of the item within the price, the nearest on a tie.
     * @private
     * @param {Object} query
     * @param {Game} query.game
     * @param {RailNetworkIndex} query.rails
     * @param {number} query.homeEid the buying station, which never sells to itself
     * @param {number} query.itemTypeId
     * @param {number} query.maxPrice
     * @param {RailStop} query.fromStop
     * @returns {SellerOfferEntry|null}
     */
    _getBestOfferOrNull({
        game,
        rails,
        homeEid,
        itemTypeId,
        maxPrice,
        fromStop,
    }) {
        const slotComponent = this._getSlots(game);
        const slots = slotComponent.store;
        const offers = [];
        for (let row = 0; row < slotComponent.count; row++) {
            const isOffered = slots.mode[row] === SLOT_MODE_SELL && slots.itemTypeId[row] === itemTypeId
                && slots.price[row] <= maxPrice && slotComponent.getUnlockedCountByRow(row) > 0;
            if (isOffered && slots.station[row] !== homeEid) {
                offers.push(new SellerOfferEntry(slots.station[row], row, slots.price[row]));
            }
        }
        if (offers.length === 0) {
            return null;
        }
        let lowestPrice = Infinity;
        for (const offer of offers) {
            lowestPrice = Math.min(lowestPrice, offer.price);
        }
        const cheapest = offers.filter(offer => offer.price === lowestPrice);
        for (const offer of cheapest) {
            offer.stop = this._getStopByObjectRef(game, game.simEngine.placed.getObjectRefByEid(offer.stationEid));
        }
        if (cheapest.length === 1) {
            return cheapest[0];
        }
        const distances = getDistancesFrom(rails, fromStop);
        const getDistance = stop => {
            if (isStopAhead(fromStop, stop)) {
                return stop.distance - fromStop.distance;
            }
            return distances[stop.trackId] + stop.distance;
        };
        return cheapest.sort((a, b) => getDistance(a.stop) - getDistance(b.stop))[0];
    }

    /**
     * Runs every moving train along its route as far as its reservation lets it, then settles the arrivals.
     * @private
     * @param {Game} game
     * @returns {void}
     */
    _moveTrains(game) {
        const claims = this._claims;
        const moving = Array.from(this._trains.values()).filter(train => train.isMoving);
        moving.sort((a, b) => b.waitTicks - a.waitTicks || a.homeRef - b.homeRef);
        const trainRefs = [];
        const distances = [];
        const arrived = [];
        for (const train of moving) {
            claims.remove(train.homeRef);
            const reservation = claims.getReservation(train.route, train.distance, TRAIN_SPEED_TILES);
            let limit = reservation.limit;
            this._blockerRefByTrainRef.set(train.homeRef, reservation.blockerRef);
            if (this._isDeadlocked(train)) {
                limit = train.route.length;
                this._blockerRefByTrainRef.set(train.homeRef, NO_TRAIN_REF);
            }
            const reservedTo = Math.max(train.distance, limit);
            const travel = Math.min(TRAIN_SPEED_TILES, reservedTo - train.distance);
            train.distance += travel;
            if (travel < TRAIN_SPEED_TILES / 2 && train.distance < train.route.length) {
                train.waitTicks += 1;
            } else {
                train.waitTicks = 0;
            }
            trainRefs.push(train.homeRef);
            distances.push(train.distance);
            if (train.distance >= train.route.length) {
                arrived.push(train);
                continue;
            }
            claims.add(train.homeRef, train.route, train.distance, reservedTo);
        }
        if (trainRefs.length > 0) {
            game.bus.publishToAll(new TrainMovedBatchEvent(trainRefs, distances));
        }
        const rails = this._getRails(game);
        for (const train of arrived) {
            this._onArrive(game, rails, train);
        }
    }

    /**
     * @private
     * @param {TrainEntry} train
     * @returns {boolean} whether the train has long waited on trains that wait, in turn, on it
     */
    _isDeadlocked(train) {
        return train.waitTicks > TRAIN_STUCK_TICKS && isInWaitCycle(this._blockerRefByTrainRef, train.homeRef);
    }

    /**
     * At a seller: loads the locked stock and pays for it, then goes on to the next seller or home.
     * At home: unloads into the buy slot and parks.
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @returns {void}
     */
    _onArrive(game, rails, train) {
        if (train.state === TRAIN_STATE_TO_HOME) {
            this._unload(game, train);
            this._park(game, train);
            return;
        }
        this._load(game, train);
        this._continueTrip(game, rails, train);
    }

    /**
     * Sends a train out on a trip on to the next seller, or home when it is full or none sells.
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @returns {void}
     */
    _continueTrip(game, rails, train) {
        const stop = train.route.getStopAt(train.distance);
        if (!this._isTripFull(game, train) && this._sendToSeller(game, rails, train, stop)) {
            return;
        }
        this._sendHome(game, rails, train, stop);
    }

    /**
     * @private
     * @returns {boolean} whether the train carries its buy slot's trip amount
     */
    _isTripFull(game, train) {
        return train.cargoCount >= this._getSlots(game).store.tripAmount[this._getBuySlotRow(game, train)];
    }

    /**
     * @private
     * @param {Game} game
     * @param {TrainEntry} train
     * @returns {void}
     */
    _load(game, train) {
        const sellerEid = this._getStationEid(game, train.sellerRef);
        const slots = this._getSlots(game).store;
        const row = this._getSellSlotRow(game, train);
        slots.stock[row] -= train.lockedCount;
        slots.lockedCount[row] -= train.lockedCount;
        train.cargoCount += train.lockedCount;
        const sellerOwnerRef = game.simEngine.placed.getClaimOwnerByEid(sellerEid);
        this._addCredits(game, sellerOwnerRef, train.sellerRef, train.lockedCount * train.price);
        const itemTypeId = slots.itemTypeId[row];
        for (let item = 0; item < train.lockedCount; item++) {
            this._guidePrices.addTrade(itemTypeId, train.price);
            game.simEngine.emitMetrics(METRICS_ENTRY_TYPE_TRADE_EXECUTED, sellerOwnerRef, itemTypeId, train.price, METRICS_TRADE_SIDE_SELL);
            game.simEngine.emitMetrics(METRICS_ENTRY_TYPE_TRADE_EXECUTED, train.buyerRef, itemTypeId, train.price, METRICS_TRADE_SIDE_BUY);
        }
        train.sellerRef = NO_EID;
        train.lockedCount = 0;
    }

    /**
     * @private
     * @param {Game} game
     * @param {TrainEntry} train
     * @returns {void}
     */
    _unload(game, train) {
        if (train.cargoCount > 0 && this._isBuySlotCurrent(game, train)) {
            this._getSlots(game).store.stock[this._getBuySlotRow(game, train)] += train.cargoCount;
        }
        train.cargoCount = 0;
        train.slotIndex = (train.slotIndex + 1) % STATION_SLOT_COUNT;
    }

    /**
     * @private
     * @param {Game} game
     * @param {RailNetworkIndex} rails
     * @param {TrainEntry} train
     * @param {RailStop} fromStop
     * @returns {void}
     */
    _sendHome(game, rails, train, fromStop) {
        const homeStop = this._getStopByObjectRef(game, train.homeRef);
        const route = getTrainRouteOrNull(rails, fromStop, homeStop);
        if (route === null) {
            this._unload(game, train);
            this._park(game, train);
            return;
        }
        train.state = TRAIN_STATE_TO_HOME;
        this._setRoute(game, train, route, fromStop);
    }

    /**
     * @private
     * @param {Game} game
     * @param {TrainEntry} train
     * @returns {void}
     */
    _park(game, train) {
        train.state = TRAIN_STATE_PARKED;
        train.route = null;
        train.waitTicks = 0;
        this._claims.remove(train.homeRef);
        this._blockerRefByTrainRef.delete(train.homeRef);
        game.bus.publishToAll(new TrainParkedEvent(train.homeRef));
    }

    /**
     * Puts the train on a route with its front at the stop it leaves from, carrying on the route it is
     * out on; without a route it parks.
     * @private
     * @param {Game} game
     * @param {TrainEntry} train
     * @param {TrainRouteEntry|null} route
     * @param {RailStop} fromStop
     * @returns {void}
     */
    _setRoute(game, train, route, fromStop) {
        if (route === null) {
            this._park(game, train);
            return;
        }
        train.waitTicks = 0;
        if (train.route === null) {
            train.route = route;
            train.distance = fromStop.distance - route.fromDistance;
            game.bus.publishToAll(this._buildRouteSetEvent(train));
            game.bus.publishToAll(new TrainMovedBatchEvent([train.homeRef], [train.distance]));
        } else {
            train.route = joinTrainRoutes(this._getRails(game), train.route, train.distance, route);
            game.bus.publishToAll(this._buildRouteSetEvent(train));
        }
    }

    /**
     * @private
     * @param {TrainEntry} train
     * @returns {TrainRouteSetEvent}
     */
    _buildRouteSetEvent(train) {
        const {trackIds, fromDistance, sidingSpans} = train.route;
        return new TrainRouteSetEvent({
            trainRef: train.homeRef,
            trackIds,
            fromDistance,
            sidingTrackIndexes: sidingSpans.map(span => span.trackIndex),
            sidingStarts: sidingSpans.map(span => span.siding.start),
        });
    }

    /**
     * @private
     * @returns {RailStop} where a train stops in the station, and sets out from
     */
    _getStopByObjectRef(game, objectRef) {
        const siding = game.simEngine.resolve(StationSidingCache).getSidingByObjectRef(objectRef);
        return {trackId: siding.trackId, distance: siding.stopDistance, siding};
    }

    /**
     * @private
     * @param {Game} game
     * @param {number} objectRef
     * @returns {number}
     */
    _getStationEid(game, objectRef) {
        const stationEid = game.simEngine.placed.getEidByObjectRefOrNull(objectRef);
        if (stationEid === null) {
            throw new Error(`No station ${objectRef}`);
        }
        return stationEid;
    }

    /**
     * @private
     * @param {Game} game
     * @returns {StationComponent}
     */
    _getStations(game) {
        return game.simEngine.components.getComponentByName("Station");
    }

    /**
     * @private
     * @param {Game} game
     * @returns {StationSlotComponent}
     */
    _getSlots(game) {
        return game.simEngine.components.getComponentByName("StationSlot");
    }

    /**
     * @private
     * @returns {number}
     */
    _getSlotRow(game, stationEid, slotIndex) {
        return this._getSlots(game).getRowByEid(this._getStations(game).getSlotEidByStationEid(stationEid, slotIndex));
    }

    /**
     * @private
     * @returns {number} the row of the slot the train buys for
     */
    _getBuySlotRow(game, train) {
        return this._getSlotRow(game, this._getStationEid(game, train.homeRef), train.slotIndex);
    }

    /**
     * @private
     * @returns {number} the row of the slot the train's trade buys from
     */
    _getSellSlotRow(game, train) {
        return this._getSlotRow(game, this._getStationEid(game, train.sellerRef), train.sellerSlotIndex);
    }

    /**
     * @private
     * @param {Game} game
     * @param {number} stationEid
     * @returns {number} the credits of the station's chunk owner; 0 when unowned
     */
    _getBalanceByStationEid(game, stationEid) {
        const playerRef = game.simEngine.placed.getClaimOwnerByEid(stationEid);
        if (playerRef === PLAYER_REF_NONE) {
            return 0;
        }
        const balance = game.playerSettings.getPlayerValueByKey(playerRef, RAILWAY_SETTING_BALANCE);
        if (balance === undefined) {
            return 0;
        }
        return balance;
    }

    /**
     * Moves a player's credits, floating the amount over station `objectRef` while it stands.
     * @private
     * @param {Game} game
     * @param {number} playerRef
     * @param {number} objectRef
     * @param {number} amount
     * @returns {void}
     */
    _addCredits(game, playerRef, objectRef, amount) {
        if (playerRef === PLAYER_REF_NONE || amount === 0) {
            return;
        }
        const balance = game.playerSettings.getPlayerValueByKey(playerRef, RAILWAY_SETTING_BALANCE) + amount;
        game.playerSettings.setPlayerValue(playerRef, RAILWAY_SETTING_BALANCE, balance);
        game.bus.publishToPlayer(playerRef, new PlayerSettingsUpdateEvent(RAILWAY_SETTING_BALANCE, balance));
        const stationEid = game.simEngine.placed.getEidByObjectRefOrNull(objectRef);
        if (stationEid === null) {
            return;
        }
        const position = game.simEngine.Position;
        game.bus.publish(new TradeSettledEvent(position.x[stationEid], position.y[stationEid], objectRef, amount));
    }
}

/**
 * @param {RailStop} stop
 * @returns {SavedFrontEntry}
 */
function buildSavedFront(stop) {
    let sidingStart = NO_SIDING_START;
    if (stop.siding !== null) {
        sidingStart = stop.siding.start;
    }
    return new SavedFrontEntry(stop.trackId, stop.distance, sidingStart);
}

/**
 * @param {RailNetworkIndex} rails
 * @param {SavedFrontEntry} front
 * @returns {RailStop}
 */
function getStopBySavedFront(rails, front) {
    let siding = null;
    if (front.sidingStart !== NO_SIDING_START) {
        siding = buildSidingOrNull(rails, front.trackId, front.sidingStart);
    }
    return {trackId: front.trackId, distance: front.distance, siding};
}
