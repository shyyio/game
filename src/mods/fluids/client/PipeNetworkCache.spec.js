import {test} from "node:test";
import assert from "node:assert/strict";
import {EMPTY} from "@spup/sdk";
import {PipeNetworkCache} from "./PipeNetworkCache.js";
import {FLUID_TYPE_WATER, PIPE_SEGMENT_CAPACITY} from "../common/constants.js";

test("a network's pipes share its level", () => {
    const networks = new PipeNetworkCache();
    networks.applyParts(1, [1, 2]);
    networks.applyFluid(1, FLUID_TYPE_WATER, PIPE_SEGMENT_CAPACITY);

    assert.deepEqual(networks.getFillByPipeId(2), {fluidType: FLUID_TYPE_WATER, fraction: 0.5});
});

test("a pipe on no network yet is empty", () => {
    assert.deepEqual(new PipeNetworkCache().getFillByPipeId(1), {fluidType: EMPTY, fraction: 0});
});

test("the half of a split network that keeps its id keeps its level", () => {
    const networks = new PipeNetworkCache();
    networks.applyParts(1, [1, 2, 3, 4]);
    networks.applyParts(1, [1]);
    networks.applyFluid(1, FLUID_TYPE_WATER, PIPE_SEGMENT_CAPACITY);
    networks.applyParts(3, [3, 4]);
    networks.applyFluid(3, FLUID_TYPE_WATER, PIPE_SEGMENT_CAPACITY);
    networks.removePipe(2);

    assert.equal(networks.getFillByPipeId(1).fraction, 1);
    assert.equal(networks.getFillByPipeId(4).fraction, 0.5);
});

test("a network merged into another is gone", () => {
    const networks = new PipeNetworkCache();
    networks.applyParts(1, [1]);
    networks.applyParts(3, [3]);
    networks.applyFluid(3, FLUID_TYPE_WATER, 1);
    networks.applyParts(1, [1, 2, 3]);

    assert.deepEqual(Array.from(networks.partsByNetworkId.keys()), [1]);
    assert.deepEqual(Array.from(networks.fluidByNetworkId.keys()), []);
});
