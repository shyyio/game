import {AbstractDrawLayer, GHOST_ALPHA, GHOST_BLOCKED_ALPHA, GHOST_BLOCKED_TINT, Graphics, ViewMode} from "@spup/sdk/client";
import {StationType} from "../common/objectTypes.js";
import {RAIL} from "../common/railPalette.js";
import {StationSite, getStationSiding, getStationSidingOrNull, getStationSitesByTiles} from "../common/stationSite.js";
import {RAIL_LAYER_INDEX, drawMapLines, drawRailLines} from "./RailDrawLayer.js";
import {getSidingMapPoints, getSidingSquarePoints} from "./mapLine.js";

/**
 * The placed stations' sidings, and those of the stations a tool is about to place: at their width at
 * world zoom, as pixel-wide lines past it. The half that keeps a station from being placed is red.
 */
export class SidingDrawLayer extends AbstractDrawLayer {

    /**
     * @param {StationSidingCache} sidings
     */
    constructor(sidings) {
        super();
        this._sidings = sidings;
        /** @type {RailNetworkIndex|null} */
        this._rails = null;
        this._placedGraphics = this.addChild(new Graphics());
        this._previewGraphics = this.addChild(new Graphics());
        this._previewGraphics.alpha = GHOST_ALPHA;
        this._blockedGraphics = this.addChild(new Graphics());
        this._blockedGraphics.alpha = GHOST_BLOCKED_ALPHA;
        this._drawnChangeCount = null;
        this._viewMode = ViewMode.WORLD;
        /**
         * The tiles stations cover in each chunk the overworld shows.
         * @type {Map<number, RailTile[]>}
         */
        this._overworldTilesByChunkKey = new Map();
    }

    get layerIndex() {
        return RAIL_LAYER_INDEX;
    }

    /**
     * @param {RailNetworkIndex|null} rails
     * @returns {void}
     */
    setRails(rails) {
        this._rails = rails;
        this._drawnChangeCount = null;
    }

    /**
     * @param {number} chunkKey
     * @param {RailTile[]} tiles the tiles stations cover there
     * @returns {void}
     */
    setOverworldStationTiles(chunkKey, tiles) {
        if (tiles.length === 0 && !this._overworldTilesByChunkKey.has(chunkKey)) {
            return;
        }
        if (tiles.length === 0) {
            this._overworldTilesByChunkKey.delete(chunkKey);
        } else {
            this._overworldTilesByChunkKey.set(chunkKey, tiles);
        }
        this._drawnChangeCount = null;
    }

    /**
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this._viewMode = mode;
        this._drawnChangeCount = null;
    }

    restyle() {
        this._drawnChangeCount = null;
    }

    tick(frame, deltaMS, visibleChunks) {
        if (this._drawnChangeCount === this._sidings.changeCount) {
            return;
        }
        this._drawnChangeCount = this._sidings.changeCount;
        this._placedGraphics.clear();
        if (this._viewMode === ViewMode.WORLD) {
            drawRailLines(this._placedGraphics, this._sidings.getSidings().map(siding => siding.points), RAIL.color);
        } else if (this._viewMode === ViewMode.MAP) {
            drawMapLines(this._placedGraphics, this._sidings.getSidings().map(siding => getSidingMapPoints(siding)));
        } else {
            drawMapLines(this._placedGraphics, this._collectOverworldSidings().map(siding => getSidingSquarePoints(siding)));
        }
    }

    /**
     * @private
     * @returns {RailSidingEntry[]}
     */
    _collectOverworldSidings() {
        const rails = this._rails;
        if (rails === null) {
            return [];
        }
        return Array.from(this._overworldTilesByChunkKey.values())
            .flatMap(tiles => getStationSitesByTiles(rails, tiles))
            .map(site => getStationSiding(rails, site));
    }

    onCachePreviewChange(previous, preview) {
        this._previewGraphics.clear();
        drawRailLines(this._previewGraphics, this._collectPreviewSidings(preview.getPlacedEntries()).map(siding => siding.points), RAIL.color);
    }

    /**
     * Shows the siding of a station held where it cannot stand, red on the halves that block it.
     * @param {BlockedPlacementEntry|null} blocked
     * @returns {void}
     */
    setBlockedPlacement(blocked) {
        this._blockedGraphics.clear();
        if (blocked === null) {
            return;
        }
        const {entry, outsideTiles} = blocked;
        for (const siding of this._collectPreviewSidings([entry])) {
            const isEntranceBlocked = outsideTiles === null || outsideTiles.some(tile => siding.isTileOnEntranceHalf(tile));
            const isExitBlocked = outsideTiles === null || outsideTiles.some(tile => !siding.isTileOnEntranceHalf(tile));
            drawRailLines(this._blockedGraphics, [siding.entrancePoints], getGhostColor(isEntranceBlocked));
            drawRailLines(this._blockedGraphics, [siding.exitPoints], getGhostColor(isExitBlocked));
        }
    }

    /**
     * @private
     * @param {ObjectPreviewEntry[]} entries
     * @returns {RailSidingEntry[]} the sidings of the stations among them that have a track beside them
     */
    _collectPreviewSidings(entries) {
        const rails = this._rails;
        if (rails === null) {
            return [];
        }
        return entries.filter(entry => entry.data.type === StationType)
            .map(entry => getStationSidingOrNull(rails, new StationSite(entry.tileX, entry.tileY, entry.data.direction)))
            .filter(siding => siding !== null);
    }
}

/**
 * @param {boolean} isBlocked
 * @returns {number}
 */
function getGhostColor(isBlocked) {
    if (isBlocked) {
        return GHOST_BLOCKED_TINT;
    }
    return RAIL.color;
}
