import {test} from "node:test";
import assert from "node:assert/strict";
import {ResourcePatchIndex, ResourcePatchEntry, RESOURCE_PATCH_CELL_TILES} from "@/common/ResourcePatchIndex.js";
import {ResourceType} from "@/common/ResourceType.js";
import {WorldNoise} from "@/common/WorldNoise.js";
import {NoiseChannel} from "@/common/NoiseChannel.js";
import {NoiseRange} from "@/common/Biome.js";
import {ModRegistry} from "@/common/ModRegistry.js";
import {ModPackage} from "@/common/ModPackage.js";
import {AbstractModDeclaration} from "@/common/AbstractModDeclaration.js";
import {CHUNK_SIZE} from "@/common/constants.js";
import {chunkKeyAt, REGION_HALF} from "@/common/util.js";

const ITEM_TYPE_ORE = 1;
// Chunks spread over the region, enough to see every shape the generator draws.
const SAMPLE_CHUNK_KEYS = [chunkKeyAt(0, 0), chunkKeyAt(-64, 0), chunkKeyAt(640, -1280), chunkKeyAt(-3000, 2500)];

class ResourceDeclaration extends AbstractModDeclaration {

    /**
     * @param {ResourceType[]} resourceTypes
     * @param {NoiseChannel[]} [channels]
     */
    constructor(resourceTypes, channels = []) {
        super();
        this._resourceTypes = resourceTypes;
        this._channels = channels;
    }

    get name() {
        return "Resources";
    }

    get noiseChannels() {
        return this._channels;
    }

    get resourceTypes() {
        return this._resourceTypes;
    }
}

/**
 * @param {ResourceType[]} resourceTypes
 * @param {NoiseChannel[]} [channels]
 * @returns {ModRegistry} frozen
 */
function freezeLoadout(resourceTypes, channels = []) {
    const registry = new ModRegistry();
    registry.register(new ModPackage(new ResourceDeclaration(resourceTypes, channels)));
    registry.freeze();
    return registry;
}

/**
 * @param {ResourceType[]} resourceTypes
 * @param {NoiseChannel[]} [channels]
 * @returns {ResourcePatchIndex}
 */
function makeIndex(resourceTypes, channels = []) {
    const registry = freezeLoadout(resourceTypes, channels);
    return new ResourcePatchIndex(new WorldNoise(1, registry.noiseChannels), registry.resourceTypes);
}

test("a patch crossing a chunk edge is found from both chunks", () => {
    const index = makeIndex([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE})]);
    const crossing = collectSamplePatches(index).find(patch => new Set(patch.tiles.map(tile => chunkKeyAt(tile.x, tile.y))).size > 1);
    const chunkKeys = new Set(crossing.tiles.map(tile => chunkKeyAt(tile.x, tile.y)));

    for (const chunkKey of chunkKeys) {
        assert.ok(index.getPatchesByChunkKey(chunkKey).includes(crossing));
    }
});

test("a chunk holds a few patches, fewer than its area has cells", () => {
    const index = makeIndex([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE})]);
    const cellsPerChunk = (CHUNK_SIZE / RESOURCE_PATCH_CELL_TILES) ** 2;

    for (const chunkKey of SAMPLE_CHUNK_KEYS) {
        assert.ok(index.getPatchesByChunkKey(chunkKey).length < cellsPerChunk);
    }
});

test("a loadout without resource types has no patches", () => {
    const index = makeIndex([]);

    assert.deepEqual(index.getPatchesByChunkKey(chunkKeyAt(0, 0)), []);
});

/**
 * @param {ResourcePatchIndex} [index] an unconditional ore's when omitted
 * @returns {ResourcePatchEntry[]} every patch the index lays over the sample chunks, once each
 */
function collectSamplePatches(index = makeIndex([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE})])) {
    const patches = new Set();
    for (const chunkKey of SAMPLE_CHUNK_KEYS) {
        for (const patch of index.getPatchesByChunkKey(chunkKey)) {
            patches.add(patch);
        }
    }
    return Array.from(patches);
}

/**
 * @param {Point} tile
 * @returns {string}
 */
function getCellNameAt(tile) {
    return `${Math.floor(tile.x / RESOURCE_PATCH_CELL_TILES)},${Math.floor(tile.y / RESOURCE_PATCH_CELL_TILES)}`;
}

// Room for a handful of extractors.
const PATCH_TILES_MIN = 3;
const PATCH_TILES_MAX = 30;

