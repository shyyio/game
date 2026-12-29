import {Container, Graphics, Sprite} from "pixi.js";
import {StampSprite} from "@/client/stamps/StampSprite.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {CHUNK_PX, TILE_SIZE, ViewMode} from "@/client/constants.js";
import {CHUNK_SIZE} from "@/common/constants.js";
import {RESOURCE_PATCH} from "@/common/schematicPalette.js";
import {getResourceIconArtName, getResourceMarkerTextureName, RESOURCE_MARKER_SIZE} from "@/client/schematic/resourceIconTextures.js";
import {chunkKeyAt, chunkPosition, REGION_HALF} from "@/common/util.js";

// Above the grid, under everything standing on the ground.
const RESOURCE_PATCH_LAYER_INDEX = 1;
const NEIGHBOR_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/**
 * How a patch outline's dashes run along each tile edge.
 */
class DashStyleDefinition {

    /**
     * @param {number} length
     * @param {number} dashesPerEdge
     */
    constructor(length, dashesPerEdge) {
        this.length = length;
        this.stride = TILE_SIZE / dashesPerEdge;
        // Centers each tile edge's dashes, so corners meet in a gap.
        this.offset = (this.stride - length) / 2;
    }
}

const DASH_STYLE_WORLD = new DashStyleDefinition(10, 4);
const MAP_FILL_ALPHA = 0.35;
// Chunks drawn past each viewport edge, so a pan meets them already drawn.
const CHUNK_MARGIN = 1;
// Drawing time per frame, so a zoom out fills in without a hitch.
const MOUNT_BUDGET_MS = 6;
// A map marker's side on screen, whatever the zoom.
const MARKER_SCREEN_SIZE = 28;

/**
 * The resource patches round the viewport: at world zoom a pixel-wide dashed outline round each with its icon
 * at the centroid, at map zoom a filled patch with a pixel-wide border and a haloed marker of fixed screen
 * size. Patches come from the seed, so the layer draws without chunk subscriptions.
 */
export class ResourcePatchDrawLayer extends AbstractDrawLayer {

    /**
     * @param {ResourcePatchIndex} resourcePatches
     */
    constructor(resourcePatches) {
        super();
        this._resourcePatches = resourcePatches;
        /**
         * @type {Map<number, Container>}
         */
        this._nodeByChunkKey = new Map();
        /**
         * @type {Map<number, Sprite[]>}
         */
        this._markersByChunkKey = new Map();
        this._viewMode = ViewMode.WORLD;
        this._markerScale = 1;
        this._patchLayer = this.addChild(new Container());
        // Above every chunk's patches, so no neighbor's fill covers a marker.
        this._markerLayer = this.addChild(new Container());
        // The chunk window last drawn, as "left;top;right;bottom"; null when it has chunks left to draw.
        this._drawnWindowKey = null;
    }

    get layerIndex() {
        return RESOURCE_PATCH_LAYER_INDEX;
    }

