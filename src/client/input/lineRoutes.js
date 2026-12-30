import {Axis, Direction} from "@/common/constants.js";
import {tileKeyAt} from "@/common/util.js";

// How far a shape falls from the best one: leaving or reaching a port at an angle counts most, then
// an L where an S fits, then setting off along the shorter axis.
const ROUTE_COST_TURN_AT_END = 4;
const ROUTE_COST_SINGLE_BEND = 2;
const ROUTE_COST_SHORT_AXIS_FIRST = 1;

/**
 * @param {Point} point
 * @param {Axis} axis
 * @param {number} distance
 * @returns {Point} the point that far along an axis
 */
export function getPointAlong(point, axis, distance) {
    if (axis === Axis.HORIZONTAL) {
        return {x: point.x + distance, y: point.y};
    }
    return {x: point.x, y: point.y + distance};
}

/**
 * @param {Axis} axis
 * @returns {Axis} the other one
 */
export function getCrossAxis(axis) {
    if (axis === Axis.HORIZONTAL) {
        return Axis.VERTICAL;
    }
    return Axis.HORIZONTAL;
}

/**
 * The straight tiles between two aligned ones, both included.
 * @param {Point} from
 * @param {Point} to
 * @returns {Point[]}
 */
export function getTilesBetween(from, to) {
    const stepX = Math.sign(to.x - from.x);
    const stepY = Math.sign(to.y - from.y);
    const tiles = [{x: from.x, y: from.y}];
    for (let x = from.x, y = from.y; x !== to.x || y !== to.y;) {
        x += stepX;
        y += stepY;
        tiles.push({x, y});
    }
    return tiles;
}

/**
 * The tiles of the straight legs through a list of corners.
 * @param {Point[]} corners
 * @returns {Point[]}
 */
function getTilesByCorners(corners) {
    const tiles = [corners[0]];
    for (let index = 1; index < corners.length; index += 1) {
        for (const tile of getTilesBetween(corners[index - 1], corners[index]).slice(1)) {
            tiles.push(tile);
        }
    }
    return tiles;
}

/**
 * The ways a line may run between two tiles, best first: straight, S-shaped or L-shaped, leaving
 * and reaching a connected end's tile by a side other than the connected one.
 * @param {Object} config
 * @param {Point} config.from
 * @param {Direction|null} config.fromSide - the side the line is connected at, null for a loose end
 * @param {Point} config.to
 * @param {Direction|null} config.toSide
 * @returns {Point[][]} tile lists; empty when nothing fits
 */
export function collectLineRoutes({
    from,
    fromSide,
    to,
    toSide,
}) {
    if (from.x === to.x && from.y === to.y) {
        if (fromSide !== null && fromSide === toSide) {
            return [];
        }
        return [[from]];
    }
    const width = Math.abs(to.x - from.x);
    const height = Math.abs(to.y - from.y);
    const middleX = from.x + Math.sign(to.x - from.x) * Math.ceil(width / 2);
    const middleY = from.y + Math.sign(to.y - from.y) * Math.ceil(height / 2);
    const routes = [
        getTilesByCorners([from, {x: middleX, y: from.y}, {x: middleX, y: to.y}, to]),
        getTilesByCorners([from, {x: from.x, y: middleY}, {x: to.x, y: middleY}, to]),
        getTilesByCorners([from, {x: to.x, y: from.y}, to]),
        getTilesByCorners([from, {x: from.x, y: to.y}, to]),
    ];
    const longAxis = height > width ? Axis.VERTICAL : Axis.HORIZONTAL;
    const costByRoute = new Map();
    const seenKeys = new Set();
    for (const route of routes) {
        const key = route.map(tile => tileKeyAt(tile.x, tile.y)).join();
        const cost = getRouteCostOrNull(route, fromSide, toSide, longAxis);
        if (cost !== null && !seenKeys.has(key)) {
            costByRoute.set(route, cost);
        }
        seenKeys.add(key);
    }
    return Array.from(costByRoute.keys()).sort((a, b) => costByRoute.get(a) - costByRoute.get(b));
}

/**
 * @param {Point[]} route - two tiles or more
 * @param {Direction|null} fromSide
 * @param {Direction|null} toSide
 * @param {Axis} longAxis
 * @returns {number|null} null when the route runs through a connected side
 */
function getRouteCostOrNull(route, fromSide, toSide, longAxis) {
    const firstStep = getStepDirection(route[0], route[1]);
    const lastStep = getStepDirection(route[route.length - 2], route[route.length - 1]);
    if (firstStep === fromSide || Direction.invert(lastStep) === toSide) {
        return null;
    }
    let cost = 0;
    if (fromSide !== null && firstStep !== Direction.invert(fromSide)) {
        cost += ROUTE_COST_TURN_AT_END;
    }
    if (toSide !== null && lastStep !== toSide) {
        cost += ROUTE_COST_TURN_AT_END;
    }
    if (firstStep !== lastStep) {
        cost += ROUTE_COST_SINGLE_BEND;
    }
    if (Direction.axis(firstStep) !== longAxis) {
        cost += ROUTE_COST_SHORT_AXIS_FIRST;
    }
    return cost;
}

/**
 * @param {Point} from
 * @param {Point} to - the tile beside it
 * @returns {Direction}
 */
export function getStepDirection(from, to) {
    return Direction.fromDelta(to.x - from.x, to.y - from.y);
}
