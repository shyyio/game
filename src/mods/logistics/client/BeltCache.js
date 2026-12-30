import {
    DIRECTIONS,
    Direction,
    LINE_HOVER_REACH,
    LOOSE_END_REACH,
    TILE_SIZE,
    getDistanceToSegment,
    tileKeyAt,
    getOrAdd,
    portAt,
    removeFromGroup,
} from "@spup/sdk/client";
import {LANE_LEVEL_SURFACE, isPortConnecting} from "@spup/sdk";
import {getDrawLevelByBeltKind, getBeltShape} from "../common/constants.js";
import {BeltType, getBeltTypeByKind, isBeltType} from "../common/objectTypes.js";
import {getChevronCellIndices} from "./beltChevrons.js";
import {getBeltLine, getLooseEndPoint, ELEVATED_HALO_WIDTH} from "./beltArt.js";
import {BeltPathCell} from "./beltPath.js";

// Within an elevated belt's paper band, the belt drawn on top is the one the pointer is on.
const BELT_COVER_REACH = ELEVATED_HALO_WIDTH / 2;

// What a tile edge says about the way items cross it: nothing, onto the tile, or off it.
export const BELT_FLOW_UNKNOWN = 0;
export const BELT_FLOW_SOURCE = 1;
export const BELT_FLOW_SINK = 2;
/** @typedef {number} BeltFlow */

/**
 * One cached belt cell.
 */
export class BeltEntry {

    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @param {BeltType} type
     */
    constructor(id, x, y, direction, type) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.direction = direction;
        this.shape = getBeltShape(direction, type);
        // The way items travel as they enter the belt.
        this.incoming = this.shape.incoming;
        this.type = type;
        this.inLevel = this.shape.inLevel;
        this.outLevel = this.shape.outLevel;
        this.mapColor = getBeltTypeByKind(type).mapColor;
    }

    /**
     * @returns {boolean} whether it keeps its level
     */
    get isFlat() {
        return this.inLevel === this.outLevel;
    }

    /**
     * @returns {BeltPathCell}
     */
    toPathCell() {
        return new BeltPathCell({
            tileX: this.x,
            tileY: this.y,
            sideIn: Direction.invert(this.incoming),
            sideOut: this.direction,
            inLevel: this.inLevel,
            outLevel: this.outLevel,
        });
    }
}

/**
 * An end of a line that meets neither a port nor another belt.
 */
export class BeltLooseEndEntry {

    /**
     * @param {BeltEntry} belt
     * @param {boolean} isTail - whether items would leave by it
     */
    constructor(belt, isTail) {
        this.belt = belt;
        this.isTail = isTail;
        if (isTail) {
            this.side = belt.direction;
            this.level = belt.outLevel;
        } else {
            this.side = Direction.invert(belt.incoming);
            this.level = belt.inLevel;
        }
    }

    /**
     * @returns {Point} its circle's center, in tile pixels
     */
    getLocalPoint() {
        return getLooseEndPoint(this.belt.shape, this.isTail);
    }

    /**
     * @param {BeltLooseEndEntry} other
     * @returns {boolean} whether both are the same end of the same belt
     */
    isSameEnd(other) {
        return this.belt.id === other.belt.id && this.isTail === other.isTail;
    }

    /**
     * @param {Point} point - in world pixels
     * @returns {number}
     */
    getDistanceTo(point) {
        const local = this.getLocalPoint();
        return Math.hypot(this.belt.x * TILE_SIZE + local.x - point.x, this.belt.y * TILE_SIZE + local.y - point.y);
    }
}

/**
 * The cells of one belt line, upstream first.
 */
class BeltLineEntry {

    /**
     * @param {BeltEntry[]} belts
     * @param {boolean} isLoop - the last belt is the parent of the first
     * @param {boolean} isHeadConnected - to a port
     * @param {boolean} isTailConnected
     */
    constructor(belts, isLoop, isHeadConnected, isTailConnected) {
        this.belts = belts;
        this.isLoop = isLoop;
        this.isHeadConnected = isHeadConnected;
        this.isTailConnected = isTailConnected;
    }

    /**
     * @returns {boolean} whether a port says which way the line runs
     */
    get isDirected() {
        return this.isHeadConnected || this.isTailConnected;
    }

    /**
     * @returns {boolean}
     */
    get isHeadLoose() {
        return !this.isLoop && !this.isHeadConnected;
    }

