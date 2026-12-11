import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {Graphics, GraphicsContext} from "pixi.js";
import {chunkPosition} from "@/common/util.js";
import {TILE_SIZE} from "@/client/constants.js";
import {CHUNK_SIZE} from "@/common/constants.js";
import {ChunkSubscribeEvent, ChunkUnsubscribeEvent} from "@/common/CoreEvents.js";
import {GRID_DOT} from "@/common/schematicPalette.js";

const GRID_DOT_RADIUS = 1.6;

/**
 * The paper's dot at every tile corner, over each subscribed chunk.
 */
export class DotGridLayer extends AbstractDrawLayer {

    constructor() {
        super();
        /**
         * @type {Map<number, Graphics>}
         */
        this._chunks = new Map();
        // Every chunk's dots are the same geometry, shared by all chunk Graphics.
        this._dotContext = new GraphicsContext();
        this._drawDots();
    }

    restyle() {
        this._dotContext.clear();
        this._drawDots();
    }

    get layerIndex() {
        return -10;
    }

    get eventClasses() {
        return [ChunkSubscribeEvent, ChunkUnsubscribeEvent];
    }

    onEvent(event) {
        if (event instanceof ChunkSubscribeEvent) {
            this._addChunk(event.chunkKey);
        } else if (event instanceof ChunkUnsubscribeEvent) {
            this._removeChunk(event.chunkKey);
        }
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _addChunk(chunkKey) {
        if (this._chunks.has(chunkKey)) {
            return;
        }
        const {x, y} = chunkPosition(chunkKey);
        const dots = new Graphics(this._dotContext);
        dots.position.set(x * CHUNK_SIZE * TILE_SIZE, y * CHUNK_SIZE * TILE_SIZE);
        this._chunks.set(chunkKey, dots);
        this.addChild(dots);
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _removeChunk(chunkKey) {
        const dots = this._chunks.get(chunkKey);
        if (dots === undefined) {
            return;
        }
        this.removeChild(dots);
        dots.destroy();
        this._chunks.delete(chunkKey);
    }

    /**
     * Draws a chunk's dots into the shared context, origin-relative; each chunk draws its own top
     * and left edges.
     * @private
     * @returns {void}
     */
    _drawDots() {
        for (let tileY = 0; tileY < CHUNK_SIZE; tileY += 1) {
            for (let tileX = 0; tileX < CHUNK_SIZE; tileX += 1) {
                this._dotContext.circle(tileX * TILE_SIZE, tileY * TILE_SIZE, GRID_DOT_RADIUS);
            }
        }
        this._dotContext.fill(GRID_DOT.color);
    }
}
