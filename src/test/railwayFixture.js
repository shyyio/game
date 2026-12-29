import {makeGame} from "@/test/ecsSim.js";
import {CapturingSession} from "@/test/CapturingSession.js";
import {
    AbstractModDeclaration, ItemCategory, ItemType, ModPackage, PLAYER_REF_NONE, chunkKeyAt, CreateObjectMessage,
    ClaimChunkMessage,
} from "@/sdk/common.js";
import {getRailNetworkBySeed} from "@/mods/railway/common/railNetwork.js";
import {StationSite} from "@/mods/railway/common/stationSite.js";
import {getSiteTiles, getStationSiteByTrackOrNull} from "@/test/stationSiteSearch.js";
import {StationType} from "@/mods/railway/common/objectTypes.js";
import {ConfigureStationSlotMessage} from "@/mods/railway/common/messages.js";
import {RAILWAY_SETTING_BALANCE, TRAIN_CAPACITY} from "@/mods/railway/common/constants.js";

// A test-only cargo, so railway specs trade an item no content change can touch.
export const ITEM_TYPE_RAIL_CARGO = 970;
export const RAIL_CARGO_PRICE = 10;

class RailwayFixtureDeclaration extends AbstractModDeclaration {

    get name() {
        return "RailwayFixture";
    }

    get items() {
        return [new ItemCategory("Railway fixture", {[ITEM_TYPE_RAIL_CARGO]: new ItemType("Rail Cargo", "RC")})];
    }
}

// A test Game's two players: one buying, one selling.
export const BUYER_PLAYER_REF = 1;
export const SELLER_PLAYER_REF = 2;

/**
 * A booted Game with the fixture cargo and two connected players.
 * @returns {Promise<{game: Game, session: CapturingSession, sellerSession: CapturingSession, rails: RailNetworkIndex}>}
 */
export async function makeRailwayGame() {
    const game = await makeGame([new ModPackage(new RailwayFixtureDeclaration())]);
    const session = new CapturingSession(BUYER_PLAYER_REF);
    const sellerSession = new CapturingSession(SELLER_PLAYER_REF);
    game.connect(session);
    game.connect(sellerSession);
    return {game, session, sellerSession, rails: getRailNetworkBySeed(game.seed)};
}

/**
 * The first track starting at least `minimumTiles` from track `trackId`'s start, ordered by that distance.
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @param {number} minimumTiles
 * @returns {number}
 */
export function getTrackIdNear(rails, trackId, minimumTiles) {
    const [x, y] = rails.tracks[trackId].points[0];
    const distanceTo = track => Math.hypot(track.points[0][0] - x, track.points[0][1] - y);
    return rails.tracks.filter(track => distanceTo(track) >= minimumTiles)
        .sort((a, b) => distanceTo(a) - distanceTo(b))[0].trackId;
}

/**
 * Places a station by track `trackId` for the session, throwing when no site takes it.
 * @param {Game} game
 * @param {AbstractSession} session
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @returns {number} the station's eid
 */
export function placeStationByTrack(game, session, rails, trackId) {
    const site = getStationSiteOrNull(game, rails, trackId, session.playerRef);
    if (site === null) {
        throw new Error(`No station site by track ${trackId}`);
    }
    const stationEid = placeStation(game, session, site);
    if (stationEid === null) {
        throw new Error(`No station by track ${trackId}`);
    }
    return stationEid;
}

/**
 * Feeds a sell slot's input port one fixture cargo a tick, `count` times.
 * @param {Game} game
 * @param {number} stationEid
 * @param {number} slotIndex
 * @param {number} count
 * @returns {void}
 */
export function feedSlot(game, stationEid, slotIndex, count) {
    const {inputPort} = getSlotPorts(game, stationEid, slotIndex);
    for (let tick = 0; tick < count; tick++) {
        game.simEngine.ports.setItem(inputPort, ITEM_TYPE_RAIL_CARGO);
        game.runTick();
    }
}

/**
 * Runs ticks until `isDone` holds, throwing past `maxTicks`.
 * @param {Game} game
 * @param {function(): boolean} isDone
 * @param {number} maxTicks
 * @returns {number} the ticks run
 */
export function runTicksUntil(game, isDone, maxTicks) {
    for (let tick = 0; tick < maxTicks; tick++) {
        if (isDone()) {
            return tick;
        }
        game.runTick();
    }
    throw new Error(`Not done after ${maxTicks} ticks`);
}

/**
 * Runs `count` ticks.
 * @param {Game} game
 * @param {number} count
 * @returns {void}
 */
