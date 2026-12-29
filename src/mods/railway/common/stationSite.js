// A station's footprint, in tiles.
export const STATION_WIDTH = 4;
export const STATION_HEIGHT = 2;

/**
 * Where trains stop for a station at a tile: the first track tile its edges touch, read clockwise
 * from its top-left; null when it touches no track.
 * @param {RailNetworkIndex} rails
 * @param {number} tileX
 * @param {number} tileY
 * @returns {RailStop|null}
 */
export function getStationStopOrNull(rails, tileX, tileY) {
    for (const [neighborX, neighborY] of getEdgeNeighbors(tileX, tileY)) {
        const stop = rails.getStopAtOrNull(neighborX, neighborY);
        if (stop !== null) {
            return stop;
        }
    }
    return null;
}

/**
 * The tiles sharing an edge with a station's footprint, clockwise from its top-left.
 * @param {number} tileX
 * @param {number} tileY
 * @returns {number[][]}
 */
function getEdgeNeighbors(tileX, tileY) {
    const neighbors = [];
    for (let dx = 0; dx < STATION_WIDTH; dx++) {
        neighbors.push([tileX + dx, tileY - 1]);
    }
    for (let dy = 0; dy < STATION_HEIGHT; dy++) {
        neighbors.push([tileX + STATION_WIDTH, tileY + dy]);
    }
    for (let dx = STATION_WIDTH - 1; dx >= 0; dx--) {
        neighbors.push([tileX + dx, tileY + STATION_HEIGHT]);
    }
    for (let dy = STATION_HEIGHT - 1; dy >= 0; dy--) {
        neighbors.push([tileX - 1, tileY + dy]);
    }
    return neighbors;
}
