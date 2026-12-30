import {Direction, LANE_LEVEL_BURIED, LANE_LEVEL_SURFACE, getCrossAxis, getPointAlong, getStepDirection, getTilesBetween} from "@spup/sdk/client";
import {getBeltKindByLevelsOrNull, getBeltKindByTravel} from "../common/constants.js";

/**
 * One belt of a path: the side of its tile items enter by and the one they leave by.
 */
export class BeltPathCell {

    /**
     * @param {Object} config
     * @param {number} config.tileX
     * @param {number} config.tileY
     * @param {Direction} config.sideIn
     * @param {Direction} config.sideOut
     * @param {LaneLevel} config.inLevel
     * @param {LaneLevel} config.outLevel
     */
    constructor({
        tileX,
        tileY,
        sideIn,
        sideOut,
        inLevel,
        outLevel,
    }) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.sideIn = sideIn;
        this.sideOut = sideOut;
        this.inLevel = inLevel;
        this.outLevel = outLevel;
    }

    /**
     * @returns {boolean}
     */
    get isStraight() {
        return this.sideIn === Direction.invert(this.sideOut);
    }

    /**
     * @returns {boolean} whether it stays on one level
     */
    get isFlat() {
        return this.inLevel === this.outLevel;
    }

    /**
     * @returns {BeltType}
     */
    get kind() {
        if (this.isFlat) {
            return getBeltKindByTravel(Direction.invert(this.sideIn), this.sideOut, this.inLevel);
        }
        return getBeltKindByLevelsOrNull(this.inLevel, this.outLevel);
    }

    /**
     * @returns {BeltPathCell} the same belt with items running the other way
     */
    reverse() {
        return new BeltPathCell({
            tileX: this.tileX,
            tileY: this.tileY,
            sideIn: this.sideOut,
            sideOut: this.sideIn,
            inLevel: this.outLevel,
            outLevel: this.inLevel,
        });
    }
}

/**
 * @param {BeltPathCell[]} cells
 * @returns {BeltPathCell[]} the same line with items running the other way
 */
export function reverseBeltPath(cells) {
    return cells.map(cell => cell.reverse()).reverse();
}

/**
 * The belts along a route that stays on one level. A loose end runs straight off its tile.
 * @param {Point[]} tiles
 * @param {Direction|null} fromSide - the side the first tile is connected at
 * @param {Direction|null} toSide - the side the last tile is connected at
 * @param {LaneLevel} level
 * @param {Direction} looseDirection - the way a lone unconnected belt runs
 * @returns {BeltPathCell[]}
 */
export function buildBeltPath(tiles, fromSide, toSide, level, looseDirection) {
    return tiles.map((tile, index) => {
        let sideIn = fromSide;
        let sideOut = toSide;
        if (index > 0) {
            sideIn = getStepDirection(tile, tiles[index - 1]);
        }
        if (index < tiles.length - 1) {
            sideOut = getStepDirection(tile, tiles[index + 1]);
        }
        if (sideIn === null && sideOut === null) {
            sideOut = looseDirection;
        }
        if (sideIn === null) {
            sideIn = Direction.invert(sideOut);
        }
        if (sideOut === null) {
            sideOut = Direction.invert(sideIn);
        }
        return new BeltPathCell({tileX: tile.x, tileY: tile.y, sideIn, sideOut, inLevel: level, outLevel: level});
    });
}

/**
 * The first and last cell of a straight segment of a line.
 * @typedef {Object} BeltSegment
 * @property {number} startIndex
 * @property {number} endIndex
 */

/**
 * The straight segment of a line through a cell, corners included.
 * @param {BeltPathCell[]} line
 * @param {number} index
 * @param {boolean} isEntryLeg - for a corner, whether the leg items enter by is meant, not the one they leave by
 * @returns {BeltSegment}
 */
export function getBeltSegment(line, index, isEntryLeg) {
    const travel = isEntryLeg ? Direction.invert(line[index].sideIn) : line[index].sideOut;
    let startIndex = index;
    while (startIndex > 0 && line[startIndex].sideIn === Direction.invert(travel)) {
        startIndex -= 1;
    }
    let endIndex = index;
    while (endIndex < line.length - 1 && line[endIndex].sideOut === travel) {
        endIndex += 1;
    }
    return {startIndex, endIndex};
}

/**
 * A line with one straight segment moved across its axis. The segments beside it stretch or shrink
 * to follow, and a connected end stays put with a belt leading to it.
 * @param {Object} config
 * @param {BeltPathCell[]} config.line - head first, the buried belts included
 * @param {BeltSegment} config.segment
 * @param {number} config.offset - in tiles along the other axis
 * @param {boolean} config.isHeadConnected
 * @param {boolean} config.isTailConnected
 * @returns {BeltPathCell[]|null} null when the line does not fit
 */
