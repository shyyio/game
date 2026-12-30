import {AbstractTool, ToolActionEntry} from "@/client/input/AbstractTool.js";
import {NotImplementedError} from "@/common/error.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Axis, Direction} from "@/common/constants.js";
import {chunkKeyAt} from "@/common/util.js";
import {LANE_LEVEL_SURFACE} from "@/sim/LaneIndex.js";
import {DeleteObjectMessage, MAX_BLUEPRINT_ENTRIES} from "@/common/CoreMessages.js";
import {KEYBINDING_COPY, KEYBINDING_CUT, KEYBINDING_ERASER} from "@/common/KeybindingEntry.js";
import {NOTHING_PLACED} from "@/client/state/UndoCache.js";
import Haptics from "@/client/Haptics.js";
import Mouse from "@/client/input/Mouse.js";
import {LINE_HALO_WIDTH} from "@/client/layers/LineHaloLayer.js";
import {placeLine, showLinePlacement} from "@/client/input/linePlacement.js";
import {getCrossAxis, getPointAlong} from "@/client/input/lineRoutes.js";
import {BLOCKED_REASON_NO_ROOM} from "@/client/input/placementBlockedReasons.js";

const DOUBLE_TAP_MS = 400;
const BLOCKED_REASON_CANNOT_EDIT_HERE = "Can't edit here";
const BLOCKED_REASON_OUT_OF_VIEW = "Runs out of view";

/**
 * The object a selection grows from, held by where it stands so it outlives being re-laid.
 */
export class LineAnchorEntry {

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @param {LaneLevel} level - it draws at
     * @param {Axis} axis - of the segment meant, which tells a corner's two apart
     */
    constructor(tileX, tileY, level, axis) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.level = level;
        this.axis = axis;
    }
}

/**
 * Holds a selected segment of a line, or the whole line after a double tap: it can be copied, cut
 * and deleted, and a segment dragged across its axis.
 */
export class AbstractLineSelectionTool extends AbstractTool {

    /**
     * @param {Client} client
     */
    constructor(client) {
        super(client.session);
        this._client = client;
        /** @type {LineAnchorEntry|null} */
        this._anchor = null;
        this._isWholeLine = false;
        this._selectedAt = 0;
        /** @type {CacheEntry[]} */
        this._selectedEntries = [];
        // Whether the press landed on the segment, so a drag moves it rather than the map.
        this._isDragArmed = false;
        /** @type {Point|null} */
        this._dragStartTile = null;
        this._dragOffset = 0;
        // A moved segment is gone until the sim answers.
        this._isAwaitingMove = false;
        this._isSelectionStale = false;
    }

    /**
     * What one selected object is called in the status text.
     * @abstract
     * @returns {string}
     */
    get objectName() {
        throw new NotImplementedError();
    }

    /**
     * How wide the halo is, in world pixels.
     * @returns {number}
     */
    get haloWidth() {
        return LINE_HALO_WIDTH;
    }

    get usesCenterLock() {
        return false;
    }

    get paintsOnDrag() {
        return this._isDragArmed;
    }

    get statusText() {
        const count = this._selectedEntries.length;
        if (count === 1) {
            return `1 ${this.objectName}`;
        }
        return `${count} ${this.objectName}s`;
    }

    get actions() {
        return [
            new ToolActionEntry("Copy", KEYBINDING_COPY, () => this._copy()),
            new ToolActionEntry("Cut", KEYBINDING_CUT, () => this._cut()),
            new ToolActionEntry("Delete", KEYBINDING_ERASER, () => this._delete()),
        ];
    }

    onDeactivate() {
        this._setDragArmed(false);
        this._anchor = null;
        this._selectedEntries = [];
        this._isAwaitingMove = false;
        this._clearDrag();
        this._drawSelection();
    }

    /**
     * @param {Point} point - in world pixels
     * @returns {boolean} whether a line runs under it
     */
    hasLineAt(point) {
        return this._hasLooseEndAt(point) || this._getAnchorAtOrNull(point) !== null;
    }

