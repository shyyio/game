import {DIRECTIONS, chunkKeyAt, rotate, tileKeyAt} from "@spup/sdk";
import {STATION_WIDTH} from "./constants.js";
import {StationType} from "./objectTypes.js";
import {TILE_CENTER} from "./railNetwork.js";
import {SIDING_OFFSET_TILES, SIDING_TILES, buildSidingOrNull} from "./railSiding.js";

// How far before a station's first tile's center its siding leaves the track, in tiles.
const SIDING_LEAD_TILES = (SIDING_TILES - STATION_WIDTH + 1) / 2;
// How far off a tile's center a track running through it may lie, in tiles.
const CENTER_TOLERANCE_TILES = 0.001;

/**
 * Why an object cannot stand somewhere.
 * @typedef {number} PlacementObstructionCause
 */
export const PLACEMENT_OBSTRUCTION_NO_TRACK = 0;
export const PLACEMENT_OBSTRUCTION_OCCUPIED = 1;
export const PLACEMENT_OBSTRUCTION_CHUNK_BORDER = 2;
export const PLACEMENT_OBSTRUCTION_ON_RAILS = 3;

/**
 * What keeps an object from standing somewhere.
 */
export class PlacementObstructionEntry {

    /**
     * @param {PlacementObstructionCause} cause
     * @param {RailTile[]|null} tiles the tiles in the way; null for a station with no siding
     */
    constructor(cause, tiles) {
        this.cause = cause;
        this.tiles = tiles;
    }
}

/**
 * Where a station stands: its origin tile, and the side its track is on.
 */
export class StationSite {

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     */
    constructor(tileX, tileY, direction) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
    }

    /**
     * @returns {number} the footprint's center, in tiles
     */
    get centerX() {
        return this.tileX + TILE_CENTER + StationType.geometry.getCenterOffsetByDirection(this.direction).x;
    }

    /**
     * @returns {number} the footprint's center, in tiles
     */
    get centerY() {
        return this.tileY + TILE_CENTER + StationType.geometry.getCenterOffsetByDirection(this.direction).y;
    }
}

/**
 * @param {StationSite} site
 * @returns {RailTile[]} the tiles a station there stands on
 */
export function getStationTiles(site) {
    return StationType.geometry.getTilesAt(site.tileX, site.tileY, site.direction);
}

/**
 * The siding running through a station; null unless a straight track runs along the side it faces.
 * @param {RailNetworkIndex} rails
 * @param {StationSite} site
 * @returns {RailSidingEntry|null}
 */
export function getStationSidingOrNull(rails, site) {
    const toTrack = rotate({x: 0, y: -SIDING_OFFSET_TILES}, site.direction);
    const trackTileX = site.tileX + toTrack.x;
    const trackTileY = site.tileY + toTrack.y;
    const trackId = rails.getTrackIdAtOrNull(trackTileX, trackTileY);
    if (trackId === null) {
        return null;
    }
    const travel = rotate({x: 1, y: 0}, site.direction);
    const distance = getDistanceAtOrNull(rails.getTrackById(trackId), trackTileX + TILE_CENTER, trackTileY + TILE_CENTER, travel);
    if (distance === null) {
        return null;
    }
    return buildSidingOrNull(rails, trackId, distance - SIDING_LEAD_TILES);
}

/**
 * The siding running through a standing station.
 * @param {RailNetworkIndex} rails
 * @param {StationSite} site
 * @returns {RailSidingEntry}
 */
export function getStationSiding(rails, site) {
    const siding = getStationSidingOrNull(rails, site);
    if (siding === null) {
        throw new Error(`No siding for a station at (${site.tileX},${site.tileY})`);
    }
    return siding;
}

/**
 * The stations standing on some tiles, each facing a track its siding fits.
 * @param {RailNetworkIndex} rails
 * @param {RailTile[]} tiles
 * @returns {StationSite[]}
 */
export function getStationSitesByTiles(rails, tiles) {
    const openKeys = new Set(tiles.map(tile => tileKeyAt(tile.x, tile.y)));
    const sites = [];
    for (const corner of tiles.toSorted((a, b) => a.y - b.y || a.x - b.x)) {
        if (!openKeys.has(tileKeyAt(corner.x, corner.y))) {
            continue;
        }
        const site = DIRECTIONS.map(direction => getStationSiteByCorner(corner, direction)).find(each => {
            const isStanding = getStationTiles(each).every(tile => openKeys.has(tileKeyAt(tile.x, tile.y)));
            return isStanding && getStationSidingOrNull(rails, each) !== null;
        });
        if (site !== undefined) {
            sites.push(site);
            for (const tile of getStationTiles(site)) {
                openKeys.delete(tileKeyAt(tile.x, tile.y));
            }
        }
    }
    return sites;
}

/**
 * @param {RailTile} corner the station's top left tile
 * @param {Direction} direction
 * @returns {StationSite}
 */
function getStationSiteByCorner(corner, direction) {
    const turned = StationType.geometry.getCornerByDirection(direction);
    return new StationSite(corner.x - Math.min(0, turned.x), corner.y - Math.min(0, turned.y), direction);
}

/**
 * Where along a track it passes a point while heading a way; null when it never does.
 * @param {RailTrackEntry} track
 * @param {number} x
 * @param {number} y
 * @param {Vec} travel a unit vector
 * @returns {number|null}
 */
