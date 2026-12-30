import {
    LaneBehavior,
    LANE_LEVEL_BURIED,
    LAYER_SURFACE,
    Direction,
    NO_EID,
    CreateObjectMessage,
    DeleteObjectMessage,
    getLaneLevelLayer,
} from "@spup/sdk";
import {
    BELT_TUNNEL_DOWN,
    BELT_TUNNEL_UP,
    BELT_UNDERGROUND,
    MAX_UNDERGROUND_LENGTH,
    getBeltKindEntryByKind,
    tunnelStep,
} from "../common/constants.js";
import {BeltUndergroundType} from "../common/objectTypes.js";
import {BeltDirectionSystem} from "./BeltDirectionSystem.js";
import {getUndergroundBeltsToCreate, isTunnelMouth} from "../common/geometry.js";

// The layers a tunnel's mouths and undergrounds stand on: the surface and the two buried axes.
const BELT_LAYERS = [
    LAYER_SURFACE,
    getLaneLevelLayer(LANE_LEVEL_BURIED, Direction.UP),
    getLaneLevelLayer(LANE_LEVEL_BURIED, Direction.RIGHT),
];

/**
 * A belt on a tile a tunnel runs through.
 * @typedef {Object} TunnelBelt
 * @property {number} x
 * @property {number} y
 * @property {BeltType} type
 * @property {Direction} direction
 */

/**
 * A belt cell of one kind: a lane cell whose kind fixes the levels it takes and gives flow at. A
 * mouth pair's tunnel is derived sim-side: spawning a mouth fills the span to its partner with
 * undergrounds, despawning one collapses them.
 */
export class BeltBehavior extends LaneBehavior {

    /**
     * @param {object} config
     * @param {BeltType} config.beltKind
     */
    constructor({beltKind}) {
        const entry = getBeltKindEntryByKind(beltKind);
        super({inLevel: entry.inLevel, outLevel: entry.outLevel});
        this.beltKind = beltKind;
    }

    install(engine) {
        engine.registerSystem(new BeltDirectionSystem(engine));
    }

    onSpawn(engine, eid, type, message) {
        if (isTunnelMouth(this.beltKind)) {
            this._spawnTunnelBelts(engine, message);
        }
        super.onSpawn(engine, eid, type, message);
    }

    onDespawn(engine, eid) {
        if (isTunnelMouth(this.beltKind)) {
            for (const undergroundEid of this._getTunnelUndergroundEidsByMouthEid(engine, eid)) {
                engine.applyMessage(new DeleteObjectMessage(engine.placed.getObjectRefByEid(undergroundEid)));
            }
        }
        super.onDespawn(engine, eid);
    }

    /**
     * Spawns the undergrounds between a just-placed mouth and its partner; a span past the maximum
     * length stays unfilled, leaving the mouths unlinked, and occupied cells are skipped.
     * @private
     * @param {GameEngine} engine
     * @param {CreateObjectMessage} message
     * @returns {void}
     */
    _spawnTunnelBelts(engine, message) {
        const partner = this._getTunnelPartnerOrNull(engine, message);
        if (partner === null) {
            return;
        }
        const span = getUndergroundBeltsToCreate(partner, {
            x: message.x,
            y: message.y,
            direction: message.direction,
            type: this.beltKind,
        });
        for (const cell of span) {
            engine.applyMessage(new CreateObjectMessage(BeltUndergroundType.objectTypeId, cell.x, cell.y, message.direction));
        }
    }

    /**
     * The partner of a just-placed mouth along its tunnel's axis; a mouth of its own kind in between
     * blocks the pairing.
     * @private
     * @param {GameEngine} engine
     * @param {CreateObjectMessage} message
     * @returns {TunnelBelt|null}
     */
    _getTunnelPartnerOrNull(engine, message) {
        const step = tunnelStep(this.beltKind, message.direction);
        const partnerKind = this.beltKind === BELT_TUNNEL_UP ? BELT_TUNNEL_DOWN : BELT_TUNNEL_UP;
        for (let distance = 1; distance <= MAX_UNDERGROUND_LENGTH + 1; distance += 1) {
            const belts = BeltBehavior._getBeltsAt(engine, message.x + step.dx * distance, message.y + step.dy * distance);
            for (const belt of belts) {
                if (belt.type === this.beltKind) {
                    return null;
                }
                if (belt.type === partnerKind && belt.direction === message.direction) {
                    return belt;
                }
            }
        }
        return null;
    }

    /**
     * The undergrounds buried in a mouth's tunnel, walked from the mouth along its axis.
     * @private
     * @param {GameEngine} engine
     * @param {number} mouthEid
     * @returns {number[]} eids
     */
    _getTunnelUndergroundEidsByMouthEid(engine, mouthEid) {
        const position = engine.Position;
        const direction = position.direction[mouthEid];
        const step = tunnelStep(this.beltKind, direction);
        const layer = getLaneLevelLayer(LANE_LEVEL_BURIED, direction);
        const undergrounds = [];
        let x = position.x[mouthEid] + step.dx;
        let y = position.y[mouthEid] + step.dy;
        for (;;) {
            const eid = engine.placed.getEidAt(x, y, layer);
            if (eid === NO_EID || position.direction[eid] !== direction
                || engine.placed.getBehaviorByTypeId(engine.placed.getObjectTypeIdByEid(eid)).beltKind !== BELT_UNDERGROUND) {
                return undergrounds;
            }
            undergrounds.push(eid);
            x += step.dx;
            y += step.dy;
        }
    }

    /**
     * Every belt standing on a tile a tunnel runs through, as partner-scan candidates.
     * @private
     * @param {GameEngine} engine
     * @param {number} x
     * @param {number} y
     * @returns {TunnelBelt[]}
     */
    static _getBeltsAt(engine, x, y) {
        const belts = [];
        for (const layer of BELT_LAYERS) {
            const eid = engine.placed.getEidAt(x, y, layer);
            if (eid === NO_EID) {
                continue;
            }
            const behavior = engine.placed.getBehaviorByTypeId(engine.placed.getObjectTypeIdByEid(eid));
            if (behavior instanceof BeltBehavior) {
                belts.push({x, y, type: behavior.beltKind, direction: engine.Position.direction[eid]});
            }
        }
        return belts;
    }
}
