import {
    AbstractLineTool,
    BLOCKED_REASON_NO_ROOM,
    ToolActionEntry,
    Direction,
    DIRECTIONS,
    Mobile,
    Mouse,
    LANE_LEVEL_SURFACE,
    LANE_LEVEL_BURIED,
    TILE_SIZE,
    ObjectClientEntry,
    ObjectPreviewEntry,
    buildLinePlacement,
    clamp,
    collectLineRoutes,
    getNearestSide,
    getTilesBetween,
    showLinePlacement,
} from "@spup/sdk/client";
import {
    BELT_UNDERGROUND,
    KEYBINDING_BELT_LOWER,
    KEYBINDING_BELT_RAISE,
    MAX_UNDERGROUND_LENGTH,
    getBeltKindByLevelsOrNull,
} from "../common/constants.js";
import {BeltType, getBeltTypeByKind, TOOL_SECTION_LOGISTICS} from "../common/objectTypes.js";
import {BELT_FLOW_SINK, BELT_FLOW_SOURCE, BELT_FLOW_UNKNOWN} from "./BeltCache.js";
import {BeltPathCell, buildBeltPath, reverseBeltPath} from "./beltPath.js";

const BLOCKED_REASON_TWO_OUTPUTS = "Both ends are outputs";
const BLOCKED_REASON_TWO_INPUTS = "Both ends are inputs";
const BLOCKED_REASON_NOT_STARTED = "Start a belt first";

/**
 * Where a drawn line starts or ends.
 */
class BeltPathEndEntry {

    /**
     * @param {Object} config
     * @param {Point} config.tile
     * @param {Direction|null} config.side - the side the line is connected at, null for a loose end
     * @param {LaneLevel} config.level
     * @param {BeltFlow} config.flow - what the connection says about items on the line
     * @param {BeltLooseEndEntry|null} config.looseEnd - the placed line's end it carries on from
     */
    constructor({
        tile,
        side,
        level,
        flow,
        looseEnd,
    }) {
        this.tile = tile;
        this.side = side;
        this.level = level;
        this.flow = flow;
        this.looseEnd = looseEnd;
    }

    /**
     * The placed belt on the tile, which the line re-lays, or null.
     * @returns {BeltEntry|null}
     */
    get belt() {
        if (this.looseEnd === null || !this.looseEnd.belt.isFlat) {
            return null;
        }
        return this.looseEnd.belt;
    }
}

/**
 * A level change dropped while drawing, with the belts leading up to it.
 */
class BeltLevelChangeEntry {

    /**
     * @param {BeltPathCell[]} cells - the level change last
     */
    constructor(cells) {
        this.cells = cells;
        this.cell = cells[cells.length - 1];
    }
}

/**
 * The line from the start to the cursor.
 * @typedef {Object} DrawnBeltPath
 * @property {BeltPathCell[]} cells - in the order drawn
 * @property {BeltPathEndEntry|null} end - null when the line stops at a level change
 * @property {boolean} isFitting
 */

/**
 * The drawn line as it would be placed.
 * @typedef {Object} ResolvedBeltPath
 * @property {BeltPathCell[]} cells - upstream first
 * @property {boolean} isDirected - whether a port says which way it runs
 * @property {LinePlacement} placement
 */

/**
 * Draws belts as a line: one click starts it, the line follows the cursor, another places it and
 * leaves the tool. A line has no direction to pick, only the one the ports at its ends give it.
 * Raising or lowering drops a ramp or a tunnel mouth at the cursor and carries on from there.
 */
export class BeltTool extends AbstractLineTool {

    /**
     * @param {Client} client
     * @param {BeltGhostLayer} ghostLayer
     * @param {BeltCache} belts
     */
    constructor(client, ghostLayer, belts) {
        super(client);
        this._ghostLayer = ghostLayer;
        this._belts = belts;
        /** @type {BeltLevelChangeEntry[]} */
        this._levelChanges = [];
    }

    get label() {
        return "Belt";
    }

    get lineName() {
        return "belt";
    }

    get toolSection() {
        return TOOL_SECTION_LOGISTICS;
    }

    get id() {
        return 2;
    }

