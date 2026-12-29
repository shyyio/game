import {DIRECTIONS} from "@/common/constants.js";
import {tileKeyAt} from "@/common/util.js";
import {
    StationSite, getPlacementObstructionOrNull, getStationSiding, getStationSidingOrNull, getStationSiteNearOrNull, getStationTiles,
} from "@/mods/railway/common/stationSite.js";
import {StationSidingCache} from "@/mods/railway/common/StationSidingCache.js";
import {StationType} from "@/mods/railway/common/objectTypes.js";

// How far off a track, in tiles, a site beside it is looked for.
const SITE_REACH_TILES = 4;

/**
 * The first site along a track whose station and siding lie on tiles the caller says are free.
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @param {function(number, number): boolean} isTileFree
 * @returns {StationSite|null}
 */
export function getStationSiteByTrackOrNull(rails, trackId, isTileFree) {
    const track = rails.getTrackById(trackId);
    for (let k = 1; k < track.points.length; k++) {
        const [ax, ay] = track.points[k - 1];
        const [bx, by] = track.points[k];
        const length = Math.hypot(bx - ax, by - ay);
        for (let along = 0; along < length; along++) {
            const x = ax + (bx - ax) * along / length;
            const y = ay + (by - ay) * along / length;
            const site = getStationSiteNearOrNull(rails, x, y, SITE_REACH_TILES);
            if (site !== null && getStationSiding(rails, site).trackId === trackId && isSiteFree(rails, site, isTileFree)) {
                return site;
            }
        }
    }
    return null;
}

/**
 * The sites within `reach` tiles of a tile whose station and siding lie on free tiles, nearest first.
 * @param {RailNetworkIndex} rails
 * @param {number} tileX
 * @param {number} tileY
 * @param {number} reach
 * @param {function(number, number): boolean} isTileFree
 * @returns {StationSite[]}
 */
export function getStationSitesNear(rails, tileX, tileY, reach, isTileFree) {
    const sites = [];
    for (const direction of DIRECTIONS) {
        for (let y = tileY - reach; y <= tileY + reach; y++) {
            for (let x = tileX - reach; x <= tileX + reach; x++) {
                const site = new StationSite(x, y, direction);
                if (getStationSidingOrNull(rails, site) !== null && isSiteFree(rails, site, isTileFree)) {
                    sites.push(site);
                }
            }
        }
    }
    const getDistance = site => Math.hypot(site.tileX - tileX, site.tileY - tileY);
    return sites.sort((a, b) => getDistance(a) - getDistance(b));
}

/**
 * @param {RailNetworkIndex} rails
 * @param {StationSite} site
 * @returns {RailTile[]} the tiles of a station there and of its siding, with the track beside it
 */
export function getSiteTiles(rails, site) {
    return [...getStationTiles(site), ...getStationSiding(rails, site).tiles];
}

/**
 * @param {RailNetworkIndex} rails
 * @param {StationSite} site
 * @returns {RailTile[]} the tiles of the station's siding outside the station
 */
export function getOpenSidingTiles(rails, site) {
    const stationKeys = new Set(getStationTiles(site).map(tile => tileKeyAt(tile.x, tile.y)));
    return getStationSiding(rails, site).branchTiles.filter(tile => !stationKeys.has(tileKeyAt(tile.x, tile.y)));
}

/**
 * @param {RailNetworkIndex} rails
 * @param {StationSite} site
 * @param {function(number, number): boolean} isTileFree
 * @returns {boolean}
 */
function isSiteFree(rails, site, isTileFree) {
    const {tileX, tileY, direction} = site;
    if (StationType.geometry.isSpanningChunks(tileX, tileY, direction)) {
        return false;
    }
    const obstruction = getPlacementObstructionOrNull({
        rails,
        sidings: new StationSidingCache(),
        type: StationType,
        tileX,
        tileY,
        direction,
        isTileFree,
    });
    return obstruction === null && getSiteTiles(rails, site).every(tile => isTileFree(tile.x, tile.y));
}
