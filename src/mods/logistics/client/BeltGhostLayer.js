import {AbstractLineGhostLayer, TILE_SIZE} from "@spup/sdk/client";
import {getBeltShape, getBeltTextureName, getBeltEndTextureName} from "../common/constants.js";
import {getLooseEndPoint} from "./beltArt.js";
import {getChevronCellIndices} from "./beltChevrons.js";

/**
 * Draws the line a belt tool is about to place.
 */
export class BeltGhostLayer extends AbstractLineGhostLayer {

    /**
     * @param {BeltPathCell[]} cells
     * @param {CacheEntry[]} kept - the path's belts that already stand, which draw themselves
     * @param {boolean} isDirected - whether a port says which way the line runs, which its chevrons show
     * @param {boolean} isBlocked
     * @returns {void}
     */
    showPath(cells, kept, isDirected, isBlocked) {
        this.clear();
        let chevronIndices = new Set();
        if (isDirected && cells.length > 0) {
            chevronIndices = new Set(getChevronCellIndices(cells.map(cell => cell.sideOut)));
        }
        const keptKeys = new Set(kept.map(({tileX, tileY, data}) => getBeltKey(tileX, tileY, data.type.beltKind, data.direction)));
        for (const [index, cell] of cells.entries()) {
            if (keptKeys.has(getBeltKey(cell.tileX, cell.tileY, cell.kind, cell.sideOut))) {
                continue;
            }
            this._addSprite(
                getBeltTextureName(cell.sideOut, cell.kind, chevronIndices.has(index)),
                (cell.tileX + 0.5) * TILE_SIZE,
                (cell.tileY + 0.5) * TILE_SIZE,
                isBlocked,
            );
        }
    }

    /**
     * Adds the circle at the end of a shown path.
     * @param {BeltPathCell} cell
     * @param {boolean} isTail
     * @param {boolean} isBlocked
     * @returns {void}
     */
    addLooseEnd(cell, isTail, isBlocked) {
        const point = getLooseEndPoint(getBeltShape(cell.sideOut, cell.kind), isTail);
        const level = isTail ? cell.outLevel : cell.inLevel;
        this._addSprite(getBeltEndTextureName(level), cell.tileX * TILE_SIZE + point.x, cell.tileY * TILE_SIZE + point.y, isBlocked);
    }

    /**
     * Shows where a line would start.
     * @param {number} x - in world pixels
     * @param {number} y
     * @param {LaneLevel} level
     * @param {boolean} isBlocked
     * @returns {void}
     */
    showStart(x, y, level, isBlocked) {
        this.clear();
        this._addSprite(getBeltEndTextureName(level), x, y, isBlocked);
    }
}

/**
 * @param {number} tileX
 * @param {number} tileY
 * @param {BeltType} kind
 * @param {Direction} direction
 * @returns {string} equal for a belt and a cell that runs as it stands
 */
function getBeltKey(tileX, tileY, kind, direction) {
    return `${tileX},${tileY},${kind},${direction}`;
}
