import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";
import {rotate} from "@/common/util.js";
import {getFaceOffset} from "@/client/schematic/objectSymbols.js";

/**
 * The center of an object's geometry: a 1x1's lies on its tile, a 1x2's on its midpoint.
 * @param {ObjectType} type
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction} direction
 * @returns {Point} in world pixels
 */
export function getObjectCenter(type, tileX, tileY, direction) {
    const cells = type.geometry.getTilesByDirection(direction);
    const sum = cells.reduce((acc, cell) => ({x: acc.x + cell.x, y: acc.y + cell.y}), {x: 0, y: 0});
    return {
        x: (tileX + sum.x / cells.length + 0.5) * TILE_SIZE,
        y: (tileY + sum.y / cells.length + 0.5) * TILE_SIZE,
    };
}

/**
 * @param {Point} offset
 * @param {number} turn - clockwise quarter turns
 * @returns {Point}
 */
export function turnOffset(offset, turn) {
    return rotate({x: offset.x, y: offset.y, direction: Direction.UP}, turn);
}

/**
 * Lays a symbol's icon and label upright over its body; art that is not a symbol has none.
 * @param {Object} config
 * @param {StampBatch} config.batch
 * @param {StampCache} config.stampCache
 * @param {string|null} config.faceArtName
 * @param {ObjectType} config.type
 * @param {Direction} config.direction
 * @param {Point} config.center - the object's
 * @returns {void}
 */
export function addFaceArt({
    batch,
    stampCache,
    faceArtName,
    type,
    direction,
    center,
}) {
    if (faceArtName === null) {
        return;
    }
    const offset = turnOffset(getFaceOffset(type), direction);
    batch.addArt(stampCache.get(faceArtName), center.x + offset.x, center.y + offset.y, 0);
}
