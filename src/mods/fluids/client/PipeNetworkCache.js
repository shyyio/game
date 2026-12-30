import {Direction, DIRECTIONS, EMPTY, chunkKeyAt, getOrAdd} from "@spup/sdk/client";
import {PIPE_SEGMENT_CAPACITY, joinedFluidType} from "../common/constants.js";
import {PipeType} from "../common/objectTypes.js";

/**
 * @typedef {Object} PipeFill
 * @property {number} fluidType - EMPTY when there is none
 * @property {number} fraction - in [0, 1]
 */

/**
 * The pipe networks as the sim told them: which pipes each holds and the fluid in it.
 */
export class PipeNetworkCache {

    constructor() {
        /**
         * Network id -> member pipe ids.
         * @type {Map<number, Set<number>>}
         */
        this.partsByNetworkId = new Map();
        /**
         * @type {Map<number, {fluidType: number, amount: number}>}
         */
        this.fluidByNetworkId = new Map();
        /**
         * @type {Map<number, number>}
         */
        this._networkIdByPipeId = new Map();
    }

    /**
     * Records a recalculated network, dropping any network it absorbed whole.
     * @param {number} networkId
     * @param {number[]} parts - member pipe ids
     * @returns {void}
     */
    applyParts(networkId, parts) {
        for (const id of parts) {
            const previous = this._networkIdByPipeId.get(id);
            if (previous !== undefined && previous !== networkId) {
                this._removePart(previous, id);
            }
            this._networkIdByPipeId.set(id, networkId);
        }
        this.partsByNetworkId.set(networkId, new Set(parts));
    }

    /**
     * @param {number} networkId
     * @param {number} fluidType
     * @param {number} amount
     * @returns {void}
     */
    applyFluid(networkId, fluidType, amount) {
        this.fluidByNetworkId.set(networkId, {fluidType, amount});
    }

    /**
     * @param {number} id
     * @returns {void}
     */
    removePipe(id) {
        const networkId = this._networkIdByPipeId.get(id);
        this._networkIdByPipeId.delete(id);
        if (networkId !== undefined) {
            this._removePart(networkId, id);
        }
    }

    /**
     * How full a pipe is, and of what; empty while its network is unknown.
     * @param {number} id
     * @returns {PipeFill}
     */
    getFillByPipeId(id) {
        const networkId = this._networkIdByPipeId.get(id);
        const fluid = this.fluidByNetworkId.get(networkId);
        if (fluid === undefined || fluid.amount === 0) {
            return {fluidType: EMPTY, fraction: 0};
        }
        const capacity = this.partsByNetworkId.get(networkId).size * PIPE_SEGMENT_CAPACITY;
        return {fluidType: fluid.fluidType, fraction: fluid.amount / capacity};
    }

    /**
     * Drops a pipe that left a network, and the network once none is left.
     * @private
     * @param {number} networkId
     * @param {number} id - the pipe's
     * @returns {void}
     */
    _removePart(networkId, id) {
        const parts = this.partsByNetworkId.get(networkId);
        parts.delete(id);
        if (parts.size === 0) {
            this.partsByNetworkId.delete(networkId);
            this.fluidByNetworkId.delete(networkId);
        }
    }

    /**
     * The fluids a pipe on a tile would touch across one side: a pipe's in the same chunk, and the
     * one an object's output port hands on.
     * @param {Client} client
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} side
     * @returns {number[]} fluid types, EMPTY among them
     */
    getFluidTypesAcross(client, tileX, tileY, side) {
        const neighborX = tileX + Direction.dx(side);
        const neighborY = tileY + Direction.dy(side);
        const fluidTypes = [];
        if (chunkKeyAt(neighborX, neighborY) === chunkKeyAt(tileX, tileY)) {
            const pipe = client.objects.getObjectByTypeAtOrNull(neighborX, neighborY, PipeType);
            if (pipe !== null) {
                fluidTypes.push(this._getFluidTypeByPipeId(pipe.id));
            }
        }
        const parent = client.objects.getOutputPortAtOrNull(tileX, tileY, Direction.invert(side));
        if (parent !== null) {
            fluidTypes.push(getProducedFluidType(client, parent.entry));
        }
        return fluidTypes;
    }

    /**
     * Whether pipes laid on these tiles would join networks of one chunk holding different fluids.
     * @param {Client} client
     * @param {Point[]} tiles
     * @returns {boolean}
     */
    isMixingFluids(client, tiles) {
        const fluidTypesByChunkKey = new Map();
        for (const tile of tiles) {
            const fluidTypes = getOrAdd(fluidTypesByChunkKey, chunkKeyAt(tile.x, tile.y), () => []);
            for (const side of DIRECTIONS) {
                for (const fluidType of this.getFluidTypesAcross(client, tile.x, tile.y, side)) {
                    fluidTypes.push(fluidType);
                }
            }
            const pipe = client.objects.getObjectByTypeAtOrNull(tile.x, tile.y, PipeType);
            if (pipe !== null) {
                fluidTypes.push(this._getFluidTypeByPipeId(pipe.id));
            }
        }
        return Array.from(fluidTypesByChunkKey.values()).some(fluidTypes => joinedFluidType(fluidTypes) === null);
    }

    /**
     * The fluid type bound to a cached pipe's network, or EMPTY.
     * @private
     * @param {number} pipeId
     * @returns {number}
     */
    _getFluidTypeByPipeId(pipeId) {
        const fluid = this.fluidByNetworkId.get(this._networkIdByPipeId.get(pipeId));
        if (fluid === undefined) {
            return EMPTY;
        }
        return fluid.fluidType;
    }
}

/**
 * The fluid an object's output port produces, or EMPTY: the item it last handed on, when that is a
 * fluid at all.
 * @param {Client} client
 * @param {CacheEntry} entry
 * @returns {number}
 */
function getProducedFluidType(client, entry) {
    const output = entry.outputItemTypeId;
    if (!client.modRegistry.fluidTypes.has(output)) {
        return EMPTY;
    }
    return output;
}
