import {CHUNK_SIZE} from "@/common/constants.js";
import {chunkKeyAt, chunkOrigin, tileKeyAt, REGION_HALF} from "@/common/util.js";
import {NoiseChannel} from "@/common/NoiseChannel.js";
import {tileHash} from "@/common/WorldNoise.js";

// The side of the square cell each generated patch stays inside.
export const RESOURCE_PATCH_CELL_TILES = 24;
// Wobbles a patch's edge off the circle around its site.
export const PATCH_SHAPE_CHANNEL = new NoiseChannel("patchShape", 0.3);
const PATCH_RADIUS_MIN = 1.3;
const PATCH_RADIUS_MAX = 2.4;
// How far the shape noise pushes the edge, as a fraction of the radius either way.
const PATCH_WOBBLE = 0.4;
// The farthest a patch tile lies from its site, so a site this far inside its cell keeps the patch in.
const PATCH_REACH = Math.ceil(PATCH_RADIUS_MAX * (1 + PATCH_WOBBLE));
const PATCH_SITE_SPAN = RESOURCE_PATCH_CELL_TILES - 2 * PATCH_REACH;
// The square round a site holding its patch and the ring of tiles past it.
const SITE_SQUARE_HALF = PATCH_REACH + 1;
const SITE_SQUARE_SIDE = 2 * SITE_SQUARE_HALF + 1;
const SITE_SQUARE_AREA = SITE_SQUARE_SIDE * SITE_SQUARE_SIDE;
// Out of HASH_BYTE + 1, the cells that grow a patch.
const PATCH_CELL_CHANCE = 110;
const PATCH_TILES_MIN = 3;
// One patch in this many takes a resource other than its terrain's.
const PATCH_STRAY_ODDS = 200;
const HASH_BYTE = 0xff;
const REGION_FIRST_TILE = -REGION_HALF * CHUNK_SIZE;
const REGION_LAST_TILE = REGION_HALF * CHUNK_SIZE - 1;
// The first and last cells wholly inside the region.
const CELL_FIRST = Math.ceil(REGION_FIRST_TILE / RESOURCE_PATCH_CELL_TILES);
const CELL_LAST = Math.floor((REGION_LAST_TILE + 1) / RESOURCE_PATCH_CELL_TILES) - 1;
// Cells either side of the origin that the region touches.
const CELL_HALF = -Math.floor(REGION_FIRST_TILE / RESOURCE_PATCH_CELL_TILES);
const CELL_SPAN = 2 * CELL_HALF;
const NEIGHBOR_OFFSETS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// From a tile's corner to its center.
const TILE_CENTER = 0.5;
// The side of the square a patch's icon covers.
export const RESOURCE_ICON_TILES = 2;
const ICON_HALF_TILES = RESOURCE_ICON_TILES / 2;
// Where in a tile an icon may sit: its corner, edge midpoints and center.
const ICON_SPOT_OFFSETS = [[0, 0], [TILE_CENTER, 0], [0, TILE_CENTER], [TILE_CENTER, TILE_CENTER]];

/**
 * @param {ResourceType[]} resourceTypes
 * @param {number} draw a non-negative integer
 * @returns {ResourceType|null} the one the draw lands on, each taking its weight's share; null when there are none
 */
function drawByWeightOrNull(resourceTypes, draw) {
    let totalWeight = 0;
    for (const resourceType of resourceTypes) {
        totalWeight += resourceType.weight;
    }
    let landing = draw % totalWeight;
    for (const resourceType of resourceTypes) {
        if (landing < resourceType.weight) {
            return resourceType;
        }
        landing -= resourceType.weight;
    }
    return null;
}

/**
 * One patch of resource tiles, and where its icon sits.
 */
export class ResourcePatchEntry {

