import {AbstractSystem, DIRECTIONS, Direction, tileKeyAt} from "@spup/sdk";
import {isTerminalType, isTraceType} from "../common/objectTypes.js";

/**
 * One connected component of the logic network: adjacent trace tiles and the devices whose pins
 * they lie on.
 */
export class LogicNetwork {

    /**
     * @param {number} id - the smallest member trace's objectRef
     * @param {number[]} deviceIds - ascending
     */
    constructor(id, deviceIds) {
        this.id = id;
        this.deviceIds = deviceIds;
    }
}

/**
 * One placed trace tile.
 */
class TraceTileEntry {

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @param {number} objectRef
     */
    constructor(tileX, tileY, objectRef) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.objectRef = objectRef;
    }
}

/**
 * The logic-network topology: which trace tiles touch, and which device pins they cover. Networks
 * rebuild lazily after any trace or device spawns or despawns; a placement that would put two
 * terminals on one network is refused.
 */
export class LogicNetworkIndex extends AbstractSystem {

    /**
     * @param {GameEngine} engine
     */
    constructor(engine) {
        super();
        this.engine = engine;
        this.placed = engine.placed;
        /**
         * @type {Map<number, TraceTileEntry>} trace tileKey -> its trace
         */
        this._traces = new Map();
        /**
         * @type {Map<number, number>} trace objectRef -> its tileKey
         */
        this._traceTileByObjectRef = new Map();
        /**
         * @type {Map<number, number>} device objectRef -> its pin's tileKey
         */
        this._pinByDevice = new Map();
        /**
         * @type {Map<number, LogicNetwork>} device objectRef -> its network
         */
        this._networkByDevice = new Map();
        /**
         * @type {Map<number, LogicNetwork>} trace tileKey -> its network
         */
        this._networkByTrace = new Map();
        this._isDirty = false;
    }

    /**
     * The network the device with `objectRef` is on, or null when no trace covers its pin.
     * @param {number} objectRef
     * @returns {LogicNetwork|null}
     */
    getNetworkByObjectRefOrNull(objectRef) {
        this._rebuildIfDirty();
        const network = this._networkByDevice.get(objectRef);
        if (network === undefined) {
            return null;
        }
        return network;
    }

    onSpawn(eid, objectRef) {
        const position = this.engine.Position;
        this._addObject(eid, objectRef, position.x[eid], position.y[eid], position.direction[eid]);
    }

    onDespawn(eid, objectRef) {
        this._removeObject(objectRef);
    }

    rebuild() {
        this._traces.clear();
        this._traceTileByObjectRef.clear();
        this._pinByDevice.clear();
        this._isDirty = true;
        const objects = this.placed.objects;
        const position = this.engine.Position;
        for (let row = 0; row < objects.count; row += 1) {
            const eid = objects.eids[row];
            this._addObject(eid, objects.store.objectRef[row], position.x[eid], position.y[eid], position.direction[eid]);
        }
    }

    isPlacementAllowed(type, x, y, direction) {
        if (isTraceType(type)) {
            return this._countTerminalsJoinedAt(x, y) <= 1;
        }
        if (!isTerminalType(type)) {
            return true;
        }
        const pin = type.getSignalPinAt(x, y, direction);
        this._rebuildIfDirty();
        const network = this._networkByTrace.get(tileKeyAt(pin.x, pin.y));
        return network === undefined || !network.deviceIds.some(deviceId => this._isTerminal(deviceId));
    }

    /**
     * Records a placed trace or device pin.
     * @private
     * @param {number} eid
     * @param {number} objectRef
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {void}
     */
    _addObject(eid, objectRef, tileX, tileY, direction) {
        const type = this.placed.getObjectTypeByTypeId(this.placed.getObjectTypeIdByEid(eid));
        if (isTraceType(type)) {
            const tileKey = tileKeyAt(tileX, tileY);
            this._traces.set(tileKey, new TraceTileEntry(tileX, tileY, objectRef));
            this._traceTileByObjectRef.set(objectRef, tileKey);
            this._isDirty = true;
            return;
        }
        const pin = type.getSignalPinAt(tileX, tileY, direction);
        if (pin === null) {
            return;
        }
        this._pinByDevice.set(objectRef, tileKeyAt(pin.x, pin.y));
        this._isDirty = true;
    }

