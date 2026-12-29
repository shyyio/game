import {getOrAdd, removeFromGroup, tileKeyAt} from "@spup/sdk";

/**
 * The placed stations' sidings, and the tiles they cover.
 */
export class StationSidingCache {

    constructor() {
        /** @type {Map<number, RailSidingEntry>} */
        this._sidingByObjectRef = new Map();
        /** @type {Map<number, Set<number>>} */
        this._objectRefsByTileKey = new Map();
        this._changeCount = 0;
    }

    /**
     * @returns {number} how many times the sidings have changed, so a reader sees when they have
     */
    get changeCount() {
        return this._changeCount;
    }

    /**
     * @param {number} objectRef
     * @param {RailSidingEntry} siding
     * @returns {void}
     */
    add(objectRef, siding) {
        this._changeCount += 1;
        this._sidingByObjectRef.set(objectRef, siding);
        for (const tile of siding.tiles) {
            getOrAdd(this._objectRefsByTileKey, tileKeyAt(tile.x, tile.y), () => new Set()).add(objectRef);
        }
    }

    /**
     * @param {number} objectRef
     * @returns {void}
     */
    remove(objectRef) {
        const siding = this._sidingByObjectRef.get(objectRef);
        if (siding === undefined) {
            return;
        }
        this._changeCount += 1;
        this._sidingByObjectRef.delete(objectRef);
        for (const tile of siding.tiles) {
            removeFromGroup(this._objectRefsByTileKey, tileKeyAt(tile.x, tile.y), objectRef);
        }
    }

    /**
     * @returns {void}
     */
    reset() {
        this._changeCount += 1;
        this._sidingByObjectRef.clear();
        this._objectRefsByTileKey.clear();
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    isSidingTileAt(tileX, tileY) {
        return this._objectRefsByTileKey.has(tileKeyAt(tileX, tileY));
    }

    /**
     * @param {number} objectRef
     * @returns {RailSidingEntry}
     */
    getSidingByObjectRef(objectRef) {
        const siding = this._sidingByObjectRef.get(objectRef);
        if (siding === undefined) {
            throw new Error(`No siding for station ${objectRef}`);
        }
        return siding;
    }

    /**
     * @returns {RailSidingEntry[]}
     */
    getSidings() {
        return Array.from(this._sidingByObjectRef.values());
    }
}
