// The Stimpack factory's seed supply by rail: a station of the factory's own whose buy slots' belts
// reach its seed inlets, and an unowned seed station its train buys from, stocked by spawners.

import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {Direction, PLAYER_REF_NONE} from "@/common/constants.js";
import {NO_EID} from "@/sim/AbstractComponent.js";
import {chunkKeyAt} from "@/common/util.js";
import {CapturingSession} from "@/test/CapturingSession.js";
import {BeltType} from "@/mods/logistics/common/objectTypes.js";
import {ITEM_TYPE_CABBAGE_SEED, ITEM_TYPE_MUSHROOM_SPORE} from "@/mods/base-game/common/constants.js";
import {StationType} from "@/mods/railway/common/objectTypes.js";
import {ConfigureStationSlotMessage} from "@/mods/railway/common/messages.js";
import {SLOT_MODE_BUY, SLOT_MODE_SELL, TRAIN_CAPACITY} from "@/mods/railway/common/constants.js";
import {getStationSiteNearOrNull} from "@/test/stationSiteSearch.js";
import {CabbageSeedSpawnerType, MushroomSporeSpawnerType} from "@/test/scenarios/seedSpawner.js";
import {findTilePathOrNull, tileKeyAt} from "@/test/stimpackLine.js";

/**
 * One seed a factory's station buys, in the slot of its index.
 */
class SeedTradeEntry {

    /**
     * @param {number} itemTypeId
     * @param {number} sellPrice what the seed station asks
     * @param {number} buyPrice the most the factory's station pays
     * @param {ObjectType} spawnerType
     */
    constructor(itemTypeId, sellPrice, buyPrice, spawnerType) {
        this.itemTypeId = itemTypeId;
        this.sellPrice = sellPrice;
        this.buyPrice = buyPrice;
        this.spawnerType = spawnerType;
    }
}

const SEED_TRADES = [
    new SeedTradeEntry(ITEM_TYPE_CABBAGE_SEED, 5, 10, CabbageSeedSpawnerType),
    new SeedTradeEntry(ITEM_TYPE_MUSHROOM_SPORE, 8, 12, MushroomSporeSpawnerType),
];

// How far, in tiles, a seed belt may stray from the station it leaves.
const ROUTE_RADIUS = 128;

// How many of the nearest tracks a seed station is looked for beside.
const SELLER_TRACK_CANDIDATES = 400;

/**
 * A site for a factory's station: by a track, on the player's claims, clear of everything reserved,
 * with the row above it, where its belts start, clear too.
 * @param {Game} game
 * @param {RailNetworkIndex} rails
 * @param {{x: number, y: number}} near
 * @param {Set<string>} occupied
 * @param {number} playerRef
 * @returns {StationSite|null}
 */
export function findBuyerStationSiteOrNull(game, rails, near, occupied, playerRef) {
    const isFree = (tileX, tileY) => game.claims.getOwnerByChunkKey(chunkKeyAt(tileX, tileY)) === playerRef
        && isTileOpen(rails, tileX, tileY, occupied) && isTileOpen(rails, tileX, tileY - 1, occupied)
        && chunkKeyAt(tileX, tileY - 1) === chunkKeyAt(tileX, tileY);
    return getStationSiteNearOrNull(rails, near.x, near.y, isFree);
}

/**
 * The belts from each of a station's buy slots to its seed's inlet: around the factory's box to the
 * tile below it, then straight up the inlet's column; null when the way is shut.
 * @param {Object} config
 * @param {RailNetworkIndex} config.rails
 * @param {StationSite} config.site
 * @param {{itemTypeId: number, x: number, y: number}[]} config.inletTiles
 * @param {number} config.belowBoxY the row just south of the factory's box
 * @param {Set<string>} config.reserved every tile taken, the box among them; left unchanged
 * @returns {Array<Array<{x: number, y: number, direction: Direction}>>|null}
 */