    get textureName() {
        return BeltType.textureName;
    }

    get remainingPlacements() {
        return this._client.cache.view("placementLimits").getRemainingByTypeId(BeltType.objectTypeId);
    }

    get statusText() {
        if (this._start === null) {
            return super.statusText;
        }
        const verb = Mobile.isEnabled ? "Tap" : "Click";
        const {level} = this._getLegStart();
        if (level === LANE_LEVEL_BURIED) {
            return `${verb} to surface`;
        }
        if (level > LANE_LEVEL_SURFACE) {
            return `Level ${level}: ${verb.toLowerCase()} to place`;
        }
        return super.statusText;
    }

    get actions() {
        return [
            new ToolActionEntry("Raise", KEYBINDING_BELT_RAISE, () => this._stepLevel(1)),
            new ToolActionEntry("Lower", KEYBINDING_BELT_LOWER, () => this._stepLevel(-1)),
        ];
    }

    /**
     * Carries on from a placed line's loose end.
     * @param {BeltLooseEndEntry} looseEnd
     * @returns {void}
     */
    startAtLooseEnd(looseEnd) {
        this._startFrom(this._getEndByLooseEnd(looseEnd));
    }

    _reset() {
        this._levelChanges = [];
        super._reset();
    }

    _buildPlacement(tile) {
        return this._resolvePath(this._buildPath(tile)).placement;
    }

    /**
     * Drops a level change at the cursor and carries the line on from it. Stepping back while still
     * on it takes it away again.
     * @private
     * @param {number} step
     * @returns {void}
     */
    _stepLevel(step) {
        const tile = this._hoverTile;
        if (tile === null) {
            return;
        }
        if (this._start === null) {
            this._client.drawPlacementBlockedReason(tile.x, tile.y, BLOCKED_REASON_NOT_STARTED);
            return;
        }
        if (this._isUndoingLevelChange(tile, step)) {
            this._levelChanges.pop();
            this.notifyStatusChange();
            return;
        }
        const {level} = this._getLegStart();
        const kind = getBeltKindByLevelsOrNull(level, level + step);
        if (kind === null) {
            return;
        }
        const levelChange = this._buildLevelChangeOrNull(tile, level + step);
        if (levelChange === null) {
            this._client.drawPlacementBlockedReason(tile.x, tile.y, BLOCKED_REASON_NO_ROOM);
            return;
        }
        this._levelChanges.push(levelChange);
        const {placement} = this._resolvePath({cells: this._getLaidCells(), end: null, isFitting: true});
        if (placement.blockedReason !== null) {
            this._levelChanges.pop();
            this._client.drawPlacementBlockedReason(tile.x, tile.y, placement.blockedReason);
            return;
        }
        this._bendIndex = 0;
        this.notifyStatusChange();
    }

    /**
     * @private
     * @param {Point} tile
     * @param {number} step
     * @returns {boolean} whether the step reverses the level change under the cursor
     */
    _isUndoingLevelChange(tile, step) {
        const last = this._levelChanges.at(-1);
        return last !== undefined
            && last.cell.tileX === tile.x
            && last.cell.tileY === tile.y
            && last.cell.outLevel + step === last.cell.inLevel;
    }

    /**
     * @private
     * @param {Point} tile
     * @param {LaneLevel} level - the one to change to
     * @returns {BeltLevelChangeEntry|null} null when the line cannot reach the tile
     */
    _buildLevelChangeOrNull(tile, level) {
        const leg = this._buildLeg(tile);
        if (!leg.isFitting || leg.cells.length === 0) {
            return null;
        }
        const last = leg.cells[leg.cells.length - 1];
        const levelChangeCell = new BeltPathCell({
            tileX: last.tileX,
            tileY: last.tileY,
            sideIn: last.sideIn,
            sideOut: Direction.invert(last.sideIn),
            inLevel: last.inLevel,
            outLevel: level,
        });
        return new BeltLevelChangeEntry([...leg.cells.slice(0, -1), levelChangeCell]);
    }

