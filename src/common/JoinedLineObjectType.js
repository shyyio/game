import {ObjectType} from "@/common/ObjectType.js";
import {Direction, DIRECTIONS} from "@/common/constants.js";
import {NotImplementedError} from "@/common/error.js";

/**
 * @param {number} mask - one bit per joined side
 * @returns {Direction[]}
 */
export function getSidesByMask(mask) {
    return DIRECTIONS.filter(side => (mask & (1 << side)) !== 0);
}

/**
 * A one-tile type drawn as a line that joins every tile of its kind beside it, and the objects
 * meeting it there. Its textures are named by side mask: one bit per joined side.
 * @abstract
 */
export class JoinedLineObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        let mask = 0;
        for (const side of this.getLineSidesAt(objects, tileX, tileY, direction, data)) {
            mask |= 1 << side;
        }
        return `${this.textureName}/${mask}`;
    }

    getLineSidesAt(objects, tileX, tileY, direction, data) {
        const portSides = this.getPortSidesAt(objects, tileX, tileY);
        return DIRECTIONS.filter(side => portSides.includes(side) || this._getNeighborOrNull(objects, tileX, tileY, side) !== null);
    }

    collectLineEntries(objects, entry) {
        const entries = new Set([entry]);
        // A set hands on what is added to it while it is walked.
        for (const {tileX, tileY} of entries) {
            for (const side of DIRECTIONS) {
                const neighbor = this._getNeighborOrNull(objects, tileX, tileY, side);
                if (neighbor !== null) {
                    entries.add(neighbor);
                }
            }
        }
        return Array.from(entries);
    }

    /**
     * The sides of a tile on which an object of another type meets a line there.
     * @abstract
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @returns {Direction[]}
     */
    getPortSidesAt(objects, tileX, tileY) {
        throw new NotImplementedError();
    }

    /**
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} side
     * @returns {CacheEntry|ObjectPreviewEntry|null}
     * @private
     */
    _getNeighborOrNull(objects, tileX, tileY, side) {
        const neighbor = objects
            .getObjectsAt(tileX + Direction.dx(side), tileY + Direction.dy(side), this.positionLayer)
            .find(entry => entry.data.type === this);
        if (neighbor === undefined) {
            return null;
        }
        return neighbor;
    }
}