    /**
     * Carries a line on from the loose end under a world point, or selects the segment there.
     * @param {Point} point - on a line
     * @returns {void}
     */
    tapLineAt(point) {
        if (this._hasLooseEndAt(point)) {
            this._continueLineAt(point);
        } else {
            this._client.hud.toolbarLayer.setActiveTool(this);
            this._selectSegment(this._getAnchorAtOrNull(point));
        }
    }

    /**
     * Selects the segment an anchor names.
     * @private
     * @param {LineAnchorEntry} anchor
     * @returns {void}
     */
    _selectSegment(anchor) {
        this._anchor = anchor;
        this._isWholeLine = false;
        this._isAwaitingMove = false;
        this._selectedAt = Date.now();
        this.rebuildSelection();
    }

    /**
     * Rebuilds the selection on the next frame, once for all the objects that changed.
     * @returns {void}
     */
    markSelectionStale() {
        if (this._anchor === null || this._isSelectionStale) {
            return;
        }
        this._isSelectionStale = true;
        this._client.app.ticker.addOnce(() => {
            this._isSelectionStale = false;
            this.rebuildSelection();
        });
    }

    /**
     * Resolves the selection against the objects as they stand now, leaving once they are gone.
     * @returns {void}
     */
    rebuildSelection() {
        if (this._anchor === null) {
            return;
        }
        this._selectedEntries = this._collectSelectedEntries();
        if (this._selectedEntries.length === 0) {
            if (!this._isAwaitingMove) {
                this._client.hud.toolbarLayer.setActiveTool(null);
            }
            return;
        }
        this._isAwaitingMove = false;
        this._drawSelection();
        this.notifyStatusChange();
    }

    onTap(tileX, tileY) {
        this._setDragArmed(false);
        const point = Mouse.aimPoint();
        if (!this.hasLineAt(point)) {
            this._client.hud.toolbarLayer.setActiveTool(null);
            this._client.onObjectTap(tileX, tileY);
        } else if (this._isDoubleTapOn(tileX, tileY) && !this._hasLooseEndAt(point)) {
            this._isWholeLine = true;
            this.rebuildSelection();
        } else {
            this.tapLineAt(point);
        }
    }

    onPress(tileX, tileY) {
        // A drag a second finger broke off never ended.
        this._clearDrag();
        this._setDragArmed(!this._isWholeLine && this._isSelectedAt(tileX, tileY));
    }

    onDragStart(tileX, tileY) {
        this._dragStartTile = {x: tileX, y: tileY};
        this._dragOffset = 0;
    }

    onDragTile(tileX, tileY, direction) {
        if (this._dragStartTile === null || this._selectedEntries.length === 0) {
            return;
        }
        if (this._anchor.axis === Axis.HORIZONTAL) {
            this._dragOffset = tileY - this._dragStartTile.y;
        } else {
            this._dragOffset = tileX - this._dragStartTile.x;
        }
        const placement = this._buildLoadedDragPlacementOrNull();
        if (placement === null) {
            this._client.objects.clearPreview();
            this._client.placementFeedbackLayer.show({blocked: this._selectedEntries.map(entry => ({x: entry.tileX, y: entry.tileY}))});
            this._clearDragGhost();
            this._clearHalo();
            return;
        }
        showLinePlacement(this._client, placement);
        this._drawDragGhost(placement);
        if (placement.blockedReason === null) {
            this._drawHalo();
        } else {
            this._clearHalo();
        }
    }

    onDragEnd(tileX, tileY) {
        if (this._dragOffset !== 0 && this._selectedEntries.length > 0) {
            this._placeDragged(tileX, tileY);
        }
        this._setDragArmed(false);
        this._clearDrag();
        this._drawSelection();
    }

    /**
     * Holds the map still while a drag moves the segment. Resuming panning breaks off a pan under
     * way, so it is only done after a freeze.
     * @private
     * @param {boolean} isArmed
     * @returns {void}
     */
    _setDragArmed(isArmed) {
        if (isArmed === this._isDragArmed) {
            return;
        }
        this._isDragArmed = isArmed;
        if (isArmed) {
            this._client.viewport.freezePan();
        } else {
            this._client.viewport.unfreezePan();
        }
    }