    /**
     * Visible up to map zoom; filled past world zoom.
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this.visible = mode !== ViewMode.OVERWORLD;
        if (mode !== this._viewMode) {
            this._viewMode = mode;
            this._unmountChunks();
        }
    }

    tick(frame, deltaMS, visibleChunks) {
        if (this._viewMode === ViewMode.OVERWORLD) {
            return;
        }
        this._rescaleMarkers();
        const left = Math.max(Math.floor(this.viewport.left / CHUNK_PX) - CHUNK_MARGIN, -REGION_HALF);
        const top = Math.max(Math.floor(this.viewport.top / CHUNK_PX) - CHUNK_MARGIN, -REGION_HALF);
        const right = Math.min(Math.floor(this.viewport.right / CHUNK_PX) + CHUNK_MARGIN, REGION_HALF - 1);
        const bottom = Math.min(Math.floor(this.viewport.bottom / CHUNK_PX) + CHUNK_MARGIN, REGION_HALF - 1);
        const windowKey = `${left};${top};${right};${bottom}`;
        if (windowKey === this._drawnWindowKey) {
            return;
        }
        for (const chunkKey of Array.from(this._nodeByChunkKey.keys())) {
            const position = chunkPosition(chunkKey);
            if (position.x < left || position.x > right || position.y < top || position.y > bottom) {
                this._unmountChunk(chunkKey);
            }
        }
        const deadline = performance.now() + MOUNT_BUDGET_MS;
        for (let chunkY = top; chunkY <= bottom; chunkY++) {
            for (let chunkX = left; chunkX <= right; chunkX++) {
                const chunkKey = chunkKeyAt(chunkX * CHUNK_SIZE, chunkY * CHUNK_SIZE);
                if (!this._nodeByChunkKey.has(chunkKey)) {
                    if (performance.now() > deadline) {
                        this._drawnWindowKey = null;
                        return;
                    }
                    this._mountChunk(chunkKey);
                }
            }
        }
        this._drawnWindowKey = windowKey;
    }

    /**
     * Keeps every marker at its screen size through a zoom.
     * @private
     * @returns {void}
     */
    _rescaleMarkers() {
        const markerScale = MARKER_SCREEN_SIZE / (RESOURCE_MARKER_SIZE * this.viewport.scale.x);
        if (markerScale === this._markerScale) {
            return;
        }
        this._markerScale = markerScale;
        for (const markers of this._markersByChunkKey.values()) {
            for (const marker of markers) {
                marker.scale.set(markerScale);
            }
        }
    }

    /**
     * Swaps in the patches of a newly known seed.
     * @param {ResourcePatchIndex} resourcePatches
     * @returns {void}
     */
    setResourcePatches(resourcePatches) {
        this._resourcePatches = resourcePatches;
        this._unmountChunks();
    }

    restyle() {
        this._unmountChunks();
    }

