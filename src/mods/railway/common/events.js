import {AbstractChunkRoutedEvent, AbstractEvent} from "@spup/sdk";

/**
 * A trade moved `amount` credits for the chunk owner of station `objectRef`: positive when paid,
 * negative when spent.
 */
export class TradeSettledEvent extends AbstractChunkRoutedEvent {

    static wireFields = {
        objectRef: "int64",
        amount: "int32",
    };

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} objectRef
     * @param {number} amount
     */
    constructor(x, y, objectRef, amount) {
        super(x, y);
        this.objectRef = objectRef;
        this.amount = amount;
    }
}

/**
 * Train `trainRef` set out along the tracks `trackIds`, from a distance along the first to the stop
 * in the last siding it turns into. A train already out carries on: its distance along the new route
 * is the one it had.
 */
export class TrainRouteSetEvent extends AbstractEvent {

    static wireFields = {
        trainRef: "int64",
        trackIds: "int32[]",
        fromDistance: "float",
        sidingTrackIndexes: "int32[]",
        sidingStarts: "float[]",
    };

    /**
     * @param {Object} config
     * @param {number} config.trainRef its home station's objectRef
     * @param {number[]} config.trackIds
     * @param {number} config.fromDistance
     * @param {number[]} config.sidingTrackIndexes which of `trackIds` each siding is on
     * @param {number[]} config.sidingStarts where along its track each siding leaves
     */
    constructor({
        trainRef,
        trackIds,
        fromDistance,
        sidingTrackIndexes,
        sidingStarts,
    }) {
        super();
        this.trainRef = trainRef;
        this.trackIds = trackIds;
        this.fromDistance = fromDistance;
        this.sidingTrackIndexes = sidingTrackIndexes;
        this.sidingStarts = sidingStarts;
    }
}

/**
 * How far along its route each moving train's front is.
 */
export class TrainMovedBatchEvent extends AbstractEvent {

    static wireFields = {
        trainRefs: "int64[]",
        distances: "float[]",
    };

    /**
     * @param {number[]} trainRefs
     * @param {number[]} distances
     */
    constructor(trainRefs, distances) {
        super();
        this.trainRefs = trainRefs;
        this.distances = distances;
    }
}

/**
 * Train `trainRef` left the tracks for its station.
 */
export class TrainParkedEvent extends AbstractEvent {

    static wireFields = {
        trainRef: "int64",
    };

    /**
     * @param {number} trainRef
     */
    constructor(trainRef) {
        super();
        this.trainRef = trainRef;
    }
}

/**
 * Station `objectRef`'s slots, in slot order, and the guide price of every item traded so far;
 * sent to the session that asked.
 */
export class StationSnapshotEvent extends AbstractEvent {

    static wireFields = {
        objectRef: "int64",
        modes: "int32[]",
        itemTypeIds: "int32[]",
        prices: "int32[]",
        tripAmounts: "int32[]",
        stocks: "int32[]",
        guideItemTypeIds: "int32[]",
        guidePrices: "int32[]",
    };

    /**
     * @param {Object} config
     * @param {number} config.objectRef
     * @param {SlotMode[]} config.modes
     * @param {number[]} config.itemTypeIds
     * @param {number[]} config.prices
     * @param {number[]} config.tripAmounts
     * @param {number[]} config.stocks
     * @param {number[]} config.guideItemTypeIds
     * @param {number[]} config.guidePrices
     */
    constructor({
        objectRef,
        modes,
        itemTypeIds,
        prices,
        tripAmounts,
        stocks,
        guideItemTypeIds,
        guidePrices,
    }) {
        super();
        this.objectRef = objectRef;
        this.modes = modes;
        this.itemTypeIds = itemTypeIds;
        this.prices = prices;
        this.tripAmounts = tripAmounts;
        this.stocks = stocks;
        this.guideItemTypeIds = guideItemTypeIds;
        this.guidePrices = guidePrices;
    }
}