export function runTicks(game, count) {
    for (let tick = 0; tick < count; tick++) {
        game.runTick();
    }
}

/**
 * @param {Game} game
 * @param {number} playerRef
 * @returns {number}
 */
export function getBalance(game, playerRef) {
    return game.playerSettings.getPlayerValueByKey(playerRef, RAILWAY_SETTING_BALANCE);
}

/**
 * The first site along a track with room for a station and its siding, on chunks the player holds
 * or nobody does.
 * @param {Game} game
 * @param {RailNetworkIndex} rails
 * @param {number} trackId
 * @param {number} playerRef
 * @returns {StationSite|null}
 */
export function getStationSiteOrNull(game, rails, trackId, playerRef) {
    const takenKeys = new Set();
    for (const eid of game.simEngine.placed.getEidsByTypeId(StationType.objectTypeId)) {
        for (const tile of getSiteTiles(rails, getSiteByStationEid(game, eid))) {
            takenKeys.add(`${tile.x},${tile.y}`);
        }
    }
    return getStationSiteByTrackOrNull(rails, trackId, (tileX, tileY) => {
        const ownerRef = game.claims.getOwnerByChunkKey(chunkKeyAt(tileX, tileY));
        return (ownerRef === PLAYER_REF_NONE || ownerRef === playerRef) && !takenKeys.has(`${tileX},${tileY}`);
    });
}

/**
 * @param {Game} game
 * @param {number} stationEid
 * @returns {StationSite}
 */
export function getSiteByStationEid(game, stationEid) {
    const position = game.simEngine.Position;
    return new StationSite(position.x[stationEid], position.y[stationEid], position.direction[stationEid]);
}

/**
 * Claims the chunks a station and its siding reach for the session.
 * @param {Game} game
 * @param {AbstractSession} session
 * @param {StationSite} site
 * @returns {void}
 */
export function claimStationSite(game, session, site) {
    const rails = getRailNetworkBySeed(game.seed);
    for (const chunkKey of new Set(getSiteTiles(rails, site).map(tile => chunkKeyAt(tile.x, tile.y)))) {
        game.dispatchMessage(new ClaimChunkMessage(chunkKey), session);
    }
}

/**
 * Claims a site for the session and places a station there.
 * @param {Game} game
 * @param {AbstractSession} session
 * @param {StationSite} site
 * @returns {number|null} the station's eid, or null when placement was refused
 */
export function placeStation(game, session, site) {
    claimStationSite(game, session, site);
    return placeStationOnClaims(game, session, site);
}

/**
 * @param {Game} game
 * @param {AbstractSession} session
 * @param {StationSite} site
 * @returns {number|null} the station's eid, or null when placement was refused
 */
export function placeStationOnClaims(game, session, site) {
    const before = game.simEngine.placed.getEidsByTypeId(StationType.objectTypeId).length;
    game.dispatchMessage(new CreateObjectMessage(StationType.objectTypeId, site.tileX, site.tileY, site.direction), session);
    const eids = game.simEngine.placed.getEidsByTypeId(StationType.objectTypeId);
    if (eids.length === before) {
        return null;
    }
    return eids.at(-1);
}

/**
 * Sets a station slot to trade the fixture cargo.
 * @param {Game} game
 * @param {AbstractSession} session
 * @param {number} stationEid
 * @param {number} slotIndex
 * @param {SlotMode} mode
 * @param {number} [price]
 * @param {number} [tripAmount]
 * @returns {void}
 */
export function configureSlot(game, session, stationEid, slotIndex, mode, price = RAIL_CARGO_PRICE, tripAmount = TRAIN_CAPACITY) {
    const objectRef = game.simEngine.placed.getObjectRefByEid(stationEid);
    game.dispatchMessage(new ConfigureStationSlotMessage(objectRef, slotIndex, mode, ITEM_TYPE_RAIL_CARGO, price, tripAmount), session);
}

/**
 * @param {Game} game
 * @param {number} stationEid
 * @param {number} slotIndex
 * @returns {{inputPort: number, outputPort: number}}
 */
export function getSlotPorts(game, stationEid, slotIndex) {
    const {tileX, tileY, direction} = getSiteByStationEid(game, stationEid);
    return {
        inputPort: game.simEngine.getPlacedPortAt(StationType.inputPorts[slotIndex], tileX, tileY, direction).port,
        outputPort: game.simEngine.getPlacedPortAt(StationType.outputPorts[slotIndex], tileX, tileY, direction).port,
    };
}
