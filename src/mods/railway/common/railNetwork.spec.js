import {test} from "node:test";
import assert from "node:assert/strict";
import {TRACK_OFFSET, buildRailNetwork, getPolylinePointAt, isStraightMove} from "./railNetwork.js";
import {TRAIN_TILES} from "./constants.js";
import {chunkKeyAt} from "@spup/sdk";
import {getDistanceToLine} from "@/test/railSidingFixture.js";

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

test("a tile a track runs through names that track", () => {
    const track = network.tracks.find(each => each.length > 3 * TRAIN_TILES);
    const [x, y] = track.points[0];
    assert.equal(network.getTrackIdAtOrNull(Math.floor(x), Math.floor(y)), track.trackId);
});

test("a tile inside a junction names no track", () => {
    const junction = network.junctions[network.tracks[0].toJunctionId];
    assert.equal(network.getTrackIdAtOrNull(Math.floor(junction.x), Math.floor(junction.y)), null);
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

test("each pair of tracks and each pair of moves has one centerline", () => {
    const moves = network.tracks.flatMap(track => network.getMovesByTrackId(track.trackId));
    assert.equal(network.buildCenterlines().length, (network.tracks.length + moves.length) / 2);
});

test("a centerline runs beside every turn at a junction", () => {
    const centerlines = network.buildCenterlines();
    const turns = network.tracks.slice(0, 20).flatMap(track => network.getMovesByTrackId(track.trackId)).filter(move => !isStraightMove(move.moveIndex));
    for (const turn of turns) {
        const middle = getPolylinePointAt(turn.points, turn.cumulative, turn.length / 2);
        assert.ok(centerlines.some(line => getDistanceToLine(middle, line) < TRACK_OFFSET + 0.1));
    }
});

test("the centerlines of two tracks meeting at a right angle cut the junction's corner", () => {
    const moves = network.tracks.flatMap(track => network.getMovesByTrackId(track.trackId));
    const straightIds = new Set(moves.filter(move => isStraightMove(move.moveIndex)).map(move => move.junctionId));
    const corner = moves.find(move => !straightIds.has(move.junctionId));
    const {x, y} = network.junctions[corner.junctionId];
    for (const line of network.buildCenterlines()) {
        assert.ok(getDistanceToLine([x, y], line) > TRACK_OFFSET);
    }
});

test("the square centerlines join their junctions' centers, one per pair of tracks", () => {
    const toPairKey = (from, to) => [from, to].map(([x, y]) => `${x},${y}`).sort().join(" ");
    const getCenter = junctionId => [network.junctions[junctionId].x, network.junctions[junctionId].y];
    const trackPairs = new Set(network.tracks.map(track => toPairKey(getCenter(track.fromJunctionId), getCenter(track.toJunctionId))));
    const lines = network.buildSquareCenterlines();
    assert.equal(lines.length, network.tracks.length / 2);
    assert.deepEqual(new Set(lines.map(points => toPairKey(points[0], points.at(-1)))), trackPairs);
});

test("the square centerlines run only along the axes", () => {
    for (const points of network.buildSquareCenterlines()) {
        for (let k = 1; k < points.length; k++) {
            assert.ok(points[k][0] === points[k - 1][0] || points[k][1] === points[k - 1][1]);
        }
    }
});