    /**
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    _isSelectedAt(tileX, tileY) {
        return this._selectedEntries.some(entry => entry.tileX === tileX && entry.tileY === tileY);
    }

    /**
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    _isDoubleTapOn(tileX, tileY) {
        return Date.now() - this._selectedAt < DOUBLE_TAP_MS && this._isSelectedAt(tileX, tileY);
    }

    /**
     * The selected objects a blueprint can hold, in placement order.
     * @private
     * @returns {CacheEntry[]}
     */
    _collectCopyableEntries() {
        return this._selectedEntries
            .filter(entry => entry.data.type.placement.isCopyable)
            .sort((a, b) => a.id - b.id)
            .slice(0, MAX_BLUEPRINT_ENTRIES);
    }

    /**
     * The selected objects the player may delete; says so when there are none.
     * @private
     * @returns {CacheEntry[]}
     */
    _collectDeletableEntries() {
        const entries = this._collectCopyableEntries().filter(entry => this._client.canBuildAt(entry.tileX, entry.tileY));
        if (entries.length === 0 && this._anchor !== null) {
            this._client.drawPlacementBlockedReason(this._anchor.tileX, this._anchor.tileY, BLOCKED_REASON_CANNOT_EDIT_HERE);
        }
        return entries;
    }

    /**
     * @private
     * @returns {void}
     */
    _copy() {
        const entries = this._collectCopyableEntries();
        if (entries.length > 0) {
            this._client.copyTool.takeSelection(entries);
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _cut() {
        const entries = this._collectDeletableEntries();
        if (entries.length > 0) {
            this._client.cutTool.takeSelection(entries);
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _delete() {
        const entries = this._collectDeletableEntries();
        if (entries.length === 0) {
            return;
        }
        for (const entry of entries) {
            this.session.sendMessage(new DeleteObjectMessage(entry.id));
        }
        this._client.undo.add(NOTHING_PLACED, entries);
        Haptics.tap();
        this._client.hud.toolbarLayer.setActiveTool(null);
    }

    /**
     * The drag's placement, blocked while the segment may run on into a chunk the client does not hold.
     * @private
     * @returns {LinePlacement|null}
     */
    _buildLoadedDragPlacementOrNull() {
        const placement = this._buildDragPlacementOrNull();
        if (placement !== null && placement.blockedReason === null && this._isSegmentCutOff()) {
            placement.blockedReason = BLOCKED_REASON_OUT_OF_VIEW;
            placement.blockedTiles = placement.placed.map(entry => ({x: entry.tileX, y: entry.tileY}));
        }
        return placement;
    }

    /**
     * @private
     * @returns {boolean} whether a selected object borders an unsubscribed chunk along the segment
     */
    _isSegmentCutOff() {
        return this._selectedEntries.some(({tileX, tileY}) => [-1, 1].some(side => {
            const beside = getPointAlong({x: tileX, y: tileY}, this._anchor.axis, side);
            return !this._client.subscription.isSubscribed(chunkKeyAt(beside.x, beside.y));
        }));
    }

    /**
     * @private
     * @param {number} tileX - where the drag ended
     * @param {number} tileY
     * @returns {void}
     */
    _placeDragged(tileX, tileY) {
        const placement = this._buildLoadedDragPlacementOrNull();
        if (placement === null) {
            this._client.drawPlacementBlockedReason(tileX, tileY, BLOCKED_REASON_NO_ROOM);
            return;
        }
        if (placement.blockedReason !== null) {
            this._client.drawPlacementBlockedReason(tileX, tileY, placement.blockedReason);
            return;
        }
        const {tileX: anchorX, tileY: anchorY, level, axis} = this._anchor;
        const movedTile = getPointAlong({x: anchorX, y: anchorY}, getCrossAxis(axis), this._dragOffset);
        this._anchor = new LineAnchorEntry(movedTile.x, movedTile.y, level, axis);
        this._isAwaitingMove = true;
        this._selectedEntries = [];
        placeLine(this._client, placement);
    }

    /**
     * @private
     * @returns {void}
     */
    _clearDrag() {
        this._dragStartTile = null;
        this._dragOffset = 0;
        this._client.objects.clearPreview();
        this._clearDragGhost();
    }

    /**
     * Draws the halo along the selected objects; a drag's own feedback stands until it ends.
     * @private
     * @returns {void}
     */
    _drawSelection() {
        if (this._dragStartTile !== null) {
            return;
        }
        this._client.placementFeedbackLayer.clear();
        if (this._selectedEntries.length === 0) {
            this._clearHalo();
        } else {
            this._drawHalo();
        }
    }

    /**
     * Draws the halo where the selection is dragged to, with the arrow on a segment.
     * @private
     * @returns {void}
     */
    _drawHalo() {
        this._clearHalo();
        const dragAxis = getCrossAxis(this._anchor.axis);
        const distance = this._dragOffset * TILE_SIZE;
        const legs = this._collectSelectedLegs().map(({from, to}) => ({
            from: getPointAlong(from, dragAxis, distance),
            to: getPointAlong(to, dragAxis, distance),
        }));
        if (this._anchor.level > LANE_LEVEL_SURFACE) {
            this._client.elevatedLineHaloLayer.show(legs, this.haloWidth);
        } else {
            this._client.lineHaloLayer.show(legs, this.haloWidth);
        }
        // On a lone object the arrow would cover its loose ends.
        if (!this._isWholeLine && this._selectedEntries.length > 1) {
            this._client.lineDragArrowLayer.show(getMiddle(legs), dragAxis);
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _clearHalo() {
        this._client.lineHaloLayer.clear();
        this._client.elevatedLineHaloLayer.clear();
        this._client.lineDragArrowLayer.clear();
    }

    /**
     * The straight stretches the selected objects draw: along the segment's axis, or all of them for
     * a whole line.
     * @abstract
     * @returns {LineLeg[]}
     */
    _collectSelectedLegs() {
        throw new NotImplementedError();
    }

    /**
     * The line object under a world point, or null.
     * @abstract
     * @param {Point} point
     * @returns {LineAnchorEntry|null}
     */
    _getAnchorAtOrNull(point) {
        throw new NotImplementedError();
    }

    /**
     * The objects of the segment the anchor names, or of its whole line; empty when nothing stands
     * there.
     * @abstract
     * @returns {CacheEntry[]}
     */
    _collectSelectedEntries() {
        throw new NotImplementedError();
    }

    /**
     * @abstract
     * @param {Point} point
     * @returns {boolean} whether a line's loose end is under a world point
     */
    _hasLooseEndAt(point) {
        throw new NotImplementedError();
    }

    /**
     * Hands over to the drawing tool, carrying on from the loose end under a world point.
     * @abstract
     * @param {Point} point
     * @returns {void}
     */
    _continueLineAt(point) {
        throw new NotImplementedError();
    }

    /**
     * The placement moving the selected segment across its axis, or null when the line has no room.
     * @abstract
     * @returns {LinePlacement|null}
     */
    _buildDragPlacementOrNull() {
        throw new NotImplementedError();
    }

    /**
     * @abstract
     * @param {LinePlacement} placement
     * @returns {void}
     */
    _drawDragGhost(placement) {
        throw new NotImplementedError();
    }

    /**
     * @abstract
     * @returns {void}
     */
    _clearDragGhost() {
        throw new NotImplementedError();
    }
}

/**
 * The axis of the arm of a line's tile nearest a world point.
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction[]} sides - the tile's joined ones
 * @param {Point} point
 * @returns {Axis}
 */
export function getAxisByPoint(tileX, tileY, sides, point) {
    const localX = point.x / TILE_SIZE - tileX - 0.5;
    const localY = point.y / TILE_SIZE - tileY - 0.5;
    let nearestAxis = Axis.HORIZONTAL;
    let furthestAlong = -Infinity;
    for (const side of sides) {
        const along = localX * Direction.dx(side) + localY * Direction.dy(side);
        if (along > furthestAlong) {
            nearestAxis = Direction.axis(side);
            furthestAlong = along;
        }
    }
    return nearestAxis;
}

/**
 * @param {LineLeg[]} legs - one or more
 * @returns {Point} the middle of the area they span
 */
function getMiddle(legs) {
    const points = legs.flatMap(({from, to}) => [from, to]);
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    return {
        x: (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2,
        y: (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2,
    };
}
