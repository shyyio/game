import {BufferImageSource, Container, Graphics, Sprite, Texture} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {CHUNK_PX, TILE_SIZE, ViewMode} from "@/client/constants.js";
import {CHUNK_SIZE} from "@/common/constants.js";
import {RESOURCE_PATCH} from "@/common/schematicPalette.js";
import {getResourceIconTextureName, getResourceMarkerTextureName, RESOURCE_MARKER_SIZE} from "@/client/schematic/resourceIconTextures.js";
import {chunkKeyAt, chunkOrigin, chunkPosition, REGION_HALF} from "@/common/util.js";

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
// Drawing time per frame, so a zoom out to the overworld fills in without a hitch.
const MOUNT_BUDGET_MS = 6;
// The side of the square of chunks baked into one overworld image, at a pixel per tile.
const BLOCK_CHUNKS = 4;
const BLOCK_TILES = BLOCK_CHUNKS * CHUNK_SIZE;
const BLOCK_PX = BLOCK_CHUNKS * CHUNK_PX;
const RGBA_CHANNELS = 4;
const RGBA_OPAQUE = 0xff;
const RGB_BYTE = 0xff;
const RGB_RED_SHIFT = 16;
const RGB_GREEN_SHIFT = 8;
// A map marker's side on screen, whatever the zoom.
const MARKER_SCREEN_SIZE = 28;

/**
 * The resource patches round the viewport: at world zoom a pixel-wide dashed outline round each with its icon
 * at the centroid, at map zoom a filled patch with a pixel-wide border and a haloed marker of fixed screen
 * size, in the overworld images baked per block of chunks. Patches come from the seed, so the layer draws in every view mode without
 * chunk subscriptions.
 */
export class ResourcePatchDrawLayer extends AbstractDrawLayer {

    /**
     * @param {ResourcePatchIndex} resourcePatches
     */
    constructor(resourcePatches) {
        super();
        this._resourcePatches = resourcePatches;
        /**
         * Each drawn chunk's node, or in the overworld each drawn block's, by its first chunk.
         * @type {Map<number, Container>}
         */
        this._nodeByChunkKey = new Map();
        /**
         * @type {Map<number, Sprite[]>}
         */
        this._markersByChunkKey = new Map();
        this._viewMode = ViewMode.WORLD;
        this._markerScale = 1;
        /**
         * Each drawn overworld block's baked image, by its first chunk.
         * @type {Map<number, Texture>}
         */
        this._bakedTextureByChunkKey = new Map();
        /**
         * Baked images taken off the stage since the last tick.
         * @type {Texture[]}
         */
        this._unmountedTextures = [];
        /**
         * Baked images off the stage through a whole render, so no batch binds them any more.
         * @type {Texture[]}
         */
        this._unboundTextures = [];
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
     * Visible in every mode; filled past world zoom.
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this.visible = true;
        if (mode !== this._viewMode) {
            this._viewMode = mode;
            this._unmountChunks();
        }
    }

    tick(frame, deltaMS, visibleChunks) {
        this._destroyUnmountedTextures();
        this._rescaleMarkers();
        const unitChunks = this._viewMode === ViewMode.OVERWORLD ? BLOCK_CHUNKS : 1;
        const unitPx = unitChunks * CHUNK_PX;
        const regionFirstUnit = -REGION_HALF / unitChunks;
        const regionLastUnit = REGION_HALF / unitChunks - 1;
        const left = Math.max(Math.floor(this.viewport.left / unitPx) - CHUNK_MARGIN, regionFirstUnit);
        const top = Math.max(Math.floor(this.viewport.top / unitPx) - CHUNK_MARGIN, regionFirstUnit);
        const right = Math.min(Math.floor(this.viewport.right / unitPx) + CHUNK_MARGIN, regionLastUnit);
        const bottom = Math.min(Math.floor(this.viewport.bottom / unitPx) + CHUNK_MARGIN, regionLastUnit);
        const windowKey = `${left};${top};${right};${bottom}`;
        if (windowKey === this._drawnWindowKey) {
            return;
        }
        for (const chunkKey of Array.from(this._nodeByChunkKey.keys())) {
            const position = chunkPosition(chunkKey);
            const unitX = position.x / unitChunks;
            const unitY = position.y / unitChunks;
            if (unitX < left || unitX > right || unitY < top || unitY > bottom) {
                this._unmountChunk(chunkKey);
            }
        }
        const deadline = performance.now() + MOUNT_BUDGET_MS;
        for (let unitY = top; unitY <= bottom; unitY++) {
            for (let unitX = left; unitX <= right; unitX++) {
                const chunkKey = chunkKeyAt(unitX * unitChunks * CHUNK_SIZE, unitY * unitChunks * CHUNK_SIZE);
                if (!this._nodeByChunkKey.has(chunkKey)) {
                    if (performance.now() > deadline) {
                        this._drawnWindowKey = null;
                        return;
                    }
                    this._mountUnit(chunkKey);
                }
            }
        }
        this._drawnWindowKey = windowKey;
    }

