import {AbstractSystem} from "@spup/sdk";
import {getRailNetworkBySeed} from "../common/railNetwork.js";
import {StationType} from "../common/objectTypes.js";
import {StationSite, getPlacementObstructionOrNull, getStationSiding} from "../common/stationSite.js";

/**
 * Keeps every placed object off the rails and the stations' sidings, and stations to where a siding fits.
 */
export class RailPlacementSystem extends AbstractSystem {

    /**
     * @param {GameEngine} engine
     * @param {StationSidingCache} sidings
     */
    constructor(engine, sidings) {
        super();
        this._engine = engine;
        this._sidings = sidings;
    }

    /**
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {boolean}
     */
    isPlacementAllowed(type, tileX, tileY, direction) {
        const engine = this._engine;
        return getPlacementObstructionOrNull({
            rails: getRailNetworkBySeed(engine.seed),
            sidings: this._sidings,
            type,
            tileX,
            tileY,
            direction,
            isTileFree: (x, y) => engine.space.isTileFree(x, y),
        }) === null;
    }

    /**
     * @param {number} eid
     * @param {number} objectRef
     * @returns {void}
     */
    onSpawn(eid, objectRef) {
        if (this._engine.placed.getObjectTypeIdByEid(eid) === StationType.objectTypeId) {
            this._addSiding(eid, objectRef);
        }
    }

    /**
     * @param {number} eid
     * @param {number} objectRef
     * @returns {void}
     */
    onDespawn(eid, objectRef) {
        this._sidings.remove(objectRef);
    }

    /**
     * @returns {void}
     */
    rebuild() {
        this._sidings.reset();
        const placed = this._engine.placed;
        for (const eid of placed.getEidsByTypeId(StationType.objectTypeId)) {
            this._addSiding(eid, placed.getObjectRefByEid(eid));
        }
    }

    /**
     * @private
     * @param {number} stationEid
     * @param {number} objectRef
     * @returns {void}
     */
    _addSiding(stationEid, objectRef) {
        const position = this._engine.Position;
        const site = new StationSite(position.x[stationEid], position.y[stationEid], position.direction[stationEid]);
        this._sidings.add(objectRef, getStationSiding(getRailNetworkBySeed(this._engine.seed), site));
    }
}
