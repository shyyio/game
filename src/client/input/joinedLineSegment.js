import {getCrossAxis, getPointAlong} from "@/client/input/lineRoutes.js";

/**
 * Where a joined line's tiles stand.
 * @typedef {Object} JoinedLineGrid
 * @property {function(number, number): boolean} hasLineAt
 * @property {function(number, number): boolean} hasPortAt - whether an object meets the line on the tile
 */

/**
 * A moved segment: the tiles that join the line and the ones that leave it.
 * @typedef {Object} JoinedLineMove
 * @property {Point[]} added
 * @property {Point[]} removed
 */

/**
 * The straight run of the line through a tile along an axis.
 * @param {JoinedLineGrid} grid
 * @param {Point} tile - one of the line
 * @param {Axis} axis
 * @returns {Point[]}
 */
export function collectJoinedLineSegment(grid, tile, axis) {
    let start = tile;
    for (let previous = getPointAlong(start, axis, -1); grid.hasLineAt(previous.x, previous.y); previous = getPointAlong(start, axis, -1)) {
        start = previous;
    }
    const segment = [];
    for (let next = start; grid.hasLineAt(next.x, next.y); next = getPointAlong(next, axis, 1)) {
        segment.push(next);
    }
    return segment;
}

/**
 * What one tile of a moving segment is joined to across the segment's axis.
 */
class SegmentColumnEntry {

    /**
     * @param {Object} config
     * @param {Point} config.tile
     * @param {boolean} config.hasPort - whether an object meets the tile
     * @param {boolean} config.hasBranchBehind - on the side the segment moves away from
     * @param {boolean} config.hasBranchAhead - on the side it moves to
     */
    constructor({
        tile,
        hasPort,
        hasBranchBehind,
        hasBranchAhead,
    }) {
        this.tile = tile;
        this.hasPort = hasPort;
        this.hasBranchAhead = hasBranchAhead;
        this.isHeld = hasPort || hasBranchBehind;
        // Whether the line runs on from the tile to where the segment lands.
        this.isStem = this.isHeld && hasBranchAhead;
        // Whether the tile outlasts the move.
        this.isKept = this.isStem;
    }
}

/**
 * Moves a segment across its axis. Every branch off it, and every port it meets, stays joined: a
 * branch it moves away from stretches, one it moves along shrinks. Side by side branches are joined
 * already, so one of them stretches for all.
 * @param {JoinedLineGrid} grid
 * @param {Point[]} segment
 * @param {Axis} axis - the segment's
 * @param {number} offset - not zero
 * @returns {JoinedLineMove|null} null when a branch is too short or another line is in the way
 */
export function moveJoinedLineSegment(grid, segment, axis, offset) {
    const crossAxis = getCrossAxis(axis);
    const step = Math.sign(offset);
    const distance = Math.abs(offset);
    const columns = buildColumns(grid, segment, crossAxis, step);
    const added = [];
    const removed = [];
    for (const [columnIndex, column] of columns.entries()) {
        if (!column.isKept) {
            removed.push(column.tile);
        }
        for (let index = 1; index < distance; index += 1) {
            const crossed = getPointAlong(column.tile, crossAxis, index * step);
            const hasLine = grid.hasLineAt(crossed.x, crossed.y);
            if (column.hasBranchAhead) {
                if (!hasLine || (!column.isHeld && isJoinedAside(grid, crossed, axis, columns, columnIndex))) {
                    return null;
                }
                if (!column.isHeld) {
                    removed.push(crossed);
                }
            } else if (column.isStem) {
                if (hasLine) {
                    return null;
                }
                added.push(crossed);
            }
        }
    }
    const landings = columns.map(column => getPointAlong(column.tile, crossAxis, offset));
    if (!isLandingClear(grid, landings, columns)) {
        return null;
    }
    for (const landing of landings) {
        if (!grid.hasLineAt(landing.x, landing.y)) {
            added.push(landing);
        }
    }
    return {added, removed};
}

/**
 * The segment's tiles with what they are joined to, one stem picked for each run of held ones.
 * @param {JoinedLineGrid} grid
 * @param {Point[]} segment
 * @param {Axis} crossAxis
 * @param {number} step - the direction of the move
 * @returns {SegmentColumnEntry[]}
 */
function buildColumns(grid, segment, crossAxis, step) {
    const columns = segment.map(tile => {
        const behind = getPointAlong(tile, crossAxis, -step);
        const ahead = getPointAlong(tile, crossAxis, step);
        return new SegmentColumnEntry({
            tile,
            hasPort: grid.hasPortAt(tile.x, tile.y),
            hasBranchBehind: grid.hasLineAt(behind.x, behind.y),
            hasBranchAhead: grid.hasLineAt(ahead.x, ahead.y),
        });
    });
    let run = [];
    for (const column of columns) {
        if (column.isHeld) {
            run.push(column);
        } else {
            holdRun(run);
            run = [];
        }
    }
    holdRun(run);
    return columns;
}

/**
 * Picks the stem of a run of side by side held tiles, and keeps the tiles its ports need.
 * @param {SegmentColumnEntry[]} run
 * @returns {void}
 */
function holdRun(run) {
    if (run.length === 0) {
        return;
    }
    if (!run.some(column => column.isStem)) {
        run[0].isStem = true;
        run[0].isKept = true;
    }
    if (run.some(column => column.hasPort)) {
        for (const column of run) {
            column.isKept = true;
        }
    }
}

/**
 * Whether the segment can land: every branch it moves along reaches that far, and any other tile of
 * a line there is joined to such a branch.
 * @param {JoinedLineGrid} grid
 * @param {Point[]} landings - where each column lands
 * @param {SegmentColumnEntry[]} columns
 * @returns {boolean}
 */
function isLandingClear(grid, landings, columns) {
    let hasUnjoinedLine = false;
    let hasBranch = false;
    for (const [index, landing] of landings.entries()) {
        const hasLine = grid.hasLineAt(landing.x, landing.y);
        if (columns[index].hasBranchAhead && !hasLine) {
            return false;
        }
        if (hasLine) {
            hasBranch = hasBranch || columns[index].hasBranchAhead;
            hasUnjoinedLine = !hasBranch;
        } else if (hasUnjoinedLine) {
            return false;
        } else {
            hasBranch = false;
        }
    }
    return !hasUnjoinedLine;
}

/**
 * Whether a tile the segment sweeps up is joined to anything but its own column and the branches
 * swept up beside it.
 * @param {JoinedLineGrid} grid
 * @param {Point} tile
 * @param {Axis} axis - the segment's
 * @param {SegmentColumnEntry[]} columns
 * @param {number} columnIndex - the tile's
 * @returns {boolean}
 */
function isJoinedAside(grid, tile, axis, columns, columnIndex) {
    if (grid.hasPortAt(tile.x, tile.y)) {
        return true;
    }
    for (const side of [-1, 1]) {
        const beside = getPointAlong(tile, axis, side);
        const column = columns[columnIndex + side];
        const isSweptUp = column !== undefined && column.hasBranchAhead;
        if (!isSweptUp && grid.hasLineAt(beside.x, beside.y)) {
            return true;
        }
    }
    return false;
}
