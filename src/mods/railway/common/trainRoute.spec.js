import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRailNetwork} from "./railNetwork.js";
import {buildTrainRoute, getTrainRouteOrNull, getDistancesFrom, joinTrainRoutes} from "./trainRoute.js";
import {TRAIN_TILES} from "./constants.js";

const rails = buildRailNetwork(1337);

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
    const route = getTrainRouteOrNull(rails, {trackId: track.trackId, distance: TRAIN_TILES}, {trackId: track.trackId, distance: 3 * TRAIN_TILES});
    assert.deepEqual(route.trackIds, [track.trackId]);
    assert.equal(route.length, 3 * TRAIN_TILES);
});

test("the route found to another track starts a train length behind the front and ends at the stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES};
    const to = {trackId: rails.tracks.length - 1, distance: TRAIN_TILES};
    const route = getTrainRouteOrNull(rails, from, to);
    assert.equal(route.trackIds[0], 0);
    assert.equal(route.trackIds.at(-1), to.trackId);
    for (let k = 1; k < route.trackIds.length; k++) {
        rails.getMoveByTrackIds(route.trackIds[k - 1], route.trackIds[k]);
    }
});

test("the route found is no longer than the measured distance to its stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES};
    const to = {trackId: rails.tracks.length - 1, distance: TRAIN_TILES};
    const route = getTrainRouteOrNull(rails, from, to);
    const distances = getDistancesFrom(rails, from);
    assert.ok(Math.abs(route.length - TRAIN_TILES - (distances[to.trackId] + to.distance)) < 1e-6);
});

test("a joined route keeps every point up to the front and ends at the new stop", () => {
    const from = {trackId: 0, distance: TRAIN_TILES};
    const route = getTrainRouteOrNull(rails, from, {trackId: rails.tracks.length - 1, distance: TRAIN_TILES});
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