    /**
     * Where the part of the line that follows the cursor starts: past the last level change.
     * @private
     * @returns {BeltPathEndEntry}
     */
    _getLegStart() {
        const last = this._levelChanges.at(-1);
        if (last === undefined) {
            return this._start;
        }
        const {tileX, tileY, sideIn, sideOut, outLevel} = last.cell;
        return new BeltPathEndEntry({
            tile: {x: tileX + Direction.dx(sideOut), y: tileY + Direction.dy(sideOut)},
            side: sideIn,
            level: outLevel,
            flow: BELT_FLOW_UNKNOWN,
            looseEnd: null,
        });
    }

    /**
     * The belts up to and including the last level change.
     * @private
     * @returns {BeltPathCell[]}
     */
    _getLaidCells() {
        return this._levelChanges.flatMap(levelChange => levelChange.cells);
    }

    /**
     * @private
     * @param {Point} tile - under the cursor
     * @returns {DrawnBeltPath}
     */
    _buildPath(tile) {
        const leg = this._buildLeg(tile);
        return {cells: [...this._getLaidCells(), ...leg.cells], end: leg.end, isFitting: leg.isFitting};
    }

    /**
     * The part of the line that follows the cursor.
     * @private
     * @param {Point} tile
     * @returns {DrawnBeltPath}
     */
    _buildLeg(tile) {
        const start = this._getLegStart();
        if (start.level === LANE_LEVEL_BURIED) {
            return this._buildTunnelLeg(start, tile);
        }
        const last = this._levelChanges.at(-1);
        if (last !== undefined && last.cell.tileX === tile.x && last.cell.tileY === tile.y) {
            return {cells: [], end: null, isFitting: true};
        }
        const end = this._resolveEnd(tile, start);
        const routes = collectLineRoutes({from: start.tile, fromSide: start.side, to: end.tile, toSide: end.side});
        if (routes.length === 0) {
            return {cells: [], end, isFitting: false};
        }
        const route = routes[this._bendIndex % routes.length];
        const looseDirection = this._bendIndex % 2 === 0 ? Direction.RIGHT : Direction.DOWN;
        return {cells: buildBeltPath(route, start.side, end.side, start.level, looseDirection), end, isFitting: true};
    }

    /**
     * A tunnel runs straight on from its entrance and surfaces as near the cursor as it reaches.
     * @private
     * @param {BeltPathEndEntry} start
     * @param {Point} tile
     * @returns {DrawnBeltPath}
     */
    _buildTunnelLeg(start, tile) {
        const direction = Direction.invert(start.side);
        const dx = Direction.dx(direction);
        const dy = Direction.dy(direction);
        const distance = clamp((tile.x - start.tile.x) * dx + (tile.y - start.tile.y) * dy, 0, MAX_UNDERGROUND_LENGTH);
        const exitTile = {x: start.tile.x + dx * distance, y: start.tile.y + dy * distance};
        const cells = buildBeltPath(getTilesBetween(start.tile, exitTile), start.side, null, LANE_LEVEL_BURIED, direction);
        cells[cells.length - 1].outLevel = LANE_LEVEL_SURFACE;
        return {cells, end: null, isFitting: true};
    }

    _resolveStart(tile) {
        const aim = Mouse.aimPoint();
        let looseEnd = this._belts.getLooseEndAtOrNull(aim);
        if (looseEnd === null) {
            looseEnd = this._belts.getLooseEndOnTileOrNull(tile.x, tile.y, aim);
        }
        if (looseEnd !== null) {
            return this._getEndByLooseEnd(looseEnd);
        }
        return this._getEndAtPort(tile, null, BELT_FLOW_UNKNOWN);
    }

    /**
     * @private
     * @param {Point} tile
     * @param {BeltPathEndEntry} start - of the part of the line that ends here
     * @returns {BeltPathEndEntry}
     */
    _resolveEnd(tile, start) {
        const isOnStart = tile.x === start.tile.x && tile.y === start.tile.y;
        const aim = Mouse.aimPoint();
        const looseEnd = this._belts.getLooseEndOnTileOrNull(tile.x, tile.y, aim);
        if (!isOnStart && looseEnd !== null && looseEnd.level === start.level) {
            return this._getEndByLooseEnd(looseEnd);
        }
        if (start.level !== LANE_LEVEL_SURFACE) {
            return new BeltPathEndEntry({tile, side: null, level: start.level, flow: BELT_FLOW_UNKNOWN, looseEnd: null});
        }
        return this._getEndAtPort(tile, isOnStart ? start.side : null, this._start.flow);
    }

