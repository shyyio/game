import {AbstractBehavior} from "@/common/behaviors/AbstractBehavior.js";
import {LANE_LEVEL_SURFACE, getLaneCellLayer} from "@/sim/LaneIndex.js";

/**
 * One cell of a transport lane: a tile items step along, `slotsPerTile` slots long, one slot per
 * tick. The core derives the whole lane from the cells' geometry (`engine.lanes`), so a content mod
 * writes an ObjectType with one input port, one output port and nothing else.
 */
export class LaneBehavior extends AbstractBehavior {

    /**
     * @param {object} [config]
     * @param {number} [config.slotsPerTile] - item positions per cell
     * @param {LaneLevel} [config.inLevel] the cell takes flow from
     * @param {LaneLevel} [config.outLevel] the cell gives flow to
     */
    constructor({
        slotsPerTile = 2,
        inLevel = LANE_LEVEL_SURFACE,
        outLevel = LANE_LEVEL_SURFACE,
    } = {}) {
        super();
        this.slotsPerTile = slotsPerTile;
        this.inLevel = inLevel;
        this.outLevel = outLevel;
    }

    /**
     * A cell standing off the surface at both ends may only join a run; a cell with an end on the
     * surface stands anywhere.
     * @param {GameEngine} engine
     * @param {ObjectType} type
     * @param {CreateObjectMessage} message
     * @returns {boolean}
     */
    canSpawn(engine, type, message) {
        if (this.inLevel <= LANE_LEVEL_SURFACE || this.outLevel <= LANE_LEVEL_SURFACE) {
            return true;
        }
        return engine.lanes.isJoiningRunAt(type, message.x, message.y, message.direction);
    }

    /**
     * @param {Direction} direction
     * @returns {string[]}
     */
    getPositionLayersByDirection(direction) {
        return [getLaneCellLayer(this.inLevel, this.outLevel, direction)];
    }

    /**
     * @param {GameEngine} engine
     * @param {number} eid
     * @param {ObjectType} type
     * @param {CreateObjectMessage} message
     * @returns {void}
     */
    onSpawn(engine, eid, type, message) {
        engine.lanes.addCell(eid);
    }

    /**
     * @param {GameEngine} engine
     * @param {number} eid
     * @returns {void}
     */
    onDespawn(engine, eid) {
        engine.lanes.removeCells([eid]);
    }

    /**
     * The lane owns its tail's output port, so a cell registers none of its own.
     * @param {GameEngine} engine
     * @param {number} eid
     * @returns {void}
     */
    resyncRenderedPorts(engine, eid) {

    }
}
