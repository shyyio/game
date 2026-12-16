import {
    DIRECTIONS,
    Direction,
    LINE_HOVER_REACH,
    TILE_SIZE,
    getDistanceToSegment,
    tileKeyAt,
    getOrAdd,
    removeFromGroup,
} from "@spup/sdk/client";
import {LANE_LEVEL_SURFACE} from "@spup/sdk";
import {getBeltKindEntryByKind, getDrawLevelByBeltKind, getBeltShape} from "../common/constants.js";
import {getBeltTypeByKind} from "../common/objectTypes.js";
import {collectPreviewIncomings} from "../common/geometry.js";
import {getChevronCellIndices} from "./beltChevrons.js";
import {getBeltLine, ELEVATED_HALO_WIDTH} from "./beltArt.js";

// Within an elevated belt's paper band, the belt drawn on top is the one the pointer is on.
const BELT_COVER_REACH = ELEVATED_HALO_WIDTH / 2;

/**
 * One cached belt cell.
 */
export class BeltEntry {

    /**
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @param {Direction} incoming - the way items travel as they enter the belt
     * @param {BeltType} type
     */
    constructor(id, x, y, direction, incoming, type) {
        const kindEntry = getBeltKindEntryByKind(type);
        this.id = id;
        this.x = x;
        this.y = y;
        this.direction = direction;
        this.incoming = incoming;
        this.type = type;
        this.inLevel = kindEntry.inLevel;
        this.outLevel = kindEntry.outLevel;
        this.mapColor = getBeltTypeByKind(type).mapColor;
    }
}

/**
 * The cells of one belt line, upstream first.
 */
class BeltLineEntry {

    /**
     * @param {BeltEntry[]} belts
     * @param {boolean} isLoop - the last belt is the parent of the first
     */
    constructor(belts, isLoop) {
        this.belts = belts;
        this.isLoop = isLoop;
    }
}

/**
 * Every cached belt across the levels, the line each belongs to, and which carry a chevron. A line
 * runs from parent to child across chunks and levels, so a change anywhere along it is resolved
 * once per frame, on flush, rather than per belt as a chunk loads.
 */
export class BeltCache {

    constructor() {
        /**
         * @type {Map<number, BeltEntry>}
         */
        this._belts = new Map();
        /**
         * @type {Map<number, Set<BeltEntry>>}
         */
        this._beltsByTileKey = new Map();
        /**
         * The edge each belt's parent hands it flow over, in the belt's own frame; lane geometry may
         * land before the belt is cached.
         * @type {Map<number, Direction>}
         */
        this._parentEdges = new Map();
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
         * The way items will enter each belt a tool's preview rebends.
         * @type {Map<number, Direction>}
         */
        this._previewIncomings = new Map();
        /**
         * The placement a tool previews, null before the first.
         * @type {PlacementPreviewView|null}
         */
        this._preview = null;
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
     * Caches a belt, bent by the edge its lane already reported.
     * @param {number} id
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @param {BeltType} type
     * @returns {void}
     */
    add(id, x, y, direction, type) {
        let incoming = direction;
        if (this._parentEdges.has(id)) {
            incoming = Direction.toWorld(this._parentEdges.get(id), direction);
        }
        const belt = new BeltEntry(id, x, y, direction, incoming, type);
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
        this._parentEdges.delete(id);
        this._chevronIds.delete(id);
        this._staleIds.delete(id);
        removeFromGroup(this._beltsByTileKey, tileKeyAt(belt.x, belt.y), belt);
        this._getLayerByBelt(belt).removeBelt(belt);
        this._markAround(belt);
    }

    /**
     * Records the edge a belt's parent hands it flow over.
     * @param {number} id
     * @param {Direction} edge - in the belt's own frame
     * @returns {void}
     */
    setParentEdge(id, edge) {
        this._parentEdges.set(id, edge);
        const belt = this._belts.get(id);
        if (belt === undefined) {
            return;
        }
        const incoming = Direction.toWorld(edge, belt.direction);
        if (belt.incoming === incoming) {
            return;
        }
        // The old parent loses its child as the new one gains it.
        this._markAround(belt);
        belt.incoming = incoming;
        this._markAround(belt);
    }

    /**
     * Draws the belts a previewed placement would rebend as placing it will, and hides the ones it
     * would replace.
     * @param {PlacementPreviewView} preview
     * @returns {void}
     */
    setPreview(preview) {
        this._markPreviewStale();
        this._preview = preview;
        this._previewIncomings = collectPreviewIncomings(preview);
        this._markPreviewStale();
    }

    /**
     * The way items enter a belt as drawn: as the preview would bend it, else as its lane does.
     * @param {BeltEntry} belt
     * @returns {Direction}
     */
    getDrawnIncomingByBelt(belt) {
        const incoming = this._previewIncomings.get(belt.id);
        if (incoming === undefined) {
            return belt.incoming;
        }
        return incoming;
    }

    /**
     * @param {BeltEntry} belt
     * @returns {boolean}
     */
    isReplacedByPreview(belt) {
        return this._preview !== null && this._preview.isReplacedById(belt.id);
    }

    /**
     * Redraws every belt the preview bends or hides.
     * @private
     * @returns {void}
     */
    _markPreviewStale() {
        if (this._preview === null) {
            return;
        }
        const ids = [...this._previewIncomings.keys(), ...this._preview.getReplacedIds()];
        for (const id of ids) {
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
            const line = getBeltLine(getBeltShape(belt.incoming, belt.direction, belt.type));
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
     * @returns {BeltEntry|null}
     */
    getBeltByIdOrNull(id) {
        const belt = this._belts.get(id);
        if (belt === undefined) {
            return null;
        }
        return belt;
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
        for (const id of this._staleIds) {
            if (this._belts.has(id) && !resolvedIds.has(id)) {
                const line = this._collectLine(this._belts.get(id));
                const chevronIndices = new Set(getChevronCellIndices(line.belts.map(belt => belt.direction), line.isLoop));
                for (const [index, belt] of line.belts.entries()) {
                    resolvedIds.add(belt.id);
                    if (chevronIndices.has(index)) {
                        this._chevronIds.add(belt.id);
                    } else {
                        this._chevronIds.delete(belt.id);
                    }
                    this._getLayerByBelt(belt).markBeltStale(belt);
                }
            }
        }
        this._staleIds.clear();
    }

    /**
     * Marks the belt and every belt beside it stale: each may have gained or lost a parent or child.
     * @param {BeltEntry} belt
     * @private
     */
    _markAround(belt) {
        this._staleIds.add(belt.id);
        for (const side of DIRECTIONS) {
            for (const neighbor of this._getBeltsAt(belt.x + Direction.dx(side), belt.y + Direction.dy(side))) {
                this._staleIds.add(neighbor.id);
            }
        }
    }

    /**
     * The line through a belt: up its parents to the head, then down its children to the tail.
     * @param {BeltEntry} belt
     * @returns {BeltLineEntry}
     * @private
     */
    _collectLine(belt) {
        let head = belt;
        for (let parent = this._getParentOrNull(head); parent !== null; parent = this._getParentOrNull(head)) {
            if (parent === belt) {
                return new BeltLineEntry(this._collectDownstream(belt), true);
            }
            head = parent;
        }
        return new BeltLineEntry(this._collectDownstream(head), false);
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