test("a generated patch holds a handful of tiles, all inside one cell", () => {
    for (const patch of collectSamplePatches()) {
        assert.ok(patch.tiles.length >= PATCH_TILES_MIN && patch.tiles.length <= PATCH_TILES_MAX);
        assert.equal(new Set(patch.tiles.map(tile => getCellNameAt(tile))).size, 1);
    }
});

test("a patch tile finds its patch and a tile beside the patch finds none", () => {
    const index = makeIndex([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE})]);
    const [patch] = index.getPatchesByChunkKey(chunkKeyAt(0, 0));
    const tileNames = new Set(patch.tiles.map(tile => `${tile.x},${tile.y}`));
    const left = patch.tiles.reduce((min, tile) => (tile.x < min.x ? tile : min));

    assert.equal(index.getPatchAtOrNull(left.x, left.y), patch);
    assert.equal(tileNames.has(`${left.x - 1},${left.y}`), false);
    assert.equal(index.getPatchAtOrNull(left.x - 1, left.y), null);
});

test("a patch's icon sits on one of its tiles", () => {
    for (const patch of collectSamplePatches()) {
        const tileNames = new Set(patch.tiles.map(tile => `${tile.x},${tile.y}`));

        assert.ok(tileNames.has(`${Math.floor(patch.iconTileX)},${Math.floor(patch.iconTileY)}`));
    }
});

test("a patch's icon sits clear of its border nearest its centroid, over a tail pulling the centroid out", () => {
    const block = [{x: 0, y: 0}, {x: 1, y: 0}, {x: 2, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}, {x: 2, y: 1}, {x: 0, y: 2}, {x: 1, y: 2}, {x: 2, y: 2}];
    const tail = [{x: 3, y: 0}, {x: 4, y: 0}, {x: 5, y: 0}];
    const patch = new ResourcePatchEntry(new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE}), [...block, ...tail]);

    assert.deepEqual([patch.iconTileX, patch.iconTileY], [2, 1]);
});

test("a patch holds its own tiles and none beside them", () => {
    const patch = new ResourcePatchEntry(new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE}), [{x: -3, y: 4}, {x: -2, y: 4}]);

    assert.deepEqual([patch.hasTileAt(-3, 4), patch.hasTileAt(-2, 4), patch.hasTileAt(-1, 4), patch.hasTileAt(-3, 5)], [true, true, false, false]);
});

test("an added patch is found at its tiles and replaces the generated patch of its cell", () => {
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE});
    const index = makeIndex([ore]);
    const added = new ResourcePatchEntry(ore, [{x: 5, y: 5}]);

    index.add(added);

    assert.equal(index.getPatchAtOrNull(5, 5), added);
    const [generated] = index.getPatchesByChunkKey(chunkKeyAt(0, 0));
    assert.equal(generated, added);
});

test("several added patches share a cell", () => {
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE});
    const index = makeIndex([ore]);
    const first = new ResourcePatchEntry(ore, [{x: 5, y: 5}]);
    const second = new ResourcePatchEntry(ore, [{x: 7, y: 5}]);

    index.add(first);
    index.add(second);

    assert.equal(index.getPatchAtOrNull(5, 5), first);
    assert.equal(index.getPatchAtOrNull(7, 5), second);
});

test("adding a patch over another added patch throws", () => {
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE});
    const index = makeIndex([ore]);
    index.add(new ResourcePatchEntry(ore, [{x: 5, y: 5}]));

    assert.throws(() => index.add(new ResourcePatchEntry(ore, [{x: 5, y: 5}])), /already holds a patch/);
});

test("adding a patch that leaves its cell throws", () => {
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE});
    const index = makeIndex([ore]);
    const lastTile = RESOURCE_PATCH_CELL_TILES - 1;

    assert.throws(() => index.add(new ResourcePatchEntry(ore, [{x: lastTile, y: 0}, {x: lastTile + 1, y: 0}])), /leaves cell/);
});

// Enough chunks to meet a few of the rare patches that stray from their terrain's resource.
const STRAY_SAMPLE_CHUNKS_AXIS = 20;
// Strays stay under one patch in this many.
const STRAY_RARITY = 50;

/**
 * @param {ResourcePatchIndex} index
 * @returns {ResourcePatchEntry[]} the patches over a square of chunks, enough to count rare draws
 */
function collectWidePatches(index) {
    const patches = new Set();
    for (let chunkY = 0; chunkY < STRAY_SAMPLE_CHUNKS_AXIS; chunkY++) {
        for (let chunkX = 0; chunkX < STRAY_SAMPLE_CHUNKS_AXIS; chunkX++) {
            for (const patch of index.getPatchesByChunkKey(chunkKeyAt(chunkX * CHUNK_SIZE, chunkY * CHUNK_SIZE))) {
                patches.add(patch);
            }
        }
    }
    return Array.from(patches);
}

