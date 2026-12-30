import {test} from "node:test";
import assert from "node:assert/strict";
import {Axis} from "@/common/constants.js";
import {collectJoinedLineSegment, moveJoinedLineSegment} from "@/client/input/joinedLineSegment.js";

/**
 * A grid drawn as rows: "o" a tile of the line, "p" one meeting a port.
 * @param {string[]} rows
 * @returns {JoinedLineGrid}
 */
function createGrid(rows) {
    const getCell = (x, y) => (rows[y] === undefined ? undefined : rows[y][x]);
    return {
        hasLineAt: (x, y) => getCell(x, y) === "o" || getCell(x, y) === "p",
        hasPortAt: (x, y) => getCell(x, y) === "p",
    };
}

/**
 * The rows once the horizontal segment through (x, y) moved.
 * @param {string[]} rows
 * @param {number} x
 * @param {number} y
 * @param {number} offset
 * @returns {string[]|null}
 */
function getMovedRowsOrNull(rows, x, y, offset) {
    const grid = createGrid(rows);
    const move = moveJoinedLineSegment(grid, collectJoinedLineSegment(grid, {x, y}, Axis.HORIZONTAL), Axis.HORIZONTAL, offset);
    if (move === null) {
        return null;
    }
    const cells = rows.map(row => Array.from(row));
    for (const tile of move.removed) {
        cells[tile.y][tile.x] = ".";
    }
    for (const tile of move.added) {
        cells[tile.y][tile.x] = "o";
    }
    return cells.map(row => row.join(""));
}

test("a segment runs through its branches from end to end", () => {
    const grid = createGrid([
        "oooo.o",
        ".o....",
    ]);
    assert.deepEqual(collectJoinedLineSegment(grid, {x: 2, y: 0}, Axis.HORIZONTAL).map(tile => tile.x), [0, 1, 2, 3]);
    assert.deepEqual(collectJoinedLineSegment(grid, {x: 1, y: 1}, Axis.VERTICAL).map(tile => tile.y), [0, 1]);
});

test("a loose segment moves whole", () => {
    assert.deepEqual(getMovedRowsOrNull(["ooo", "...", "..."], 1, 0, 2), ["...", "...", "ooo"]);
});

test("a branch the segment moves away from stretches", () => {
    assert.deepEqual(getMovedRowsOrNull([".o.", "ooo", "...", "..."], 1, 1, 2), [".o.", ".o.", ".o.", "ooo"]);
});

test("a branch the segment moves along shrinks", () => {
    assert.deepEqual(getMovedRowsOrNull(["ooo", ".o.", ".o.", ".o."], 1, 0, 2), ["...", "...", "ooo", ".o."]);
});

test("a tile at a port stays, joined to the moved segment", () => {
    assert.deepEqual(getMovedRowsOrNull(["poo", "...", "..."], 1, 0, 2), ["p..", "o..", "ooo"]);
});

test("a segment does not move past the end of a branch", () => {
    assert.equal(getMovedRowsOrNull(["ooo", ".o.", "...", "..."], 1, 0, 2), null);
});

test("a segment does not move past a branch's own branch", () => {
    assert.equal(getMovedRowsOrNull(["ooo.", ".oo.", ".o..", ".o.."], 1, 0, 2), null);
});

test("a segment does not land on another line", () => {
    assert.equal(getMovedRowsOrNull(["ooo", "...", "..o"], 1, 0, 2), null);
});

test("a segment merges with the one its branch ends at", () => {
    assert.deepEqual(getMovedRowsOrNull(["ooo..", "..o..", "..ooo"], 1, 0, 2), [".....", ".....", "ooooo"]);
});

test("side by side branches stretch by one of them", () => {
    assert.deepEqual(getMovedRowsOrNull(["oo", "oo", "..", "..", ".."], 0, 1, 3), ["oo", "o.", "o.", "o.", "oo"]);
});

test("a segment moved off side by side branches moves back in one go", () => {
    assert.deepEqual(getMovedRowsOrNull(["oo", "o.", "o.", "o.", "oo"], 0, 4, -3), ["oo", "oo", "..", "..", ".."]);
});

test("side by side pipes at ports all stay, one of them stretching", () => {
    assert.deepEqual(getMovedRowsOrNull(["pp", "..", ".."], 0, 0, 2), ["pp", "o.", "oo"]);
});

test("a segment moves back onto the pipes it left at ports", () => {
    assert.deepEqual(getMovedRowsOrNull(["pp", "o.", "oo"], 0, 2, -2), ["pp", "..", ".."]);
});

test("a segment moved along a ladder takes up its rungs", () => {
    assert.deepEqual(getMovedRowsOrNull(["oo", "oo", "oo", "oo", "oo"], 0, 4, -3), ["oo", "oo", "..", "..", ".."]);
});

test("branches apart from each other each stretch", () => {
    assert.deepEqual(getMovedRowsOrNull(["o.o", "ooo", "...", "..."], 1, 1, 2), ["o.o", "o.o", "o.o", "ooo"]);
});
