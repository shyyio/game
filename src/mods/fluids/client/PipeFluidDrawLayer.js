import {
    AbstractChunkedDrawLayer,
    Graphics,
    TILE_SIZE,
    DIRECTIONS,
    BUS_LINE_WIDTH,
    EMPTY,
    getWashedColor,
    Direction,
    getOrAdd,
    removeFromGroup,
    traceMapLine,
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
        /** @type {Direction[]} */
        this.sides = [];
        // Whether anything it may join changed since the sides were resolved.
        this.areSidesStale = true;
        this.graphics = new Graphics();
    }
}

/**
 * Fluid-fill overlay per pipe tile, off the shared cache; the derived ObjectDrawLayer draws the
 * sprites, this layer only the fill of each one's network.
 */
export class PipeFluidDrawLayer extends AbstractChunkedDrawLayer {

    /**
     * @param {PipeNetworkCache} networks
     */
    constructor(networks) {
        super();
        this._networks = networks;
        // Whether a network changed since the last tick.
        this._areLevelsStale = false;
        /**
         * The chunks that mounted or hold a fill with stale sides since the last tick.
         * @type {Set<number>}
         */
        this._staleFillChunks = new Set();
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
     * @returns {void}
     */
    markLevelsStale() {
        this._areLevelsStale = true;
    }

    tick(frame, deltaMS, visibleChunks) {
        for (const chunkKey of this._mounted) {
            if (this._areLevelsStale || this._staleFillChunks.has(chunkKey)) {
                this._rebuildFills(chunkKey);
            }
        }
        this._areLevelsStale = false;
        this._staleFillChunks.clear();
        super.tick(frame, deltaMS, visibleChunks);
    }

    _onChunkMounted(chunkKey) {
        this._staleFillChunks.add(chunkKey);
        super._onChunkMounted(chunkKey);
    }

    /**
     * Mirrors a set pipe entry into an empty fill graphic.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheSet(entry) {
        this._markSidesStaleAround([entry]);
        if (!isPipeType(entry.data.type)) {
            return;
        }
        this.removePipe(entry.id);
        const fill = new PipeFillSprite(entry.id, entry.tileX, entry.tileY, entry.chunkKey);
        fill.graphics.visible = !this._isReplacedByPreview(fill);
        this._fills.set(entry.id, fill);
        this._staleFillChunks.add(fill.chunkKey);
        getOrAdd(this._fillsByChunk, fill.chunkKey, () => new Set()).add(fill);
        this._node(fill.chunkKey).sprites.addChild(fill.graphics);
        this._memberAdded(fill.chunkKey);
    }

    /**
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheRemove(entry) {
        this._markSidesStaleAround([entry]);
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
        this._markSidesStaleAround([
            ...previous.getPlacedEntries(),
            ...preview.getPlacedEntries(),
            ...previous.getReplacedEntries(),
            ...preview.getReplacedEntries(),
        ]);
        for (const id of [...previous.getReplacedIds(), ...preview.getReplacedIds()]) {
            const fill = this._fills.get(id);
            if (fill !== undefined) {
                fill.graphics.visible = !this._isReplacedByPreview(fill);
                this._dirtyChunks.add(fill.chunkKey);
            }
        }
    }

    /**
     * Marks the sides of the pipes on and beside the entries' cells stale.
     * @private
     * @param {(CacheEntry|ObjectPreviewEntry)[]} entries
     * @returns {void}
     */
    _markSidesStaleAround(entries) {
        for (const cell of entries.flatMap(entry => entry.cells)) {
            this._markSidesStaleAt(cell.x, cell.y);
            for (const side of DIRECTIONS) {
                this._markSidesStaleAt(cell.x + Direction.dx(side), cell.y + Direction.dy(side));
            }
        }
    }

    /**
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    _markSidesStaleAt(tileX, tileY) {
        const pipe = this.cache.getObjectByTypeAtOrNull(tileX, tileY, PipeType);
        if (pipe === null || !this._fills.has(pipe.id)) {
            return;
        }
        const fill = this._fills.get(pipe.id);
        fill.areSidesStale = true;
        this._staleFillChunks.add(fill.chunkKey);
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
     * Brings a chunk's fills up to date with their networks and neighbors, redrawing those that
     * changed.
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _rebuildFills(chunkKey) {
        const fills = this._fillsByChunk.get(chunkKey);
        if (fills === undefined) {
            return;
        }
        for (const fill of fills) {
            const {fluidType, fraction} = this._networks.getFillByPipeId(fill.id);
            let sides = fill.sides;
            if (fill.areSidesStale) {
                fill.areSidesStale = false;
                sides = PipeType.getLineSidesAt(this.cache.getPreviewView(), fill.tileX, fill.tileY, Direction.UP, null);
            }
            const isUnchanged = fluidType === fill.fluidType && fraction === fill.fraction && sides.join() === fill.sides.join();
            if (isUnchanged) {
                continue;
            }
            fill.fluidType = fluidType;
            fill.fraction = fraction;
            fill.sides = sides;
            this._drawFill(fill);
            this._dirtyChunks.add(chunkKey);
        }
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
        for (const side of fill.sides) {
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
            traceMapLine(graphics, fill.tileX, fill.tileY, fill.sides);
            graphics.fill(fluidColor(fill.fluidType));
        }
    }
}
