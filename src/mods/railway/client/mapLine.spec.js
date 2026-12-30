import {test} from "node:test";
import assert from "node:assert/strict";
import {TRAIN_TILES} from "../common/constants.js";
import {buildRailNetwork} from "../common/railNetwork.js";
import {RouteSidingEntry, buildTrainRoute} from "../common/trainRoute.js";
import {MapRouteEntry, getSidingMapPoints, getSidingSquarePoints} from "./mapLine.js";
import {getDistanceToLine, getSidingByTrackId} from "@/test/railSidingFixture.js";

const TOLERANCE_TILES = 0.1;
const SAMPLE_TILES = 0.5;
const MIN_TRACK_TILES = 60;
const SEARCHED_TRACKS = 50;
const rails = buildRailNetwork(1337);
const centerlines = rails.buildCenterlines();

function isOnMapLine(point) {
    return centerlines.some(line => getDistanceToLine(point, line) < TOLERANCE_TILES);
}

test("a siding on the map leaves and joins its tracks' line, and runs through its station between", () => {
    const siding = getSidingByTrackId(rails, 0, 2 * TRAIN_TILES);
    const points = getSidingMapPoints(siding);
    assert.ok(isOnMapLine(points[0]));
    assert.ok(isOnMapLine(points.at(-1)));
    const [x, y] = siding.getPointAt(siding.stopDistance);
    assert.ok(getDistanceToLine([x, y], points) < TOLERANCE_TILES);
});

test("a square siding leaves its tracks' line, runs through its station and joins the line again at right angles", () => {
    const siding = getSidingByTrackId(rails, 0, 2 * TRAIN_TILES);
    const points = getSidingSquarePoints(siding);
    assert.ok(isOnMapLine(points[0]));
    assert.ok(isOnMapLine(points.at(-1)));
    assert.ok(getDistanceToLine(siding.getPointAt(siding.stopDistance), points) < TOLERANCE_TILES);
    for (let k = 1; k < points.length; k++) {
        const [dx, dy] = [points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]];
        assert.ok(Math.min(Math.abs(dx), Math.abs(dy)) < 1e-6);
    }
});

/**
 * A route over two long tracks that turns the given way at the junction between them.
 * @param {number} side 1 for a right turn, -1 for a left
 * @returns {TrainRouteEntry}
 */
function getTurningRoute(side) {
    for (const [track, next] of rails.tracks.slice(0, SEARCHED_TRACKS).flatMap(each => rails.tracks.filter(other => other.fromJunctionId === each.toJunctionId).map(other => [each, other]))) {
        if (next.toJunctionId === track.fromJunctionId || Math.min(track.length, next.length) < MIN_TRACK_TILES) {
            continue;
        }
        const [ax, ay] = track.points.at(-2);
        const [bx, by] = track.points.at(-1);
        const [cx, cy] = next.points[0];
        const [dx, dy] = next.points[1];
        const cross = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
        if (Math.sign(Math.round(cross * 100)) === side) {
            return buildTrainRoute(rails, [track.trackId, next.trackId], 0, next.length);
        }
    }
    throw new Error("No such turn");
}

test("a train's line on the map keeps to the lines drawn", () => {
    for (const side of [-1, 1]) {
        const route = getTurningRoute(side);
        const mapRoute = new MapRouteEntry(rails, route);
        const length = mapRoute.getMapDistanceAt(route.length);
        for (let distance = 0; distance <= length; distance += SAMPLE_TILES) {
            const {x, y} = mapRoute.getPointAt(distance);
            assert.ok(isOnMapLine([x, y]), `off the line at ${distance}`);
        }
    }
});

test("a train on the map neither speeds up nor slows down in a turn", () => {
    for (const side of [-1, 1]) {
        const route = getTurningRoute(side);
        const mapRoute = new MapRouteEntry(rails, route);
        for (let distance = SAMPLE_TILES; distance <= route.length; distance += SAMPLE_TILES) {
            const moved = mapRoute.getMapDistanceAt(distance) - mapRoute.getMapDistanceAt(distance - SAMPLE_TILES);
            assert.ok(Math.abs(moved / SAMPLE_TILES - 1) < 0.1, `runs ${moved / SAMPLE_TILES} times as fast at ${distance}`);
        }
    }
});

test("a train on the map is no more than a few tiles from where it is", () => {
    for (const side of [-1, 1]) {
        const route = getTurningRoute(side);
        const mapRoute = new MapRouteEntry(rails, route);
        for (let distance = 0; distance <= route.length; distance += SAMPLE_TILES) {
            const at = route.getPointAt(distance);
            const shown = mapRoute.getPointAt(mapRoute.getMapDistanceAt(distance));
            assert.ok(Math.hypot(shown.x - at.x, shown.y - at.y) < TRAIN_TILES);
        }
    }
});

test("a train in a siding shows in the siding on the map", () => {
    const siding = getSidingByTrackId(rails, 0, 2 * TRAIN_TILES);
    const track = rails.getTrackById(siding.trackId);
    const route = buildTrainRoute(rails, [siding.trackId], 0, track.length, [new RouteSidingEntry(0, siding)]);
    const mapRoute = new MapRouteEntry(rails, route);
    for (const distance of [siding.stopDistance - TRAIN_TILES, siding.stopDistance]) {
        const {x, y} = mapRoute.getPointAt(mapRoute.getMapDistanceAt(distance));
        const [stationX, stationY] = siding.getPointAt(distance);
        assert.ok(Math.hypot(x - stationX, y - stationY) < 2 * TOLERANCE_TILES);
    }
});

test("a train on the map runs its own length inside a station", () => {
    const siding = getSidingByTrackId(rails, 0, 2 * TRAIN_TILES);
    const route = buildTrainRoute(rails, [siding.trackId], 0, siding.stopDistance, [new RouteSidingEntry(0, siding)]);
    const mapRoute = new MapRouteEntry(rails, route);
    const inside = mapRoute.getMapDistanceAt(route.length) - mapRoute.getMapDistanceAt(route.length - TRAIN_TILES);
    assert.ok(Math.abs(inside - TRAIN_TILES) < 1e-6);
});
