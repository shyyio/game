import {AbstractBehavior, AbstractComponent, AbstractSystem, EMPTY, FieldDefinition, NO_EID} from "@spup/sdk";
import {getRailNetworkBySeed} from "../common/railNetwork.js";
import {getStationStopOrNull} from "../common/stationSite.js";
import {SLOT_MODE_BUY, SLOT_MODE_NONE, SLOT_MODE_SELL, STATION_SLOT_COUNT, TRAIN_CAPACITY} from "../common/constants.js";

const STATION_SLOT_FIELDS = ["slot0", "slot1", "slot2", "slot3"];

/**
 * A placed station: its slots' entities.
 */
export class StationComponent extends AbstractComponent {

    constructor() {
        super("Station", STATION_SLOT_FIELDS.map(name => new FieldDefinition(name, "eid", NO_EID)), {isSparse: true});
    }

    /**
     * @param {number} stationEid
     * @param {number} slotIndex
     * @returns {number}
     */
    getSlotEidByStationEid(stationEid, slotIndex) {
        return this.store[STATION_SLOT_FIELDS[slotIndex]][this.getRowByEid(stationEid)];
    }

    /**
     * @param {number} stationEid
     * @param {number} slotIndex
     * @param {number} slotEid
     * @returns {void}
     */
    setSlotEid(stationEid, slotIndex, slotEid) {
        this.store[STATION_SLOT_FIELDS[slotIndex]][this.getRowByEid(stationEid)] = slotEid;
    }

    /**
     * @param {number} stationEid
     * @returns {number[]} the station's slot entities, in slot order
     */
    getSlotEidsByStationEid(stationEid) {
        const row = this.getRowByEid(stationEid);
        return STATION_SLOT_FIELDS.map(name => this.store[name][row]);
    }
}

/**
 * One item slot of a station: what it trades, at what price, and the items it holds.
 */
export class StationSlotComponent extends AbstractComponent {

    constructor() {
        super("StationSlot", [
            new FieldDefinition("station", "eid", NO_EID),
            new FieldDefinition("mode", "i32", SLOT_MODE_NONE),
            new FieldDefinition("itemTypeId", "item", EMPTY),
            new FieldDefinition("price"),
            new FieldDefinition("tripAmount"),
            // The items held: bought ones waiting to go out, or ones taken in to sell.
            new FieldDefinition("stock"),
            // Of a sell slot's stock, how much buyers' trains are on their way for.
            new FieldDefinition("lockedCount"),
            // Bumped whenever the slot changes item or mode, voiding trades made against it.
            new FieldDefinition("version"),
            new FieldDefinition("inputPort", "eid", NO_EID),
            new FieldDefinition("outputPort", "eid", NO_EID),
            // Whether this tick's drain or create was submitted.
            new FieldDefinition("isPending", "i32", 0, true),
        ], {isSparse: true});
    }

    /**
     * @param {number} row
     * @returns {number} the stock no train is on its way for
     */
    getUnlockedCountByRow(row) {
        return this.store.stock[row] - this.store.lockedCount[row];
    }

    /**
     * Empties a slot, voiding the trades made against it.
     * @param {number} row
     * @returns {void}
     */
    resetStock(row) {
        this.store.stock[row] = 0;
        this.store.lockedCount[row] = 0;
        this.store.version[row] += 1;
    }
}

/**
 * Moves items between each slot's ports and its stock.
 */
class StationSlotSystem extends AbstractSystem {

    /**
     * @param {GameEngine} engine
     */
    constructor(engine) {
        super();
        this._engine = engine;
    }

    /**
     * Turns off every slot whose item the loadout no longer has, voiding the trades made against it.
     * @returns {void}
     */
    rebuild() {
        const slots = this._engine.components.getComponentByName("StationSlot");
        const slot = slots.store;
        for (let row = 0; row < slots.count; row++) {
            if (slot.mode[row] !== SLOT_MODE_NONE && slot.itemTypeId[row] === EMPTY) {
                slot.mode[row] = SLOT_MODE_NONE;
                slots.resetStock(row);
            }
        }
    }

    submitIntents() {
        const engine = this._engine;
        const item = engine.Port.item;
        const slots = engine.components.getComponentByName("StationSlot");
        const slot = slots.store;
        for (let row = 0; row < slots.count; row++) {
            slot.isPending[row] = 0;
            if (slot.mode[row] === SLOT_MODE_SELL && slot.stock[row] < TRAIN_CAPACITY && item[slot.inputPort[row]] === slot.itemTypeId[row]) {
                engine.transfers.submitDrain(slot.inputPort[row]);
                slot.isPending[row] = 1;
            } else if (slot.mode[row] === SLOT_MODE_BUY && slot.stock[row] > 0) {
                const outputPort = slot.outputPort[row];
                engine.transfers.submitCreate(outputPort, slot.itemTypeId[row], item[outputPort] === EMPTY);
                slot.isPending[row] = 1;
            }
        }
    }

