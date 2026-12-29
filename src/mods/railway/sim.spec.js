import {test} from "node:test";
import assert from "node:assert/strict";
import {makeGame} from "@/test/ecsSim.js";
import {CapturingSession} from "@/test/CapturingSession.js";
import {Direction, chunkKeyAt, CreateObjectMessage, ClaimChunkMessage, ModPackage} from "@spup/sdk";
import {TestMachineType, MachineFixtureDeclaration} from "@/test/machineFixture.js";
import {getRailNetworkBySeed} from "./common/railNetwork.js";

/**
 * A rail tile and a free tile in the same chunk, for the game's seed.
 * @param {Game} game
 * @returns {{railX: number, railY: number, freeX: number, freeY: number}}
 */
function findRailAndFreeTiles(game) {
    const rails = getRailNetworkBySeed(game.seed);
    const [x, y] = rails.tracks[0].points[1];
    const railX = Math.floor(x);
    const railY = Math.floor(y);
    for (let freeX = railX - 1; ; freeX -= 1) {
        if (!rails.isRailTileAt(freeX, railY) && chunkKeyAt(freeX, railY) === chunkKeyAt(railX, railY)) {
            return {railX, railY, freeX, freeY: railY};
        }
    }
}

async function gameWithClaim() {
    const game = await makeGame([new ModPackage(new MachineFixtureDeclaration())]);
    const session = new CapturingSession(1);
    game.connect(session);
    const tiles = findRailAndFreeTiles(game);
    game.dispatchMessage(new ClaimChunkMessage(chunkKeyAt(tiles.railX, tiles.railY)), session);
    return {game, session, tiles};
}

test("nothing can be built on a rail tile", async () => {
    const {game, session, tiles} = await gameWithClaim();
    game.dispatchMessage(new CreateObjectMessage(TestMachineType.objectTypeId, tiles.railX, tiles.railY, Direction.UP), session);
    assert.equal(game.simEngine.placed.getEidsByTypeId(TestMachineType.objectTypeId).length, 0);
});

test("a tile off the rails can be built on", async () => {
    const {game, session, tiles} = await gameWithClaim();
    game.dispatchMessage(new CreateObjectMessage(TestMachineType.objectTypeId, tiles.freeX, tiles.freeY, Direction.UP), session);
    assert.equal(game.simEngine.placed.getEidsByTypeId(TestMachineType.objectTypeId).length, 1);
});
