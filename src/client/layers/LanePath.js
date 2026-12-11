import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";
import {LANE_LEVEL_BURIED, LANE_LEVEL_ELEVATED_1} from "@/sim/LaneIndex.js";

const HALF_TILE = TILE_SIZE / 2;

/**
 * Where an elevated lane runs, in world pixels off its ground lane: up and to the right, so it
 * clears a ground belt beneath it in either orientation; a buried lane runs the other way.
 * @type {Point}
 */
export const LANE_LIFT = {x: 12, y: -12};

/**
 * How far a level's lane runs off the ground lane where it crosses a tile edge: the lift's component
 * along that edge, for levels from the buried one to the first elevated one.
 * @param {Direction} side - the edge's side of the tile
 * @param {LaneLevel} level
 * @returns {Point}
 */
export function getLaneOffsetBySide(side, level) {
    const clamped = Math.min(Math.max(level, LANE_LEVEL_BURIED), LANE_LEVEL_ELEVATED_1);
    if (Direction.dx(side) === 0) {
        return {x: LANE_LIFT.x * clamped, y: 0};
    }
    return {x: 0, y: LANE_LIFT.y * clamped};
}

/**
 * One cell's stretch of a lane: straight in from the edge items enter over to the tile center, then
 * straight out to the edge they leave by, so a turn is square.
 */
export class LanePathEntry {

    /**
     * @param {Object} stretch
     * @param {number} stretch.tileX - the cell this stretch crosses
     * @param {number} stretch.tileY
     * @param {Direction} stretch.direction - the cell's facing, the edge items leave by
     * @param {Point} stretch.entry - the edge midpoint items arrive at
     * @param {Point} stretch.center - the tile center
     * @param {Point} stretch.exit - the edge midpoint items leave by
     */
    constructor({
        tileX,
        tileY,
        direction,
        entry,
        center,
        exit,
    }) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
        this.entry = entry;
        this.center = center;
        this.exit = exit;
        this.length = TILE_SIZE;
    }

    /**
     * The point a distance into this stretch.
     * @param {number} distance - world pixels from the entry edge
     * @returns {Point}
     */
    getPointByDistance(distance) {
        if (distance < HALF_TILE) {
            const t = distance / HALF_TILE;
            return {
                x: this.entry.x + t * (this.center.x - this.entry.x),
                y: this.entry.y + t * (this.center.y - this.entry.y),
            };
        }
        const t = (distance - HALF_TILE) / HALF_TILE;
        return {
            x: this.center.x + t * (this.exit.x - this.center.x),
            y: this.center.y + t * (this.exit.y - this.center.y),
        };
    }
}

/**
 * The line a lane's items ride, one stretch per cell, turning square at the center of a cell items
 * turn in. Positions come off it by distance from the lane's input edge.
 */
export class LanePath {

    /**
     * @param {LanePathEntry[]} entries - one per cell, head first
     * @param {LaneLiftEntry[]} lifts - one per cell: how far off the ground lane it enters and leaves
     */
    constructor(entries, lifts) {
        this._entries = entries;
        this._lifts = lifts;
        /**
         * Distance at each stretch's start, with the lane's total length last.
         * @type {number[]}
         * @private
         */
        this._starts = [0];
        let total = 0;
        for (const entry of entries) {
            total += entry.length;
            this._starts.push(total);
        }
    }

    /**
     * @returns {number} the lane's total length, in world pixels
     */
    get length() {
        return this._starts[this._starts.length - 1];
    }

    /**
     * The distance at which a cell's stretch starts; the index past the last cell gives the
     * lane's total length.
     * @param {number} index - cell index, head first
     * @returns {number}
     */
    getDistanceByCellIndex(index) {
        return this._starts[index];
    }

    /**
     * @param {number} index - cell index, head first
     * @returns {number}
     */
    getLengthByCellIndex(index) {
        return this._entries[index].length;
    }

    /**
     * @param {number} index - cell index, head first
     * @returns {LanePathEntry}
     */
    getEntryByCellIndex(index) {
        return this._entries[index];
    }

