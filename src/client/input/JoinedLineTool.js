import {AbstractLineTool, LOOSE_END_REACH, getNearestSide} from "@/client/input/AbstractLineTool.js";
import {buildLinePlacement, showLinePlacement} from "@/client/input/linePlacement.js";
import {collectLineRoutes} from "@/client/input/lineRoutes.js";
import {BLOCKED_REASON_NO_ROOM} from "@/client/input/placementBlockedReasons.js";
import {TILE_SIZE} from "@/client/constants.js";
import {getIconTextureNameByType} from "@/client/schematic/objectSymbols.js";
import {ObjectClientEntry, ObjectPreviewEntry, PlacementPreviewView} from "@/client/state/ObjectsState.js";
import {Direction} from "@/common/constants.js";

/**
 * Where a drawn line starts or ends.
 */
class JoinedLineEndEntry {

    /**
     * @param {Point} tile
     * @param {Direction|null} side - the side it is joined at there, null when it may leave by any
     * @param {CacheEntry|null} looseEnd - the placed tile the line carries on from
     */
    constructor(tile, side, looseEnd) {
        this.tile = tile;
        this.side = side;
        this.looseEnd = looseEnd;
    }
}

/**
 * Draws a line that joins its own kind, from and to a port, a loose end, or anywhere along another
 * line, which it branches off.
 */
export class JoinedLineTool extends AbstractLineTool {

    /**
     * @param {Client} client
     * @param {JoinedLineObjectType} type
     * @param {JoinedLineGhostLayer} ghostLayer
     */
    constructor(client, type, ghostLayer) {
        super(client);
        this._type = type;
        this._ghostLayer = ghostLayer;
    }

    get label() {
        return this._type.label;
    }

    get lineName() {
        return this._type.label.toLowerCase();
    }

    get toolSection() {
        return this._type.toolSection;
    }

    get id() {
        return this._type.toolId;
    }

    get textureName() {
        return getIconTextureNameByType(this._client.textureCache, this._type);
    }

    /**
     * Carries on from a placed line's loose end.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    startAtLooseEnd(entry) {
        this._startFrom(this._resolveStart({x: entry.tileX, y: entry.tileY}));
    }

    _resolveStart(tile) {
        const {objects} = this._client;
        const entry = objects.getObjectByTypeAtOrNull(tile.x, tile.y, this._type);
        if (entry === null) {
            const portSides = this._type.getPortSidesAt(objects, tile.x, tile.y);
            if (portSides.length === 0) {
                return new JoinedLineEndEntry(tile, null, null);
            }
            return new JoinedLineEndEntry(tile, getNearestSide(tile, portSides), null);
        }
        if (!isLooseEnd(this._type, objects, entry)) {
            return new JoinedLineEndEntry(tile, null, null);
        }
        const sides = this._type.getLineSidesAt(objects, tile.x, tile.y, Direction.UP, null);
        return new JoinedLineEndEntry(tile, sides.length > 0 ? sides[0] : null, entry);
    }

    _getStartBlockedReasonOrNull(start) {
        return this._buildPlacementByTiles([start.tile]).blockedReason;
    }

    _buildPlacement(tile) {
        const tiles = this._getTilesOrNull(tile);
        if (tiles === null) {
            const placement = this._buildPlacementByTiles([]);
            placement.blockedTiles = [tile];
            placement.blockedReason = BLOCKED_REASON_NO_ROOM;
            return placement;
        }
        return this._buildPlacementByTiles(tiles);
    }

    /**
     * @private
     * @param {Point} tile
     * @returns {Point[]|null} the line's tiles from the start, null when it cannot reach the tile
     */
    _getTilesOrNull(tile) {
        const start = this._start;
        if (start.tile.x === tile.x && start.tile.y === tile.y) {
            return [tile];
        }
        const end = this._resolveStart(tile);
        const routes = collectLineRoutes({from: start.tile, fromSide: start.side, to: tile, toSide: end.side});
        if (routes.length === 0) {
            return null;
        }
        return routes[this._bendIndex % routes.length];
    }

