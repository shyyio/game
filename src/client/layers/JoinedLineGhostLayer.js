import {AbstractLineGhostLayer} from "@/client/layers/AbstractLineGhostLayer.js";
import {getContinuedTextureName} from "@/client/layers/ObjectDrawLayer.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";

/**
 * Draws the tiles a joined line's tool is about to place.
 */
export class JoinedLineGhostLayer extends AbstractLineGhostLayer {

    /**
     * @param {JoinedLineObjectType} type
     */
    constructor(type) {
        super();
        this._type = type;
    }

    /**
     * @param {ObjectPreviewEntry[]} entries
     * @param {PlacementPreviewView} view - the objects as they will stand, which the line joins
     * @param {boolean} isBlocked
     * @returns {void}
     */
    showLine(entries, view, isBlocked) {
        this.clear();
        for (const {tileX, tileY} of entries) {
            this._addSprite(this._getTextureNameAt(view, tileX, tileY), (tileX + 0.5) * TILE_SIZE, (tileY + 0.5) * TILE_SIZE, isBlocked);
        }
    }

    /**
     * Adds a placed tile the line carries on from, without its loose end's circle.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    addContinuedTile({tileX, tileY}) {
        const textureName = getContinuedTextureName(this._getTextureNameAt(this.cache, tileX, tileY));
        this._addSprite(textureName, (tileX + 0.5) * TILE_SIZE, (tileY + 0.5) * TILE_SIZE, false);
    }

    /**
     * @private
     * @param {ObjectsView|PlacementPreviewView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @returns {string}
     */
    _getTextureNameAt(objects, tileX, tileY) {
        return this._type.getTextureNameAt(objects, tileX, tileY, Direction.UP, null);
    }
}