    postResolve() {
        const engine = this._engine;
        const slots = engine.components.getComponentByName("StationSlot");
        const slot = slots.store;
        for (let row = 0; row < slots.count; row++) {
            if (slot.isPending[row] === 0) {
                continue;
            }
            if (slot.mode[row] === SLOT_MODE_SELL) {
                slot.stock[row] += 1;
            } else if (engine.transfers.isDest(slot.outputPort[row])) {
                slot.stock[row] -= 1;
            }
        }
    }
}

/**
 * A train station: four item slots, a train of its own, and a place by the rails.
 */
export class StationBehavior extends AbstractBehavior {

    install(engine) {
        engine.components.register(new StationComponent());
        engine.components.register(new StationSlotComponent());
        engine.registerSystem(new StationSlotSystem(engine));
    }

    canSpawn(engine, type, message) {
        return getStationStopOrNull(getRailNetworkBySeed(engine.seed), message.x, message.y) !== null;
    }

    onSpawn(engine, eid, type, message) {
        const stations = engine.components.getComponentByName("Station");
        const slots = engine.components.getComponentByName("StationSlot");
        stations.attach(eid);
        for (let slotIndex = 0; slotIndex < STATION_SLOT_COUNT; slotIndex++) {
            const slotEid = slots.create();
            const row = slots.getRowByEid(slotEid);
            slots.store.station[row] = eid;
            slots.store.inputPort[row] = engine.getPlacedPortAt(type.inputPorts[slotIndex], message.x, message.y, message.direction).port;
            const output = engine.getPlacedPortAt(type.outputPorts[slotIndex], message.x, message.y, message.direction);
            slots.store.outputPort[row] = output.port;
            engine.portItems.addOutputPort(output.port, output.tile.x, output.tile.y);
            stations.setSlotEid(eid, slotIndex, slotEid);
        }
    }

    onDespawn(engine, eid) {
        const stations = engine.components.getComponentByName("Station");
        const slots = engine.components.getComponentByName("StationSlot");
        for (const slotEid of stations.getSlotEidsByStationEid(eid)) {
            engine.portItems.removeOutputPort(slots.store.outputPort[slots.getRowByEid(slotEid)]);
            slots.destroy(slotEid);
        }
    }

    getRenderedPortEids(engine, eid) {
        const stations = engine.components.getComponentByName("Station");
        const slots = engine.components.getComponentByName("StationSlot");
        return stations.getSlotEidsByStationEid(eid).map(slotEid => slots.store.outputPort[slots.getRowByEid(slotEid)]);
    }

    resyncRenderedPorts(engine, eid) {
        for (const outputPort of this.getRenderedPortEids(engine, eid)) {
            engine.portItems.addOutputPort(outputPort, engine.Position.x[outputPort], engine.Position.y[outputPort]);
        }
    }

    /**
     * Sets what a slot trades; a change of item or mode empties its stock.
     * @param {GameEngine} engine
     * @param {number} stationEid
     * @param {number} slotIndex
     * @param {StationSlotConfigEntry} config
     * @returns {void}
     */
    configureSlot(engine, stationEid, slotIndex, config) {
        const stations = engine.components.getComponentByName("Station");
        const slots = engine.components.getComponentByName("StationSlot");
        const slotEid = stations.getSlotEidByStationEid(stationEid, slotIndex);
        const slot = slots.store;
        const row = slots.getRowByEid(slotEid);
        if (slot.mode[row] !== config.mode || slot.itemTypeId[row] !== config.itemTypeId) {
            slots.resetStock(row);
        }
        slot.mode[row] = config.mode;
        slot.itemTypeId[row] = config.itemTypeId;
        slot.price[row] = config.price;
        slot.tripAmount[row] = config.tripAmount;
    }
}

/**
 * What a slot is set to trade.
 */
export class StationSlotConfigEntry {

    /**
     * @param {SlotMode} mode
     * @param {number} itemTypeId
     * @param {number} price
     * @param {number} tripAmount
     */
    constructor(mode, itemTypeId, price, tripAmount) {
        this.mode = mode;
        this.itemTypeId = itemTypeId;
        this.price = price;
        this.tripAmount = tripAmount;
    }
}