    /**
     * Drops every drawn chunk; the next ticks draw them again.
     * @private
     * @returns {void}
     */
    _unmountChunks() {
        for (const chunkKey of Array.from(this._nodeByChunkKey.keys())) {
            this._unmountChunk(chunkKey);
        }
        this._drawnWindowKey = null;
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _mountChunk(chunkKey) {
        const node = new Container();
        const graphics = node.addChild(new Graphics());
        const patches = this._resourcePatches.getPatchesByChunkKey(chunkKey);
        if (this._viewMode === ViewMode.WORLD) {
            for (const patch of patches) {
                drawDashedOutline(graphics, patch, chunkKey, DASH_STYLE_WORLD);
                if (chunkKeyAt(patch.iconTileX, patch.iconTileY) === chunkKey) {
                    const icon = node.addChild(new StampSprite());
                    icon.setArt(this.stampCache, getResourceIconArtName(patch.resourceType));
                    icon.position.set(patch.iconTileX * TILE_SIZE, patch.iconTileY * TILE_SIZE);
                }
            }
            graphics.stroke({color: RESOURCE_PATCH.color, pixelLine: true});
        } else {
            for (const patch of patches) {
                drawFill(graphics, patch, chunkKey);
            }
            graphics.fill({color: RESOURCE_PATCH.color, alpha: MAP_FILL_ALPHA});
            for (const patch of patches) {
                drawBorder(graphics, patch, chunkKey);
            }
            graphics.stroke({color: RESOURCE_PATCH.color, pixelLine: true});
        }
        if (this._viewMode === ViewMode.MAP) {
            this._markersByChunkKey.set(chunkKey, this._mountMarkers(patches, chunkKey));
        }
        this._nodeByChunkKey.set(chunkKey, node);
        this._patchLayer.addChild(node);
    }

    /**
     * @private
     * @param {ResourcePatchEntry[]} patches
     * @param {number} chunkKey
     * @returns {Sprite[]} a marker at the icon of each patch whose icon lies in the chunk
     */
    _mountMarkers(patches, chunkKey) {
        const markers = [];
        for (const patch of patches.filter(chunkPatch => chunkKeyAt(chunkPatch.iconTileX, chunkPatch.iconTileY) === chunkKey)) {
            const marker = this._markerLayer.addChild(new Sprite(this.textureCache.get(getResourceMarkerTextureName(patch.resourceType))));
            marker.anchor.set(0.5);
            marker.scale.set(this._markerScale);
            marker.position.set(patch.iconTileX * TILE_SIZE, patch.iconTileY * TILE_SIZE);
            markers.push(marker);
        }
        return markers;
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _unmountChunk(chunkKey) {
        const node = this._nodeByChunkKey.get(chunkKey);
        this._patchLayer.removeChild(node);
        node.destroy({children: true});
        this._nodeByChunkKey.delete(chunkKey);
        if (this._markersByChunkKey.has(chunkKey)) {
            for (const marker of this._markersByChunkKey.get(chunkKey)) {
                this._markerLayer.removeChild(marker);
                marker.destroy();
            }
            this._markersByChunkKey.delete(chunkKey);
        }
    }
}

/**
 * A square per patch tile in the chunk.
 * @param {Graphics} graphics
 * @param {ResourcePatchEntry} patch
 * @param {number} chunkKey
 * @returns {void}
 */
function drawFill(graphics, patch, chunkKey) {
    for (const tile of patch.tiles.filter(patchTile => chunkKeyAt(patchTile.x, patchTile.y) === chunkKey)) {
        graphics.rect(tile.x * TILE_SIZE, tile.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
}

/**
 * A line along every patch tile edge in the chunk that borders a tile off the patch.
 * @param {Graphics} graphics
 * @param {ResourcePatchEntry} patch
 * @param {number} chunkKey
 * @returns {void}
 */
function drawBorder(graphics, patch, chunkKey) {
    for (const tile of patch.tiles.filter(patchTile => chunkKeyAt(patchTile.x, patchTile.y) === chunkKey)) {
        for (const [sideX, sideY] of NEIGHBOR_SIDES) {
            if (!patch.hasTileAt(tile.x + sideX, tile.y + sideY)) {
                // The edge's corners: the far side of the tile when the side points down or right.
                const fromX = (tile.x + Math.max(sideX, 0)) * TILE_SIZE;
                const fromY = (tile.y + Math.max(sideY, 0)) * TILE_SIZE;
                graphics.moveTo(fromX, fromY).lineTo(fromX + Math.abs(sideY) * TILE_SIZE, fromY + Math.abs(sideX) * TILE_SIZE);
            }
        }
    }
}

/**
 * Dashes along every patch tile edge in the chunk that borders a tile off the patch.
 * @param {Graphics} graphics
 * @param {ResourcePatchEntry} patch
 * @param {number} chunkKey
 * @param {DashStyleDefinition} dashStyle
 * @returns {void}
 */
function drawDashedOutline(graphics, patch, chunkKey, dashStyle) {
    for (const tile of patch.tiles.filter(patchTile => chunkKeyAt(patchTile.x, patchTile.y) === chunkKey)) {
        const left = tile.x * TILE_SIZE;
        const top = tile.y * TILE_SIZE;
        for (const [sideX, sideY] of NEIGHBOR_SIDES) {
            if (!patch.hasTileAt(tile.x + sideX, tile.y + sideY)) {
                const isHorizontal = sideY !== 0;
                // The edge's own line: the far side of the tile when the side points down or right.
                const edgeX = left + Math.max(sideX, 0) * TILE_SIZE;
                const edgeY = top + Math.max(sideY, 0) * TILE_SIZE;
                for (let offset = dashStyle.offset; offset < TILE_SIZE; offset += dashStyle.stride) {
                    if (isHorizontal) {
                        graphics.moveTo(left + offset, edgeY).lineTo(left + offset + dashStyle.length, edgeY);
                    } else {
                        graphics.moveTo(edgeX, top + offset).lineTo(edgeX, top + offset + dashStyle.length);
                    }
                }
            }
        }
    }
}
