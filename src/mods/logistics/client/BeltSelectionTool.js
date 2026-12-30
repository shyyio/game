import {
    AbstractLineSelectionTool,
    Direction,
    LineAnchorEntry,
    TILE_SIZE,
    buildLinePlacement,
    getAxisByPoint,
} from "@spup/sdk/client";
import {getDrawLevelByBeltKind} from "../common/constants.js";
import {BeltType, TOOL_SECTION_LOGISTICS} from "../common/objectTypes.js";
import {createPreviewEntries} from "./BeltTool.js";
import {getBeltLine, getLooseEndPoint} from "./beltArt.js";
import {getBeltSegment, moveBeltSegment} from "./beltPath.js";

/**
 * Holds a selected belt segment, or a whole line.
 */
export class BeltSelectionTool extends AbstractLineSelectionTool {

    /**
     * @param {Client} client
     * @param {BeltGhostLayer} ghostLayer
     * @param {BeltCache} belts
     * @param {BeltTool} beltTool
     */
    constructor(client, ghostLayer, belts, beltTool) {
        super(client);
        this._ghostLayer = ghostLayer;
        this._belts = belts;
        this._beltTool = beltTool;
    }

    get label() {
        return "Belt selection";
    }

    get objectName() {
        return "belt";
    }

    get toolSection() {
        return TOOL_SECTION_LOGISTICS;
    }

    get id() {
        return 43;
    }

    get textureName() {
        return BeltType.textureName;
    }

    _getAnchorAtOrNull(point) {
        const belt = this._belts.getBeltAtOrNull(point);
        if (belt === null) {
            return null;
        }
        const axis = getAxisByPoint(belt.x, belt.y, [belt.direction, Direction.invert(belt.incoming)], point);
        return new LineAnchorEntry(belt.x, belt.y, getDrawLevelByBeltKind(belt.type), axis);
    }

    _collectSelectedEntries() {
        return this._collectEntries(this._collectSelectedBelts());
    }

    _collectSelectedLegs() {
        const line = this._belts.getLineByBelt(this._getAnchorBeltOrNull());
        const legs = [];
        for (const belt of this._collectSelectedBelts()) {
            const beltLine = getBeltLine(belt.shape);
            let {start, end} = beltLine;
            if (belt === line.belts[0] && line.isHeadLoose) {
                start = getLooseEndPoint(belt.shape, false);
            }
            if (belt === line.belts.at(-1) && line.isTailLoose) {
                end = getLooseEndPoint(belt.shape, true);
            }
            if (this._isWholeLine || Direction.axis(belt.incoming) === this._anchor.axis) {
                legs.push(createLeg(belt, start, beltLine.center));
            }
            if (this._isWholeLine || Direction.axis(belt.direction) === this._anchor.axis) {
                legs.push(createLeg(belt, beltLine.center, end));
            }
        }
        return legs;
    }

    /**
     * @private
     * @returns {BeltEntry[]}
     */
    _collectSelectedBelts() {
        const belt = this._getAnchorBeltOrNull();
        if (belt === null) {
            return [];
        }
        const line = this._belts.getLineByBelt(belt);
        if (this._isWholeLine) {
            return line.belts;
        }
        const {startIndex, endIndex} = getSegmentByAnchor(line, belt, this._anchor);
        return line.belts.slice(startIndex, endIndex + 1);
    }

    _hasLooseEndAt(point) {
        return this._belts.getLooseEndAtOrNull(point) !== null;
    }

    _continueLineAt(point) {
        const looseEnd = this._belts.getLooseEndAtOrNull(point);
        this._client.hud.toolbarLayer.setActiveTool(this._beltTool);
        this._beltTool.startAtLooseEnd(looseEnd);
    }

    _buildDragPlacementOrNull() {
        const cells = this._buildDraggedCellsOrNull();
        if (cells === null) {
            return null;
        }
        const line = this._belts.getLineByBelt(this._getAnchorBeltOrNull());
        return buildLinePlacement(this._client, createPreviewEntries(cells), this._collectEntries(line.belts));
    }

    _drawDragGhost(placement) {
        const line = this._belts.getLineByBelt(this._getAnchorBeltOrNull());
        const cells = this._buildDraggedCellsOrNull();
        const isBlocked = placement.blockedReason !== null;
        this._ghostLayer.showPath(cells, placement.kept, line.isDirected, isBlocked);
        if (line.isHeadLoose) {
            this._ghostLayer.addLooseEnd(cells[0], false, isBlocked);
        }
        if (line.isTailLoose) {
            this._ghostLayer.addLooseEnd(cells.at(-1), true, isBlocked);
        }
    }

    _clearDragGhost() {
        this._ghostLayer.clear();
    }

    /**
     * @private
     * @returns {BeltEntry|null}
     */
    _getAnchorBeltOrNull() {
        const {tileX, tileY, level} = this._anchor;
        return this._belts.getBeltByLevelAtOrNull(tileX, tileY, level);
    }

    /**
     * @private
     * @param {BeltEntry[]} belts
     * @returns {CacheEntry[]}
     */
    _collectEntries(belts) {
        return belts.map(belt => this._client.objects.get(belt.id)).filter(entry => entry !== null);
    }

    /**
     * The line with the segment where it is dragged to; null when it does not fit there.
     * @private
     * @returns {BeltPathCell[]|null}
     */
    _buildDraggedCellsOrNull() {
        const belt = this._getAnchorBeltOrNull();
        const line = this._belts.getLineByBelt(belt);
        return moveBeltSegment({
            line: line.belts.map(each => each.toPathCell()),
            segment: getSegmentByAnchor(line, belt, this._anchor),
            offset: this._dragOffset,
            isHeadConnected: !line.isHeadLoose,
            isTailConnected: !line.isTailLoose,
        });
    }
}

/**
 * @param {BeltLineEntry} line
 * @param {BeltEntry} belt - of the line, where the anchor is
 * @param {LineAnchorEntry} anchor
 * @returns {BeltSegment}
 */
function getSegmentByAnchor(line, belt, anchor) {
    const isEntryLeg = Direction.axis(belt.direction) !== anchor.axis;
    return getBeltSegment(line.belts.map(each => each.toPathCell()), line.belts.indexOf(belt), isEntryLeg);
}

/**
 * @param {BeltEntry} belt
 * @param {Point} from - in its tile's pixels
 * @param {Point} to
 * @returns {LineLeg}
 */
function createLeg(belt, from, to) {
    const originX = belt.x * TILE_SIZE;
    const originY = belt.y * TILE_SIZE;
    return {
        from: {x: originX + from.x, y: originY + from.y},
        to: {x: originX + to.x, y: originY + to.y},
    };
}