    /**
     * @returns {boolean}
     */
    get isTailLoose() {
        return !this.isLoop && !this.isTailConnected;
    }
}

/**
 * Every cached belt across the levels, the line each belongs to, and which carry a chevron. A line
 * runs from parent to child across chunks and levels, so a change anywhere along it is resolved
 * once per frame, on flush, rather than per belt as a chunk loads.
 */
export class BeltCache {

    /**
     * @param {function(): void} onLinesChange - called after a flush that changed any line
     */
    constructor(onLinesChange) {
        this._onLinesChange = onLinesChange;
        /**
         * Where the ports the lines meet are looked up, null until init.
         * @type {ObjectsView|null}
         */
        this._objects = null;
        /**
         * @type {Map<number, BeltLooseEndEntry[]>}
         */
        this._looseEndsByBeltId = new Map();
        /**
         * The loose ends a line being drawn carries on from, drawn without their circle.
         * @type {BeltLooseEndEntry[]}
         */
        this._hiddenLooseEnds = [];
        /**
         * @type {Map<number, BeltEntry>}
         */
        this._belts = new Map();
        /**
         * @type {Map<number, Set<BeltEntry>>}
         */
        this._beltsByTileKey = new Map();
        /**
         * The belts whose line changed since the last flush.
         * @type {Set<number>}
         */
        this._staleIds = new Set();
        /**
         * @type {Set<number>}
         */
        this._chevronIds = new Set();
        /**
         * @type {Map<LaneLevel, BeltDrawLayer>}
         */
        this._layers = new Map();
        /**
         * The placement a tool previews, null before the first.
         * @type {PlacementPreviewView|null}
         */
        this._preview = null;
    }

    /**
     * @param {ObjectsView} objects
     * @returns {void}
     */
    init(objects) {
        this._objects = objects;
    }

    /**
     * @param {LaneLevel} level
     * @param {BeltDrawLayer} layer
     * @returns {void}
     */
    addLayer(level, layer) {
        this._layers.set(level, layer);
    }

    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @param {BeltType} type
     * @returns {void}
     */
    add(id, x, y, direction, type) {
        const belt = new BeltEntry(id, x, y, direction, type);
        this._belts.set(id, belt);
        getOrAdd(this._beltsByTileKey, tileKeyAt(x, y), () => new Set()).add(belt);
        this._getLayerByBelt(belt).addBelt(belt);
        this._markAround(belt);
    }

    /**
     * @param {number} id
     * @returns {void}
     */
    remove(id) {
        const belt = this._belts.get(id);
        if (belt === undefined) {
            return;
        }
        this._belts.delete(id);
        this._chevronIds.delete(id);
        this._looseEndsByBeltId.delete(id);
        this._staleIds.delete(id);
        removeFromGroup(this._beltsByTileKey, tileKeyAt(belt.x, belt.y), belt);
        this._getLayerByBelt(belt).removeBelt(belt);
        this._markAround(belt);
    }

    /**
     * Hides the belts a previewed placement would replace.
     * @param {PlacementPreviewView} preview
     * @returns {void}
     */
    setPreview(preview) {
        this._markPreviewStale();
        this._preview = preview;
        this._markPreviewStale();
    }

    /**
     * @param {BeltEntry} belt
     * @returns {boolean}
     */
    isReplacedByPreview(belt) {
        return this._preview !== null && this._preview.isReplacedById(belt.id);
    }

    /**
     * Redraws every belt the preview hides.
     * @private
     * @returns {void}
     */
    _markPreviewStale() {
        if (this._preview === null) {
            return;
        }
        for (const id of this._preview.getReplacedIds()) {
            const belt = this._belts.get(id);
            if (belt !== undefined) {
                this._getLayerByBelt(belt).markBeltStale(belt);
            }
        }
    }

