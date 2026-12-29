import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@spup/sdk";
import {getStationSiteByTrackOrNull} from "@/test/stationSiteSearch.js";
import {buildRailNetwork} from "../common/railNetwork.js";
import {StationType} from "../common/objectTypes.js";
import {StationSidingCache} from "../common/StationSidingCache.js";
import {SidingDrawLayer} from "./SidingDrawLayer.js";

const rails = buildRailNetwork(1337);
const site = getStationSiteByTrackOrNull(rails, 0, () => true);

function makeLayer() {
    const layer = new SidingDrawLayer(new StationSidingCache());
    layer.setRails(rails);
    return layer;
}

function makeBlockedStation(direction, outsideTiles) {
    return {entry: {tileX: site.tileX, tileY: site.tileY, data: {type: StationType, direction}}, outsideTiles};
}

test("a station that cannot be placed shows its siding until it is gone", () => {
    const layer = makeLayer();
    layer.setBlockedPlacement(makeBlockedStation(site.direction, null));
    assert.ok(layer.getLocalBounds().width > 0);
    layer.setBlockedPlacement(null);
    assert.equal(layer.getLocalBounds().width, 0);
});

test("a station with no track beside it shows no siding", () => {
    const layer = makeLayer();
    layer.setBlockedPlacement(makeBlockedStation(Direction.invert(site.direction), null));
    assert.equal(layer.getLocalBounds().width, 0);
});
