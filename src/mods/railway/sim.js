import {AbstractSimMod, PLAYER_REF_NONE} from "@spup/sdk";
import {RailPlacementSystem} from "./sim/RailPlacementSystem.js";
import {StationSlotConfigEntry} from "./sim/StationBehavior.js";
import {GuidePriceCache} from "./sim/GuidePriceCache.js";
import {TRAIN_TABLE, TrainCache} from "./sim/TrainCache.js";
import {StationType} from "./common/objectTypes.js";
import {StationSidingCache} from "./common/StationSidingCache.js";
import {ConfigureStationSlotMessage, StationSnapshotRequestMessage} from "./common/messages.js";
import {StationSnapshotEvent} from "./common/events.js";
import {
    RAILWAY_SETTING_BALANCE, RAILWAY_STARTING_BALANCE, SLOT_MODE_BUY, SLOT_MODE_NONE, SLOT_MODE_SELL, STATION_SLOT_COUNT,
    TRAIN_CAPACITY,
} from "./common/constants.js";

/**
 * The railway's sim part: the seeded rail network keeps objects off its tiles, players set what
 * their stations trade, and the stations' trains carry it.
 */
export class RailwaySimMod extends AbstractSimMod {

    constructor() {
        super();
        this._guidePrices = new GuidePriceCache();
        this._trains = new TrainCache(this._guidePrices);
    }

    /**
     * @param {GameEngine} engine
     * @returns {void}
     */
    init(engine) {
        const sidings = engine.provide(StationSidingCache, new StationSidingCache());
        engine.registerSystem(new RailPlacementSystem(engine, sidings));
    }

    /**
     * Grants a first-time player their starting balance, and shows the session every train.
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {void}
     */
    onSessionConnect(session, game) {
        for (const event of this._trains.collectSyncEvents()) {
            game.bus.publishTo(session.sessionRef, event);
        }
        if (session.playerRef === PLAYER_REF_NONE) {
            return;
        }
        if (game.playerSettings.getPlayerValueByKey(session.playerRef, RAILWAY_SETTING_BALANCE) !== undefined) {
            return;
        }
        game.playerSettings.setPlayerValue(session.playerRef, RAILWAY_SETTING_BALANCE, RAILWAY_STARTING_BALANCE);
    }

    /**
     * @param {Game} game
     * @returns {void}
     */
    onTick(game) {
        this._trains.tick(game);
        this._guidePrices.advanceTick();
    }

    /**
     * @returns {object[]}
     */
    serializeTables() {
        return this._trains.serializeTables();
    }

    /**
     * @param {Map<string, object>} tablesByName
     * @returns {void}
     */
    deserializeTables(tablesByName) {
        this._trains.deserializeTables(tablesByName.get(TRAIN_TABLE));
    }

    /**
     * @param {AbstractMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {boolean}
     */
    onSessionMessage(message, session, game) {
        if (message instanceof ConfigureStationSlotMessage) {
            this._dispatchConfigureStationSlot(message, session, game);
            return true;
        }
        if (message instanceof StationSnapshotRequestMessage) {
            this._dispatchStationSnapshotRequest(message, session, game);
            return true;
        }
        return false;
    }

    /**
     * Applies a slot's new setting, unless it names no station the sender may build at, no slot or
     * item, or a price or trip amount out of range.
     * @private
     * @param {ConfigureStationSlotMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {void}
     */
    _dispatchConfigureStationSlot(message, session, game) {
        const engine = game.simEngine;
        const stationEid = this._getStationEidOrNull(engine, message.objectRef);
        if (stationEid === null) {
            return;
        }
        if (!engine.canModifyObject(session.playerRef, stationEid)) {
            return;
        }
        if (!this._isValidSlotConfig(message, game)) {
            return;
        }
        const config = new StationSlotConfigEntry(message.mode, message.itemTypeId, message.price, message.tripAmount);
        StationType.behavior.configureSlot(engine, stationEid, message.slotIndex, config);
    }

    /**
     * @private
     * @param {GameEngine} engine
     * @param {number} objectRef
     * @returns {number|null} the station `objectRef` names; null when it names none
     */
    _getStationEidOrNull(engine, objectRef) {
        const eid = engine.placed.getEidByObjectRefOrNull(objectRef);
        if (eid === null || engine.placed.getObjectTypeIdByEid(eid) !== StationType.objectTypeId) {
            return null;
        }
        return eid;
    }

    /**
     * Sends the asking session the station's slots and the guide prices.
     * @private
     * @param {StationSnapshotRequestMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {void}
     */
    _dispatchStationSnapshotRequest(message, session, game) {
        const engine = game.simEngine;
        const stationEid = this._getStationEidOrNull(engine, message.objectRef);
        if (stationEid === null) {
            return;
        }
        const slots = engine.components.getComponentByName("StationSlot");
        const rows = engine.components.getComponentByName("Station").getSlotEidsByStationEid(stationEid).map(slotEid => slots.getRowByEid(slotEid));
        const guideItemTypeIds = this._guidePrices.getItemTypeIds();
        game.bus.publishTo(session.sessionRef, new StationSnapshotEvent({
            objectRef: message.objectRef,
            modes: rows.map(row => slots.store.mode[row]),
            itemTypeIds: rows.map(row => slots.store.itemTypeId[row]),
            prices: rows.map(row => slots.store.price[row]),
            tripAmounts: rows.map(row => slots.store.tripAmount[row]),
            stocks: rows.map(row => slots.store.stock[row]),
            guideItemTypeIds,
            guidePrices: guideItemTypeIds.map(itemTypeId => this._guidePrices.getGuidePriceByItemTypeIdOrNull(itemTypeId)),
        }));
    }

    /**
     * @private
     * @param {ConfigureStationSlotMessage} message
     * @param {Game} game
     * @returns {boolean}
     */
    _isValidSlotConfig(message, game) {
        if (message.slotIndex < 0 || message.slotIndex >= STATION_SLOT_COUNT) {
            return false;
        }
        if (message.mode === SLOT_MODE_NONE) {
            return true;
        }
        if (message.mode !== SLOT_MODE_BUY && message.mode !== SLOT_MODE_SELL) {
            return false;
        }
        const isKnownItem = game.modRegistry.items.getItemTypeByTypeIdOrNull(message.itemTypeId) !== null;
        const isTripInRange = message.tripAmount >= 1 && message.tripAmount <= TRAIN_CAPACITY;
        return isKnownItem && message.price > 0 && isTripInRange;
    }
}
