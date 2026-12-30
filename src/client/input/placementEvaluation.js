import {Direction} from "@/common/constants.js";
import {chunkKeyAt} from "@/common/util.js";
import {BLOCKED_REASON_CROSSES_CHUNK, BLOCKED_REASON_OCCUPIED, BLOCKED_REASON_OFF_RESOURCE_PATCH} from "@/client/input/placementBlockedReasons.js";

/**
 * @typedef {Object} PlacementCells
 * @property {Point[]} blockedCells
 * @property {Point[]} blockedOutsideCells the tiles beyond the geometry that block it
 * @property {Point[]} overwriteCells the occupied cells, or every cell when the same object already stands there
 * @property {Point[]} clearCells
 * @property {number[]} overwriteIds the occupants an overwrite deletes
 * @property {string|null} blockedReason why the placement is blocked, null when it is not
 * @property {boolean} isAlreadyPlaced the same object already stands there, so placing it changes nothing
 */

/**
 * Classifies each geometry cell of `type` placed at (tileX, tileY) facing `direction`: crossing the
 * base chunk, off every resource patch when the type needs one, or holding a non-overwritable occupant is blocked; holding
 * an overwritable occupant is overwrite (collected for deletion); otherwise clear. What blocks the
 * placement itself (chunk, limit, mod) outranks any cell's reason.
 * @param {Client} client
 * @param {ObjectType} type
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction} direction
 * @returns {PlacementCells}
 */
export function evaluatePlacement(client, type, tileX, tileY, direction) {
    if (isAlreadyPlacedAt(client, type, tileX, tileY, direction)) {
        const overwriteCells = type.geometry.getTilesAt(tileX, tileY, direction);
        return {blockedCells: [], blockedOutsideCells: [], overwriteCells, clearCells: [], overwriteIds: [], blockedReason: null, isAlreadyPlaced: true};
    }
    const base = chunkKeyAt(tileX, tileY);

    // The first blocked cell's reason is the placement's.
    const bodyByKey = new Map();
    const overwriteIds = new Set();
    let blockedReason = null;
    for (const world of type.geometry.getTilesAt(tileX, tileY, direction)) {
        const key = `${world.x},${world.y}`;
        if (chunkKeyAt(world.x, world.y) !== base) {
            bodyByKey.set(key, {cell: world, state: "blocked"});
            if (blockedReason === null) {
                blockedReason = BLOCKED_REASON_CROSSES_CHUNK;
            }
            continue;
        }
        if (type.placement.isOnResourcePatch && client.resourcePatches.getPatchAtOrNull(world.x, world.y) === null) {
            bodyByKey.set(key, {cell: world, state: "blocked"});
            if (blockedReason === null) {
                blockedReason = BLOCKED_REASON_OFF_RESOURCE_PATCH;
            }
            continue;
        }
        const occupant = client.objects.getObjectAtOrNull(world.x, world.y, type.positionLayer);
        if (occupant === null) {
            bodyByKey.set(key, {cell: world, state: "clear"});
        } else if (isOccupantOverwritable(type, occupant, direction)) {
            bodyByKey.set(key, {cell: world, state: "overwrite", id: occupant.id});
            overwriteIds.add(occupant.id);
        } else {
            bodyByKey.set(key, {cell: world, state: "blocked"});
            if (blockedReason === null) {
                blockedReason = BLOCKED_REASON_OCCUPIED;
            }
        }
    }

    // Mirror the sim's per-layer positions: any footprint cell on a same-layer occupant is
    // blocked (overwritten occupants excluded).
    const blockedCells = [];
    for (const {layer, cells} of type.getPositionLayerTilesByDirection(direction)) {
        for (const cell of cells) {
            const world = {x: tileX + cell.x, y: tileY + cell.y};
            if (!isOccupiedAt(client, world.x, world.y, layer, overwriteIds)) {
                continue;
            }
            if (blockedReason === null) {
                blockedReason = BLOCKED_REASON_OCCUPIED;
            }
            const key = `${world.x},${world.y}`;
            const body = bodyByKey.get(key);
            if (body !== undefined) {
                body.state = "blocked";
                body.id = undefined;
            } else if (!hasTile(blockedCells, world)) {
                blockedCells.push(world);
            }
        }
    }

    const overwriteCells = [];
    const clearCells = [];
    for (const entry of bodyByKey.values()) {
        if (entry.state === "blocked") {
            blockedCells.push(entry.cell);
        } else if (entry.state === "overwrite") {
            overwriteCells.push(entry.cell);
        } else {
            clearCells.push(entry.cell);
        }
    }

    const block = client.getPlacementBlockOrNull(type, tileX, tileY, direction);
    if (block !== null) {
        const freeCells = [...overwriteCells, ...clearCells];
        const isCausing = cell => block.tiles === null || hasTile(block.tiles, cell);
        const blockedOutsideCells = [];
        if (block.tiles !== null) {
            for (const tile of block.tiles) {
                if (!hasTile(freeCells, tile) && !hasTile(blockedCells, tile)) {
                    blockedOutsideCells.push(tile);
                }
            }
        }
        return {
            blockedCells: [...blockedCells, ...freeCells.filter(cell => isCausing(cell))],
            blockedOutsideCells,
            overwriteCells: [],
            clearCells: freeCells.filter(cell => !isCausing(cell)),
            overwriteIds: [],
            blockedReason: block.reason,
            isAlreadyPlaced: false,
        };
    }

    // Overwrites survive only if no body cell got re-blocked above.
    const finalOverwriteIds = overwriteCells.map(cell => bodyByKey.get(`${cell.x},${cell.y}`).id);
    return {
        blockedCells,
        blockedOutsideCells: [],
        overwriteCells,
        clearCells,
        overwriteIds: finalOverwriteIds,
        blockedReason,
        isAlreadyPlaced: false,
    };
}