    /**
     * The cell a distance falls in; a distance on a boundary belongs to the cell it enters.
     * @param {number} distance - world pixels from the lane's input edge
     * @returns {number}
     */
    getCellIndexByDistance(distance) {
        let low = 0;
        let high = this._entries.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (this._starts[mid] <= distance) {
                low = mid;
            } else {
                high = mid - 1;
            }
        }
        return low;
    }

    /**
     * The point a distance along the lane, clamped to its ends.
     * @param {number} distance - world pixels from the lane's input edge
     * @returns {Point}
     */
    getPointByDistance(distance) {
        if (distance <= 0) {
            return this._entries[0].getPointByDistance(0);
        }
        const last = this._entries.length - 1;
        if (distance >= this.length) {
            return this._entries[last].getPointByDistance(this._entries[last].length);
        }
        const index = this.getCellIndexByDistance(distance);
        const along = distance - this._starts[index];
        const point = this._entries[index].getPointByDistance(along);
        return this._lifts[index].applyAt(point, along / this._entries[index].length);
    }
}

/**
 * How far a cell's stretch runs off the ground lane: the offset at its entry edge and at its exit
 * edge, eased linearly between.
 */
export class LaneLiftEntry {

    /**
     * @param {Point} entryOffset
     * @param {Point} exitOffset
     */
    constructor(entryOffset, exitOffset) {
        this.entryOffset = entryOffset;
        this.exitOffset = exitOffset;
    }

    /**
     * @param {Point} point
     * @param {number} t 0..1 through the stretch
     * @returns {Point}
     */
    applyAt(point, t) {
        return {
            x: point.x + this.entryOffset.x + t * (this.exitOffset.x - this.entryOffset.x),
            y: point.y + this.entryOffset.y + t * (this.exitOffset.y - this.entryOffset.y),
        };
    }
}

const NO_OFFSET = {x: 0, y: 0};
export const GROUND_LANE_LIFT = new LaneLiftEntry(NO_OFFSET, NO_OFFSET);

/**
 * The center of a tile, in world pixels.
 * @param {number} tileX
 * @param {number} tileY
 * @returns {Point}
 */
function getCenterByTile(tileX, tileY) {
    return {
        x: tileX * TILE_SIZE + TILE_SIZE / 2,
        y: tileY * TILE_SIZE + TILE_SIZE / 2,
    };
}

/**
 * The midpoint of a tile's edge on one side.
 * @param {Point} center
 * @param {Direction} side
 * @returns {Point}
 */
function getEdgeMidpointBySide(center, side) {
    return {
        x: center.x + Direction.dx(side) * HALF_TILE,
        y: center.y + Direction.dy(side) * HALF_TILE,
    };
}

/**
 * One cell's stretch: items enter over the edge behind their travel and leave by the cell's facing.
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction} incoming - the way items travel as they enter the cell
 * @param {Direction} direction - the cell's facing, the way items leave it
 * @returns {LanePathEntry}
 */
export function buildLanePathEntry(tileX, tileY, incoming, direction) {
    if (incoming === Direction.invert(direction)) {
        throw new Error(`Lane cell at ${tileX},${tileY} is entered head-on`);
    }
    const center = getCenterByTile(tileX, tileY);
    return new LanePathEntry({
        tileX,
        tileY,
        direction,
        entry: getEdgeMidpointBySide(center, Direction.invert(incoming)),
        center,
        exit: getEdgeMidpointBySide(center, direction),
    });
}

/**
 * The path a lane's cells trace.
 * @param {CacheEntry[]} cells - head first
 * @param {Direction[]} incomings - the way items travel entering each cell
 * @param {LaneLiftEntry[]} lifts - one per cell
 * @returns {LanePath}
 */
export function buildLanePath(cells, incomings, lifts) {
    const entries = [];
    for (let i = 0; i < cells.length; i += 1) {
        entries.push(buildLanePathEntry(
            cells[i].tileX,
            cells[i].tileY,
            incomings[i],
            cells[i].data.direction,
        ));
    }
    return new LanePath(entries, lifts);
}
