import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRailNetwork} from "../common/railNetwork.js";
import {RouteSidingEntry, TrainRouteEntry, TrainRouteSpanEntry, buildTrainRoute} from "../common/trainRoute.js";
import {buildSidingOrNull} from "../common/railSiding.js";
import {TRAIN_TILES} from "../common/constants.js";
import {NO_TRAIN_REF, TRAIN_GAP_TILES, TrackClaimCache, isInWaitCycle} from "./TrackClaimCache.js";
import {getSidingByTrackId} from "@/test/railSidingFixture.js";

const rails = buildRailNetwork(1337);
const LEADER_REF = 1;
const FOLLOWER_REF = 2;
const STEP = 10;

const track = rails.tracks.find(each => each.length > 8 * TRAIN_TILES);

test("a train with the track to itself reserves its step and lookahead", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    assert.ok(claims.getReservation(route, TRAIN_TILES, STEP).limit > TRAIN_TILES + STEP);
});

test("a train behind another stops a gap short of its tail", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    const leaderFront = 4 * TRAIN_TILES;
    claims.add(LEADER_REF, route, leaderFront, leaderFront);
    const limit = claims.getReservation(route, TRAIN_TILES, STEP).limit;
    assert.equal(limit, leaderFront - TRAIN_TILES - TRAIN_GAP_TILES);
});

test("a removed train no longer holds its track", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    const freeLimit = claims.getReservation(route, TRAIN_TILES, STEP).limit;
    claims.add(LEADER_REF, route, 4 * TRAIN_TILES, 4 * TRAIN_TILES);
    claims.remove(LEADER_REF);
    assert.equal(claims.getReservation(route, TRAIN_TILES, STEP).limit, freeLimit);
});

/**
 * Two moves from different tracks into the same track at one plain junction.
 * @returns {RailMoveEntry[]}
 */
function findMergingMoves() {
    for (const junction of rails.junctions) {
        if (junction.isBridge) {
            continue;
        }
        const moves = rails.tracks.filter(each => each.toJunctionId === junction.junctionId)
            .flatMap(each => rails.getMovesByTrackId(each.trackId));
        for (const move of moves) {
            const merging = moves.find(other => other.toTrackId === move.toTrackId && other.fromTrackId !== move.fromTrackId);
            if (merging !== undefined) {
                return [move, merging];
            }
        }
    }
    throw new Error("No merging moves");
}

test("a train waits short of a junction another train's move crosses", () => {
    const [move, merging] = findMergingMoves();
    const claims = new TrackClaimCache(rails);
    const otherFrom = rails.getTrackById(merging.fromTrackId).length - TRAIN_TILES;
    const other = buildTrainRoute(rails, [merging.fromTrackId, merging.toTrackId], otherFrom, 2);
    claims.add(LEADER_REF, other, TRAIN_TILES + merging.length / 2, TRAIN_TILES + merging.length);
    const fromLength = rails.getTrackById(move.fromTrackId).length;
    const route = buildTrainRoute(rails, [move.fromTrackId, move.toTrackId], fromLength - 2 * TRAIN_TILES, TRAIN_TILES);
    assert.equal(claims.getReservation(route, TRAIN_TILES, STEP).limit, 2 * TRAIN_TILES - TRAIN_GAP_TILES);
});

test("a train is not held by the reservation of a train behind it", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    const followerFront = 2 * TRAIN_TILES;
    claims.add(FOLLOWER_REF, route, followerFront, followerFront + 3 * TRAIN_TILES);
    const front = followerFront + 2 * TRAIN_TILES;
    assert.ok(claims.getReservation(route, front, STEP).limit >= front + STEP);
});

test("a held train names the train it waits on", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    claims.add(LEADER_REF, route, 4 * TRAIN_TILES, 4 * TRAIN_TILES);
    assert.equal(claims.getReservation(route, TRAIN_TILES, STEP).blockerRef, LEADER_REF);
});

test("a train with the track to itself waits on no train", () => {
    const claims = new TrackClaimCache(rails);
    const route = buildTrainRoute(rails, [track.trackId], 0, track.length);
    assert.equal(claims.getReservation(route, TRAIN_TILES, STEP).blockerRef, NO_TRAIN_REF);
});

/**
 * A route around a loop of two tracks `length` long, its front at the end of the first.
 * @param {number} firstTrackId
 * @param {number} secondTrackId
 * @param {number} length
 * @returns {TrainRouteEntry}
 */
function buildLoopRoute(firstTrackId, secondTrackId, length) {
    const buildSpan = (trackId, trackIndex, start) => new TrainRouteSpanEntry({
        isMove: false,
        siding: null,
        trackIndex,
        rail: {points: [[0, 0], [length, 0]], cumulative: [0, length]},
        trackId,
        from: 0,
        start,
        length,
    });
    return new TrainRouteEntry([firstTrackId, secondTrackId], 0, length, [buildSpan(firstTrackId, 0, 0), buildSpan(secondTrackId, 1, length)]);
}