export function moveBeltSegment({
    line,
    segment,
    offset,
    isHeadConnected,
    isTailConnected,
}) {
    const {startIndex, endIndex} = segment;
    const moved = getMovedTiles(line, segment, offset);
    const movedStart = moved[0];
    const movedEnd = moved[moved.length - 1];

    let tiles = moved;
    if (startIndex > 0) {
        const pivotIndex = getBeltSegment(line, startIndex, true).startIndex;
        const leg = getTilesBetween(getTileByCell(line[pivotIndex]), movedStart);
        tiles = [...line.slice(0, pivotIndex).map(cell => getTileByCell(cell)), ...leg.slice(0, -1), ...tiles];
    } else if (isHeadConnected) {
        tiles = [...getTilesBetween(getTileByCell(line[0]), movedStart).slice(0, -1), ...tiles];
    }
    if (endIndex < line.length - 1) {
        const pivotIndex = getBeltSegment(line, endIndex, false).endIndex;
        const leg = getTilesBetween(movedEnd, getTileByCell(line[pivotIndex]));
        tiles = [...tiles, ...leg.slice(1), ...line.slice(pivotIndex + 1).map(cell => getTileByCell(cell))];
    } else if (isTailConnected) {
        tiles = [...tiles, ...getTilesBetween(movedEnd, getTileByCell(line[line.length - 1])).slice(1)];
    }

    const levelChanges = line.map((cell, index) => {
        if (index < startIndex || index > endIndex) {
            return cell;
        }
        const tile = moved[index - startIndex];
        return new BeltPathCell({
            tileX: tile.x,
            tileY: tile.y,
            sideIn: cell.sideIn,
            sideOut: cell.sideOut,
            inLevel: cell.inLevel,
            outLevel: cell.outLevel,
        });
    }).filter(cell => !cell.isFlat);
    return buildLineOrNull(tiles, line, levelChanges);
}

/**
 * @param {BeltPathCell[]} line
 * @param {BeltSegment} segment
 * @param {number} offset
 * @returns {Point[]} the segment's tiles moved across its axis
 */
function getMovedTiles(line, segment, offset) {
    const crossAxis = getCrossAxis(Direction.axis(getTravelBySegment(line, segment)));
    return line.slice(segment.startIndex, segment.endIndex + 1).map(cell => getPointAlong(getTileByCell(cell), crossAxis, offset));
}

/**
 * @param {BeltPathCell[]} line
 * @param {BeltSegment} segment
 * @returns {Direction} the way items run along the segment
 */
function getTravelBySegment(line, segment) {
    const start = line[segment.startIndex];
    if (segment.startIndex === segment.endIndex && segment.startIndex > 0) {
        return Direction.invert(start.sideIn);
    }
    return start.sideOut;
}

/**
 * @param {BeltPathCell} cell
 * @returns {Point}
 */
function getTileByCell(cell) {
    return {x: cell.tileX, y: cell.tileY};
}

/**
 * The line along new tiles between the old line's ends, changing level where it did.
 * @param {Point[]} tiles
 * @param {BeltPathCell[]} line
 * @param {BeltPathCell[]} levelChanges - in line order
 * @returns {BeltPathCell[]|null} null when it doubles back, crosses itself, or loses a level change
 */
function buildLineOrNull(tiles, line, levelChanges) {
    const cells = [];
    const seenKeys = new Set();
    let level = line[0].inLevel;
    let changeIndex = 0;
    for (const [index, tile] of tiles.entries()) {
        let sideIn = line[0].sideIn;
        let sideOut = line[line.length - 1].sideOut;
        if (index > 0) {
            sideIn = getStepDirection(tile, tiles[index - 1]);
        }
        if (index < tiles.length - 1) {
            sideOut = getStepDirection(tile, tiles[index + 1]);
        }
        const inLevel = level;
        const change = levelChanges[changeIndex];
        if (change !== undefined && change.tileX === tile.x && change.tileY === tile.y) {
            if (change.sideIn !== sideIn || change.sideOut !== sideOut) {
                return null;
            }
            level = change.outLevel;
            changeIndex += 1;
        }
        const cell = new BeltPathCell({tileX: tile.x, tileY: tile.y, sideIn, sideOut, inLevel, outLevel: level});
        const isBuriedBend = level === LANE_LEVEL_BURIED && !cell.isStraight;
        const standingLevel = cell.isFlat ? level : LANE_LEVEL_SURFACE;
        const key = `${tile.x},${tile.y},${standingLevel}`;
        if (sideIn === sideOut || isBuriedBend || seenKeys.has(key)) {
            return null;
        }
        seenKeys.add(key);
        cells.push(cell);
    }
    if (changeIndex < levelChanges.length) {
        return null;
    }
    return cells;
}
