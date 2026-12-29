import {test} from "node:test";
import assert from "node:assert/strict";
import {chunkKeyAt} from "@spup/sdk";
import {buildRailNetwork} from "./railNetwork.js";
import {getStationStopOrNull} from "./stationSite.js";
import {getStationSiteNearOrNull} from "@/test/stationSiteSearch.js";

const rails = buildRailNetwork(1337);
const isAlwaysFree = () => true;

/**
 * @param {number} tileX
 * @param {number} tileY
 * @returns {boolean} whether a station there would stand clear of the rails, in one chunk
 */
function isClearSite(tileX, tileY) {
    for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 4; dx++) {
            if (rails.isRailTileAt(tileX + dx, tileY + dy) || chunkKeyAt(tileX + dx, tileY + dy) !== chunkKeyAt(tileX, tileY)) {
                return false;
            }
        }
    }
    return true;
}

test("a site found near a track is clear of the rails and has a stop", () => {
    const [x, y] = rails.tracks[0].points[0];
    const site = getStationSiteNearOrNull(rails, Math.floor(x), Math.floor(y), isAlwaysFree);
    assert.equal(isClearSite(site.tileX, site.tileY), true);
    assert.notEqual(getStationStopOrNull(rails, site.tileX, site.tileY), null);
});

test("a station touching no track has no stop", () => {
    const junction = rails.junctions[rails.tracks[0].toJunctionId];
    const tileX = Math.floor(junction.x) + 40;
    const tileY = Math.floor(junction.y) + 40;
    assert.equal(isClearSite(tileX, tileY), true);
    assert.equal(getStationStopOrNull(rails, tileX, tileY), null);
});

test("a site search skips tiles the caller says are taken", () => {
    const [x, y] = rails.tracks[0].points[0];
    const first = getStationSiteNearOrNull(rails, Math.floor(x), Math.floor(y), isAlwaysFree);
    const isFree = (tileX, tileY) => tileX !== first.tileX || tileY !== first.tileY;
    const second = getStationSiteNearOrNull(rails, Math.floor(x), Math.floor(y), isFree);
    assert.notDeepEqual(second, first);
});
