import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRailNetwork} from "./railNetwork.js";
import {SIDING_TILES, buildSidingOrNull} from "./railSiding.js";
import {buildTrainRoute, getTrainRouteOrNull, getDistancesFrom, joinTrainRoutes} from "./trainRoute.js";
import {TRAIN_TILES} from "./constants.js";
import {getSidingByTrackId} from "@/test/railSidingFixture.js";

const rails = buildRailNetwork(1337);

const homeSiding = getSidingByTrackId(rails, 0, TRAIN_TILES);
const farSiding = getSidingByTrackId(rails, rails.tracks.length - 1, TRAIN_TILES);
const homeStop = {trackId: 0, distance: homeSiding.stopDistance, siding: homeSiding};
const farStop = {trackId: rails.tracks.length - 1, distance: farSiding.stopDistance, siding: farSiding};

/**
 * @param {RailPoint} point
 * @param {RoutePoint} routePoint
 * @returns {void}
 */
function assertSamePoint(point, routePoint) {
    assert.ok(Math.hypot(point[0] - routePoint.x, point[1] - routePoint.y) < 1e-6);
}

test("a route along one track runs from its start distance to its end distance", () => {
    const track = rails.tracks.find(each => each.length > 3 * TRAIN_TILES);
    const route = buildTrainRoute(rails, [track.trackId], 2, track.length - 1);
    assert.equal(route.length, track.length - 3);
});

test("a route over two tracks includes the move between them", () => {
    const track = rails.tracks[0];
    const move = rails.getMovesByTrackId(track.trackId)[0];
    const route = buildTrainRoute(rails, [track.trackId, move.toTrackId], 0, 5);
    assert.ok(Math.abs(route.length - (track.length + move.length + 5)) < 1e-9);
    assert.deepEqual(route.spans.map(span => span.isMove), [false, true, false]);
});

test("a point along a route sits on its track", () => {
    const track = rails.tracks[0];
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    assert.deepEqual(route.getPointAt(0), {x: track.points[0][0], y: track.points[0][1]});
});

test("the route found to a stop ahead on the same track stays on it", () => {
    const track = rails.tracks.find(each => each.length > 4 * TRAIN_TILES);
    const route = getTrainRouteOrNull(rails, {trackId: track.trackId, distance: TRAIN_TILES, siding: null}, {trackId: track.trackId, distance: 3 * TRAIN_TILES, siding: null});
    assert.deepEqual(route.trackIds, [track.trackId]);
    assert.equal(route.length, 3 * TRAIN_TILES);
});

test("the route found to another track starts a train length behind the front and ends at the stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES, siding: null};
    const to = {trackId: rails.tracks.length - 1, distance: TRAIN_TILES, siding: null};
    const route = getTrainRouteOrNull(rails, from, to);
    assert.equal(route.trackIds[0], 0);
    assert.equal(route.trackIds.at(-1), to.trackId);
    for (let k = 1; k < route.trackIds.length; k++) {
        rails.getMoveByTrackIds(route.trackIds[k - 1], route.trackIds[k]);
    }
});

test("the route found is no longer than the measured distance to its stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES, siding: null};
    const to = {trackId: rails.tracks.length - 1, distance: TRAIN_TILES, siding: null};
    const route = getTrainRouteOrNull(rails, from, to);
    const distances = getDistancesFrom(rails, from);
    assert.ok(Math.abs(route.length - TRAIN_TILES - (distances[to.trackId] + to.distance)) < 1e-6);
});

test("a joined route keeps every point up to the front and ends at the new stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES, siding: null};
    const route = getTrainRouteOrNull(rails, from, {trackId: rails.tracks.length - 1, distance: TRAIN_TILES, siding: null});
    for (const span of route.spans) {
        const front = (span.start + span.end) / 2;
        const nextRoute = getTrainRouteOrNull(rails, route.getStopAt(front), from);
        const joined = joinTrainRoutes(rails, route, front, nextRoute);
        for (let distance = 0; distance <= front; distance += 1) {
            assert.deepEqual(joined.getPointAt(distance), route.getPointAt(distance));
        }
        assert.deepEqual(joined.getPointAt(joined.length), nextRoute.getPointAt(nextRoute.length));
    }
});

test("a route to a station ends in its siding", () => {
    const route = getTrainRouteOrNull(rails, {trackId: 0, distance: TRAIN_TILES, siding: null}, farStop);
    assertSamePoint(farSiding.getPointAt(farSiding.stopDistance), route.getPointAt(route.length));
});

test("a route from a station runs out of its siding onto the track", () => {
    const route = getTrainRouteOrNull(rails, homeStop, farStop);
    const front = homeStop.distance - route.fromDistance;
    assertSamePoint(homeSiding.getPointAt(homeSiding.stopDistance), route.getPointAt(front));
    const intoTrack = front + homeSiding.start + homeSiding.length - homeSiding.stopDistance;
    assertSamePoint(homeSiding.points.at(-1), route.getPointAt(intoTrack));
});

test("a route past a station it does not serve keeps to the track", () => {
    const route = getTrainRouteOrNull(rails, {trackId: 0, distance: TRAIN_TILES, siding: null}, farStop);
    assert.deepEqual(route.sidingSpans.map(span => span.siding), [farSiding]);
});

test("a front already past a siding's switch goes around to reach it", () => {
    const from = {trackId: 0, distance: homeSiding.start + 1, siding: null};
    const route = getTrainRouteOrNull(rails, from, homeStop);
    assert.ok(route.trackIds.length > 1);
    assertSamePoint(homeSiding.getPointAt(homeSiding.stopDistance), route.getPointAt(route.length));
});

test("a front at a siding's switch turns straight in", () => {
    const from = {trackId: 0, distance: homeSiding.start, siding: null};
    assert.deepEqual(getTrainRouteOrNull(rails, from, homeStop).trackIds, [0]);
});

test("a front in a siding is told of it by its stop", () => {
    const route = getTrainRouteOrNull(rails, {trackId: 0, distance: TRAIN_TILES, siding: null}, farStop);
    const stop = route.getStopAt(route.length);
    assert.equal(stop.siding, farSiding);
    assert.ok(Math.abs(stop.distance - farSiding.stopDistance) < 1e-6);
});

test("a route joined in a siding keeps every point up to the front and leads home", () => {
    const route = getTrainRouteOrNull(rails, homeStop, farStop);
    for (const front of [route.length, route.length - 3, route.length - SIDING_TILES]) {
        const nextRoute = getTrainRouteOrNull(rails, route.getStopAt(front), homeStop);
        const joined = joinTrainRoutes(rails, route, front, nextRoute);
        for (let distance = 0; distance <= front; distance += 1) {
            assert.deepEqual(joined.getPointAt(distance), route.getPointAt(distance));
        }
        assertSamePoint(homeSiding.getPointAt(homeSiding.stopDistance), joined.getPointAt(joined.length));
    }
});

test("a route leaves a siding ending with its track without a gap", () => {
    const track = rails.getTrackById(0);
    const siding = buildSidingOrNull(rails, 0, track.length - SIDING_TILES);
    const route = getTrainRouteOrNull(rails, {trackId: 0, distance: siding.stopDistance, siding}, farStop);
    for (let k = 1; k < route.spans.length; k++) {
        const {x, y} = route.spans[k - 1].getPointAt(route.spans[k - 1].end);
        assertSamePoint([x, y], route.spans[k].getPointAt(route.spans[k].start));
    }
});