    /**
     * @private
     * @returns {void}
     */
    _destroyUnmountedTextures() {
        for (const texture of this._unboundTextures) {
            texture.destroy(true);
        }
        this._unboundTextures = this._unmountedTextures;
        this._unmountedTextures = [];
    }

    /**
     * Draws a chunk, or in the overworld the block it starts.
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _mountUnit(chunkKey) {
        if (this._viewMode === ViewMode.OVERWORLD) {
            this._mountBlock(chunkKey);
        } else {
            this._mountChunk(chunkKey);
        }
    }

    /**
     * Bakes the block of chunks into one image, a pixel per tile: border tiles solid, the rest faint.
     * @private
     * @param {number} chunkKey the block's first chunk
     * @returns {void}
     */
    _mountBlock(chunkKey) {
        const origin = chunkOrigin(chunkKey);
        const patches = new Set();
        for (let chunkY = 0; chunkY < BLOCK_CHUNKS; chunkY++) {
            for (let chunkX = 0; chunkX < BLOCK_CHUNKS; chunkX++) {
                for (const patch of this._resourcePatches.getPatchesByChunkKey(chunkKeyAt(origin.x + chunkX * CHUNK_SIZE, origin.y + chunkY * CHUNK_SIZE))) {
                    patches.add(patch);
                }
            }
        }
        const color = RESOURCE_PATCH.color;
        const red = (color >> RGB_RED_SHIFT) & RGB_BYTE;
        const green = (color >> RGB_GREEN_SHIFT) & RGB_BYTE;
        const blue = color & RGB_BYTE;
        const fillAlpha = Math.round(MAP_FILL_ALPHA * RGBA_OPAQUE);
        const pixels = new Uint8Array(BLOCK_TILES * BLOCK_TILES * RGBA_CHANNELS);
        for (const patch of patches) {
            for (const tile of patch.tiles) {
                const blockTileX = tile.x - origin.x;
                const blockTileY = tile.y - origin.y;
                const isInBlock = blockTileX >= 0 && blockTileY >= 0 && blockTileX < BLOCK_TILES && blockTileY < BLOCK_TILES;
                if (isInBlock) {
                    const pixel = (blockTileY * BLOCK_TILES + blockTileX) * RGBA_CHANNELS;
                    const alpha = isBorderTile(patch, tile) ? RGBA_OPAQUE : fillAlpha;
                    pixels[pixel] = red;
                    pixels[pixel + 1] = green;
                    pixels[pixel + 2] = blue;
                    pixels[pixel + 3] = alpha;
                }
            }
        }
        const source = new BufferImageSource({
            resource: pixels,
            width: BLOCK_TILES,
            height: BLOCK_TILES,
            scaleMode: "nearest",
            alphaMode: "premultiply-alpha-on-upload",
        });
        const node = new Container();
        const texture = new Texture({source});
        this._bakedTextureByChunkKey.set(chunkKey, texture);
        const image = node.addChild(new Sprite(texture));
        image.position.set(origin.x * TILE_SIZE, origin.y * TILE_SIZE);
        image.scale.set(TILE_SIZE);
        this._nodeByChunkKey.set(chunkKey, node);
        this._patchLayer.addChild(node);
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
                    const icon = node.addChild(new Sprite(this.textureCache.get(getResourceIconTextureName(patch.resourceType))));
                    icon.anchor.set(0.5);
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
        if (this._bakedTextureByChunkKey.has(chunkKey)) {
            this._unmountedTextures.push(this._bakedTextureByChunkKey.get(chunkKey));
            this._bakedTextureByChunkKey.delete(chunkKey);
        }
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
 * @param {ResourcePatchEntry} patch
 * @param {Point} tile one of its tiles
 * @returns {boolean} whether a side of the tile borders a tile off the patch
 */
function isBorderTile(patch, tile) {
    for (const [sideX, sideY] of NEIGHBOR_SIDES) {
        if (!patch.hasTileAt(tile.x + sideX, tile.y + sideY)) {
            return true;
        }
    }
    return false;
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
