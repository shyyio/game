import {AbstractMessage} from "@spup/sdk";

/**
 * Sets what one of a station's slots trades: `price` is the most a buy slot pays and the least a
 * sell slot takes; `tripAmount` is how many a buy slot's train fetches per trip.
 */
export class ConfigureStationSlotMessage extends AbstractMessage {

    static wireFields = {
        objectRef: "int64",
        slotIndex: "int32",
        mode: "int32",
        itemTypeId: "int32",
        price: "int32",
        tripAmount: "int32",
    };

    /**
     * @param {number} objectRef
     * @param {number} slotIndex
     * @param {SlotMode} mode
     * @param {number} itemTypeId
     * @param {number} price
     * @param {number} tripAmount
     */
    constructor(objectRef, slotIndex, mode, itemTypeId, price, tripAmount) {
        super();
        this.objectRef = objectRef;
        this.slotIndex = slotIndex;
        this.mode = mode;
        this.itemTypeId = itemTypeId;
        this.price = price;
        this.tripAmount = tripAmount;
    }

    /**
     * Shape only; the station and the item are checked where they live.
     * @param {GameAPI} api
     * @param {AbstractSession} session
     * @returns {boolean}
     */
    validate(api, session) {
        return Number.isInteger(this.objectRef) && Number.isInteger(this.slotIndex) && Number.isInteger(this.mode)
            && Number.isInteger(this.itemTypeId) && Number.isInteger(this.price) && Number.isInteger(this.tripAmount);
    }
}

/**
 * Asks for a station's slots and the guide prices, sent when its config panel opens.
 */
export class StationSnapshotRequestMessage extends AbstractMessage {

    static wireFields = {
        objectRef: "int64",
    };

    /**
     * @param {number} objectRef
     */
    constructor(objectRef) {
        super();
        this.objectRef = objectRef;
    }

    /**
     * @param {GameAPI} api
     * @param {AbstractSession} session
     * @returns {boolean}
     */
    validate(api, session) {
        return Number.isInteger(this.objectRef);
    }
}
