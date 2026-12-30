import {AbstractLineSelectionTool, LineAnchorEntry, getAxisByPoint} from "@/client/input/AbstractLineSelectionTool.js";
import {createPreviewEntries, getLooseEndAtOrNull} from "@/client/input/JoinedLineTool.js";
import {collectJoinedLineSegment, moveJoinedLineSegment} from "@/client/input/joinedLineSegment.js";
import {buildLinePlacement} from "@/client/input/linePlacement.js";
import {TILE_SIZE} from "@/client/constants.js";
import {isPointOnLine} from "@/client/layers/ObjectDrawLayer.js";
import {PlacementPreviewView} from "@/client/state/ObjectsState.js";
import {Direction} from "@/common/constants.js";
import {LANE_LEVEL_SURFACE} from "@/sim/LaneIndex.js";

/**
 * Holds a selected segment of a line that joins its own kind, or everything joined to it.
 * @abstract
 */
export class JoinedLineSelectionTool extends AbstractLineSelectionTool {

    /**
     * @param {Client} client
     * @param {JoinedLineObjectType} type
     * @param {JoinedLineGhostLayer} ghostLayer
     * @param {JoinedLineTool} lineTool
     */
    constructor(client, type, ghostLayer, lineTool) {
        super(client);
        this._type = type;
        this._ghostLayer = ghostLayer;
        this._lineTool = lineTool;
        /** @type {JoinedLineGrid} */
        this._grid = {
            hasLineAt: (tileX, tileY) => client.objects.getObjectByTypeAtOrNull(tileX, tileY, this._type) !== null,
            hasPortAt: (tileX, tileY) => this._type.getPortSidesAt(client.objects, tileX, tileY).length > 0,
        };
    }

    get label() {
        return `${this._type.label} selection`;
    }

    get objectName() {
        return this._type.label.toLowerCase();
    }

    get toolSection() {
        return this._type.toolSection;
    }

    get textureName() {
        return this._lineTool.textureName;
    }

    _getAnchorAtOrNull(point) {
        const {objects} = this._client;
        const tileX = Math.floor(point.x / TILE_SIZE);
        const tileY = Math.floor(point.y / TILE_SIZE);
        const entry = objects.getObjectByTypeAtOrNull(tileX, tileY, this._type);
        if (entry === null || !isPointOnLine(point, tileX, tileY, this._type.getLinePathsAt(objects, tileX, tileY, Direction.UP, null))) {
            return null;
        }
        const sides = this._type.getLineSidesAt(objects, tileX, tileY, Direction.UP, null);
        return new LineAnchorEntry(tileX, tileY, LANE_LEVEL_SURFACE, getAxisByPoint(tileX, tileY, sides, point));
    }

    _collectSelectedEntries() {
        const {objects} = this._client;
        const {tileX, tileY, axis} = this._anchor;
        const entry = objects.getObjectByTypeAtOrNull(tileX, tileY, this._type);
        if (entry === null) {
            return [];
        }
        if (this._isWholeLine) {
            return this._type.collectLineEntries(objects, entry);
        }
        return collectJoinedLineSegment(this._grid, {x: tileX, y: tileY}, axis)
            .map(tile => objects.getObjectByTypeAtOrNull(tile.x, tile.y, this._type));
    }

    _collectSelectedLegs() {
        const legs = [];
        for (const {tileX, tileY} of this._selectedEntries) {
            const center = {x: (tileX + 0.5) * TILE_SIZE, y: (tileY + 0.5) * TILE_SIZE};
            legs.push({from: center, to: center});
            for (const side of this._type.getLineSidesAt(this._client.objects, tileX, tileY, Direction.UP, null)) {
                if (this._isWholeLine || Direction.axis(side) === this._anchor.axis) {
                    legs.push({
                        from: center,
                        to: {x: center.x + Direction.dx(side) * TILE_SIZE / 2, y: center.y + Direction.dy(side) * TILE_SIZE / 2},
                    });
                }
            }
        }
        return legs;
    }

    _hasLooseEndAt(point) {
        return getLooseEndAtOrNull(this._type, this._client.objects, point) !== null;
    }

    _continueLineAt(point) {
        const entry = getLooseEndAtOrNull(this._type, this._client.objects, point);
        this._client.hud.toolbarLayer.setActiveTool(this._lineTool);
        this._lineTool.startAtLooseEnd(entry);
    }

    _buildDragPlacementOrNull() {
        if (this._dragOffset === 0) {
            return buildLinePlacement(this._client, [], []);
        }
        const {objects} = this._client;
        const {tileX, tileY, axis} = this._anchor;
        const segment = collectJoinedLineSegment(this._grid, {x: tileX, y: tileY}, axis);
        const move = moveJoinedLineSegment(this._grid, segment, axis, this._dragOffset);
        if (move === null) {
            return null;
        }
        const removedEntries = move.removed.map(tile => objects.getObjectByTypeAtOrNull(tile.x, tile.y, this._type));
        const placement = buildLinePlacement(this._client, createPreviewEntries(this._type, move.added), removedEntries);
        if (placement.blockedReason === null) {
            placement.blockedReason = this._lineTool.getPathBlockedReasonOrNull([...segment, ...move.added]);
            if (placement.blockedReason !== null) {
                placement.blockedTiles = move.added;
            }
        }
        return placement;
    }

    _drawDragGhost(placement) {
        const view = new PlacementPreviewView(this._client.objects, placement.placed, placement.replaced.map(entry => entry.id));
        this._ghostLayer.showLine(placement.placed, view, placement.blockedReason !== null);
    }

    _clearDragGhost() {
        this._ghostLayer.clear();
    }
}
