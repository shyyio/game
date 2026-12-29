import {AbstractSystem} from "@spup/sdk";
import {getRailNetworkBySeed} from "../common/railNetwork.js";

/**
 * Keeps every placed object off the rail tiles.
 */
export class RailPlacementSystem extends AbstractSystem {

    /**
     * @param {GameEngine} engine
     */
    constructor(engine) {
        super();
        this._engine = engine;
    }

    /**
     * @param {ObjectType} type
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @returns {boolean}
     */
    isPlacementAllowed(type, x, y, direction) {
        return !getRailNetworkBySeed(this._engine.seed).isFootprintOnRails(type, x, y, direction);
    }
}
