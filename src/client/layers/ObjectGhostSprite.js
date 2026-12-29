import {addFaceArt, getObjectCenter} from "@/client/layers/objectArtPlacement.js";
import {getFaceArtNameOrNull, getUprightArtName} from "@/client/schematic/objectSymbols.js";
import {StampSprite} from "@/client/stamps/StampSprite.js";

/**
 * A placement preview of one object: its art and upright face, tinted and see-through.
 */
export class ObjectGhostSprite extends StampSprite {

    /**
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     */
    constructor(type, tileX, tileY, direction) {
        super();
        this._type = type;
        this._direction = direction;
        this.position.copyFrom(getObjectCenter(type, tileX, tileY, direction));
    }

    /**
     * Lays the art at this ghost's facing, its face upright.
     * @param {StampBatch} batch
     * @param {StampCache} stampCache
     * @param {string} artName
     * @returns {void}
     */
    _addArt(batch, stampCache, artName) {
        batch.addArt(stampCache.get(getUprightArtName(stampCache, artName, this._direction)), 0, 0, this._direction);
        addFaceArt({
            batch,
            stampCache,
            faceArtName: getFaceArtNameOrNull(stampCache, artName, this._direction),
            type: this._type,
            direction: this._direction,
            center: {x: 0, y: 0},
        });
    }

    /**
     * @param {number} tint
     * @param {number} alpha
     * @returns {void}
     */
    setGhost(tint, alpha) {
        this.tint = tint;
        this.alpha = alpha;
    }
}