function getDistanceAtOrNull(track, x, y, travel) {
    for (let k = 0; k < track.points.length - 1; k++) {
        const [ax, ay] = track.points[k];
        const [bx, by] = track.points[k + 1];
        const length = track.cumulative[k + 1] - track.cumulative[k];
        const isHeadingThatWay = (bx - ax) * travel.x + (by - ay) * travel.y > length - CENTER_TOLERANCE_TILES;
        const along = (x - ax) * travel.x + (y - ay) * travel.y;
        const across = Math.abs((x - ax) * travel.y - (y - ay) * travel.x);
        if (isHeadingThatWay && along >= 0 && along <= length && across < CENTER_TOLERANCE_TILES) {
            return track.cumulative[k] + along;
        }
    }
    return null;
}

/**
 * The site beside a track whose center is nearest to a point; null when none is within `reach`.
 * @param {RailNetworkIndex} rails
 * @param {number} x in tiles
 * @param {number} y in tiles
 * @param {number} reach in tiles
 * @returns {StationSite|null}
 */
export function getStationSiteNearOrNull(rails, x, y, reach) {
    let nearest = null;
    let nearestDistance = reach;
    const span = Math.ceil(reach) + STATION_WIDTH;
    for (const direction of DIRECTIONS) {
        for (let tileY = Math.floor(y) - span; tileY <= Math.floor(y) + span; tileY++) {
            for (let tileX = Math.floor(x) - span; tileX <= Math.floor(x) + span; tileX++) {
                const site = new StationSite(tileX, tileY, direction);
                const distance = Math.hypot(site.centerX - x, site.centerY - y);
                if (distance <= nearestDistance && getStationSidingOrNull(rails, site) !== null) {
                    nearest = site;
                    nearestDistance = distance;
                }
            }
        }
    }
    return nearest;
}

/**
 * What keeps a station from standing at a site: no straight track beside it, or a siding that is
 * blocked or leaves the station's chunk. Null when nothing does.
 * @param {RailNetworkIndex} rails
 * @param {StationSidingCache} sidings
 * @param {StationSite} site
 * @param {function(number, number): boolean} isTileFree whether no object stands on a tile
 * @returns {PlacementObstructionEntry|null}
 */
export function getStationObstructionOrNull(rails, sidings, site, isTileFree) {
    const siding = getStationSidingOrNull(rails, site);
    if (siding === null) {
        return new PlacementObstructionEntry(PLACEMENT_OBSTRUCTION_NO_TRACK, null);
    }
    const stationTiles = getStationTiles(site);
    const isBranchTileTaken = tile => {
        const isUnderStation = stationTiles.some(each => each.x === tile.x && each.y === tile.y);
        return rails.isRailTileAt(tile.x, tile.y) || sidings.isSidingTileAt(tile.x, tile.y) || (!isUnderStation && !isTileFree(tile.x, tile.y));
    };
    const chunkKey = chunkKeyAt(site.tileX, site.tileY);
    const outsideTiles = siding.tiles.filter(tile => chunkKeyAt(tile.x, tile.y) !== chunkKey);
    const takenTiles = [
        ...siding.trackTiles.filter(tile => sidings.isSidingTileAt(tile.x, tile.y)),
        ...siding.branchTiles.filter(tile => isBranchTileTaken(tile)),
    ];
    if (outsideTiles.length > 0) {
        return new PlacementObstructionEntry(PLACEMENT_OBSTRUCTION_CHUNK_BORDER, [...outsideTiles, ...takenTiles]);
    }
    if (takenTiles.length > 0) {
        return new PlacementObstructionEntry(PLACEMENT_OBSTRUCTION_OCCUPIED, takenTiles);
    }
    return null;
}

/**
 * What keeps an object from standing somewhere: the rails or a siding under it, and for a station
 * what obstructs its own siding. Null when nothing does.
 * @param {Object} config
 * @param {RailNetworkIndex} config.rails
 * @param {StationSidingCache} config.sidings
 * @param {ObjectType} config.type
 * @param {number} config.tileX
 * @param {number} config.tileY
 * @param {Direction} config.direction
 * @param {function(number, number): boolean} config.isTileFree whether no object stands on a tile
 * @returns {PlacementObstructionEntry|null}
 */
export function getPlacementObstructionOrNull({
    rails,
    sidings,
    type,
    tileX,
    tileY,
    direction,
    isTileFree,
}) {
    const railTiles = type.geometry.getTilesAt(tileX, tileY, direction)
        .filter(tile => rails.isRailTileAt(tile.x, tile.y) || sidings.isSidingTileAt(tile.x, tile.y));
    let obstruction = null;
    if (type === StationType) {
        obstruction = getStationObstructionOrNull(rails, sidings, new StationSite(tileX, tileY, direction), isTileFree);
    }
    if (railTiles.length === 0) {
        return obstruction;
    }
    if (obstruction === null) {
        return new PlacementObstructionEntry(PLACEMENT_OBSTRUCTION_ON_RAILS, railTiles);
    }
    if (obstruction.cause === PLACEMENT_OBSTRUCTION_NO_TRACK) {
        return obstruction;
    }
    return new PlacementObstructionEntry(PLACEMENT_OBSTRUCTION_ON_RAILS, [...railTiles, ...obstruction.tiles]);
}