    /**
     * A flat belt is re-laid to bend toward the line; a ramp or tunnel mouth only runs straight on.
     * @private
     * @param {BeltLooseEndEntry} looseEnd
     * @returns {BeltPathEndEntry}
     */
    _getEndByLooseEnd(looseEnd) {
        const {belt, isTail, side, level} = looseEnd;
        const flow = this._belts.getFlowByLooseEnd(looseEnd);
        if (belt.isFlat) {
            const keptSide = isTail ? Direction.invert(belt.incoming) : belt.direction;
            return new BeltPathEndEntry({tile: {x: belt.x, y: belt.y}, side: keptSide, level, flow, looseEnd});
        }
        return new BeltPathEndEntry({
            tile: {x: belt.x + Direction.dx(side), y: belt.y + Direction.dy(side)},
            side: Direction.invert(side),
            level,
            flow,
            looseEnd,
        });
    }

    /**
     * An end on a free tile, connected to the port beside it nearest the cursor, one that suits the
     * line's other end first.
     * @private
     * @param {Point} tile
     * @param {Direction|null} takenSide
     * @param {BeltFlow} otherFlow - what the line's other end says
     * @returns {BeltPathEndEntry}
     */
    _getEndAtPort(tile, takenSide, otherFlow) {
        const flowBySide = new Map();
        for (const side of DIRECTIONS) {
            const flow = this._belts.getPortFlowAt(tile.x, tile.y, side);
            if (side !== takenSide && flow !== BELT_FLOW_UNKNOWN) {
                flowBySide.set(side, flow);
            }
        }
        if (flowBySide.size === 0) {
            return new BeltPathEndEntry({tile, side: null, level: LANE_LEVEL_SURFACE, flow: BELT_FLOW_UNKNOWN, looseEnd: null});
        }
        const sides = Array.from(flowBySide.keys());
        const suitingSides = sides.filter(side => flowBySide.get(side) !== otherFlow);
        const side = getNearestSide(tile, suitingSides.length > 0 ? suitingSides : sides);
        return new BeltPathEndEntry({tile, side, level: LANE_LEVEL_SURFACE, flow: flowBySide.get(side), looseEnd: null});
    }

    /**
     * Turns the drawn line the way its ends say and works out its placement.
     * @private
     * @param {DrawnBeltPath} path
     * @returns {ResolvedBeltPath}
     */
    _resolvePath(path) {
        const startFlow = this._getFlowByEnd(this._start, path.cells[0], false);
        const endFlow = this._getFlowByEnd(path.end, path.cells.at(-1), true);
        // The sim takes belts in the order drawn, so each stands beside the one before it.
        let placedCells = path.cells;
        let cells = path.cells;
        if (startFlow === BELT_FLOW_SINK || endFlow === BELT_FLOW_SOURCE || this._isExtendingUpstream(startFlow, endFlow)) {
            placedCells = path.cells.map(cell => cell.reverse());
            cells = reverseBeltPath(path.cells);
        }
        const relaidEntries = [this._start, path.end]
            .filter(end => end !== null && end.belt !== null)
            .map(end => this._client.objects.get(end.belt.id));
        const placement = buildLinePlacement(this._client, createPreviewEntries(placedCells), relaidEntries.filter(entry => entry !== null));
        if (!path.isFitting) {
            placement.blockedReason = BLOCKED_REASON_NO_ROOM;
        } else if (startFlow === endFlow && startFlow !== BELT_FLOW_UNKNOWN) {
            placement.blockedReason = startFlow === BELT_FLOW_SOURCE ? BLOCKED_REASON_TWO_OUTPUTS : BLOCKED_REASON_TWO_INPUTS;
            placement.blockedTiles = cells.map(cell => ({x: cell.tileX, y: cell.tileY}));
        }
        // Equal ends either say nothing or contradict each other.
        return {cells, isDirected: startFlow !== endFlow, placement};
    }

