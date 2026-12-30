import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@spup/sdk";
import {getChevronCellIndices} from "./beltChevrons.js";

const {UP, RIGHT, DOWN} = Direction;

/**
 * @param {Direction} direction
 * @param {number} count
 * @returns {Direction[]}
 */
function run(direction, count) {
    return new Array(count).fill(direction);
}

test("a lone belt carries one chevron", () => {
    assert.deepEqual(getChevronCellIndices([UP]), [0]);
});

test("a two-belt line marks only its tail, its head being beside it", () => {
    assert.deepEqual(getChevronCellIndices(run(UP, 2)), [1]);
});

test("a straight line marks its head, its middle and its tail", () => {
    assert.deepEqual(getChevronCellIndices(run(UP, 9)), [0, 4, 8]);
});

test("an even segment's middle chevron takes the downstream of its two middle tiles", () => {
    assert.deepEqual(getChevronCellIndices(run(UP, 10)), [0, 5, 9]);
});

test("a segment shorter than three tiles carries no middle chevron", () => {
    const squareWave = [].concat(run(RIGHT, 2), run(UP, 2), run(RIGHT, 2), run(DOWN, 2), run(RIGHT, 2));
    assert.deepEqual(getChevronCellIndices(squareWave), [0, 9]);
});

test("every segment of three tiles or more carries its own middle chevron", () => {
    const corner = [].concat(run(UP, 5), run(RIGHT, 5));
    assert.deepEqual(getChevronCellIndices(corner), [0, 2, 7, 9]);
});

test("a middle chevron beside an end chevron is dropped", () => {
    assert.deepEqual(getChevronCellIndices(run(UP, 3)), [0, 2]);
    assert.deepEqual(getChevronCellIndices(run(UP, 4)), [0, 3]);
    assert.deepEqual(getChevronCellIndices(run(UP, 5)), [0, 2, 4]);
});
