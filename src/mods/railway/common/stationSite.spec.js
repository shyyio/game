import {test} from "node:test";
import assert from "node:assert/strict";
import {CHUNK_SIZE, DIRECTIONS, Direction, chunkKeyAt, rotate} from "@spup/sdk";
import {buildRailNetwork} from "./railNetwork.js";
import {
    PLACEMENT_OBSTRUCTION_CHUNK_BORDER, PLACEMENT_OBSTRUCTION_NO_TRACK, PLACEMENT_OBSTRUCTION_OCCUPIED,
    StationSite, getStationObstructionOrNull, getStationSidingOrNull, getStationSiteNearOrNull, getStationSitesByTiles, getStationTiles,
} from "./stationSite.js";
import {StationSidingCache} from "./StationSidingCache.js";
import {SIDING_TILES} from "./railSiding.js";
import {STATION_WIDTH, TRAIN_TILES} from "./constants.js";
import {StationType} from "./objectTypes.js";
import {getOpenSidingTiles, getStationSiteByTrackOrNull} from "@/test/stationSiteSearch.js";
import {getDistanceToLine} from "@/test/railSidingFixture.js";

const rails = buildRailNetwork(1337);
const STATION_REF = 7;
const isAlwaysFree = () => true;

/**
 * A station site with its track on the side `direction` names.
 * @param {Direction} direction
 * @returns {StationSite}
 */
function getSiteFacing(direction) {
    for (const track of rails.tracks) {
        const site = getStationSiteByTrackOrNull(rails, track.trackId, isAlwaysFree);
        if (site !== null && site.direction === direction) {
            return site;
        }
    }
    throw new Error(`No site facing ${direction}`);
}

/**
 * The first station site moved along its track that `isWanted` takes.
 * @param {function(StationSite, RailSidingEntry): boolean} isWanted
 * @returns {StationSite}
 */
function getShiftedSite(isWanted) {
    for (const track of rails.tracks) {
        const first = getStationSiteByTrackOrNull(rails, track.trackId, isAlwaysFree);
        if (first === null || first.direction !== Direction.UP) {
            continue;
        }
        for (let tileX = first.tileX; tileX < first.tileX + CHUNK_SIZE; tileX++) {
            const shifted = new StationSite(tileX, first.tileY, first.direction);
            const reached = getStationSidingOrNull(rails, shifted);
            const isSpanningChunks = StationType.geometry.isSpanningChunks(tileX, first.tileY, first.direction);
            if (!isSpanningChunks && reached !== null && isWanted(shifted, reached)) {
                return shifted;
            }
        }
    }
    throw new Error("No such site");
}

/**
 * @returns {PlacementObstructionCause|null} what keeps a station from standing at the site
 */
function getCauseOrNull(...args) {
    const obstruction = getStationObstructionOrNull(...args);
    if (obstruction === null) {
        return null;
    }
    return obstruction.cause;
}

const site = getSiteFacing(Direction.UP);
const siding = getStationSidingOrNull(rails, site);

test("a station has a siding whichever side its track is on", () => {
    for (const direction of DIRECTIONS) {
        assert.notEqual(getStationSidingOrNull(rails, getSiteFacing(direction)), null);
    }
});

test("a station stands right beside its track", () => {
    for (const direction of DIRECTIONS) {
        const each = getSiteFacing(direction);
        const toTrack = rotate({x: 0, y: -1}, direction);
        assert.equal(rails.isRailTileAt(each.tileX + toTrack.x, each.tileY + toTrack.y), true);
    }
});

test("a station turned across its track has no siding", () => {
    for (const turn of [1, 2, 3]) {
        const turned = new StationSite(site.tileX, site.tileY, Direction.rotate(site.direction, turn));
        assert.equal(getStationSidingOrNull(rails, turned), null);
    }
});

test("a station a tile nearer or farther from its track has no siding", () => {
    for (const step of [-1, 1]) {
        assert.equal(getStationSidingOrNull(rails, new StationSite(site.tileX, site.tileY + step, site.direction)), null);
    }
});

test("a siding leaves its track and joins it again further on", () => {
    const track = rails.getTrackById(siding.trackId);
    assert.ok(getDistanceToLine(siding.points[0], track.points) < 1e-6);
    assert.ok(getDistanceToLine(siding.points.at(-1), track.points) < 1e-6);
    assert.ok(Math.abs(Math.hypot(siding.points[0][0] - siding.points.at(-1)[0], siding.points[0][1] - siding.points.at(-1)[1]) - SIDING_TILES) < 1e-6);
});

test("a train stopped in a siding is in the middle of its station from end to end", () => {
    for (const distance of [siding.stopDistance - TRAIN_TILES, siding.stopDistance - TRAIN_TILES / 2, siding.stopDistance]) {
        const [x, y] = siding.getPointAt(distance);
        assert.ok(Math.hypot(x - (site.tileX + STATION_WIDTH / 2), y - (site.tileY + 0.5)) < 1e-6);
    }
});

test("a siding takes little more ground than its station", () => {
    assert.ok(SIDING_TILES <= STATION_WIDTH + 6);
});

test("the site found near a point is the nearest one", () => {
    const found = getStationSiteNearOrNull(rails, site.centerX + 1, site.centerY + 1, 3);
    assert.deepEqual(found, new StationSite(site.tileX + 1, site.tileY, site.direction));
});