    /**
     * The belt under a world point: the topmost whose band covers it, else the nearest in reach; a
     * buried belt is never under it.
     * @param {Point|null} point
     * @returns {BeltEntry|null}
     */
    getBeltAtOrNull(point) {
        if (point === null) {
            return null;
        }
        const tileX = Math.floor(point.x / TILE_SIZE);
        const tileY = Math.floor(point.y / TILE_SIZE);
        const localPoint = {x: point.x - tileX * TILE_SIZE, y: point.y - tileY * TILE_SIZE};
        let nearest = null;
        let nearestDistance = LINE_HOVER_REACH;
        let covering = null;
        for (const belt of this._getBeltsAt(tileX, tileY)) {
            if (isBeltBuried(belt)) {
                continue;
            }
            const line = getBeltLine(belt.shape);
            const distance = Math.min(
                getDistanceToSegment(localPoint, line.start, line.center),
                getDistanceToSegment(localPoint, line.center, line.end),
            );
            if (distance <= BELT_COVER_REACH && (covering === null || isBeltAbove(belt, covering))) {
                covering = belt;
            }
            if (distance <= nearestDistance) {
                nearest = belt;
                nearestDistance = distance;
            }
        }
        if (covering !== null) {
            return covering;
        }
        return nearest;
    }

    /**
     * Draws these belts bold and every other one plain.
     * @param {BeltEntry[]} belts
     * @returns {void}
     */
    showBold(belts) {
        for (const layer of this._layers.values()) {
            layer.showBold(belts.filter(belt => this._getLayerByBelt(belt) === layer));
        }
    }

    /**
     * @param {number} id
     * @returns {boolean}
     */
    hasChevron(id) {
        return this._chevronIds.has(id);
    }

    /**
     * Re-resolves the chevrons of every line a change touched since the last flush, and marks the
     * belts it redrew stale in their layers.
     * @returns {void}
     */
    flush() {
        const resolvedIds = new Set();
        const hasChanged = this._staleIds.size > 0;
        for (const id of this._staleIds) {
            if (this._belts.has(id) && !resolvedIds.has(id)) {
                const line = this.getLineByBelt(this._belts.get(id));
                let chevronIndices = new Set();
                if (line.isDirected) {
                    chevronIndices = new Set(getChevronCellIndices(line.belts.map(belt => belt.direction)));
                }
                for (const [index, belt] of line.belts.entries()) {
                    resolvedIds.add(belt.id);
                    if (chevronIndices.has(index)) {
                        this._chevronIds.add(belt.id);
                    } else {
                        this._chevronIds.delete(belt.id);
                    }
                    this._looseEndsByBeltId.set(belt.id, []);
                    this._getLayerByBelt(belt).markBeltStale(belt);
                }
                this._addLooseEnds(line);
            }
        }
        this._staleIds.clear();
        if (hasChanged) {
            this._onLinesChange();
        }
    }

    /**
     * @param {BeltLineEntry} line
     * @returns {void}
     * @private
     */
    _addLooseEnds(line) {
        const head = line.belts[0];
        const tail = line.belts[line.belts.length - 1];
        if (line.isHeadLoose && head.inLevel >= LANE_LEVEL_SURFACE) {
            this._looseEndsByBeltId.get(head.id).push(new BeltLooseEndEntry(head, false));
        }
        if (line.isTailLoose && tail.outLevel >= LANE_LEVEL_SURFACE) {
            this._looseEndsByBeltId.get(tail.id).push(new BeltLooseEndEntry(tail, true));
        }
    }

    /**
     * @param {number} id
     * @returns {BeltLooseEndEntry[]}
     */
    getLooseEndsByBeltId(id) {
        const ends = this._looseEndsByBeltId.get(id);
        if (ends === undefined) {
            return [];
        }
        return ends;
    }

    /**
     * The loose ends of a belt that show their circle.
     * @param {number} id
     * @returns {BeltLooseEndEntry[]}
     */
    getShownLooseEndsByBeltId(id) {
        return this.getLooseEndsByBeltId(id).filter(end => !this._hiddenLooseEnds.some(hidden => hidden.isSameEnd(end)));
    }

    /**
     * Hides the circles of these loose ends and shows the rest.
     * @param {BeltLooseEndEntry[]} ends
     * @returns {void}
     */
    hideLooseEnds(ends) {
        const changedEnds = [...this._hiddenLooseEnds, ...ends];
        this._hiddenLooseEnds = ends;
        for (const {belt} of changedEnds) {
            if (this._belts.has(belt.id)) {
                this._getLayerByBelt(belt).markBeltStale(belt);
            }
        }
    }