    /**
     * Whether the line carries on from a placed line's head with no port to say which way it runs,
     * so it runs the way the placed line does: an elevated belt only stands joined to one.
     * @private
     * @param {BeltFlow} startFlow
     * @param {BeltFlow} endFlow
     * @returns {boolean}
     */
    _isExtendingUpstream(startFlow, endFlow) {
        const {looseEnd} = this._start;
        return startFlow === BELT_FLOW_UNKNOWN && endFlow === BELT_FLOW_UNKNOWN && looseEnd !== null && !looseEnd.isTail;
    }

    /**
     * What an end of the line says about the way it runs: its own connection, or whatever the line
     * happens to point at.
     * @private
     * @param {BeltPathEndEntry|null} end
     * @param {BeltPathCell|undefined} cell - the line's belt there
     * @param {boolean} isLast
     * @returns {BeltFlow}
     */
    _getFlowByEnd(end, cell, isLast) {
        if (end !== null && end.side !== null) {
            return end.flow;
        }
        if (cell === undefined) {
            return BELT_FLOW_UNKNOWN;
        }
        const side = isLast ? cell.sideOut : cell.sideIn;
        const level = isLast ? cell.outLevel : cell.inLevel;
        return this._belts.getFlowAcross(cell.tileX, cell.tileY, side, level);
    }

    _getStartBlockedReasonOrNull(start) {
        if (start.belt !== null) {
            return this._client.getBuildBlockedReasonOrNull(start.tile.x, start.tile.y);
        }
        const cells = buildBeltPath([start.tile], start.side, null, start.level, Direction.RIGHT);
        return buildLinePlacement(this._client, createPreviewEntries(cells), []).blockedReason;
    }

    _drawPathGhost(tile) {
        const path = this._buildPath(tile);
        const {cells, isDirected, placement} = this._resolvePath(path);
        const isBlocked = placement.blockedReason !== null;
        if (!path.isFitting) {
            placement.blockedTiles.push(tile);
        }
        showLinePlacement(this._client, placement);
        this._ghostLayer.showPath(cells, placement.kept, isDirected, isBlocked);
        this._belts.hideLooseEnds([this._start, path.end]
            .filter(end => end !== null && end.looseEnd !== null)
            .map(end => end.looseEnd));
        const isOnlyStartBelt = this._start.belt !== null && path.cells.length === 1;
        if (path.end !== null && path.end.side === null && path.cells.length > 0 && !isOnlyStartBelt) {
            this._ghostLayer.addLooseEnd(path.cells.at(-1), true, isBlocked);
        }
        if (this._start.side === null && path.cells.length > 0) {
            this._ghostLayer.addLooseEnd(path.cells[0], false, isBlocked);
        }
    }

    _drawStartGhost(tile) {
        const start = this._resolveStart(tile);
        this._belts.hideLooseEnds([]);
        const isBlocked = this._getStartBlockedReasonOrNull(start) !== null;
        this._client.objects.clearPreview();
        this._client.placementFeedbackLayer.showTile({tileX: start.tile.x, tileY: start.tile.y, isBlocked, isOverwrite: false});
        this._ghostLayer.showStart((start.tile.x + 0.5) * TILE_SIZE, (start.tile.y + 0.5) * TILE_SIZE, start.level, isBlocked);
    }

    _clearGhost() {
        this._client.objects.clearPreview();
        this._ghostLayer.clear();
        this._belts.hideLooseEnds([]);
        this._client.placementFeedbackLayer.clear();
    }
}

/**
 * The belts to place along a path; the sim lays the buried ones itself.
 * @param {BeltPathCell[]} cells
 * @returns {ObjectPreviewEntry[]}
 */
export function createPreviewEntries(cells) {
    return cells
        .filter(cell => cell.kind !== BELT_UNDERGROUND)
        .map((cell, index) => new ObjectPreviewEntry(index, cell.tileX, cell.tileY, new ObjectClientEntry(getBeltTypeByKind(cell.kind), cell.sideOut)));
}
