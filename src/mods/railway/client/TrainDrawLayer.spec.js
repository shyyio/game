import {test} from "node:test";
import assert from "node:assert/strict";
import {buildRailNetwork} from "../common/railNetwork.js";
import {TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "../common/events.js";
import {TRAIN_TILES} from "../common/constants.js";
import {TrainDrawLayer} from "./TrainDrawLayer.js";

const TRAIN_REF = 5;
const PAST_EASE_MS = 10000;
const rails = buildRailNetwork(1337);

/**
 * A layer told of one train on track 0 while it knows no rails.
 * @returns {TrainDrawLayer}
 */
function makeLayerWithTrain() {
    const layer = new TrainDrawLayer();
    layer.viewport = {left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity};
    layer.onEvent(new TrainRouteSetEvent(TRAIN_REF, [0], 0, rails.tracks[0].length));
    layer.onEvent(new TrainMovedBatchEvent([TRAIN_REF], [TRAIN_TILES]));
    return layer;
}

function getDrawnWidth(layer) {
    layer.tick(0, 0, []);
    return layer.getLocalBounds().width;
}

test("a train told of before the rails draws once they are known", () => {
    const layer = makeLayerWithTrain();
    assert.equal(getDrawnWidth(layer), 0);
    layer.setRails(rails);
    assert.ok(getDrawnWidth(layer) > 0);
});

test("losing the rails drops every train", () => {
    const layer = makeLayerWithTrain();
    layer.setRails(rails);
    layer.setRails(null);
    layer.setRails(rails);
    assert.equal(getDrawnWidth(layer), 0);
});

test("a train given a new route stays drawn where it was", () => {
    const layer = makeLayerWithTrain();
    layer.setRails(rails);
    layer.tick(0, 0, []);
    const {x, y} = layer.getLocalBounds();
    const nextTrackId = rails.getMovesByTrackId(0)[0].toTrackId;
    layer.onEvent(new TrainRouteSetEvent(TRAIN_REF, [0, nextTrackId], 0, TRAIN_TILES));
    layer.tick(0, 0, []);
    const bounds = layer.getLocalBounds();
    assert.deepEqual({x: bounds.x, y: bounds.y}, {x, y});
    assert.ok(bounds.width > 0);
});

test("a parked train is drawn until it has run home", () => {
    const layer = makeLayerWithTrain();
    layer.setRails(rails);
    layer.onEvent(new TrainMovedBatchEvent([TRAIN_REF], [2 * TRAIN_TILES]));
    layer.onEvent(new TrainParkedEvent(TRAIN_REF));
    assert.ok(getDrawnWidth(layer) > 0);
    layer.tick(0, PAST_EASE_MS, []);
    assert.equal(getDrawnWidth(layer), 0);
});
