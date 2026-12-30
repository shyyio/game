import {tileKeyAt} from "@spup/sdk";
import {STATION_WIDTH, TRAIN_TILES} from "./constants.js";
import {TILE_CENTER, getPolylinePointAt, getUnit, measureCumulative} from "./railNetwork.js";

// How far right of its track a siding runs, in tiles.
export const SIDING_OFFSET_TILES = 1;
// The track a siding's ramp at either end takes to cross over to it, in tiles.
const RAMP_TILES = 3;
// The track a siding runs beside, from switch to switch, in tiles.
export const SIDING_TILES = STATION_WIDTH + 2 * RAMP_TILES;
// The track kept clear past the far end of a siding, in tiles.
const CLEARANCE_TILES = 1;
const RAMP_SAMPLES = 12;
// Siding tiles are found by sampling it this often.
const RASTER_STEP_TILES = 0.125;
// How far off a straight, in tiles, rounded distances still count as on it.
const STRAIGHT_TOLERANCE_TILES = 0.001;

/**
 * @typedef {Object} RailTile
 * @property {number} x
 * @property {number} y
 */

/**
 * A track's loop through a station: it leaves the track at a switch, runs through the station and
 * joins the track again. A station holds a whole train at its middle: that far along the siding stays
 * in one place. Distances along it carry on from the track's at the first switch.
 */
export class RailSidingEntry {

    /**
     * @param {number} trackId
     * @param {number} start where along the track it leaves
     * @param {RailPoint[]} rampIn the ramp off the track
     * @param {RailPoint[]} rampOut the ramp back onto it
     */
    constructor(trackId, start, rampIn, rampOut) {
        const [inX, inY] = rampIn.at(-1);
        const [outX, outY] = rampOut[0];
        const middle = [(inX + outX) / 2, (inY + outY) / 2];
        const insideIndex = rampIn.length;
        this.trackId = trackId;
        this.start = start;
        this.points = [...rampIn, middle, middle, ...rampOut];
        this.cumulative = measureCumulative(this.points).map((distance, k) => {
            if (k > insideIndex) {
                return distance + TRAIN_TILES;
            }
            return distance;
        });
        this.length = this.cumulative.at(-1);
        // Where it has joined the track again, along the track.
        this.trackEnd = start + SIDING_TILES;
        // Where a stopped train's front stands in the station, all of it out of sight.
        this.stopDistance = start + this.cumulative[insideIndex + 1];
        // The way the track runs beside it, a unit vector.
        const [alongX, alongY] = getUnit(rampIn[0], rampOut.at(-1));
        this.alongX = alongX;
        this.alongY = alongY;
        /**
         * Null until first read.
         * @type {RailTile[]|null}
         */
        this._trackTiles = null;
        /**
         * Null until first read.
         * @type {RailTile[]|null}
         */
        this._branchTiles = null;
    }

    /**
     * @returns {string} the same for the same loop of the same track
     */
    get key() {
        return `${this.trackId};${this.start}`;
    }

    /**
     * @returns {RailTile[]} every tile it covers, with the track beside it and just past its far end
     */
    get tiles() {
        return [...this.trackTiles, ...this.branchTiles];
    }

    /**
     * @returns {RailTile[]} the tiles of its track it runs beside, and just past its far end
     */
    get trackTiles() {
        if (this._trackTiles === null) {
            this._trackTiles = this._collectTrackTiles();
        }
        return this._trackTiles;
    }

    /**
     * @returns {RailTile[]} the tiles it covers off its track
     */
    get branchTiles() {
        if (this._branchTiles === null) {
            this._branchTiles = this._collectBranchTiles();
        }
        return this._branchTiles;
    }

    /**
     * @returns {RailPoint[]} from where it leaves the track to the middle of the station
     */
    get entrancePoints() {
        return this.points.slice(0, this.points.length / 2);
    }

    /**
     * @returns {RailPoint[]} from the middle of the station to where it joins the track again
     */
    get exitPoints() {
        return this.points.slice(this.points.length / 2);
    }

    /**
     * @param {RailTile} tile
     * @returns {boolean} whether the tile is beside the half trains come in by
     */
    isTileOnEntranceHalf(tile) {
        const [fromX, fromY] = this.points[0];
        const along = (tile.x + TILE_CENTER - fromX) * this.alongX + (tile.y + TILE_CENTER - fromY) * this.alongY;
        return along < SIDING_TILES / 2;
    }

    /**
     * @param {number} distance
     * @returns {RailPoint}
     */
    getPointAt(distance) {
        return getPolylinePointAt(this.points, this.cumulative, distance - this.start);
    }

    /**
     * @param {RailSidingEntry|null} other
     * @returns {boolean} whether both are the same loop of the same track
     */
    isSameAs(other) {
        return other !== null && other.key === this.key;
    }

    /**
     * @private
     * @returns {RailTile[]}
     */
    _collectTrackTiles() {
        const [fromX, fromY] = this.points[0];
        const points = [];
        for (let along = TILE_CENTER; along < SIDING_TILES + CLEARANCE_TILES; along++) {
            points.push([fromX + this.alongX * along, fromY + this.alongY * along]);
        }
        return getTilesByPoints(points);
    }

    /**
     * @private
     * @returns {RailTile[]}
     */
    _collectBranchTiles() {
        const points = [];
        for (let along = RASTER_STEP_TILES / 2; along < this.length; along += RASTER_STEP_TILES) {
            points.push(this.getPointAt(this.start + along));
        }
        const trackKeys = new Set(this.trackTiles.map(tile => tileKeyAt(tile.x, tile.y)));
        return getTilesByPoints(points).filter(tile => !trackKeys.has(tileKeyAt(tile.x, tile.y)));
    }
}

/**
 * @param {RailPoint[]} points
 * @returns {RailTile[]} the tiles they lie on, each once
 */
function getTilesByPoints(points) {
    const tileByKey = new Map();
    for (const [pointX, pointY] of points) {
        const x = Math.floor(pointX);
        const y = Math.floor(pointY);
        tileByKey.set(tileKeyAt(x, y), {x, y});
    }
    return Array.from(tileByKey.values());
}

/**
 * The siding leaving a track at a distance; null where the track is not straight for its whole run.
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @param {number} start
 * @returns {RailSidingEntry|null}
 */
export function buildSidingOrNull(rails, trackId, start) {
    const {points, cumulative} = rails.getTrackById(trackId);
    const k = cumulative.findLastIndex(distance => distance <= start + STRAIGHT_TOLERANCE_TILES);
    if (k === -1 || k === points.length - 1 || cumulative[k + 1] < start + SIDING_TILES - STRAIGHT_TOLERANCE_TILES) {
        return null;
    }
    const [ax, ay] = points[k];
    const [alongX, alongY] = getUnit(points[k], points[k + 1]);
    // Right of travel, with y down.
    const getPoint = (along, across) => [
        ax + alongX * (start - cumulative[k] + along) - alongY * across,
        ay + alongY * (start - cumulative[k] + along) + alongX * across,
    ];
    const rampIn = [];
    const rampOut = [];
    for (let sample = 0; sample <= RAMP_SAMPLES; sample++) {
        const t = sample / RAMP_SAMPLES;
        const eased = t * t * (3 - 2 * t);
        rampIn.push(getPoint(RAMP_TILES * t, SIDING_OFFSET_TILES * eased));
        rampOut.push(getPoint(RAMP_TILES * t + RAMP_TILES + STATION_WIDTH, SIDING_OFFSET_TILES * (1 - eased)));
    }
    return new RailSidingEntry(trackId, start, rampIn, rampOut);
}