export function planSeedBeltsOrNull({
    rails,
    site,
    inletTiles,
    belowBoxY,
    reserved,
}) {
    const taken = new Set(reserved);
    for (const tileKey of getStationTileKeys(site)) {
        taken.add(tileKey);
    }
    const starts = SEED_TRADES.map((trade, slotIndex) => ({x: site.tileX + StationType.outputPorts[slotIndex].x, y: site.tileY - 1}));
    for (const start of starts) {
        taken.add(tileKeyAt(start.x, start.y));
        taken.add(tileKeyAt(start.x, start.y - 1));
    }
    const belts = [];
    for (const [slotIndex, trade] of SEED_TRADES.entries()) {
        const start = starts[slotIndex];
        taken.delete(tileKeyAt(start.x, start.y));
        taken.delete(tileKeyAt(start.x, start.y - 1));
        const inlet = inletTiles.find(each => each.itemTypeId === trade.itemTypeId);
        const route = routeBeltOrNull(rails, start, {x: inlet.x, y: belowBoxY}, taken);
        if (route === null) {
            return null;
        }
        route.at(-1).direction = Direction.UP;
        for (let y = belowBoxY - 1; y > inlet.y; y--) {
            route.push({x: inlet.x, y, direction: Direction.UP});
        }
        for (const tile of route) {
            taken.add(tileKeyAt(tile.x, tile.y));
        }
        belts.push(route);
    }
    return belts;
}

/**
 * Places the factory's station at the site, sets its slots to buy the seeds, and lays its belts.
 * @param {Game} game
 * @param {StationSite} site
 * @param {Array<Array<{x: number, y: number, direction: Direction}>>} belts
 * @param {Set<string>} occupied
 * @param {number} playerRef
 * @returns {void}
 */
export function placeBuyerStation(game, site, belts, occupied, playerRef) {
    const engine = game.simEngine;
    const objectRef = placeStation(engine, site, occupied);
    const session = new CapturingSession(playerRef);
    for (const [slotIndex, trade] of SEED_TRADES.entries()) {
        game.dispatchMessage(new ConfigureStationSlotMessage(objectRef, slotIndex, SLOT_MODE_BUY, trade.itemTypeId, trade.buyPrice, TRAIN_CAPACITY), session);
        layBelt(engine, belts[slotIndex], occupied);
    }
}

/**
 * Places an unowned seed station by the track nearest `near` whose chunk nobody holds, its sell
 * slots stocked by a spawner each.
 * @param {Game} game
 * @param {RailNetworkIndex} rails
 * @param {{x: number, y: number}} near
 * @param {Set<string>} occupied
 * @returns {void}
 */
export function placeSeedStation(game, rails, near, occupied) {
    const site = findSeedStationSite(game, rails, near, occupied);
    const engine = game.simEngine;
    const objectRef = placeStation(engine, site, occupied);
    const session = new CapturingSession(PLAYER_REF_NONE);
    for (const [slotIndex, trade] of SEED_TRADES.entries()) {
        const spawnerX = site.tileX + StationType.inputPorts[slotIndex].x;
        const spawnerY = site.tileY + StationType.inputPorts[slotIndex].y + 1;
        engine.applyMessage(new CreateObjectMessage(trade.spawnerType.objectTypeId, spawnerX, spawnerY, Direction.UP));
        occupied.add(tileKeyAt(spawnerX, spawnerY));
        game.dispatchMessage(new ConfigureStationSlotMessage(objectRef, slotIndex, SLOT_MODE_SELL, trade.itemTypeId, trade.sellPrice, TRAIN_CAPACITY), session);
    }
}

/**
 * @param {Game} game
 * @param {RailNetworkIndex} rails
 * @param {{x: number, y: number}} near
 * @param {Set<string>} occupied
 * @returns {StationSite}
 */
