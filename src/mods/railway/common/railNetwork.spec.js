import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRailNetwork, isStraightMove} from "./railNetwork.js";
import {TRAIN_TILES} from "./constants.js";
import {chunkKeyAt} from "@spup/sdk";

const SEED = 1337;
const network = buildRailNetwork(SEED);

/**
 * @param {RailNetworkIndex} rails
 * @param {function(number): number[]} getNextTrackIds
 * @returns {Set<number>} the track ids reachable from the first track
 */
function reach(rails, getNextTrackIds) {
    const seen = new Set([0]);
    const stack = [0];
    while (stack.length > 0) {
        for (const next of getNextTrackIds(stack.pop())) {
            if (!seen.has(next)) {
                seen.add(next);
                stack.push(next);
            }
        }
    }
    return seen;
}

test("the same seed builds the same tracks", () => {
    const again = buildRailNetwork(SEED);
    assert.deepEqual(again.tracks.map(track => track.points), network.tracks.map(track => track.points));
});

test("a different seed builds different tracks", () => {
    const other = buildRailNetwork(SEED + 1);
    assert.notDeepEqual(other.tracks[0].points, network.tracks[0].points);
});

test("every track reaches every other track", () => {
    const forward = reach(network, trackId => network.getMovesByTrackId(trackId).map(move => move.toTrackId));
    const previous = new Map();
    for (const track of network.tracks) {
        for (const move of network.getMovesByTrackId(track.trackId)) {
            if (!previous.has(move.toTrackId)) {
                previous.set(move.toTrackId, []);
            }
            previous.get(move.toTrackId).push(track.trackId);
        }
    }
    const backward = reach(network, trackId => previous.get(trackId) || []);
    assert.equal(forward.size, network.tracks.length);
    assert.equal(backward.size, network.tracks.length);
});

test("a bridge offers only straight moves", () => {
    const bridgeIds = new Set(network.junctions.filter(junction => junction.isBridge).map(junction => junction.junctionId));
    assert.ok(bridgeIds.size > 0);
    for (const track of network.tracks) {
        for (const move of network.getMovesByTrackId(track.trackId)) {
            if (bridgeIds.has(move.junctionId)) {
                assert.ok(isStraightMove(move.moveIndex));
            }
        }
    }
});

test("a move starts where its track ends and ends where the next track starts", () => {
    const track = network.tracks[0];
    const move = network.getMovesByTrackId(track.trackId)[0];
    const next = network.getTrackById(move.toTrackId);
    assert.deepEqual(move.points[0], track.points.at(-1));
    assert.deepEqual(move.points.at(-1), next.points[0]);
});

test("the tile under a track is a rail tile", () => {
    const [x, y] = network.tracks[0].points[1];
    assert.equal(network.isRailTileAt(Math.floor(x), Math.floor(y)), true);
});

test("a tile far from every junction and track is not a rail tile", () => {
    const junction = network.junctions[0];
    const isAnyRailNear = network.tracks.some(track => track.points.some(([x, y]) => Math.abs(x - junction.x) < 40 && Math.abs(y - junction.y) < 40));
    assert.equal(isAnyRailNear, true);
    let freeTiles = 0;
    for (let tileY = -4096; tileY < 4096; tileY += 97) {
        for (let tileX = -4096; tileX < 4096; tileX += 97) {
            if (!network.isRailTileAt(tileX, tileY)) {
                freeTiles += 1;
            }
        }
    }
    assert.ok(freeTiles > 0);
});

test("a tile beside a track stops trains a train length or more along it", () => {
    const track = network.tracks.find(each => each.length > 3 * TRAIN_TILES);
    const [x, y] = track.points[0];
    const stop = network.getStopAtOrNull(Math.floor(x), Math.floor(y));
    assert.equal(stop.trackId, track.trackId);
    assert.ok(stop.distance >= TRAIN_TILES);
});

test("a tile on no track has no stop", () => {
    const junction = network.junctions[network.tracks[0].toJunctionId];
    assert.equal(network.getStopAtOrNull(Math.floor(junction.x), Math.floor(junction.y)), null);
});

test("a chunk a track crosses lists that track", () => {
    const track = network.tracks[0];
    const [x, y] = track.points[0];
    assert.ok(network.getRailsByChunkKey(chunkKeyAt(Math.floor(x), Math.floor(y))).includes(track));
});

test("at a bridge one road's moves run under and the other's over", () => {
    const bridge = network.junctions.find(junction => junction.isBridge);
    const moves = network.tracks.flatMap(track => network.getMovesByTrackId(track.trackId)).filter(move => move.junctionId === bridge.junctionId);
    assert.equal(moves.filter(move => move.isUnderBridge).length, 2);
    assert.equal(moves.filter(move => !move.isUnderBridge).length, 2);
});

test("each pair of tracks has one centerline joining its junctions' centers", () => {
    const toPairKey = (from, to) => [from, to].map(junction => `${junction.x},${junction.y}`).sort().join(" ");
    const trackPairs = new Set(network.tracks.map(track => toPairKey(network.junctions[track.fromJunctionId], network.junctions[track.toJunctionId])));
    const linePairs = network.buildCenterlines().map(points => {
        const [fromX, fromY] = points[0];
        const [toX, toY] = points.at(-1);
        return toPairKey({x: fromX, y: fromY}, {x: toX, y: toY});
    });
    assert.equal(linePairs.length, network.tracks.length / 2);
    assert.deepEqual(new Set(linePairs), trackPairs);
});
