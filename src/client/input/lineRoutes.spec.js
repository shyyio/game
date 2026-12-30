import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {collectLineRoutes} from "@/client/input/lineRoutes.js";

const {UP, RIGHT, DOWN, LEFT} = Direction;

/**
 * @param {Point[]} tiles
 * @returns {number[][]}
 */
function pairs(tiles) {
    return tiles.map(tile => [tile.x, tile.y]);
}

/**
 * @param {Point} from
 * @param {Direction|null} fromSide
 * @param {Point} to
 * @param {Direction|null} toSide
 * @returns {number[][]} the best route's tiles
 */
function bestRoute(from, fromSide, to, toSide) {
    return pairs(collectLineRoutes({from, fromSide, to, toSide})[0]);
}

test("two loose ends join in an S along the longer axis", () => {
    assert.deepEqual(
        bestRoute({x: 0, y: 0}, null, {x: 4, y: 1}, null),
        [[0, 0], [1, 0], [2, 0], [2, 1], [3, 1], [4, 1]],
    );
});

test("a line leaves a port straight even along the shorter axis", () => {
    assert.deepEqual(
        bestRoute({x: 0, y: 0}, UP, {x: 4, y: 2}, null).slice(0, 2),
        [[0, 0], [0, 1]],
    );
});

test("ports at right angles join in an L", () => {
    assert.deepEqual(
        bestRoute({x: 0, y: 0}, LEFT, {x: 2, y: 2}, DOWN),
        [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
    );
});

test("aligned tiles have one route", () => {
    assert.equal(collectLineRoutes({from: {x: 0, y: 0}, fromSide: null, to: {x: 3, y: 0}, toSide: null}).length, 1);
});

test("a line cannot leave through the side it is connected at", () => {
    assert.deepEqual(collectLineRoutes({from: {x: 0, y: 0}, fromSide: RIGHT, to: {x: 3, y: 0}, toSide: null}), []);
});

test("a diagonal neighbor is reached either way round", () => {
    assert.equal(collectLineRoutes({from: {x: 0, y: 0}, fromSide: null, to: {x: 1, y: 1}, toSide: null}).length, 2);
});