function findSeedStationSite(game, rails, near, occupied) {
    const isFree = (tileX, tileY) => game.claims.getOwnerByChunkKey(chunkKeyAt(tileX, tileY)) === PLAYER_REF_NONE
        && isTileOpen(rails, tileX, tileY, occupied) && isTileOpen(rails, tileX, tileY + 1, occupied)
        && chunkKeyAt(tileX, tileY + 1) === chunkKeyAt(tileX, tileY);
    const distanceTo = track => Math.hypot(track.points[0][0] - near.x, track.points[0][1] - near.y);
    const tracks = rails.tracks.slice().sort((a, b) => distanceTo(a) - distanceTo(b)).slice(0, SELLER_TRACK_CANDIDATES);
    for (const track of tracks) {
        const [x, y] = track.points[0];
        const site = getStationSiteNearOrNull(rails, Math.floor(x), Math.floor(y), isFree);
        if (site !== null) {
            return site;
        }
    }
    throw new Error(`No seed station site near (${near.x},${near.y})`);
}

/**
 * @param {GameEngine} engine
 * @param {StationSite} site
 * @param {Set<string>} occupied
 * @returns {number} the station's objectRef
 */
function placeStation(engine, site, occupied) {
    engine.applyMessage(new CreateObjectMessage(StationType.objectTypeId, site.tileX, site.tileY, Direction.UP));
    const stationEid = engine.placed.getEidsByTypeId(StationType.objectTypeId).at(-1);
    if (engine.Position.x[stationEid] !== site.tileX || engine.Position.y[stationEid] !== site.tileY) {
        throw new Error(`No station placed at (${site.tileX},${site.tileY})`);
    }
    for (const tileKey of getStationTileKeys(site)) {
        occupied.add(tileKey);
    }
    return engine.placed.getObjectRefByEid(stationEid);
}

/**
 * @param {StationSite} site
 * @returns {string[]} the keys of the tiles a station at the site stands on
 */
function getStationTileKeys(site) {
    return StationType.geometry.getTilesByDirection(Direction.UP).map(tile => tileKeyAt(site.tileX + tile.x, site.tileY + tile.y));
}

/**
 * @param {RailNetworkIndex} rails
 * @param {number} tileX
 * @param {number} tileY
 * @param {Set<string>} occupied
 * @returns {boolean}
 */
export function isTileOpen(rails, tileX, tileY, occupied) {
    return !occupied.has(tileKeyAt(tileX, tileY)) && !rails.isRailTileAt(tileX, tileY);
}

/**
 * A belt's tiles from a station output to `to`, each facing the next and the last facing up: it
 * leaves the station northward, then takes the shortest open way; null when there is none.
 * @param {RailNetworkIndex} rails
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {Set<string>} occupied
 * @returns {Array<{x: number, y: number, direction: Direction}>|null}
 */
function routeBeltOrNull(rails, from, to, occupied) {
    const start = {x: from.x, y: from.y - 1};
    if (!isTileOpen(rails, from.x, from.y, occupied) || !isTileOpen(rails, start.x, start.y, occupied)) {
        return null;
    }
    const isGoal = (x, y) => x === to.x && y === to.y;
    const isOpen = (x, y) => Math.abs(x - from.x) <= ROUTE_RADIUS && Math.abs(y - from.y) <= ROUTE_RADIUS
        && (x !== from.x || y !== from.y) && isTileOpen(rails, x, y, occupied);
    const path = findTilePathOrNull(start, isGoal, isOpen);
    if (path === null) {
        return null;
    }
    const tiles = [from, ...path];
    return tiles.map((tile, k) => {
        const next = tiles[k + 1];
        if (next === undefined) {
            return {x: tile.x, y: tile.y, direction: Direction.UP};
        }
        return {x: tile.x, y: tile.y, direction: Direction.fromDelta(next.x - tile.x, next.y - tile.y)};
    });
}

/**
 * @param {GameEngine} engine
 * @param {{x: number, y: number, direction: Direction}[]} tiles
 * @param {Set<string>} occupied
 * @returns {void}
 */
function layBelt(engine, tiles, occupied) {
    for (const tile of tiles) {
        engine.applyMessage(new CreateObjectMessage(BeltType.objectTypeId, tile.x, tile.y, tile.direction));
        if (engine.placed.getPlacedEidAt(BeltType, tile.x, tile.y, tile.direction) === NO_EID) {
            throw new Error(`No belt placed at (${tile.x},${tile.y})`);
        }
        occupied.add(tileKeyAt(tile.x, tile.y));
    }
}