test("two trains filling a loop wait on each other", () => {
    const claims = new TrackClaimCache(rails);
    const length = TRAIN_TILES + 1;
    const routeA = buildLoopRoute(0, 1, length);
    const routeB = buildLoopRoute(1, 0, length);
    claims.add(LEADER_REF, routeA, length, length);
    claims.add(FOLLOWER_REF, routeB, length, length);
    const blockerRefByTrainRef = new Map([
        [LEADER_REF, claims.getReservation(routeA, length, STEP).blockerRef],
        [FOLLOWER_REF, claims.getReservation(routeB, length, STEP).blockerRef],
    ]);
    assert.ok(isInWaitCycle(blockerRefByTrainRef, LEADER_REF));
});

test("a train queued behind a moving one is in no wait cycle", () => {
    const blockerRefByTrainRef = new Map([[FOLLOWER_REF, LEADER_REF], [LEADER_REF, NO_TRAIN_REF]]);
    assert.ok(!isInWaitCycle(blockerRefByTrainRef, FOLLOWER_REF));
});

test("a train whose route ends just past a junction may run to its end", () => {
    const [move] = findMergingMoves();
    const claims = new TrackClaimCache(rails);
    const fromLength = rails.getTrackById(move.fromTrackId).length;
    const route = buildTrainRoute(rails, [move.fromTrackId, move.toTrackId], fromLength - 2 * TRAIN_TILES, 2);
    assert.equal(claims.getReservation(route, 2 * TRAIN_TILES - STEP, STEP).limit, route.length);
});

// Clear of the long track's ends.
const siding = getSidingByTrackId(rails, track.trackId, 3 * TRAIN_TILES);
const intoSiding = buildTrainRoute(rails, [track.trackId], 0, siding.stopDistance, [new RouteSidingEntry(0, siding)]);
const throughSiding = buildTrainRoute(rails, [track.trackId], 0, track.length, [new RouteSidingEntry(0, siding)]);
const pastSiding = buildTrainRoute(rails, [track.trackId], 0, track.length);

test("a train stopped in a siding leaves the track beside it clear", () => {
    const claims = new TrackClaimCache(rails);
    const front = siding.start - 1;
    const freeLimit = claims.getReservation(pastSiding, front, STEP).limit;
    claims.add(LEADER_REF, intoSiding, intoSiding.length, intoSiding.length);
    assert.equal(claims.getReservation(pastSiding, front, STEP).limit, freeLimit);
});

test("a train bound for a siding waits on the one in it", () => {
    const claims = new TrackClaimCache(rails);
    claims.add(LEADER_REF, intoSiding, intoSiding.length, intoSiding.length);
    const reservation = claims.getReservation(intoSiding, siding.start - TRAIN_GAP_TILES, STEP);
    assert.equal(reservation.blockerRef, LEADER_REF);
    assert.ok(reservation.limit < intoSiding.length - TRAIN_TILES);
});

test("a train leaving a siding waits for one passing its far switch", () => {
    const claims = new TrackClaimCache(rails);
    const passing = siding.trackEnd + TRAIN_TILES / 2;
    claims.add(LEADER_REF, pastSiding, passing, passing + STEP);
    const reservation = claims.getReservation(throughSiding, siding.stopDistance, STEP);
    assert.equal(reservation.blockerRef, LEADER_REF);
    assert.ok(reservation.limit <= siding.start + siding.length - TRAIN_GAP_TILES);
});

test("a train going from one siding into the next waits for one passing between them", () => {
    const next = buildSidingOrNull(rails, track.trackId, siding.trackEnd + 1);
    const route = buildTrainRoute(rails, [track.trackId], 0, next.stopDistance, [new RouteSidingEntry(0, siding), new RouteSidingEntry(0, next)]);
    const claims = new TrackClaimCache(rails);
    const passing = siding.trackEnd + TRAIN_TILES / 2;
    claims.add(LEADER_REF, pastSiding, passing, passing);
    assert.equal(claims.getReservation(route, siding.stopDistance, STEP).blockerRef, LEADER_REF);
});

test("a train leaving a siding goes ahead of one that has not reserved its far switch", () => {
    const claims = new TrackClaimCache(rails);
    claims.add(FOLLOWER_REF, pastSiding, siding.start, siding.start + TRAIN_TILES);
    assert.equal(claims.getReservation(throughSiding, siding.stopDistance, STEP).blockerRef, NO_TRAIN_REF);
});

test("a train leaving a siding waits for one stopped within a gap of its far switch", () => {
    const claims = new TrackClaimCache(rails);
    const stopped = siding.trackEnd - TRAIN_GAP_TILES / 2;
    claims.add(LEADER_REF, pastSiding, stopped, stopped);
    const reservation = claims.getReservation(throughSiding, siding.stopDistance, STEP);
    assert.equal(reservation.blockerRef, LEADER_REF);
    assert.ok(reservation.limit <= siding.start + siding.length - TRAIN_GAP_TILES);
});