    /**
     * @param {ResourceType} resourceType
     * @param {Point[]} tiles
     */
    constructor(resourceType, tiles) {
        this.resourceType = resourceType;
        this.tiles = Object.freeze(tiles);
        let lastTileX = -Infinity;
        let lastTileY = -Infinity;
        this._firstTileX = Infinity;
        this._firstTileY = Infinity;
        for (const tile of tiles) {
            this._firstTileX = Math.min(this._firstTileX, tile.x);
            this._firstTileY = Math.min(this._firstTileY, tile.y);
            lastTileX = Math.max(lastTileX, tile.x);
            lastTileY = Math.max(lastTileY, tile.y);
        }
        this._boundsWidth = lastTileX - this._firstTileX + 1;
        this._boundsHeight = lastTileY - this._firstTileY + 1;
        /**
         * Whether each tile of the patch's bounding box is the patch's, row by row.
         * @type {Uint8Array}
         * @private
         */
        this._isTileByIndex = new Uint8Array(this._boundsWidth * this._boundsHeight);
        for (const tile of tiles) {
            this._isTileByIndex[(tile.y - this._firstTileY) * this._boundsWidth + (tile.x - this._firstTileX)] = 1;
        }
        let sumX = 0;
        let sumY = 0;
        for (const tile of tiles) {
            sumX += tile.x + TILE_CENTER;
            sumY += tile.y + TILE_CENTER;
        }
        const centroidTileX = sumX / tiles.length;
        const centroidTileY = sumY / tiles.length;
        let bestOutsideArea = Infinity;
        let bestDistance = Infinity;
        for (const tile of tiles) {
            for (const [offsetX, offsetY] of ICON_SPOT_OFFSETS) {
                const iconTileX = tile.x + offsetX;
                const iconTileY = tile.y + offsetY;
                const outsideArea = getIconAreaOutside(this, iconTileX, iconTileY);
                const distance = Math.hypot(iconTileX - centroidTileX, iconTileY - centroidTileY);
                const isBetter = outsideArea < bestOutsideArea || (outsideArea === bestOutsideArea && distance < bestDistance);
                if (isBetter) {
                    bestOutsideArea = outsideArea;
                    bestDistance = distance;
                    this.iconTileX = iconTileX;
                    this.iconTileY = iconTileY;
                }
            }
        }
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    hasTileAt(tileX, tileY) {
        const boundsX = tileX - this._firstTileX;
        const boundsY = tileY - this._firstTileY;
        const isInBounds = boundsX >= 0 && boundsY >= 0 && boundsX < this._boundsWidth && boundsY < this._boundsHeight;
        return isInBounds && this._isTileByIndex[boundsY * this._boundsWidth + boundsX] === 1;
    }
}

/**
 * @param {ResourcePatchEntry} patch
 * @param {number} iconTileX
 * @param {number} iconTileY
 * @returns {number} the area of the icon centered there that lies off the patch, in tiles
 */
function getIconAreaOutside(patch, iconTileX, iconTileY) {
    const left = iconTileX - ICON_HALF_TILES;
    const top = iconTileY - ICON_HALF_TILES;
    const right = iconTileX + ICON_HALF_TILES;
    const bottom = iconTileY + ICON_HALF_TILES;
    let area = 0;
    for (let tileY = Math.floor(top); tileY < bottom; tileY++) {
        for (let tileX = Math.floor(left); tileX < right; tileX++) {
            if (!patch.hasTileAt(tileX, tileY)) {
                area += (Math.min(tileX + 1, right) - Math.max(tileX, left)) * (Math.min(tileY + 1, bottom) - Math.max(tileY, top));
            }
        }
    }
    return area;
}

/**
 * @param {number} tileX
 * @param {number} tileY
 * @param {number} siteTileX
 * @param {number} siteTileY
 * @returns {number} the tile's index in the square round the site, row by row
 */
function getSiteSquareIndex(tileX, tileY, siteTileX, siteTileY) {
    return (tileY - siteTileY + SITE_SQUARE_HALF) * SITE_SQUARE_SIDE + (tileX - siteTileX + SITE_SQUARE_HALF);
}

/**
 * The tiles a blob encloses without covering: those the square round it cannot reach from its edge.
 * @param {Point[]} tiles
 * @param {number} siteTileX
 * @param {number} siteTileY
 * @returns {Point[]}
 */
function collectHoleTiles(tiles, siteTileX, siteTileY) {
    const isBlobByIndex = new Uint8Array(SITE_SQUARE_AREA);
    for (const tile of tiles) {
        isBlobByIndex[getSiteSquareIndex(tile.x, tile.y, siteTileX, siteTileY)] = 1;
    }
    // Flooded from the square's top left corner.
    const isOutsideByIndex = new Uint8Array(SITE_SQUARE_AREA);
    const outside = new Int32Array(SITE_SQUARE_AREA);
    isOutsideByIndex[0] = 1;
    let outsideCount = 1;
    for (let next = 0; next < outsideCount; next++) {
        const squareX = outside[next] % SITE_SQUARE_SIDE;
        const squareY = Math.floor(outside[next] / SITE_SQUARE_SIDE);
        for (const [offsetX, offsetY] of NEIGHBOR_OFFSETS) {
            const neighborX = squareX + offsetX;
            const neighborY = squareY + offsetY;
            const index = neighborY * SITE_SQUARE_SIDE + neighborX;
            const isInSquare = neighborX >= 0 && neighborY >= 0 && neighborX < SITE_SQUARE_SIDE && neighborY < SITE_SQUARE_SIDE;
            if (isInSquare && isBlobByIndex[index] === 0 && isOutsideByIndex[index] === 0) {
                isOutsideByIndex[index] = 1;
                outside[outsideCount] = index;
                outsideCount++;
            }
        }
    }
    const holes = [];
    for (let index = 0; index < SITE_SQUARE_AREA; index++) {
        if (isBlobByIndex[index] === 0 && isOutsideByIndex[index] === 0) {
            holes.push({
                x: siteTileX - SITE_SQUARE_HALF + index % SITE_SQUARE_SIDE,
                y: siteTileY - SITE_SQUARE_HALF + Math.floor(index / SITE_SQUARE_SIDE),
            });
        }
    }
    return holes;
}

/**
 * @param {number} tile a tile x or y
 * @returns {number} the cell x or y holding it
 */
function getCellAt(tile) {
    return Math.floor(tile / RESOURCE_PATCH_CELL_TILES);
}

/**
 * @param {number} cellX
 * @param {number} cellY
 * @returns {number} the cell's index in the grid of cells round the region, row by row
 */
function getCellKey(cellX, cellY) {
    return (cellY + CELL_HALF) * CELL_SPAN + (cellX + CELL_HALF);
}

/**
 * @param {number} cellX
 * @param {number} cellY
 * @returns {boolean} whether every tile of the cell lies in the region
 */
function isCellInRegion(cellX, cellY) {
    return cellX >= CELL_FIRST && cellY >= CELL_FIRST && cellX <= CELL_LAST && cellY <= CELL_LAST;
}

/**
 * The resource patches the terrain carries: at most one per cell, its resource chosen by the noise
 * at its site, or rarely at random. Sim and client each hold one over the same seed, so patches never cross the wire.
 */
export class ResourcePatchIndex {