test("a patch rarely takes a resource type whose ranges do not hold at its site", () => {
    const depth = new NoiseChannel("depth", 0.01);
    const unreachable = new ResourceType({name: "unreachable", label: "Unreachable", product: ITEM_TYPE_ORE, ranges: [new NoiseRange(depth, 2, 3)]});
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE});
    const patches = collectWidePatches(makeIndex([unreachable, ore], [depth]));

    const strays = patches.filter(patch => patch.resourceType === unreachable);

    assert.ok(strays.length > 0 && strays.length < patches.length / STRAY_RARITY);
});

// How far a drawn share may fall from its weight's share.
const WEIGHT_SHARE_TOLERANCE = 0.08;

test("a patch draws among the resource types whose ranges hold at its site, by weight", () => {
    const ore = new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE, weight: 3});
    const coal = new ResourceType({name: "coal", label: "Coal", product: ITEM_TYPE_ORE, weight: 1});
    const patches = collectWidePatches(makeIndex([ore, coal]));

    const oreShare = patches.filter(patch => patch.resourceType === ore).length / patches.length;

    assert.ok(Math.abs(oreShare - 0.75) < WEIGHT_SHARE_TOLERANCE);
});

test("freeze assigns resourceTypeIds in registration order", () => {
    const registry = freezeLoadout([
        new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE}),
        new ResourceType({name: "coal", label: "Coal", product: ITEM_TYPE_ORE}),
    ]);

    assert.deepEqual(registry.resourceTypes.map(resourceType => resourceType.resourceTypeId), [0, 1]);
});

test("freeze refuses two resource types of one name", () => {
    const declare = () => freezeLoadout([
        new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE}),
        new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE}),
    ]);

    assert.throws(declare, /Duplicate resource type "ore"/);
});

test("freeze refuses a resource type ranging over an undeclared noise channel", () => {
    const stray = new NoiseChannel("stray", 0.01);
    const declare = () => freezeLoadout([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE, ranges: [new NoiseRange(stray, 0, 1)]})]);

    assert.throws(declare, /undeclared noise channel "stray"/);
});

/**
 * @param {Point[]} tiles
 * @returns {number} the tiles inside `tiles` that cannot reach the box one tile round them
 */
function countHoleTiles(tiles) {
    const tileNames = new Set(tiles.map(tile => `${tile.x},${tile.y}`));
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const tile of tiles) {
        minX = Math.min(minX, tile.x - 1);
        maxX = Math.max(maxX, tile.x + 1);
        minY = Math.min(minY, tile.y - 1);
        maxY = Math.max(maxY, tile.y + 1);
    }
    const outside = new Set([`${minX},${minY}`]);
    const queue = [{x: minX, y: minY}];
    while (queue.length > 0) {
        const tile = queue.pop();
        for (const [offsetX, offsetY] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const x = tile.x + offsetX;
            const y = tile.y + offsetY;
            const name = `${x},${y}`;
            const isInBox = x >= minX && x <= maxX && y >= minY && y <= maxY;
            if (isInBox && !tileNames.has(name) && !outside.has(name)) {
                outside.add(name);
                queue.push({x, y});
            }
        }
    }
    return (maxX - minX + 1) * (maxY - minY + 1) - tileNames.size - outside.size;
}

test("a generated patch has no holes", () => {
    for (const patch of collectSamplePatches()) {
        assert.equal(countHoleTiles(patch.tiles), 0);
    }
});

test("no patch reaches past the region's edge", () => {
    const index = makeIndex([new ResourceType({name: "ore", label: "Ore", product: ITEM_TYPE_ORE})]);
    const firstTile = -REGION_HALF * CHUNK_SIZE;
    const lastTile = REGION_HALF * CHUNK_SIZE - 1;
    const tiles = [];
    for (let chunk = -REGION_HALF; chunk < REGION_HALF; chunk++) {
        for (const patch of index.getPatchesByChunkKey(chunkKeyAt(lastTile, chunk * CHUNK_SIZE))) {
            for (const tile of patch.tiles) {
                tiles.push(tile);
            }
        }
        for (const patch of index.getPatchesByChunkKey(chunkKeyAt(chunk * CHUNK_SIZE, lastTile))) {
            for (const tile of patch.tiles) {
                tiles.push(tile);
            }
        }
    }

    assert.ok(tiles.every(tile => tile.x >= firstTile && tile.x <= lastTile && tile.y >= firstTile && tile.y <= lastTile));
});