test("no site is found far from every track", () => {
    const junction = rails.junctions[rails.tracks[0].toJunctionId];
    assert.equal(getStationSiteNearOrNull(rails, junction.x + 40, junction.y + 40, 3), null);
});

test("a station with clear ground around it is not obstructed", () => {
    assert.equal(getCauseOrNull(rails, new StationSidingCache(), site, isAlwaysFree), null);
});

test("a station off the track is obstructed", () => {
    const off = new StationSite(site.tileX, site.tileY + 1, site.direction);
    assert.equal(getCauseOrNull(rails, new StationSidingCache(), off, isAlwaysFree), PLACEMENT_OBSTRUCTION_NO_TRACK);
});

test("an object on any tile of the siding obstructs the station", () => {
    const branch = getOpenSidingTiles(rails, site);
    assert.ok(branch.length > 0);
    for (const taken of branch) {
        const isTileFree = (x, y) => x !== taken.x || y !== taken.y;
        assert.equal(getCauseOrNull(rails, new StationSidingCache(), site, isTileFree), PLACEMENT_OBSTRUCTION_OCCUPIED);
    }
});

test("a siding needs a clear tile of track between it and the next", () => {
    const getShifted = (from, shift) => new StationSite(from.tileX + shift, from.tileY, from.direction);
    const first = getShiftedSite(from => {
        const next = getShifted(from, SIDING_TILES + 1);
        return getStationSidingOrNull(rails, next) !== null
            && [from, next].every(each => getCauseOrNull(rails, new StationSidingCache(), each, isAlwaysFree) === null);
    });
    const sidings = new StationSidingCache();
    sidings.add(STATION_REF, getStationSidingOrNull(rails, first));
    for (let shift = 1; shift < SIDING_TILES + 1; shift++) {
        assert.equal(getCauseOrNull(rails, sidings, getShifted(first, shift), isAlwaysFree), PLACEMENT_OBSTRUCTION_OCCUPIED);
    }
    assert.equal(getCauseOrNull(rails, sidings, getShifted(first, SIDING_TILES + 1), isAlwaysFree), null);
});

test("a siding crossing a chunk border obstructs the station", () => {
    const crossing = getShiftedSite((each, reached) => reached.branchTiles.some(tile => chunkKeyAt(tile.x, tile.y) !== chunkKeyAt(each.tileX, each.tileY)));
    assert.equal(getCauseOrNull(rails, new StationSidingCache(), crossing, isAlwaysFree), PLACEMENT_OBSTRUCTION_CHUNK_BORDER);
});

test("a siding running right up to a chunk border obstructs the station", () => {
    const touching = getShiftedSite(each => {
        const lastTileX = each.tileX + STATION_WIDTH - 1 + (SIDING_TILES - STATION_WIDTH) / 2;
        return (lastTileX + 1) % CHUNK_SIZE === 0;
    });
    assert.equal(getCauseOrNull(rails, new StationSidingCache(), touching, isAlwaysFree), PLACEMENT_OBSTRUCTION_CHUNK_BORDER);
    const clear = new StationSite(touching.tileX - 1, touching.tileY, touching.direction);
    assert.equal(getCauseOrNull(rails, new StationSidingCache(), clear, isAlwaysFree), null);
});

test("a siding crossing a chunk border is obstructed only on the half that crosses", () => {
    const getSidesAt = (isWanted) => {
        const crossing = getShiftedSite((each, reached) => {
            const {x} = reached.trackTiles.toSorted((a, b) => a.x - b.x)[0];
            return isWanted(((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE);
        });
        const reached = getStationSidingOrNull(rails, crossing);
        const {tiles} = getStationObstructionOrNull(rails, new StationSidingCache(), crossing, isAlwaysFree);
        return [tiles.some(tile => reached.isTileOnEntranceHalf(tile)), tiles.some(tile => !reached.isTileOnEntranceHalf(tile))];
    };
    assert.deepEqual(getSidesAt(x => x === CHUNK_SIZE - 2), [true, false]);
    assert.deepEqual(getSidesAt(x => x === CHUNK_SIZE - SIDING_TILES + 1), [false, true]);
});

test("an object in a siding's way obstructs only the tile it stands on", () => {
    const [taken] = getOpenSidingTiles(rails, site);
    const {tiles} = getStationObstructionOrNull(rails, new StationSidingCache(), site, (x, y) => x !== taken.x || y !== taken.y);
    assert.deepEqual(tiles, [taken]);
});

test("a removed siding's tiles are free again", () => {
    const sidings = new StationSidingCache();
    sidings.add(STATION_REF, siding);
    const tile = siding.branchTiles[0];
    assert.equal(sidings.isSidingTileAt(tile.x, tile.y), true);
    sidings.remove(STATION_REF);
    assert.equal(sidings.isSidingTileAt(tile.x, tile.y), false);
});

test("stations are told apart from nothing but the tiles they cover", () => {
    for (const direction of DIRECTIONS) {
        const first = getSiteFacing(direction);
        const along = rotate({x: STATION_WIDTH, y: 0}, direction);
        const second = new StationSite(first.tileX + along.x, first.tileY + along.y, direction);
        const sites = getStationSitesByTiles(rails, [...getStationTiles(second), ...getStationTiles(first)]);
        const getKey = each => `${each.tileX},${each.tileY},${each.direction}`;
        const expected = [first, second].filter(each => getStationSidingOrNull(rails, each) !== null);
        assert.deepEqual(sites.map(getKey).sort(), expected.map(getKey).sort());
    }
});
