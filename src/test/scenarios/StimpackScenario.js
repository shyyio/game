import {AbstractScenario} from "@/test/scenarios/AbstractScenario.js";
import {positiveIntParam} from "@/test/scenarios/scenarioParam.js";
import {buildSeedSpawnerPackage} from "@/test/scenarios/seedSpawner.js";
import {
    FACTORY_HEIGHT, FACTORY_WIDTH, STIMPACK_FACTORY_PLAYER_REF, buildStimpackFactory, getInletTilesAt, tileKeyAt,
} from "@/test/stimpackLine.js";
import {findBuyerStationSiteOrNull, isTileOpen, placeBuyerStation, placeSeedStation, planSeedBeltsOrNull} from "@/test/stimpackRail.js";
import {getRailNetworkBySeed} from "@/mods/railway/common/railNetwork.js";
import {RAILWAY_SETTING_BALANCE} from "@/mods/railway/common/constants.js";
import {CHUNK_SIZE} from "@/common/constants.js";
import {chunkOrdinal} from "@/common/util.js";

// A factory's root (Fill) tile within its quarter chunk.
const ORIGIN_X = 1;
const ORIGIN_Y = 2;
// One factory per quarter chunk: a factory fits in a 32-tile box, and a quadrant never crosses a
// chunk border, which no object may straddle.
const COPY_PITCH = CHUNK_SIZE / 2;
const QUADRANTS_PER_SIDE = 2;
// Pre-run ticks: fills the belts and gives the production chart a full history window on open.
const WARMUP_TICKS = 0;
const COPY_COUNT_PARAM = "n";
const DEFAULT_COPY_COUNT = 1;
// Credits the factories' player starts with, enough for every train's seeds for a long while.
const STARTING_BALANCE = 100000;

/**
 * The full production chain, physically placed and wired end to end: raw extraction through
 * Biotech/Industry to a working Stimpack assembly line, its seeds brought by train. `n` copies fill
 * the quarter chunks the rails leave free, in chunks claimed outward from the origin; each copy's
 * station buys from an unowned seed station beyond the claims.
 */
export class StimpackScenario extends AbstractScenario {

    /**
     * @returns {string}
     */
    get name() {
        return "stimpack";
    }

    /**
     * @returns {ModPackage[]}
     */
    modPackages() {
        return [buildSeedSpawnerPackage()];
    }

    /**
     * @param {Game} game
     * @param {URLSearchParams} params
     * @returns {Promise<void>}
     */
    async apply(game, params) {
        const copies = positiveIntParam(params.get(COPY_COUNT_PARAM), DEFAULT_COPY_COUNT);
        const engine = game.simEngine;
        const rails = getRailNetworkBySeed(engine.seed);
        const occupied = new Set();
        const playerRef = STIMPACK_FACTORY_PLAYER_REF;
        game.playerSettings.setPlayerValue(playerRef, RAILWAY_SETTING_BALANCE, STARTING_BALANCE);
        const stationTiles = [];
        for (const chunk of iterateSpiral()) {
            if (stationTiles.length === copies) {
                break;
            }
            game.claims.claim(playerRef, chunkOrdinal(chunk.x, chunk.y), Infinity);
            for (const quadrant of iterateQuadrants(chunk)) {
                if (stationTiles.length === copies) {
                    break;
                }
                const origin = {x: quadrant.x + ORIGIN_X, y: quadrant.y + ORIGIN_Y};
                if (!isFactoryBoxClear(rails, origin, occupied)) {
                    continue;
                }
                const near = {x: origin.x + Math.floor(FACTORY_WIDTH / 2), y: origin.y + FACTORY_HEIGHT};
                const reserved = reserveFactoryBox(origin, occupied);
                const site = findBuyerStationSiteOrNull(game, rails, near, reserved, playerRef);
                if (site === null) {
                    continue;
                }
                const belts = planSeedBeltsOrNull({
                    rails,
                    site,
                    inletTiles: getInletTilesAt(origin.x, origin.y),
                    belowBoxY: origin.y + FACTORY_HEIGHT,
                    reserved,
                });
                if (belts === null) {
                    continue;
                }
                for (const tile of belts.flat()) {
                    occupied.add(tileKeyAt(tile.x, tile.y));
                }
                buildStimpackFactory(engine, origin.x, origin.y, occupied);
                placeBuyerStation(game, site, belts, occupied, playerRef);
                stationTiles.push({x: site.tileX, y: site.tileY});
            }
        }
        for (const tile of stationTiles) {
            placeSeedStation(game, rails, tile, occupied);
        }
        for (let tick = 0; tick < WARMUP_TICKS; tick += 1) {
            game.runTick();
        }
    }
}

/**
 * Every chunk, spiralling out from the origin's, each beside the one before.
 * @returns {Generator<{x: number, y: number}>}
 */
function* iterateSpiral() {
    let x = 0;
    let y = 0;
    yield {x, y};
    for (let leg = 1; ; leg++) {
        const sign = leg % 2 === 1 ? 1 : -1;
        for (let step = 0; step < leg; step++) {
            x += sign;
            yield {x, y};
        }
        for (let step = 0; step < leg; step++) {
            y += sign;
            yield {x, y};
        }
    }
}

/**
 * The top-left tile of each quarter of a chunk.
 * @param {{x: number, y: number}} chunk
 * @returns {{x: number, y: number}[]}
 */
function iterateQuadrants(chunk) {
    const quadrants = [];
    for (let qy = 0; qy < QUADRANTS_PER_SIDE; qy++) {
        for (let qx = 0; qx < QUADRANTS_PER_SIDE; qx++) {
            quadrants.push({x: chunk.x * CHUNK_SIZE + qx * COPY_PITCH, y: chunk.y * CHUNK_SIZE + qy * COPY_PITCH});
        }
    }
    return quadrants;
}

/**
 * The tiles of a factory rooted at the origin, with the row above it its Fill puts out on.
 * @param {{x: number, y: number}} origin
 * @returns {{x: number, y: number}[]}
 */
function getFactoryBoxTiles(origin) {
    const tiles = [];
    for (let y = origin.y - 1; y < origin.y + FACTORY_HEIGHT; y++) {
        for (let x = origin.x; x < origin.x + FACTORY_WIDTH; x++) {
            tiles.push({x, y});
        }
    }
    return tiles;
}

/**
 * Whether a factory's box at the origin misses the rails and everything reserved.
 * @param {RailNetworkIndex} rails
 * @param {{x: number, y: number}} origin
 * @param {Set<string>} occupied
 * @returns {boolean}
 */
function isFactoryBoxClear(rails, origin, occupied) {
    return getFactoryBoxTiles(origin).every(tile => isTileOpen(rails, tile.x, tile.y, occupied));
}

/**
 * The reserved tiles with a factory's box at the origin added, so its station stands clear of it.
 * @param {{x: number, y: number}} origin
 * @param {Set<string>} occupied
 * @returns {Set<string>}
 */
function reserveFactoryBox(origin, occupied) {
    const reserved = new Set(occupied);
    for (const tile of getFactoryBoxTiles(origin)) {
        reserved.add(tileKeyAt(tile.x, tile.y));
    }
    return reserved;
}
