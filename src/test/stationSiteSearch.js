import {chunkKeyAt} from "@/common/util.js";
import {STATION_HEIGHT, STATION_WIDTH, getStationStopOrNull} from "@/mods/railway/common/stationSite.js";

// How far, in tiles, a site search looks from where it starts.
const SITE_SEARCH_RADIUS = 64;

/**
 * Where a station stands: its top-left tile.
 * @typedef {Object} StationSite
 * @property {number} tileX
 * @property {number} tileY
 */

/**
 * The nearest tile a station could stand at by a track: clear of the rails, in one chunk, on
 * tiles the caller says are free.
 * @param {RailNetworkIndex} rails
 * @param {number} tileX
 * @param {number} tileY
 * @param {function(number, number): boolean} isTileFree
 * @returns {StationSite|null}
 */
export function getStationSiteNearOrNull(rails, tileX, tileY, isTileFree) {
    for (let radius = 0; radius <= SITE_SEARCH_RADIUS; radius++) {
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                const isOnRing = Math.max(Math.abs(dx), Math.abs(dy)) === radius;
                if (!isOnRing) {
                    continue;
                }
                const siteX = tileX + dx;
                const siteY = tileY + dy;
                if (isSiteClear(rails, siteX, siteY, isTileFree) && getStationStopOrNull(rails, siteX, siteY) !== null) {
                    return {tileX: siteX, tileY: siteY};
                }
            }
        }
    }
    return null;
}

/**
 * @param {RailNetworkIndex} rails
 * @param {number} tileX
 * @param {number} tileY
 * @param {function(number, number): boolean} isTileFree
 * @returns {boolean}
 */
function isSiteClear(rails, tileX, tileY, isTileFree) {
    const chunkKey = chunkKeyAt(tileX, tileY);
    for (let dy = 0; dy < STATION_HEIGHT; dy++) {
        for (let dx = 0; dx < STATION_WIDTH; dx++) {
            const x = tileX + dx;
            const y = tileY + dy;
            if (chunkKeyAt(x, y) !== chunkKey || rails.isRailTileAt(x, y) || !isTileFree(x, y)) {
                return false;
            }
        }
    }
    return true;
}
