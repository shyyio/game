import {AbstractScenario} from "@/test/scenarios/AbstractScenario.js";
import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {Direction} from "@/common/constants.js";
import {chunkOrdinal} from "@/common/util.js";
import {
    BeltType,
    BeltRampUp1Type,
    BeltElevated1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
} from "@/mods/logistics/common/objectTypes.js";
import {ExtractorType, CoalDepositResourceType} from "@/mods/base-game/common/objectTypes.js";
import {STIMPACK_FACTORY_PLAYER_REF} from "@/test/stimpackLine.js";

const {UP, RIGHT, LEFT} = Direction;

// Each run: [tileX, tileY, facing, type], placed from its source extractor onward.
const RUNS = [
    // A ground belt running right under the crossing.
    [[2, 8, RIGHT, BeltType], [3, 8, RIGHT, BeltType], [4, 8, RIGHT, BeltType], [5, 8, RIGHT, BeltType],
        [6, 8, RIGHT, BeltType], [7, 8, RIGHT, BeltType], [8, 8, RIGHT, BeltType], [9, 8, RIGHT, BeltType]],
    // An elevated belt crossing over it, a ramp at each end.
    [[6, 13, UP, BeltType], [6, 12, UP, BeltType], [6, 11, UP, BeltRampUp1Type], [6, 10, UP, BeltElevated1Type],
        [6, 9, UP, BeltElevated1Type], [6, 8, UP, BeltElevated1Type], [6, 7, UP, BeltElevated1Type],
        [6, 6, UP, BeltRampDown1Type], [6, 5, UP, BeltType], [6, 4, UP, BeltType]],
    // A ground belt running up under the parallel run.
    [[14, 13, UP, BeltType], [14, 12, UP, BeltType], [14, 11, UP, BeltType], [14, 10, UP, BeltType],
        [14, 9, UP, BeltType], [14, 8, UP, BeltType], [14, 7, UP, BeltType], [14, 6, UP, BeltType],
        [14, 5, UP, BeltType], [14, 4, UP, BeltType]],
    // An elevated belt that turns onto it, runs directly over it, and turns off again.
    [[18, 13, UP, BeltType], [18, 12, UP, BeltRampUp1Type], [18, 11, LEFT, BeltElevated1Type],
        [17, 11, LEFT, BeltElevated1Type], [16, 11, LEFT, BeltElevated1Type], [15, 11, LEFT, BeltElevated1Type],
        [14, 11, UP, BeltElevated1Type], [14, 10, UP, BeltElevated1Type], [14, 9, UP, BeltElevated1Type],
        [14, 8, UP, BeltElevated1Type], [14, 7, UP, BeltElevated1Type], [14, 6, RIGHT, BeltElevated1Type],
        [15, 6, RIGHT, BeltElevated1Type], [16, 6, RIGHT, BeltElevated1Type], [17, 6, RIGHT, BeltElevated1Type],
        [18, 6, RIGHT, BeltRampDown1Type], [19, 6, RIGHT, BeltType], [20, 6, RIGHT, BeltType]],
    // A ground belt running right over the tunnel.
    [[22, 9, RIGHT, BeltType], [23, 9, RIGHT, BeltType], [24, 9, RIGHT, BeltType], [25, 9, RIGHT, BeltType],
        [26, 9, RIGHT, BeltType], [27, 9, RIGHT, BeltType]],
    // A tunnel under it; placing the far mouth lays the buried run.
    [[24, 13, UP, BeltType], [24, 12, UP, BeltType], [24, 11, UP, BeltTunnelDownType], [24, 7, UP, BeltTunnelUpType],
        [24, 6, UP, BeltType], [24, 5, UP, BeltType]],
    // A tunnel with a ground belt lying directly over its buried run.
    [[30, 13, UP, BeltType], [30, 12, UP, BeltType], [30, 11, UP, BeltTunnelDownType], [30, 6, UP, BeltTunnelUpType],
        [30, 5, UP, BeltType], [30, 4, UP, BeltType]],
    [[33, 10, LEFT, BeltType], [32, 10, LEFT, BeltType], [31, 10, LEFT, BeltType], [30, 10, UP, BeltType],
        [30, 9, UP, BeltType], [30, 8, UP, BeltType], [30, 7, RIGHT, BeltType], [31, 7, RIGHT, BeltType],
        [32, 7, RIGHT, BeltType]],
];

/**
 * Elevated and buried belts against ground belts: each crossing one, and lying along one. Each run is
 * fed by a coal extractor south of its first tile.
 */
export class ElevatedScenario extends AbstractScenario {

    /**
     * @returns {string}
     */
    get name() {
        return "elevated";
    }

    /**
     * @param {Game} game
     * @param {URLSearchParams} params
     * @returns {Promise<void>}
     */
    async apply(game, params) {
        const engine = game.simEngine;
        game.claims.claim(STIMPACK_FACTORY_PLAYER_REF, chunkOrdinal(0, 0), 1);
        for (const run of RUNS) {
            const [sourceX, sourceY] = run[0];
            engine.applyMessage(new CreateObjectMessage(CoalDepositResourceType.objectTypeId, sourceX, sourceY + 1, UP));
            engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, sourceX, sourceY + 1, UP));
            for (const [tileX, tileY, direction, type] of run) {
                engine.applyMessage(new CreateObjectMessage(type.objectTypeId, tileX, tileY, direction));
            }
        }
    }
}
