import {ResourcePatchEntry} from "@/common/ResourcePatchIndex.js";

/**
 * Lays a one-tile patch of `resourceType` at a tile, replacing what generation put in its cell.
 * @param {GameEngine} engine
 * @param {ResourceType} resourceType
 * @param {number} tileX
 * @param {number} tileY
 * @returns {void}
 */
export function addResourcePatchAt(engine, resourceType, tileX, tileY) {
    engine.resourcePatches.add(new ResourcePatchEntry(resourceType, [{x: tileX, y: tileY}]));
}
