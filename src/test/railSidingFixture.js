import {buildSidingOrNull} from "@/mods/railway/common/railSiding.js";

/**
 * The first siding a track has room for, at least `minimumStart` tiles along it.
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @param {number} minimumStart
 * @returns {RailSidingEntry}
 */
export function getSidingByTrackId(rails, trackId, minimumStart) {
    const {length} = rails.getTrackById(trackId);
    for (let start = minimumStart; start < length; start++) {
        const siding = buildSidingOrNull(rails, trackId, start);
        if (siding !== null) {
            return siding;
        }
    }
    throw new Error(`No siding on track ${trackId}`);
}

/**
 * @param {RailPoint} point
 * @param {RailPoint[]} line
 * @returns {number} how far the point is from the line, in tiles
 */
export function getDistanceToLine([x, y], line) {
    let nearest = Infinity;
    for (let k = 1; k < line.length; k++) {
        const [ax, ay] = line[k - 1];
        const dx = line[k][0] - ax;
        const dy = line[k][1] - ay;
        const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
        const fraction = Math.min(1, Math.max(0, along));
        nearest = Math.min(nearest, Math.hypot(x - ax - dx * fraction, y - ay - dy * fraction));
    }
    return nearest;
}