    /**
     * The loose end whose circle is under a world point, or null.
     * @param {Point|null} point
     * @returns {BeltLooseEndEntry|null}
     */
    getLooseEndAtOrNull(point) {
        if (point === null) {
            return null;
        }
        const nearest = this.getLooseEndOnTileOrNull(Math.floor(point.x / TILE_SIZE), Math.floor(point.y / TILE_SIZE), point);
        if (nearest === null || nearest.getDistanceTo(point) > LOOSE_END_REACH) {
            return null;
        }
        return nearest;
    }

    /**
     * The loose end of a belt on a tile nearest a world point, or null.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Point} point
     * @returns {BeltLooseEndEntry|null}
     */
    getLooseEndOnTileOrNull(tileX, tileY, point) {
        return getNearestLooseEndOrNull(this._getLooseEndsAt(tileX, tileY), point);
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {BeltLooseEndEntry[]}
     * @private
     */
    _getLooseEndsAt(tileX, tileY) {
        return Array.from(this._getBeltsAt(tileX, tileY)).flatMap(belt => this.getLooseEndsByBeltId(belt.id));
    }

    /**
     * What the port on a tile's side says about items crossing it.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} side
     * @returns {BeltFlow}
     */
    getPortFlowAt(tileX, tileY, side) {
        const producer = this._objects.getOutputPortAtOrNull(tileX, tileY, Direction.invert(side));
        if (isPortForBelts(producer)) {
            return BELT_FLOW_SOURCE;
        }
        const consumer = this._objects.getInputPortAtOrNull(tileX + Direction.dx(side), tileY + Direction.dy(side), side);
        if (isPortForBelts(consumer)) {
            return BELT_FLOW_SINK;
        }
        return BELT_FLOW_UNKNOWN;
    }

    /**
     * What a loose end says about items crossing it: the way its line runs, once a port says so.
     * @param {BeltLooseEndEntry} end
     * @returns {BeltFlow}
     */
    getFlowByLooseEnd(end) {
        if (!this.getLineByBelt(end.belt).isDirected) {
            return BELT_FLOW_UNKNOWN;
        }
        if (end.isTail) {
            return BELT_FLOW_SOURCE;
        }
        return BELT_FLOW_SINK;
    }

    /**
     * What stands across a tile's side at a level, a port or another line's end, says about items crossing it.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} side
     * @param {LaneLevel} level
     * @returns {BeltFlow}
     */
    getFlowAcross(tileX, tileY, side, level) {
        const facingEnd = this._getLooseEndsAt(tileX + Direction.dx(side), tileY + Direction.dy(side))
            .find(end => end.side === Direction.invert(side) && end.level === level);
        if (facingEnd !== undefined) {
            return this.getFlowByLooseEnd(facingEnd);
        }
        if (level !== LANE_LEVEL_SURFACE) {
            return BELT_FLOW_UNKNOWN;
        }
        return this.getPortFlowAt(tileX, tileY, side);
    }

    /**
     * Re-resolves the lines that end at an object's ports on the next flush.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    markAtPorts(entry) {
        const {type, direction} = entry.data;
        for (const port of type.inputPorts) {
            const edge = portAt(port, entry.tileX, entry.tileY, direction);
            this._markAt(edge.x - Direction.dx(edge.direction), edge.y - Direction.dy(edge.direction));
        }
        for (const port of type.outputPorts) {
            const edge = portAt(port, entry.tileX, entry.tileY, direction);
            this._markAt(edge.x, edge.y);
        }
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     * @private
     */
    _markAt(tileX, tileY) {
        for (const belt of this._getBeltsAt(tileX, tileY)) {
            this._staleIds.add(belt.id);
        }
    }

    /**
     * The belt on a tile that draws at a level, or null.
     * @param {number} tileX
     * @param {number} tileY
     * @param {LaneLevel} level
     * @returns {BeltEntry|null}
     */
    getBeltByLevelAtOrNull(tileX, tileY, level) {
        for (const belt of this._getBeltsAt(tileX, tileY)) {
            if (getDrawLevelByBeltKind(belt.type) === level) {
                return belt;
            }
        }
        return null;
    }

    /**
     * Marks the belt and every belt beside it stale: each may have gained or lost a parent or child.
     * @param {BeltEntry} belt
     * @private
     */
    _markAround(belt) {
        this._staleIds.add(belt.id);
        for (const side of DIRECTIONS) {
            this._markAt(belt.x + Direction.dx(side), belt.y + Direction.dy(side));
        }
    }

    /**
     * The line through a belt: up its parents to the head, then down its children to the tail.
     * @param {BeltEntry} belt
     * @returns {BeltLineEntry}
     */
    getLineByBelt(belt) {
        let head = belt;
        for (let parent = this._getParentOrNull(head); parent !== null; parent = this._getParentOrNull(head)) {
            if (parent === belt) {
                return new BeltLineEntry(this._collectDownstream(belt), true, false, false);
            }
            head = parent;
        }
        const belts = this._collectDownstream(head);
        const tail = belts[belts.length - 1];
        const isHeadConnected = head.inLevel === LANE_LEVEL_SURFACE
            && this.getPortFlowAt(head.x, head.y, Direction.invert(head.incoming)) === BELT_FLOW_SOURCE;
        const isTailConnected = tail.outLevel === LANE_LEVEL_SURFACE
            && this.getPortFlowAt(tail.x, tail.y, tail.direction) === BELT_FLOW_SINK;
        return new BeltLineEntry(belts, false, isHeadConnected, isTailConnected);
    }

    /**
     * The belt and its children in order, stopping at the tail or back at the belt.
     * @param {BeltEntry} first
     * @returns {BeltEntry[]}
     * @private
     */
    _collectDownstream(first) {
        const belts = [first];
        for (let child = this._getChildOrNull(first); child !== null && child !== first; child = this._getChildOrNull(child)) {
            belts.push(child);
        }
        return belts;
    }

    /**
     * The belt handing this one flow: behind its incoming travel, facing along it, leaving at the
     * level this one enters at.
     * @param {BeltEntry} belt
     * @returns {BeltEntry|null}
     * @private
     */
    _getParentOrNull(belt) {
        const tileX = belt.x - Direction.dx(belt.incoming);
        const tileY = belt.y - Direction.dy(belt.incoming);
        for (const candidate of this._getBeltsAt(tileX, tileY)) {
            if (candidate.direction === belt.incoming && candidate.outLevel === belt.inLevel) {
                return candidate;
            }
        }
        return null;
    }

    /**
     * The belt this one hands flow to: the one ahead whose parent it is.
     * @param {BeltEntry} belt
     * @returns {BeltEntry|null}
     * @private
     */
    _getChildOrNull(belt) {
        const tileX = belt.x + Direction.dx(belt.direction);
        const tileY = belt.y + Direction.dy(belt.direction);
        for (const candidate of this._getBeltsAt(tileX, tileY)) {
            if (this._getParentOrNull(candidate) === belt) {
                return candidate;
            }
        }
        return null;
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {Iterable<BeltEntry>}
     * @private
     */
    _getBeltsAt(tileX, tileY) {
        const belts = this._beltsByTileKey.get(tileKeyAt(tileX, tileY));
        if (belts === undefined) {
            return [];
        }
        return belts;
    }

    /**
     * @param {BeltEntry} belt
     * @returns {BeltDrawLayer}
     * @private
     */
    _getLayerByBelt(belt) {
        return this._layers.get(getDrawLevelByBeltKind(belt.type));
    }
}

/**
 * @param {BeltLooseEndEntry[]} ends
 * @param {Point} point
 * @returns {BeltLooseEndEntry|null}
 */
function getNearestLooseEndOrNull(ends, point) {
    let nearest = null;
    for (const end of ends) {
        if (nearest === null || end.getDistanceTo(point) < nearest.getDistanceTo(point)) {
            nearest = end;
        }
    }
    return nearest;
}

/**
 * Whether a port is one a line ends at.
 * @param {PortMatch|null} match
 * @returns {boolean}
 */
function isPortForBelts(match) {
    return match !== null
        && !isBeltType(match.entry.data.type)
        && isPortConnecting(match.port, match.entry.data.type, BeltType.inputPorts[0], BeltType);
}

/**
 * Whether one belt draws above another.
 * @param {BeltEntry} belt
 * @param {BeltEntry} other
 * @returns {boolean}
 */
function isBeltAbove(belt, other) {
    return getDrawLevelByBeltKind(belt.type) > getDrawLevelByBeltKind(other.type);
}

/**
 * Whether a belt runs underground at both ends.
 * @param {BeltEntry} belt
 * @returns {boolean}
 */
function isBeltBuried(belt) {
    return getDrawLevelByBeltKind(belt.type) < LANE_LEVEL_SURFACE;
}
