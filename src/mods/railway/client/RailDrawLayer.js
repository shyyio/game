import {
    AbstractDrawLayer, CHUNK_SIZE, Container, Graphics, TILE_SIZE, ViewMode, chunkKeyAt,
} from "@spup/sdk/client";
import {RAIL} from "../common/railPalette.js";

// Above the resource patches, under everything standing on the ground.
export const RAIL_LAYER_INDEX = 2;
const RAIL_LINE_WIDTH = 8;
// Chunks drawn per frame, so a fast pan never hitches.
const MOUNT_CHUNKS_PER_FRAME = 4;
// The road passing under a bridge stops this far, in tiles, from the junction's center.
const BRIDGE_GAP_TILES = 2.8;
// A bridge parapet's distance from the junction's center across the upper road, its half length
// along it, and how far its ends flare out.
const BRIDGE_EDGE_TILES = 2.2;
const BRIDGE_HALF_TILES = 3.4;
const BRIDGE_FLARE_TILES = 1.1;
// Past world zoom the lines drawn change only as the view crosses into another block of this side.
const BLOCK_TILES = 8 * CHUNK_SIZE;
const BLOCK_PX = BLOCK_TILES * TILE_SIZE;

/**
 * One line drawn past world zoom, midway between a pair of tracks or moves, and the box it lies in, in tiles.
 */
class RailLineEntry {

    /**
     * @param {RailPoint[]} points
     */
    constructor(points) {
        this.points = points;
        this.left = points.reduce((left, [x]) => Math.min(left, x), Infinity);
        this.top = points.reduce((top, [, y]) => Math.min(top, y), Infinity);
        this.right = points.reduce((right, [x]) => Math.max(right, x), -Infinity);
        this.bottom = points.reduce((bottom, [, y]) => Math.max(bottom, y), -Infinity);
    }
}

/**
 * The seed's rail network: at world zoom each visible chunk's tracks, junction moves and bridges
 * at their width, past it pixel-wide lines near the view, rounded on
 * the map and square in the overworld.
 */
export class RailDrawLayer extends AbstractDrawLayer {

    constructor() {
        super();
        /**
         * @type {RailNetworkIndex|null}
         */
        this._rails = null;
        /**
         * @type {RailLineEntry[]}
         */
        this._mapLines = [];
        /**
         * @type {RailLineEntry[]}
         */
        this._overworldLines = [];
        this._viewMode = ViewMode.WORLD;
        /**
         * @type {Map<number, Graphics>}
         */
        this._nodeByChunkKey = new Map();
        this._chunkLayer = this.addChild(new Container());
        /**
         * The lines near a view past world zoom; null at world zoom.
         * @type {Graphics|null}
         */
        this._overview = null;
        // The block window the overview covers.
        this._drawnWindowKey = null;
        /**
         * The visible chunks last drawn; null while some are left to draw.
         * @type {Set<number>|null}
         */
        this._drawnChunks = null;
    }

    get layerIndex() {
        return RAIL_LAYER_INDEX;
    }

    /**
     * Swaps in the network of a newly known seed, or null while none is known.
     * @param {RailNetworkIndex|null} rails
     * @returns {void}
     */
    setRails(rails) {
        this._rails = rails;
        this._mapLines = [];
        this._overworldLines = [];
        if (rails !== null) {
            this._mapLines = rails.buildCenterlines().map(points => new RailLineEntry(points));
            this._overworldLines = rails.buildSquareCenterlines().map(points => new RailLineEntry(points));
        }
        this._unmountAll();
    }

    /**
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this.visible = true;
        if (mode !== this._viewMode) {
            this._viewMode = mode;
            this._unmountAll();
        }
    }

    restyle() {
        this._unmountAll();
    }

    tick(frame, deltaMS, visibleChunks) {
        if (this._rails === null) {
            return;
        }
        if (this._viewMode === ViewMode.WORLD) {
            this._mountVisibleChunks(visibleChunks);
        } else if (this._viewMode === ViewMode.MAP) {
            this._mountVisibleLines(this._mapLines);
        } else {
            this._mountVisibleLines(this._overworldLines);
        }
    }

    /**
     * @private
     * @param {RailLineEntry[]} lines
     * @returns {void}
     */
    _mountVisibleLines(lines) {
        const left = Math.floor(this.viewport.left / BLOCK_PX) * BLOCK_TILES;
        const top = Math.floor(this.viewport.top / BLOCK_PX) * BLOCK_TILES;
        const right = Math.ceil(this.viewport.right / BLOCK_PX) * BLOCK_TILES;
        const bottom = Math.ceil(this.viewport.bottom / BLOCK_PX) * BLOCK_TILES;
        const windowKey = `${left};${top};${right};${bottom}`;
        if (windowKey === this._drawnWindowKey) {
            return;
        }
        this._unmountOverview();
        const visibleLines = lines.filter(line => line.right >= left && line.left <= right && line.bottom >= top && line.top <= bottom);
        this._overview = this.addChild(new Graphics());
        drawMapLines(this._overview, visibleLines.map(line => line.points));
        this._drawnWindowKey = windowKey;
    }

