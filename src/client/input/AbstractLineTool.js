import {AbstractTool} from "@/client/input/AbstractTool.js";
import {NotImplementedError} from "@/common/error.js";
import Mobile from "@/client/Mobile.js";
import Mouse from "@/client/input/Mouse.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";
import {placeLine} from "@/client/input/linePlacement.js";

// How near a loose end's circle the pointer is on it, in world pixels.
export const LOOSE_END_REACH = TILE_SIZE / 4;

/**
 * Draws a line of objects: one click starts it, the line follows the cursor, another places it and
 * leaves the tool.
 */
export class AbstractLineTool extends AbstractTool {

    /**
     * @param {Client} client
     */
    constructor(client) {
        super(client.session);
        this._client = client;
        /**
         * Where the line starts, as the subclass resolved it; null before the first click.
         * @type {Object|null}
         */
        this._start = null;
        // Which of the ways the line may bend the player picked.
        this._bendIndex = 0;
        /** @type {Point|null} */
        this._hoverTile = null;
    }

    /**
     * What a line is called in the status text.
     * @abstract
     * @returns {string}
     */
    get lineName() {
        throw new NotImplementedError();
    }

    get paintsOnDrag() {
        return false;
    }

    get orientable() {
        return true;
    }

    get statusText() {
        const verb = Mobile.isEnabled ? "Tap" : "Click";
        if (this._start === null) {
            return `${verb} to start a ${this.lineName}`;
        }
        return `${verb} to place`;
    }

    onDeactivate() {
        this._reset();
        this._clearGhost();
    }

    /**
     * Bends the line another way.
     * @param {number} rotation
     * @returns {void}
     */
    rotate(rotation) {
        this._bendIndex += 1;
    }

    onTap(tileX, tileY) {
        this._hoverTile = {x: tileX, y: tileY};
        if (this._start === null) {
            this._startAt(this._hoverTile);
            this._drawGhost();
        } else {
            this._placePath(this._hoverTile);
        }
    }

    onTileEnter(tileX, tileY) {
        this._hoverTile = {x: tileX, y: tileY};
        this._drawGhost();
    }

    onTileExit(tileX, tileY) {
        this._hoverTile = null;
        this._clearGhost();
    }

    onDragTile(tileX, tileY, direction) {}

    /**
     * Starts the line somewhere resolved already, under the cursor.
     * @protected
     * @param {Object} start
     * @returns {void}
     */
    _startFrom(start) {
        this._start = start;
        const aim = Mouse.aimPoint();
        this._hoverTile = {x: Math.floor(aim.x / TILE_SIZE), y: Math.floor(aim.y / TILE_SIZE)};
        this.notifyStatusChange();
        this._drawGhost();
    }

    /**
     * @private
     * @param {Point} tile
     * @returns {void}
     */
    _startAt(tile) {
        const start = this._resolveStart(tile);
        const reason = this._getStartBlockedReasonOrNull(start);
        if (reason !== null) {
            this._client.drawPlacementBlockedReason(tile.x, tile.y, reason);
            return;
        }
        this._start = start;
        this.notifyStatusChange();
    }

    /**
     * Places the line and leaves the tool.
     * @private
     * @param {Point} tile
     * @returns {void}
     */
    _placePath(tile) {
        const placement = this._buildPlacement(tile);
        if (placement.blockedReason !== null) {
            this._client.drawPlacementBlockedReason(tile.x, tile.y, placement.blockedReason);
            return;
        }
        if (placement.placed.length > 0) {
            placeLine(this._client, placement);
        }
        this._client.hud.toolbarLayer.setActiveTool(null);
    }

    /**
     * Forgets the line being drawn.
     * @protected
     * @returns {void}
     */
    _reset() {
        this._start = null;
        this._bendIndex = 0;
        this.notifyStatusChange();
    }

    /**
     * @private
     * @returns {void}
     */
    _drawGhost() {
        if (this._hoverTile === null) {
            return;
        }
        if (this._start === null) {
            this._drawStartGhost(this._hoverTile);
        } else {
            this._drawPathGhost(this._hoverTile);
        }
    }

    /**
     * Where a line clicked on a tile starts.
     * @abstract
     * @param {Point} tile
     * @returns {Object}
     */
    _resolveStart(tile) {
        throw new NotImplementedError();
    }

    /**
     * @abstract
     * @param {Object} start
     * @returns {string|null}
     */
    _getStartBlockedReasonOrNull(start) {
        throw new NotImplementedError();
    }

    /**
     * The placement of the line from the start to a tile.
     * @abstract
     * @param {Point} tile
     * @returns {LinePlacement}
     */
    _buildPlacement(tile) {
        throw new NotImplementedError();
    }

    /**
     * Previews where a click would start a line.
     * @abstract
     * @param {Point} tile
     * @returns {void}
     */
    _drawStartGhost(tile) {
        throw new NotImplementedError();
    }

    /**
     * Previews the line from the start to a tile.
     * @abstract
     * @param {Point} tile
     * @returns {void}
     */
    _drawPathGhost(tile) {
        throw new NotImplementedError();
    }

    /**
     * @abstract
     * @returns {void}
     */
    _clearGhost() {
        throw new NotImplementedError();
    }
}

/**
 * The side of a tile whose middle the cursor is nearest.
 * @param {Point} tile
 * @param {Direction[]} sides - one or more
 * @returns {Direction}
 */
export function getNearestSide(tile, sides) {
    return Array.from(sides).sort((a, b) => getDistanceToSide(tile, a) - getDistanceToSide(tile, b))[0];
}

/**
 * How far the cursor is from the middle of a tile's side, in world pixels.
 * @param {Point} tile
 * @param {Direction} side
 * @returns {number}
 */
function getDistanceToSide(tile, side) {
    const aim = Mouse.aimPoint();
    const x = (tile.x + 0.5 + Direction.dx(side) / 2) * TILE_SIZE;
    const y = (tile.y + 0.5 + Direction.dy(side) / 2) * TILE_SIZE;
    return Math.hypot(aim.x - x, aim.y - y);
}
