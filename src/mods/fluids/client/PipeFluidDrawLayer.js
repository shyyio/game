import {
    AbstractChunkedDrawLayer,
    Graphics,
    TILE_SIZE,
    BUS_LINE_WIDTH,
    EMPTY,
    getWashedColor,
    Direction,
    getOrAdd,
    removeFromGroup,
    traceMapLine,
    strokeMapLines,
} from "@spup/sdk/client";
import {isPipeType, PipeType} from "../common/objectTypes.js";
import {fluidColor, DRAW_LAYER_PIPE_FLUID} from "../common/constants.js";

// The wash under the bus, nearly empty to full; the bus is nine pixels wide.
const WASH_MIN_WIDTH = BUS_LINE_WIDTH + 4;
const WASH_MAX_WIDTH = BUS_LINE_WIDTH + 22;

/**
 * One pipe tile's fluid-fill state and pooled Graphics.
 */
class PipeFillSprite {

    /**
     * @param {number} id - the pipe's
     * @param {number} tileX
     * @param {number} tileY
     * @param {number} chunkKey
     */
    constructor(id, tileX, tileY, chunkKey) {
        this.id = id;
        this.tileX = tileX;
        this.tileY = tileY;
        this.chunkKey = chunkKey;
        this.fluidType = EMPTY;
        this.fraction = 0;
        this.graphics = new Graphics();
    }
}

/**
 * Fluid-fill overlay per pipe tile, off the shared cache; the derived ObjectDrawLayer draws the
 * sprites, this layer only the fill the client mod fans out per network.
 */
export class PipeFluidDrawLayer extends AbstractChunkedDrawLayer {

    constructor() {
        super();
        /**
         * Pipe id -> its fill.
         * @type {Map<number, PipeFillSprite>}
         */
        this._fills = new Map();
        /**
         * For map-mode geometry.
         * @type {Map<number, Set<number>>}
         */
        this._fillsByChunk = new Map();
    }

    get layerIndex() {
        return DRAW_LAYER_PIPE_FLUID;
    }

    /**
     * Mirrors a set pipe entry into an empty fill graphic.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheSet(entry) {
        if (!isPipeType(entry.data.type)) {
            return;
        }
        this.removePipe(entry.id);
        const fill = new PipeFillSprite(entry.id, entry.tileX, entry.tileY, entry.chunkKey);
        fill.graphics.visible = !this._isReplacedByPreview(fill);
        this._fills.set(entry.id, fill);
        getOrAdd(this._fillsByChunk, fill.chunkKey, () => new Set()).add(fill);
        this._node(fill.chunkKey).sprites.addChild(fill.graphics);
        this._memberAdded(fill.chunkKey);
    }

    /**
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheRemove(entry) {
        if (isPipeType(entry.data.type)) {
            this.removePipe(entry.id);
        }
    }

    /**
     * Hides the fill of each pipe the preview replaces, and shows it again once it no longer does.
     * @param {PlacementPreviewView} previous
     * @param {PlacementPreviewView} preview
     * @returns {void}
     */
    onCachePreviewChange(previous, preview) {
        for (const id of [...previous.getReplacedIds(), ...preview.getReplacedIds()]) {
            const fill = this._fills.get(id);
            if (fill !== undefined) {
                fill.graphics.visible = !this._isReplacedByPreview(fill);
                this._dirtyChunks.add(fill.chunkKey);
            }
        }
    }

    /**
     * @private
     * @param {PipeFillSprite} fill
     * @returns {boolean}
     */
    _isReplacedByPreview(fill) {
        return this.cache.getPreviewView().isReplacedById(fill.id);
    }

    /**
     * @param {number} id
     * @returns {void}
     */
    removePipe(id) {
        const fill = this._fills.get(id);
        if (fill === undefined) {
            return;
        }
        fill.graphics.destroy();
        this._fills.delete(id);
        removeFromGroup(this._fillsByChunk, fill.chunkKey, fill);
        const node = this._chunks.get(fill.chunkKey);
        this._memberRemoved(fill.chunkKey, node === undefined || node.isEmpty);
    }

    /**
     * Sets one pipe tile's fill; fraction 0 clears it.
     * @param {number} id
     * @param {number} fluidType
     * @param {number} fraction - fill level in [0, 1]
     * @returns {void}
     */
    setFluid(id, fluidType, fraction) {
        const fill = this._fills.get(id);
        if (fill === undefined) {
            return;
        }
        fill.fluidType = fluidType;
        fill.fraction = fraction;
        this._drawFill(fill);
        this._dirtyChunks.add(fill.chunkKey);
    }

    /**
     * Redraws one fill's wash under the bus, as wide as its fraction: round at the center, an arm to
     * each joined side.
     * @private
     * @param {PipeFillSprite} fill
     * @returns {void}
     */
    _drawFill(fill) {
        const graphics = fill.graphics;
        graphics.clear();
        if (fill.fraction <= 0) {
            return;
        }
        const width = WASH_MIN_WIDTH + (WASH_MAX_WIDTH - WASH_MIN_WIDTH) * Math.min(fill.fraction, 1);
        const centerX = (fill.tileX + 0.5) * TILE_SIZE;
        const centerY = (fill.tileY + 0.5) * TILE_SIZE;
        const half = TILE_SIZE / 2;
        graphics.circle(centerX, centerY, width / 2);
        for (const side of PipeType.getLineSidesAt(this.cache.getPreviewView(), fill.tileX, fill.tileY, Direction.UP, null)) {
            const edgeX = centerX + Direction.dx(side) * half;
            const edgeY = centerY + Direction.dy(side) * half;
            if (Direction.dx(side) === 0) {
                graphics.rect(centerX - width / 2, Math.min(centerY, edgeY), width, half);
            } else {
                graphics.rect(Math.min(centerX, edgeX), centerY - width / 2, half, width);
            }
        }
        graphics.fill(getWashedColor(fluidColor(fill.fluidType)));
    }

    /**
     * Draws every filled pipe's map line in the chunk into its pooled Graphics, in its fluid's color.
     * @param {number} chunkKey
     * @param {Graphics} graphics
     * @returns {void}
     */
    _drawChunkGeometry(chunkKey, graphics) {
        const fills = this._fillsByChunk.get(chunkKey);
        if (fills === undefined) {
            return;
        }
        for (const fill of fills) {
            if (fill.fraction <= 0 || this._isReplacedByPreview(fill)) {
                continue;
            }
            traceMapLine(graphics, fill.tileX, fill.tileY, PipeType.getLineSidesAt(this.cache.getPreviewView(), fill.tileX, fill.tileY, Direction.UP, null));
            strokeMapLines(graphics, fluidColor(fill.fluidType));
        }
    }
}