    /**
     * @param {WorldNoise} noise
     * @param {ResourceType[]} resourceTypes in resourceTypeId order
     */
    constructor(noise, resourceTypes) {
        this.noise = noise;
        this.resourceTypes = resourceTypes;
        /**
         * The patches of each cell met so far.
         * @type {Map<number, ResourcePatchEntry[]>}
         * @private
         */
        this._patchesByCellKey = new Map();
        /**
         * @type {Map<number, ResourcePatchEntry>}
         * @private
         */
        this._patchByTileKey = new Map();
        /**
         * The cells whose generated patch an added one replaced.
         * @type {Set<number>}
         * @private
         */
        this._addedCellKeys = new Set();
    }

    /**
     * Lays a patch by hand, in place of what generation put in its cell.
     * @param {ResourcePatchEntry} patch inside one cell
     * @returns {void}
     */
    add(patch) {
        const cellX = getCellAt(patch.tiles[0].x);
        const cellY = getCellAt(patch.tiles[0].y);
        for (const tile of patch.tiles) {
            if (getCellAt(tile.x) !== cellX || getCellAt(tile.y) !== cellY) {
                throw new Error(`Patch tile ${tile.x},${tile.y} leaves cell ${cellX},${cellY}`);
            }
        }
        const patches = this._getOrCreatePatchesByCell(cellX, cellY);
        const cellKey = getCellKey(cellX, cellY);
        if (!this._addedCellKeys.has(cellKey)) {
            this._addedCellKeys.add(cellKey);
            this._removePatches(patches);
        }
        for (const tile of patch.tiles) {
            if (this._patchByTileKey.has(tileKeyAt(tile.x, tile.y))) {
                throw new Error(`Tile ${tile.x},${tile.y} already holds a patch`);
            }
        }
        this._addPatch(patches, patch);
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {ResourcePatchEntry|null}
     */
    getPatchAtOrNull(tileX, tileY) {
        this._getOrCreatePatchesByCell(getCellAt(tileX), getCellAt(tileY));
        const patch = this._patchByTileKey.get(tileKeyAt(tileX, tileY));
        if (patch === undefined) {
            return null;
        }
        return patch;
    }

    /**
     * @param {number} chunkKey
     * @returns {ResourcePatchEntry[]}
     */
    getPatchesByChunkKey(chunkKey) {
        const origin = chunkOrigin(chunkKey);
        const lastTileX = origin.x + CHUNK_SIZE - 1;
        const lastTileY = origin.y + CHUNK_SIZE - 1;
        const patches = [];
        for (let cellY = getCellAt(origin.y); cellY <= getCellAt(lastTileY); cellY++) {
            for (let cellX = getCellAt(origin.x); cellX <= getCellAt(lastTileX); cellX++) {
                for (const patch of this._getOrCreatePatchesByCell(cellX, cellY)) {
                    if (patch.tiles.some(tile => chunkKeyAt(tile.x, tile.y) === chunkKey)) {
                        patches.push(patch);
                    }
                }
            }
        }
        return patches;
    }

    /**
     * @private
     * @param {number} cellX
     * @param {number} cellY
     * @returns {ResourcePatchEntry[]} the cell's live patch list, generated on first use
     */
    _getOrCreatePatchesByCell(cellX, cellY) {
        const cellKey = getCellKey(cellX, cellY);
        const known = this._patchesByCellKey.get(cellKey);
        if (known !== undefined) {
            return known;
        }
        const patches = [];
        this._patchesByCellKey.set(cellKey, patches);
        const generated = this._generatePatchOrNull(cellX, cellY);
        if (generated !== null) {
            this._addPatch(patches, generated);
        }
        return patches;
    }

    /**
     * @private
     * @param {ResourcePatchEntry[]} patches its cell's list
     * @param {ResourcePatchEntry} patch
     * @returns {void}
     */
    _addPatch(patches, patch) {
        patches.push(patch);
        for (const tile of patch.tiles) {
            this._patchByTileKey.set(tileKeyAt(tile.x, tile.y), patch);
        }
    }

    /**
     * Empties a cell's list.
     * @private
     * @param {ResourcePatchEntry[]} patches its cell's list
     * @returns {void}
     */
    _removePatches(patches) {
        for (const patch of patches) {
            for (const tile of patch.tiles) {
                this._patchByTileKey.delete(tileKeyAt(tile.x, tile.y));
            }
        }
        patches.length = 0;
    }

    /**
     * @private
     * @param {number} cellX
     * @param {number} cellY
     * @returns {ResourcePatchEntry|null} null when the cell grows none
     */
    _generatePatchOrNull(cellX, cellY) {
        if (!isCellInRegion(cellX, cellY)) {
            return null;
        }
        const hash = tileHash(this.noise.seed, cellX, cellY);
        if ((hash & HASH_BYTE) >= PATCH_CELL_CHANCE) {
            return null;
        }
        const siteTileX = cellX * RESOURCE_PATCH_CELL_TILES + PATCH_REACH + ((hash >>> 8) & HASH_BYTE) % PATCH_SITE_SPAN;
        const siteTileY = cellY * RESOURCE_PATCH_CELL_TILES + PATCH_REACH + ((hash >>> 16) & HASH_BYTE) % PATCH_SITE_SPAN;
        const resourceType = this._getResourceTypeAtSiteOrNull(siteTileX, siteTileY);
        if (resourceType === null) {
            return null;
        }
        const radius = PATCH_RADIUS_MIN + ((hash >>> 24) & HASH_BYTE) / HASH_BYTE * (PATCH_RADIUS_MAX - PATCH_RADIUS_MIN);
        const tiles = this._collectBlobTiles(siteTileX, siteTileY, radius);
        if (tiles.length < PATCH_TILES_MIN) {
            return null;
        }
        for (const tile of collectHoleTiles(tiles, siteTileX, siteTileY)) {
            tiles.push(tile);
        }
        return new ResourcePatchEntry(resourceType, tiles);
    }

    /**
     * A draw by weight among the resource types fitting the site, or rarely one of the others.
     * @private
     * @param {number} siteTileX
     * @param {number} siteTileY
     * @returns {ResourceType|null} null when no resource type fits the site and none strays there
     */
    _getResourceTypeAtSiteOrNull(siteTileX, siteTileY) {
        const hash = tileHash(this.noise.seed, siteTileX, siteTileY);
        const draw = Math.floor(hash / PATCH_STRAY_ODDS);
        const fitting = this.resourceTypes.filter(resourceType => this._isEveryRangeHeldAt(resourceType.ranges, siteTileX, siteTileY));
        const strays = this.resourceTypes.filter(resourceType => !fitting.includes(resourceType));
        const isStray = hash % PATCH_STRAY_ODDS === 0 && strays.length > 0;
        if (isStray) {
            return strays[draw % strays.length];
        }
        return drawByWeightOrNull(fitting, draw);
    }

    /**
     * The tiles inside the wobbled circle around the site that connect back to it.
     * @private
     * @param {number} siteTileX
     * @param {number} siteTileY
     * @param {number} radius
     * @returns {Point[]}
     */
    _collectBlobTiles(siteTileX, siteTileY, radius) {
        const tiles = [{x: siteTileX, y: siteTileY}];
        const isVisitedByIndex = new Uint8Array(SITE_SQUARE_AREA);
        isVisitedByIndex[getSiteSquareIndex(siteTileX, siteTileY, siteTileX, siteTileY)] = 1;
        for (let next = 0; next < tiles.length; next++) {
            for (const [offsetX, offsetY] of NEIGHBOR_OFFSETS) {
                const tileX = tiles[next].x + offsetX;
                const tileY = tiles[next].y + offsetY;
                const index = getSiteSquareIndex(tileX, tileY, siteTileX, siteTileY);
                if (isVisitedByIndex[index] === 0) {
                    isVisitedByIndex[index] = 1;
                    if (this._isInBlob(tileX - siteTileX, tileY - siteTileY, radius, tileX, tileY)) {
                        tiles.push({x: tileX, y: tileY});
                    }
                }
            }
        }
        return tiles;
    }

    /**
     * @private
     * @param {number} offsetX from the site
     * @param {number} offsetY from the site
     * @param {number} radius
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    _isInBlob(offsetX, offsetY, radius, tileX, tileY) {
        const wobble = (this.noise.getNoiseAt(tileX, tileY, PATCH_SHAPE_CHANNEL.channelId) * 2 - 1) * PATCH_WOBBLE;
        return Math.hypot(offsetX, offsetY) < radius * (1 + wobble);
    }

    /**
     * @private
     * @param {NoiseRange[]} ranges
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    _isEveryRangeHeldAt(ranges, tileX, tileY) {
        for (const range of ranges) {
            const value = this.noise.getNoiseAt(tileX, tileY, range.channel.channelId);
            if (value < range.min || value > range.max) {
                return false;
            }
        }
        return true;
    }
}