    /**
     * @private
     * @param {Set<number>} visibleChunks
     * @returns {void}
     */
    _mountVisibleChunks(visibleChunks) {
        // A settled viewport hands back the same instance every frame.
        if (visibleChunks === this._drawnChunks) {
            return;
        }
        for (const chunkKey of Array.from(this._nodeByChunkKey.keys())) {
            if (!visibleChunks.has(chunkKey)) {
                this._unmountChunk(chunkKey);
            }
        }
        let mounted = 0;
        for (const chunkKey of visibleChunks) {
            if (this._nodeByChunkKey.has(chunkKey)) {
                continue;
            }
            if (mounted === MOUNT_CHUNKS_PER_FRAME) {
                this._drawnChunks = null;
                return;
            }
            const node = this._chunkLayer.addChild(this._drawChunk(chunkKey));
            this._nodeByChunkKey.set(chunkKey, node);
            mounted += 1;
        }
        this._drawnChunks = visibleChunks;
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {Graphics}
     */
    _drawChunk(chunkKey) {
        const graphics = new Graphics();
        for (const rail of this._rails.getRailsByChunkKey(chunkKey)) {
            if (rail.isUnderBridge) {
                const junction = this._rails.junctions[rail.junctionId];
                drawOutsideRadius(graphics, rail.points, junction, BRIDGE_GAP_TILES);
            } else {
                drawPolyline(graphics, rail.points);
            }
        }
        for (const junction of this._rails.getJunctionsByChunkKey(chunkKey)) {
            if (junction.isBridge && chunkKeyAt(Math.floor(junction.x), Math.floor(junction.y)) === chunkKey) {
                drawParapets(graphics, junction);
            }
        }
        strokeRails(graphics, RAIL.color);
        return graphics;
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _unmountChunk(chunkKey) {
        const node = this._nodeByChunkKey.get(chunkKey);
        this._chunkLayer.removeChild(node);
        node.destroy();
        this._nodeByChunkKey.delete(chunkKey);
    }

    /**
     * @private
     * @returns {void}
     */
    _unmountAll() {
        for (const chunkKey of Array.from(this._nodeByChunkKey.keys())) {
            this._unmountChunk(chunkKey);
        }
        this._unmountOverview();
        this._drawnWindowKey = null;
        this._drawnChunks = null;
    }

    /**
     * @private
     * @returns {void}
     */
    _unmountOverview() {
        if (this._overview !== null) {
            this.removeChild(this._overview);
            this._overview.destroy();
            this._overview = null;
        }
    }
}

/**
 * Draws lines a pixel wide, as rails show past world zoom.
 * @param {Graphics} graphics
 * @param {RailPoint[][]} lines
 * @returns {void}
 */
export function drawMapLines(graphics, lines) {
    if (lines.length === 0) {
        return;
    }
    for (const line of lines) {
        drawPolyline(graphics, line);
    }
    graphics.stroke({color: RAIL.color, pixelLine: true});
}

/**
 * Draws lines at the rails' width.
 * @param {Graphics} graphics
 * @param {RailPoint[][]} lines
 * @param {number} color
 * @returns {void}
 */
export function drawRailLines(graphics, lines, color) {
    if (lines.length === 0) {
        return;
    }
    for (const line of lines) {
        drawPolyline(graphics, line);
    }
    strokeRails(graphics, color);
}

/**
 * @param {Graphics} graphics
 * @param {number} color
 * @returns {void}
 */
function strokeRails(graphics, color) {
    graphics.stroke({width: RAIL_LINE_WIDTH, color, cap: "round", join: "round"});
}

/**
 * @param {Graphics} graphics
 * @param {RailPoint[]} points in tiles
 * @returns {void}
 */
function drawPolyline(graphics, points) {
    graphics.moveTo(points[0][0] * TILE_SIZE, points[0][1] * TILE_SIZE);
    for (let k = 1; k < points.length; k++) {
        graphics.lineTo(points[k][0] * TILE_SIZE, points[k][1] * TILE_SIZE);
    }
}

/**
 * The parts of a polyline farther than a radius from a junction's center.
 * @param {Graphics} graphics
 * @param {RailPoint[]} points in tiles
 * @param {RailJunctionEntry} junction
 * @param {number} radius in tiles
 * @returns {void}
 */
function drawOutsideRadius(graphics, points, junction, radius) {
    let isDrawing = false;
    for (const [x, y] of points) {
        const isOutside = Math.hypot(x - junction.x, y - junction.y) > radius;
        if (isOutside && isDrawing) {
            graphics.lineTo(x * TILE_SIZE, y * TILE_SIZE);
        } else if (isOutside) {
            graphics.moveTo(x * TILE_SIZE, y * TILE_SIZE);
        }
        isDrawing = isOutside;
    }
}

/**
 * The two walls along a bridge's upper road, their ends flared out like a map's bridge sign.
 * @param {Graphics} graphics
 * @param {RailJunctionEntry} junction
 * @returns {void}
 */
function drawParapets(graphics, junction) {
    let alongX = 0;
    let alongY = 1;
    if (junction.isOverHorizontal) {
        alongX = 1;
        alongY = 0;
    }
    const acrossX = alongY;
    const acrossY = alongX;
    for (const side of [-1, 1]) {
        const offset = side * BRIDGE_EDGE_TILES;
        const flare = side * BRIDGE_FLARE_TILES;
        const points = [
            [-BRIDGE_HALF_TILES - BRIDGE_FLARE_TILES, offset + flare],
            [-BRIDGE_HALF_TILES, offset],
            [BRIDGE_HALF_TILES, offset],
            [BRIDGE_HALF_TILES + BRIDGE_FLARE_TILES, offset + flare],
        ];
        drawPolyline(graphics, points.map(([along, across]) => [
            junction.x + along * alongX + across * acrossX,
            junction.y + along * alongY + across * acrossY,
        ]));
    }
}