/**
 * @param {Point[]} tiles
 * @param {Point} tile
 * @returns {boolean}
 */
function hasTile(tiles, tile) {
    return tiles.some(each => each.x === tile.x && each.y === tile.y);
}

/**
 * Whether an object of `type` stands at (tileX, tileY) with the same facing.
 * @param {Client} client
 * @param {ObjectType} type
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction} direction
 * @returns {boolean}
 */
function isAlreadyPlacedAt(client, type, tileX, tileY, direction) {
    return client.objects.getObjectsAt(tileX, tileY, type.positionLayer)
        .some(entry => entry.data.type === type && entry.tileX === tileX && entry.tileY === tileY
            && (!type.directional || entry.data.direction === direction));
}

/**
 * Whether an object other than the overwritten ones covers the tile on `layer`.
 * @param {Client} client
 * @param {number} tileX
 * @param {number} tileY
 * @param {string} layer
 * @param {Set<number>} excludeIds
 * @returns {boolean}
 */
export function isOccupiedAt(client, tileX, tileY, layer, excludeIds) {
    return client.objects.getObjectsAt(tileX, tileY, layer)
        .some(entry => !excludeIds.has(entry.id));
}

/**
 * Whether a surface occupant may be deleted to lay `type` over it: an aligned conveyor lane, or,
 * when the type opts in, another object of the same type.
 * @param {ObjectType} type
 * @param {CacheEntry} occupant
 * @param {Direction} direction
 * @returns {boolean}
 */
function isOccupantOverwritable(type, occupant, direction) {
    if (type.placement.shouldReplaceSameKind && occupant.data.type.objectTypeId === type.objectTypeId) {
        return true;
    }
    if (!type.directional) {
        // No facing, no alignment: UP would match every vertical lane tile.
        return false;
    }
    return occupant.data.type.placement.isConveyor
        && Direction.axis(occupant.data.direction) === Direction.axis(direction);
}