    /**
     * The placement of the line on the tiles it does not stand on yet.
     * @private
     * @param {Point[]} tiles
     * @returns {LinePlacement}
     */
    _buildPlacementByTiles(tiles) {
        const freeTiles = tiles.filter(tile => this._client.objects.getObjectByTypeAtOrNull(tile.x, tile.y, this._type) === null);
        const placement = buildLinePlacement(this._client, createPreviewEntries(this._type, freeTiles), []);
        if (placement.blockedReason === null) {
            placement.blockedReason = this.getPathBlockedReasonOrNull(tiles);
            if (placement.blockedReason !== null) {
                placement.blockedTiles = tiles;
            }
        }
        return placement;
    }

    /**
     * Optional hook: why the line's tiles cannot be joined up, which no single tile tells.
     * @param {Point[]} tiles
     * @returns {string|null}
     */
    getPathBlockedReasonOrNull(tiles) {
        return null;
    }

    _drawStartGhost(tile) {
        const {tile: startTile} = this._resolveStart(tile);
        const placement = this._buildPlacementByTiles([startTile]);
        this._showPlacement(placement);
        this._client.placementFeedbackLayer.showTile({
            tileX: startTile.x,
            tileY: startTile.y,
            isBlocked: placement.blockedReason !== null,
            isOverwrite: false,
        });
    }

    _drawPathGhost(tile) {
        const placement = this._buildPlacement(tile);
        this._showPlacement(placement);
        const {looseEnd} = this._start;
        // A placed tile beside the previewed line loses its circle by joining it.
        const isJoined = placement.blockedReason === null && placement.placed.length > 0;
        if (looseEnd !== null && !isJoined) {
            const {tileX, tileY, data} = looseEnd;
            this._client.objects.setPreview([new ObjectPreviewEntry(0, tileX, tileY, data)], [looseEnd.id]);
            this._ghostLayer.addContinuedTile(looseEnd);
        }
    }

    _clearGhost() {
        this._client.objects.clearPreview();
        this._ghostLayer.clear();
        this._client.placementFeedbackLayer.clear();
    }

    /**
     * @private
     * @param {LinePlacement} placement
     * @returns {void}
     */
    _showPlacement(placement) {
        showLinePlacement(this._client, placement);
        const view = new PlacementPreviewView(this._client.objects, placement.placed, []);
        this._ghostLayer.showLine(placement.placed, view, placement.blockedReason !== null);
    }
}

/**
 * @param {JoinedLineObjectType} type
 * @param {Point[]} tiles
 * @returns {ObjectPreviewEntry[]} one of the type on each
 */
export function createPreviewEntries(type, tiles) {
    return tiles.map((tile, index) => new ObjectPreviewEntry(index, tile.x, tile.y, new ObjectClientEntry(type, Direction.UP)));
}

/**
 * @param {JoinedLineObjectType} type
 * @param {ObjectsView} objects
 * @param {CacheEntry} entry
 * @returns {boolean} whether it joins one thing at most
 */
function isLooseEnd(type, objects, entry) {
    return type.getLineSidesAt(objects, entry.tileX, entry.tileY, Direction.UP, null).length <= 1;
}

/**
 * The tile of a line whose loose end's circle is under a world point, or null.
 * @param {JoinedLineObjectType} type
 * @param {ObjectsView} objects
 * @param {Point} point
 * @returns {CacheEntry|null}
 */
export function getLooseEndAtOrNull(type, objects, point) {
    const tileX = Math.floor(point.x / TILE_SIZE);
    const tileY = Math.floor(point.y / TILE_SIZE);
    const entry = objects.getObjectByTypeAtOrNull(tileX, tileY, type);
    const distance = Math.hypot((tileX + 0.5) * TILE_SIZE - point.x, (tileY + 0.5) * TILE_SIZE - point.y);
    if (entry === null || distance > LOOSE_END_REACH || !isLooseEnd(type, objects, entry)) {
        return null;
    }
    return entry;
}
