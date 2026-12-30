import {DeleteObjectMessage, MAX_BLUEPRINT_ENTRIES, PlaceBlueprintMessage} from "@/common/CoreMessages.js";
import Haptics from "@/client/Haptics.js";
import {BLOCKED_REASON_OCCUPIED, getLimitReachedReason} from "@/client/input/placementBlockedReasons.js";
import {isOccupiedAt} from "@/client/input/placementEvaluation.js";
import {buildWorldBlueprint} from "@/client/state/UndoCache.js";

const BLOCKED_REASON_TOO_LONG = "Too long";

/**
 * A line's objects to place in one go, and what they replace.
 * @typedef {Object} LinePlacement
 * @property {ObjectPreviewEntry[]} placed - in placement order
 * @property {CacheEntry[]} replaced
 * @property {CacheEntry[]} kept - objects of the line that already stand as it runs
 * @property {Point[]} blockedTiles
 * @property {string|null} blockedReason - why the whole placement is blocked, null when it is not
 */

/**
 * The placement turning the re-laid objects into the line's. A re-laid object the line keeps as it
 * stands is left alone, and so is one the sim lays itself, which no blueprint holds.
 * @param {Client} client
 * @param {ObjectPreviewEntry[]} entries - the line's objects, in placement order
 * @param {CacheEntry[]} relaidEntries
 * @returns {LinePlacement}
 */
export function buildLinePlacement(client, entries, relaidEntries) {
    const placed = [];
    const kept = [];
    const relaidByShapeKey = new Map(relaidEntries.map(entry => [getShapeKey(entry), entry]));
    for (const entry of entries) {
        const standing = relaidByShapeKey.get(getShapeKey(entry));
        if (standing === undefined) {
            placed.push(entry);
        } else {
            kept.push(standing);
        }
    }
    const keptEntries = new Set(kept);
    const replaced = relaidEntries.filter(entry => !keptEntries.has(entry) && entry.data.type.placement.isCopyable);
    const placement = {placed, replaced, kept, blockedTiles: [], blockedReason: null};
    validateTiles(client, placement, relaidEntries);
    if (placement.blockedReason === null) {
        placement.blockedReason = getCountBlockedReasonOrNull(client, placement);
    }
    return placement;
}

/**
 * @param {CacheEntry|ObjectPreviewEntry} entry
 * @returns {string} equal for two objects standing on one tile alike
 */
function getShapeKey({tileX, tileY, data}) {
    return `${tileX},${tileY},${data.type.objectTypeId},${data.direction}`;
}

/**
 * Marks the tiles that cannot take their object; the first one's reason is the placement's.
 * @param {Client} client
 * @param {LinePlacement} placement
 * @param {CacheEntry[]} relaidEntries
 * @returns {void}
 */
function validateTiles(client, placement, relaidEntries) {
    const relaidIds = new Set(relaidEntries.map(entry => entry.id));
    for (const {tileX, tileY, data} of placement.placed) {
        const reason = getTileBlockedReasonOrNull(client, tileX, tileY, data, relaidIds);
        if (reason !== null) {
            placement.blockedTiles.push({x: tileX, y: tileY});
            if (placement.blockedReason === null) {
                placement.blockedReason = reason;
            }
        }
    }
    for (const {tileX, tileY} of placement.replaced) {
        const reason = client.getBuildBlockedReasonOrNull(tileX, tileY);
        if (reason !== null && placement.blockedReason === null) {
            placement.blockedTiles.push({x: tileX, y: tileY});
            placement.blockedReason = reason;
        }
    }
}

/**
 * @param {Client} client
 * @param {number} tileX
 * @param {number} tileY
 * @param {ObjectClientEntry} data
 * @param {Set<number>} relaidIds
 * @returns {string|null}
 */
function getTileBlockedReasonOrNull(client, tileX, tileY, data, relaidIds) {
    const buildBlockedReason = client.getBuildBlockedReasonOrNull(tileX, tileY);
    if (buildBlockedReason !== null) {
        return buildBlockedReason;
    }
    const isOccupied = data.type.behavior.getPositionLayersByDirection(data.direction)
        .some(layer => isOccupiedAt(client, tileX, tileY, layer, relaidIds));
    if (isOccupied) {
        return BLOCKED_REASON_OCCUPIED;
    }
    const block = client.getModPlacementBlockOrNull(data.type, tileX, tileY, data.direction);
    if (block !== null) {
        return block.reason;
    }
    return null;
}

/**
 * @param {Client} client
 * @param {LinePlacement} placement
 * @returns {string|null}
 */
function getCountBlockedReasonOrNull(client, {placed, replaced}) {
    if (placed.length > MAX_BLUEPRINT_ENTRIES || replaced.length > MAX_BLUEPRINT_ENTRIES) {
        return BLOCKED_REASON_TOO_LONG;
    }
    const limits = client.cache.view("placementLimits");
    const limitedTypes = new Set(placed.map(entry => entry.data.type.limitedType).filter(type => type !== null));
    for (const limitedType of limitedTypes) {
        const addedCount = placed.filter(entry => entry.data.type.limitedType === limitedType).length
            - replaced.filter(entry => entry.data.type.limitedType === limitedType).length;
        if (addedCount > limits.getRemainingByTypeId(limitedType.objectTypeId)) {
            return getLimitReachedReason(limitedType);
        }
    }
    return null;
}

/**
 * Previews a placement and marks the tiles blocking it.
 * @param {Client} client
 * @param {LinePlacement} placement
 * @returns {void}
 */
export function showLinePlacement(client, placement) {
    client.placementFeedbackLayer.show({blocked: placement.blockedTiles});
    if (placement.blockedReason === null) {
        client.objects.setPreview(placement.placed, placement.replaced.map(entry => entry.id));
    } else {
        client.objects.clearPreview();
    }
}

/**
 * Sends an unblocked placement as one action to undo.
 * @param {Client} client
 * @param {LinePlacement} placement
 * @returns {void}
 */
export function placeLine(client, {placed, replaced}) {
    for (const entry of replaced) {
        client.sendMessage(new DeleteObjectMessage(entry.id));
    }
    const blueprint = buildWorldBlueprint(placed);
    client.sendMessage(new PlaceBlueprintMessage(0, 0, blueprint));
    client.undo.add(blueprint, replaced);
    Haptics.tap();
}
