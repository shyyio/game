import {test} from "node:test";
import assert from "node:assert/strict";
import {TILE_SIZE, ViewMode} from "@spup/sdk/client";
import {buildRailNetwork} from "../common/railNetwork.js";
import {buildSidingOrNull} from "../common/railSiding.js";
import {TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "../common/events.js";
import {STATION_WIDTH, TRAIN_TILES} from "../common/constants.js";
import {TrainDrawLayer} from "./TrainDrawLayer.js";
import {getSidingByTrackId} from "@/test/railSidingFixture.js";

const TRAIN_REF = 5;
const PAST_EASE_MS = 10000;
const MIN_WIDTH_PX = 3;
const rails = buildRailNetwork(1337);

/**
 * A siding on an east- or west-bound straight, so a train in it is as wide as it is long.
 * @returns {RailSidingEntry}
 */
function getHorizontalSiding() {
    for (const track of rails.tracks) {
        for (let start = 2 * TRAIN_TILES; start < track.length; start++) {
            const siding = buildSidingOrNull(rails, track.trackId, start);
            if (siding !== null && siding.points[0][1] === siding.points.at(-1)[1]) {
                return siding;
            }
        }
    }
    throw new Error("No horizontal siding");
}

/**
 * @returns {RailSidingEntry} a siding of a track the horizontal one leads to
 */
function getOnwardSiding() {
    const hasRoom = track => track.length > 4 * TRAIN_TILES;
    const move = rails.getMovesByTrackId(siding.trackId).find(each => hasRoom(rails.getTrackById(each.toTrackId)));
    return getSidingByTrackId(rails, move.toTrackId, 0);
}

const siding = getHorizontalSiding();
// A stop further on, so a route runs right through the first station.
const onwardSiding = getOnwardSiding();
// The front's distance at the station's stop, along a route from the track's start.
const STOP_DISTANCE = siding.stopDistance;

/**
 * A layer told of one train, before it knows the rails.
 * @param {Object} config
 * @param {number} config.fromDistance where along the siding's track the route starts
 * @param {number} config.frontDistance along the route
 * @returns {TrainDrawLayer}
 */
function makeLayerWithTrain({
    fromDistance,
    frontDistance,
}) {
    const layer = new TrainDrawLayer();
    layer.viewport = {left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity};
    layer.onEvent(new TrainRouteSetEvent({
        trainRef: TRAIN_REF,
        trackIds: [siding.trackId],
        fromDistance,
        sidingTrackIndexes: [0],
        sidingStarts: [siding.start],
    }));
    layer.onEvent(new TrainMovedBatchEvent([TRAIN_REF], [frontDistance]));
    return layer;
}

function makeArrivingLayer() {
    return makeLayerWithTrain({fromDistance: 0, frontDistance: TRAIN_TILES});
}

function getDrawnTiles(layer) {
    layer.tick(0, 0, []);
    const bounds = layer.getLocalBounds();
    return Math.hypot(bounds.width, bounds.height) / TILE_SIZE;
}

test("a train told of before the rails draws once they are known", () => {
    const layer = makeArrivingLayer();
    assert.equal(getDrawnTiles(layer), 0);
    layer.setRails(rails);
    assert.ok(getDrawnTiles(layer) > 0);
});

test("losing the rails drops every train", () => {
    const layer = makeArrivingLayer();
    layer.setRails(rails);
    layer.setRails(null);
    layer.setRails(rails);
    assert.equal(getDrawnTiles(layer), 0);
});

test("a train given a new route stays drawn where it was", () => {
    const layer = makeArrivingLayer();
    layer.setRails(rails);
    layer.tick(0, 0, []);
    const {x, y} = layer.getLocalBounds();
    layer.onEvent(new TrainRouteSetEvent({
        trainRef: TRAIN_REF,
        trackIds: [siding.trackId],
        fromDistance: 0,
        sidingTrackIndexes: [0],
        sidingStarts: [siding.start],
    }));
    layer.tick(0, 0, []);
    const bounds = layer.getLocalBounds();
    assert.deepEqual({x: bounds.x, y: bounds.y}, {x, y});
    assert.ok(bounds.width > 0);
});

test("a train out on its track is drawn whole", () => {
    const layer = makeLayerWithTrain({fromDistance: 0, frontDistance: siding.start});
    layer.setRails(rails);
    layer.tick(0, 0, []);
    assert.ok(Math.abs(layer.getLocalBounds().width / TILE_SIZE - TRAIN_TILES) < 0.01);
});

test("a train stopped at a station is out of sight", () => {
    for (const fromDistance of [0, STOP_DISTANCE - TRAIN_TILES]) {
        const layer = makeLayerWithTrain({fromDistance, frontDistance: STOP_DISTANCE - fromDistance});
        layer.setRails(rails);
        assert.equal(getDrawnTiles(layer), 0);
    }
});

/**
 * The x a layer's train is drawn between, relative to the middle of its station, in tiles along its way.
 * @param {number} frontDistance along a route through the station from its track's start
 * @returns {number[]}
 */
function getDrawnSpan(frontDistance) {
    const layer = makeLayerWithTrain({fromDistance: 0, frontDistance});
    layer.onEvent(new TrainRouteSetEvent({
        trainRef: TRAIN_REF,
        trackIds: [siding.trackId, onwardSiding.trackId],
        fromDistance: 0,
        sidingTrackIndexes: [0, 1],
        sidingStarts: [siding.start, onwardSiding.start],
    }));
    layer.setRails(rails);
    layer.tick(0, 0, []);
    const {x, width} = layer.getLocalBounds();
    const heading = Math.sign(siding.points.at(-1)[0] - siding.points[0][0]);
    const middleX = siding.getPointAt(STOP_DISTANCE)[0];
    return [x / TILE_SIZE, (x + width) / TILE_SIZE].map(each => (each - middleX) * heading).sort((a, b) => a - b);
}

test("a train entering a station goes out of sight in its middle", () => {
    const [back, front] = getDrawnSpan(STOP_DISTANCE - TRAIN_TILES / 2);
    assert.ok(back < -STATION_WIDTH / 2);
    assert.ok(front < STATION_WIDTH / 2);
});

test("a train leaving a station comes into sight from its middle", () => {
    const [back, front] = getDrawnSpan(STOP_DISTANCE + TRAIN_TILES / 2);
    assert.ok(back > -STATION_WIDTH / 2);
    assert.ok(front > STATION_WIDTH / 2);
});

test("a parked train is gone once drawn all the way in", () => {
    const layer = makeLayerWithTrain({fromDistance: 0, frontDistance: siding.start});
    layer.setRails(rails);
    layer.onEvent(new TrainMovedBatchEvent([TRAIN_REF], [STOP_DISTANCE]));
    layer.onEvent(new TrainParkedEvent(TRAIN_REF));
    layer.tick(0, 100, []);
    assert.ok(getDrawnTiles(layer) > 0);
    layer.tick(0, PAST_EASE_MS, []);
    assert.equal(getDrawnTiles(layer), 0);
});

test("a train on the map is drawn at its length, and never thinner than three pixels", () => {
    const layer = makeLayerWithTrain({fromDistance: 0, frontDistance: siding.start});
    layer.setRails(rails);
    for (const [mode, scale] of [[ViewMode.MAP, 0.1], [ViewMode.OVERWORLD, 0.02]]) {
        layer.viewport.scale = {x: scale};
        layer.setViewMode(mode);
        layer.tick(0, 0, []);
        const {width, height} = layer.getLocalBounds();
        assert.ok(width / TILE_SIZE >= TRAIN_TILES);
        assert.ok(width / TILE_SIZE - TRAIN_TILES <= height / TILE_SIZE);
        assert.ok(height * scale >= MIN_WIDTH_PX);
    }
});

test("a train stopped at a station is out of sight on the map", () => {
    const layer = makeLayerWithTrain({fromDistance: 0, frontDistance: STOP_DISTANCE});
    layer.setRails(rails);
    for (const [mode, scale] of [[ViewMode.MAP, 0.1], [ViewMode.OVERWORLD, 0.02], [ViewMode.OVERWORLD, 0.005]]) {
        layer.viewport.scale = {x: scale};
        layer.setViewMode(mode);
        assert.equal(getDrawnTiles(layer), 0);
    }
});
