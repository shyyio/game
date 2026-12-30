import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction, LANE_LEVEL_BURIED, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_SURFACE} from "@spup/sdk";
import {BELT_BEND_LEFT, BELT_BEND_RIGHT, BELT_NORMAL} from "../common/constants.js";
import {BeltPathCell, buildBeltPath, getBeltSegment, moveBeltSegment, reverseBeltPath} from "./beltPath.js";

const {UP, RIGHT, DOWN, LEFT} = Direction;

/**
 * @param {BeltPathCell[]} cells
 * @returns {number[][]}
 */
function cellPairs(cells) {
    return cells.map(cell => [cell.tileX, cell.tileY]);
}

/**
 * A surface line through tiles given as [x, y] pairs, connected at both of the given sides.
 * @param {number[][]} tiles
 * @param {Direction|null} [fromSide]
 * @param {Direction|null} [toSide]
 * @returns {BeltPathCell[]}
 */
function lineThrough(tiles, fromSide = null, toSide = null) {
    return buildBeltPath(tiles.map(([x, y]) => ({x, y})), fromSide, toSide, LANE_LEVEL_SURFACE, RIGHT);
}

test("a path bends where its tiles turn", () => {
    assert.deepEqual(lineThrough([[0, 0], [1, 0], [1, 1]]).map(cell => cell.kind), [BELT_NORMAL, BELT_BEND_RIGHT, BELT_NORMAL]);
});

test("a one-tile path between two ports joins their sides", () => {
    const [cell] = lineThrough([[0, 0]], LEFT, UP);
    assert.equal(cell.kind, BELT_BEND_LEFT);
});

test("reversing a path runs it from its other end", () => {
    const reversed = reverseBeltPath(lineThrough([[0, 0], [1, 0], [1, 1]]));
    assert.deepEqual(cellPairs(reversed), [[1, 1], [1, 0], [0, 0]]);
    assert.deepEqual(reversed.map(cell => cell.kind), [BELT_NORMAL, BELT_BEND_LEFT, BELT_NORMAL]);
});

// Right along y=0, down x=3, right along y=3.
const S_TILES = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3]];

test("a segment runs from corner to corner", () => {
    assert.deepEqual(getBeltSegment(lineThrough(S_TILES), 4, false), {startIndex: 3, endIndex: 6});
});

test("a corner belongs to either of its legs", () => {
    const line = lineThrough(S_TILES);
    assert.deepEqual(getBeltSegment(line, 3, true), {startIndex: 0, endIndex: 3});
    assert.deepEqual(getBeltSegment(line, 3, false), {startIndex: 3, endIndex: 6});
});

/**
 * @param {BeltPathCell[]} line
 * @param {number} index - a cell of the segment moved
 * @param {number} offset
 * @param {boolean} [isConnected] at both ends
 * @returns {BeltPathCell[]|null}
 */
function move(line, index, offset, isConnected = false) {
    return moveBeltSegment({
        line,
        segment: getBeltSegment(line, index, false),
        offset,
        isHeadConnected: isConnected,
        isTailConnected: isConnected,
    });
}

test("moving a middle segment stretches one neighbor and shrinks the other", () => {
    assert.deepEqual(
        cellPairs(move(lineThrough(S_TILES), 4, 1)),
        [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [4, 1], [4, 2], [4, 3], [5, 3]],
    );
});

test("a loose straight line moves whole", () => {
    assert.deepEqual(cellPairs(move(lineThrough([[0, 0], [1, 0], [2, 0]]), 1, -2)), [[0, -2], [1, -2], [2, -2]]);
});

test("a connected line keeps a belt at each port", () => {
    assert.deepEqual(
        cellPairs(move(lineThrough([[0, 0], [1, 0], [2, 0]], LEFT, RIGHT), 1, 1, true)),
        [[0, 0], [0, 1], [1, 1], [2, 1], [2, 0]],
    );
});

test("a segment moved in line with the next one merges with it", () => {
    assert.deepEqual(
        cellPairs(move(lineThrough(S_TILES), 1, 3)),
        [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3]],
    );
});

test("a segment cannot fold back over the next one", () => {
    const hook = lineThrough([[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2]]);
    assert.equal(move(hook, 1, 2), null);
});

test("a segment cannot move into its own port", () => {
    assert.equal(move(lineThrough([[0, 0], [1, 0], [2, 0]], UP, RIGHT), 1, -1, true), null);
});

/**
 * Up a ramp at x=1, along level 1, and down one at x=4.
 * @returns {BeltPathCell[]}
 */
function bridgeLine() {
    const levels = [0, 0, 1, 1, 1, 0, 0].map(level => LANE_LEVEL_SURFACE + level);
    return [0, 1, 2, 3, 4, 5].map(tileX => new BeltPathCell({
        tileX, tileY: 0, sideIn: LEFT, sideOut: RIGHT, inLevel: levels[tileX], outLevel: levels[tileX + 1],
    }));
}

test("ramps move with their segment", () => {
    const line = bridgeLine();
    const moved = move(line, 2, 1);
    assert.deepEqual(moved.map(cell => [cell.inLevel, cell.outLevel]), line.map(cell => [cell.inLevel, cell.outLevel]));
    assert.deepEqual(cellPairs(moved)[1], [1, 1]);
});

test("a segment cannot shrink its neighbor past a ramp", () => {
    const rampAt = 1;
    const line = lineThrough([[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2]]).map((cell, index) => new BeltPathCell({
        tileX: cell.tileX,
        tileY: cell.tileY,
        sideIn: cell.sideIn,
        sideOut: cell.sideOut,
        inLevel: index > rampAt ? LANE_LEVEL_ELEVATED_1 : LANE_LEVEL_SURFACE,
        outLevel: index >= rampAt ? LANE_LEVEL_ELEVATED_1 : LANE_LEVEL_SURFACE,
    }));
    assert.equal(move(line, 4, -2), null);
    assert.notEqual(move(line, 4, -1), null);
});

test("a tunnel moves with its segment", () => {
    const levels = [LANE_LEVEL_SURFACE, LANE_LEVEL_BURIED, LANE_LEVEL_BURIED, LANE_LEVEL_SURFACE];
    const line = [0, 1, 2].map(tileX => new BeltPathCell({
        tileX, tileY: 0, sideIn: LEFT, sideOut: RIGHT, inLevel: levels[tileX], outLevel: levels[tileX + 1],
    }));
    assert.deepEqual(cellPairs(move(line, 1, 2)), [[0, 2], [1, 2], [2, 2]]);
});