    /**
     * Drops a despawned trace or device pin.
     * @private
     * @param {number} objectRef
     * @returns {void}
     */
    _removeObject(objectRef) {
        if (this._pinByDevice.delete(objectRef)) {
            this._isDirty = true;
            return;
        }
        const tileKey = this._traceTileByObjectRef.get(objectRef);
        if (tileKey === undefined) {
            return;
        }
        this._traceTileByObjectRef.delete(objectRef);
        this._traces.delete(tileKey);
        this._isDirty = true;
    }

    /**
     * How many terminals one network would hold if a trace stood at (tileX, tileY): those on the
     * networks of the traces beside it, plus those whose pins it covers.
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {number}
     */
    _countTerminalsJoinedAt(tileX, tileY) {
        this._rebuildIfDirty();
        const deviceIds = new Set();
        const tileKey = tileKeyAt(tileX, tileY);
        for (const [deviceId, pinTileKey] of this._pinByDevice) {
            if (pinTileKey === tileKey) {
                deviceIds.add(deviceId);
            }
        }
        for (const side of DIRECTIONS) {
            const network = this._networkByTrace.get(tileKeyAt(tileX + Direction.dx(side), tileY + Direction.dy(side)));
            if (network === undefined) {
                continue;
            }
            for (const deviceId of network.deviceIds) {
                deviceIds.add(deviceId);
            }
        }
        let count = 0;
        for (const deviceId of deviceIds) {
            if (this._isTerminal(deviceId)) {
                count += 1;
            }
        }
        return count;
    }

    /**
     * @private
     * @param {number} objectRef
     * @returns {boolean}
     */
    _isTerminal(objectRef) {
        const eid = this.placed.getEidByObjectRefOrNull(objectRef);
        return isTerminalType(this.placed.getObjectTypeByTypeId(this.placed.getObjectTypeIdByEid(eid)));
    }

    /**
     * @private
     * @returns {void}
     */
    _rebuildIfDirty() {
        if (!this._isDirty) {
            return;
        }
        this._isDirty = false;
        this._rebuildNetworks();
    }

    /**
     * Floods every trace component and hands each device the network covering its pin.
     * @private
     * @returns {void}
     */
    _rebuildNetworks() {
        this._networkByTrace.clear();
        this._networkByDevice.clear();
        const devicesByPin = new Map();
        for (const [deviceId, pinTileKey] of this._pinByDevice) {
            const held = devicesByPin.get(pinTileKey);
            if (held === undefined) {
                devicesByPin.set(pinTileKey, [deviceId]);
            } else {
                held.push(deviceId);
            }
        }
        for (const seedTileKey of this._traces.keys()) {
            if (this._networkByTrace.has(seedTileKey)) {
                continue;
            }
            const tileKeys = this._collectTraceTileKeys(seedTileKey);
            const deviceIds = [];
            let id = Infinity;
            for (const tileKey of tileKeys) {
                id = Math.min(id, this._traces.get(tileKey).objectRef);
                const held = devicesByPin.get(tileKey);
                if (held !== undefined) {
                    for (const deviceId of held) {
                        deviceIds.push(deviceId);
                    }
                }
            }
            const network = new LogicNetwork(id, deviceIds.sort((a, b) => a - b));
            for (const tileKey of tileKeys) {
                this._networkByTrace.set(tileKey, network);
            }
            for (const deviceId of deviceIds) {
                this._networkByDevice.set(deviceId, network);
            }
        }
    }

    /**
     * Every trace tile connected to the seed by side-adjacent traces.
     * @private
     * @param {number} seedTileKey
     * @returns {number[]}
     */
    _collectTraceTileKeys(seedTileKey) {
        const tileKeys = [seedTileKey];
        const seen = new Set(tileKeys);
        for (let at = 0; at < tileKeys.length; at += 1) {
            const trace = this._traces.get(tileKeys[at]);
            for (const side of DIRECTIONS) {
                const neighborTileKey = tileKeyAt(trace.tileX + Direction.dx(side), trace.tileY + Direction.dy(side));
                if (this._traces.has(neighborTileKey) && !seen.has(neighborTileKey)) {
                    seen.add(neighborTileKey);
                    tileKeys.push(neighborTileKey);
                }
            }
        }
        return tileKeys;
    }
}
