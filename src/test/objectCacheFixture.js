import {ObjectClientEntry} from "@/client/state/ObjectsState.js";

/**
 * Stands an object in a client object cache on the cells its type covers there.
 * @param {ObjectsView} cache
 * @param {Object} config
 * @param {number} config.id
 * @param {ObjectType} config.type
 * @param {number} config.tileX
 * @param {number} config.tileY
 * @param {Direction} config.direction
 * @returns {void}
 */
export function placeObjectInCache(cache, {
    id,
    type,
    tileX,
    tileY,
    direction,
}) {
    cache.set(id, tileX, tileY, type.getFootprintAt(tileX, tileY, direction), {}, new ObjectClientEntry(type, direction));
}
