import {
    AbstractChunkedDrawLayer,
    Direction,
    StampBatch,
    TILE_SIZE,
    chunkKeyAt,
    chunkOrigin,
    getBoldTextureName,
    getOrAdd,
    removeFromGroup,
    traceMapLine,
    WIRE,
    VIA,
    ELEVATED_WIRE,
} from "@spup/sdk/client";
import {getBeltTextureName, getBeltEndTextureName} from "../common/constants.js";

// Map-mode fills a chunk's belts draw, one pass per color.
const BELT_MAP_COLORS = [
    WIRE,
    VIA,
    ELEVATED_WIRE,
];

/**
 * Draws the belts of one level, each in its own shape and with the chevron the belt cache gave it.
 */
export class BeltDrawLayer extends AbstractChunkedDrawLayer {

    /**
     * @param {number} layerIndex
     * @param {BeltCache} belts
     */
    constructor(layerIndex, belts) {
        super();
        this._layerIndex = layerIndex;
        this._belts = belts;
        /**
         * @type {Map<number, Set<BeltEntry>>}
         */
        this._chunkBelts = new Map();
        /**
         * @type {Map<number, BeltEntry>}
         */
        this._boldBelts = new Map();
    }

    get layerIndex() {
        return this._layerIndex;
    }

    /**
     * @param {BeltEntry} belt
     * @returns {void}
     */
    addBelt(belt) {
        const chunkKey = chunkKeyAt(belt.x, belt.y);
        getOrAdd(this._chunkBelts, chunkKey, () => new Set()).add(belt);
        this._memberAdded(chunkKey);
    }

    /**
     * @param {BeltEntry} belt
     * @returns {void}
     */
    removeBelt(belt) {
        const chunkKey = chunkKeyAt(belt.x, belt.y);
        this._boldBelts.delete(belt.id);
        removeFromGroup(this._chunkBelts, chunkKey, belt);
        this._memberRemoved(chunkKey, !this._chunkBelts.has(chunkKey));
    }

    /**
     * Redraws the belt's chunk on the next flush.
     * @param {BeltEntry} belt
     * @returns {void}
     */
    markBeltStale(belt) {
        this._dirtyChunks.add(chunkKeyAt(belt.x, belt.y));
    }

    /**
     * Draws these belts of this level bold and the rest plain.
     * @param {BeltEntry[]} belts
     * @returns {void}
     */
    showBold(belts) {
        const boldIds = new Set(belts.map(belt => belt.id));
        for (const belt of this._boldBelts.values()) {
            if (!boldIds.has(belt.id)) {
                this._boldBelts.delete(belt.id);
                this.markBeltStale(belt);
            }
        }
        for (const belt of belts) {
            if (!this._boldBelts.has(belt.id)) {
                this._boldBelts.set(belt.id, belt);
                this.markBeltStale(belt);
            }
        }
    }

    /**
     * Resolves the belt lines that changed, which every level's layer draws from.
     * @param {number} frame
     * @param {number} deltaMS
     * @returns {void}
     */
    _drawSprites(frame, deltaMS) {
        this._belts.flush();
    }

    /**
     * @param {number} chunkKey
     * @returns {void}
     */
    _rebuildChunkSprites(chunkKey) {
        this._dirtyChunks.delete(chunkKey);
        const batch = new StampBatch();
        const origin = chunkOrigin(chunkKey);
        const belts = this._getDrawnBeltsByChunkKey(chunkKey);
        for (const belt of belts) {
            let textureName = getBeltTextureName(belt.direction, belt.type, this._belts.hasChevron(belt.id));
            if (this._boldBelts.has(belt.id)) {
                textureName = getBoldTextureName(textureName);
            }
            batch.addArt(
                this.stampCache.get(textureName),
                (belt.x - origin.x + 0.5) * TILE_SIZE,
                (belt.y - origin.y + 0.5) * TILE_SIZE,
                0,
            );
        }
        for (const belt of belts) {
            for (const end of this._belts.getShownLooseEndsByBeltId(belt.id)) {
                const point = end.getLocalPoint();
                batch.addArt(
                    this.stampCache.get(getBeltEndTextureName(end.level)),
                    (belt.x - origin.x) * TILE_SIZE + point.x,
                    (belt.y - origin.y) * TILE_SIZE + point.y,
                    0,
                );
            }
        }
        this._showStamps(chunkKey, batch);
    }

    /**
     * Draws each belt's line into the chunk's pooled Graphics, one fill per color.
     * @param {number} chunkKey
     * @param {Graphics} graphics
     * @returns {void}
     */
    _drawChunkGeometry(chunkKey, graphics) {
        const belts = this._getDrawnBeltsByChunkKey(chunkKey);
        for (const color of BELT_MAP_COLORS) {
            for (const belt of belts) {
                if (belt.mapColor === color) {
                    traceMapLine(graphics, belt.x, belt.y, [Direction.invert(belt.incoming), belt.direction]);
                }
            }
            graphics.fill(color.color);
        }
    }

    /**
     * The belts a chunk holds, less the one a tool's preview would replace.
     * @param {number} chunkKey
     * @returns {BeltEntry[]}
     * @private
     */
    _getDrawnBeltsByChunkKey(chunkKey) {
        const belts = this._chunkBelts.get(chunkKey);
        if (belts === undefined) {
            return [];
        }
        return Array.from(belts).filter(belt => !this._belts.isReplacedByPreview(belt));
    }
}
