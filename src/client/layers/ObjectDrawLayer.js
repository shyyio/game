import {AbstractChunkedDrawLayer} from "@/client/layers/AbstractChunkedDrawLayer.js";
import {TILE_SIZE} from "@/client/constants.js";
import {tinted} from "@/client/contrast.js";
import {chunkKeyAt, chunkOrigin, getOrAdd, removeFromGroup} from "@/common/util.js";
import {Direction} from "@/common/constants.js";
import {BODY_FILL, BODY_STROKE} from "@/common/schematicPalette.js";
import {ObjectClientEntry} from "@/client/state/ObjectsState.js";
import {addFaceArt, getObjectCenter, turnOffset} from "@/client/layers/objectArtPlacement.js";
import {StampBatch} from "@/client/stamps/StampMesh.js";
import {StampQuadEntry} from "@/client/stamps/StampArt.js";
import {collectConnectedPads, getPadArtName, getBodyRect, getFaceArtNameOrNull, getUprightArtName, shouldFlipPadCodes} from "@/client/schematic/objectSymbols.js";

// A tile and the four beside it.
const NEIGHBORHOOD_OFFSETS = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];

// How wide a conveyor's line draws in map mode, in world pixels.
const MAP_LINE_WIDTH = TILE_SIZE / 4;
// How far off a line-drawn object's line, in world pixels, the pointer still counts as on it.
export const LINE_HOVER_REACH = 10;
const BOLD_SUFFIX = "-bold";
const CONTINUED_SUFFIX = "-continued";
// How much of a fluid's color its wash keeps.
const WASH_STRENGTH = 0.4;
const WHITE_CHANNEL = 0xff;

/**
 * A color washed out toward white, for a fill that tints what lies under it.
 * @param {number} color
 * @returns {number}
 */
export function getWashedColor(color) {
    let washed = 0;
    for (const shift of [16, 8, 0]) {
        const channel = (color >> shift) & WHITE_CHANNEL;
        washed |= Math.round(WHITE_CHANNEL + (channel - WHITE_CHANNEL) * WASH_STRENGTH) << shift;
    }
    return washed;
}

/**
 * The hovered look of a line-drawn texture: its lines stroked bold.
 * @param {string} textureName
 * @returns {string}
 */
export function getBoldTextureName(textureName) {
    return `${textureName}${BOLD_SUFFIX}`;
}

/**
 * A line-drawn texture while a drawn line carries on from it: without its loose end's circle.
 * @param {string} textureName
 * @returns {string}
 */
export function getContinuedTextureName(textureName) {
    return `${textureName}${CONTINUED_SUFFIX}`;
}

/**
 * @param {Point} point
 * @param {Point} from
 * @param {Point} to
 * @returns {number}
 */
export function getDistanceToSegment(point, from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    let t = 0;
    if (lengthSquared > 0) {
        t = Math.min(Math.max(((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared, 0), 1);
    }
    return Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy);
}

/**
 * Whether a world point lies within hover reach of an object's line paths; a one-point path is a
 * dot.
 * @param {Point} point
 * @param {number} tileX - the origin tile the paths are measured from
 * @param {number} tileY
 * @param {Point[][]} paths - in tiles from the origin tile's center
 * @returns {boolean}
 */
export function isPointOnLine(point, tileX, tileY, paths) {
    const toWorld = vertex => ({x: (tileX + 0.5 + vertex.x) * TILE_SIZE, y: (tileY + 0.5 + vertex.y) * TILE_SIZE});
    for (const path of paths) {
        const vertices = path.map(toWorld);
        if (vertices.length === 1 && getDistanceToSegment(point, vertices[0], vertices[0]) <= LINE_HOVER_REACH) {
            return true;
        }
        for (let i = 1; i < vertices.length; i += 1) {
            if (getDistanceToSegment(point, vertices[i - 1], vertices[i]) <= LINE_HOVER_REACH) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Adds a tile's map-mode line, from its center to each side's edge; a tile joined on no side adds a
 * dot.
 * @param {Graphics} graphics
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction[]} sides
 * @returns {void}
 */
export function traceMapLine(graphics, tileX, tileY, sides) {
    const centerX = (tileX + 0.5) * TILE_SIZE;
    const centerY = (tileY + 0.5) * TILE_SIZE;
    const halfWidth = MAP_LINE_WIDTH / 2;
    if (sides.length === 0) {
        graphics.rect(centerX - halfWidth, centerY - halfWidth, MAP_LINE_WIDTH, MAP_LINE_WIDTH);
        return;
    }
    for (const side of sides) {
        const endX = centerX + Direction.dx(side) * TILE_SIZE / 2;
        const endY = centerY + Direction.dy(side) * TILE_SIZE / 2;
        // Each leg covers the center square, which fills a turn's corner.
        const left = Math.min(centerX - halfWidth, endX - Math.abs(Direction.dy(side)) * halfWidth);
        const top = Math.min(centerY - halfWidth, endY - Math.abs(Direction.dx(side)) * halfWidth);
        const right = Math.max(centerX + halfWidth, endX + Math.abs(Direction.dy(side)) * halfWidth);
        const bottom = Math.max(centerY + halfWidth, endY + Math.abs(Direction.dx(side)) * halfWidth);
        graphics.rect(left, top, right - left, bottom - top);
    }
}

/**
 * A connected port's flooded pad on a placed object.
 */
class PlacedPadEntry {

    /**
     * @param {string} artName
     * @param {Point} offset - from the object's center, facing up
     */
    constructor(artName, offset) {
        this.artName = artName;
        this.offset = offset;
    }
}

/**
 * One placed object as this layer draws it.
 */
class PlacedObjectEntry {

    /**
     * @param {number} id
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     */
    constructor(id, tileX, tileY, direction) {
        this.id = id;
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
        /**
         * @type {string}
         */
        this.artName = "";
        /**
         * @type {string|null}
         */
        this.faceArtName = null;
        /**
         * @type {PlacedPadEntry[]}
         */
        this.pads = [];
        /**
         * @type {BodyFill|null}
         */
        this.bodyFill = null;
    }
}

/**
 * Draws one object type's placed objects off the shared cache, each chunk's as one mesh.
 */
export class ObjectDrawLayer extends AbstractChunkedDrawLayer {

    /**
     * @param {ObjectType} type
     */
    constructor(type) {
        super();
        this._type = type;
        /**
         * @type {Map<number, PlacedObjectEntry>}
         */
        this._objects = new Map();
        /**
         * @type {Map<number, Set<PlacedObjectEntry>>}
         */
        this._chunkObjects = new Map();
        /**
         * @type {Set<number>}
         */
        this._boldIds = new Set();
    }

    get layerIndex() {
        return this._type.drawLayerIndex;
    }

    /**
     * Mirrors a set entry of this layer's type.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheSet(entry) {
        if (!(entry.data instanceof ObjectClientEntry)) {
            return;
        }
        if (entry.data.type === this._type) {
            this._removeObject(entry.id);
            this._addObject(new PlacedObjectEntry(entry.id, entry.tileX, entry.tileY, entry.data.direction));
        }
        this._rebuildAround([entry]);
        if (entry.data.type === this._type) {
            // Mounting draws the chunk, so the object's art is resolved first.
            this._memberAdded(chunkKeyAt(entry.tileX, entry.tileY));
        }
    }

    /**
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheRemove(entry) {
        this._removeObject(entry.id);
        if (!(entry.data instanceof ObjectClientEntry)) {
            return;
        }
        this._rebuildAround([entry]);
    }

    /**
     * Draws these objects of this layer bold and the rest plain.
     * @param {number[]} ids
     * @returns {void}
     */
    showBold(ids) {
        const previousIds = this._boldIds;
        this._boldIds = new Set(ids);
        for (const id of previousIds) {
            if (!this._boldIds.has(id) && this._objects.has(id)) {
                this._rebuild(this.cache.get(id));
            }
        }
        for (const id of this._boldIds) {
            if (!previousIds.has(id)) {
                this._rebuild(this.cache.get(id));
            }
        }
    }

    /**
     * Re-resolves a patched entry's state-dependent art.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheUpdate(entry) {
        if (!(entry.data instanceof ObjectClientEntry) || entry.data.type !== this._type) {
            return;
        }
        this._rebuild(entry);
    }

    /**
     * Re-resolves this layer's objects on and beside what either preview places or replaces.
     * @param {PlacementPreviewView} previous
     * @param {PlacementPreviewView} preview
     * @returns {void}
     */
    onCachePreviewChange(previous, preview) {
        if (this._objects.size === 0) {
            return;
        }
        this._rebuildAround([...previous.getPlacedEntries(), ...preview.getPlacedEntries(), ...previous.getReplacedEntries(), ...preview.getReplacedEntries()]);
    }

    /**
     * Re-resolves the art and pads of this layer's objects on and beside the entries' cells,
     * whose look may follow what stands beside them.
     * @param {(CacheEntry|ObjectPreviewEntry)[]} entries
     * @private
     */
    _rebuildAround(entries) {
        for (const neighbor of this._collectNeighbors(entries)) {
            this._rebuild(neighbor);
        }
    }

    /**
     * This layer's placed objects on and beside the entries' cells, each once.
     * @param {(CacheEntry|ObjectPreviewEntry)[]} entries
     * @returns {CacheEntry[]}
     * @private
     */
    _collectNeighbors(entries) {
        const neighbors = new Map();
        for (const cell of entries.flatMap(entry => entry.cells)) {
            for (const [offsetX, offsetY] of NEIGHBORHOOD_OFFSETS) {
                for (const neighbor of this.cache.getObjectsAt(cell.x + offsetX, cell.y + offsetY, this._type.positionLayer)) {
                    if (neighbor.data.type === this._type) {
                        neighbors.set(neighbor.id, neighbor);
                    }
                }
            }
        }
        return Array.from(neighbors.values());
    }

    /**
     * Re-resolves one object's art, body fill and the flooded pads of its connected ports.
     * @param {CacheEntry} entry
     * @private
     */
    _rebuild(entry) {
        const placed = this._objects.get(entry.id);
        if (placed === undefined) {
            return;
        }
        const type = this._type;
        const {direction} = placed;
        const artName = type.getTextureNameAt(this.cache.getPreviewView(), entry.tileX, entry.tileY, direction, entry.data);
        placed.artName = getUprightArtName(this.stampCache, artName, direction);
        if (this._boldIds.has(entry.id)) {
            placed.artName = getBoldTextureName(placed.artName);
        }
        placed.faceArtName = getFaceArtNameOrNull(this.stampCache, artName, direction);
        placed.bodyFill = type.getBodyFillOrNull(entry.data);
        placed.pads = [];
        if (this._hasPads()) {
            const art = this.stampCache.get(placed.artName);
            for (const {pad, isFluid} of collectConnectedPads(this.cache.getPreviewView(), entry)) {
                placed.pads.push(new PlacedPadEntry(
                    getPadArtName(type, pad.port, isFluid, shouldFlipPadCodes(direction)),
                    {
                        x: pad.frame.x + (pad.frame.width - art.width) / 2,
                        y: pad.frame.y + (pad.frame.height - art.height) / 2,
                    },
                ));
            }
        }
        this._dirtyChunks.add(chunkKeyAt(placed.tileX, placed.tileY));
    }

    /**
     * Whether this type draws as a symbol whose ports carry pads.
     * @returns {boolean}
     * @private
     */
    _hasPads() {
        const ports = this._type.inputPorts.concat(this._type.outputPorts);
        return ports.length > 0 && this.stampCache.hasArt(getPadArtName(this._type, ports[0], false, false));
    }

    /**
     * @param {PlacedObjectEntry} placed
     * @returns {void}
     * @private
     */
    _addObject(placed) {
        this._objects.set(placed.id, placed);
        getOrAdd(this._chunkObjects, chunkKeyAt(placed.tileX, placed.tileY), () => new Set()).add(placed);
    }

    /**
     * @param {number} id
     * @returns {void}
     * @private
     */
    _removeObject(id) {
        const placed = this._objects.get(id);
        if (placed === undefined) {
            return;
        }
        this._objects.delete(id);
        this._boldIds.delete(id);
        const chunkKey = chunkKeyAt(placed.tileX, placed.tileY);
        removeFromGroup(this._chunkObjects, chunkKey, placed);
        this._memberRemoved(chunkKey, !this._chunkObjects.has(chunkKey));
    }

    /**
     * The objects a chunk holds, less those a tool's preview would replace.
     * @param {number} chunkKey
     * @returns {PlacedObjectEntry[]}
     * @private
     */
    _getDrawnObjectsByChunkKey(chunkKey) {
        const preview = this.cache.getPreviewView();
        return Array.from(this._chunkObjects.get(chunkKey)).filter(placed => !preview.isReplacedById(placed.id));
    }

    /**
     * @param {number} chunkKey
     * @returns {void}
     */
    _rebuildChunkSprites(chunkKey) {
        this._dirtyChunks.delete(chunkKey);
        const batch = new StampBatch();
        const origin = chunkOrigin(chunkKey);
        for (const placed of this._getDrawnObjectsByChunkKey(chunkKey)) {
            this._addPlacedArt(batch, placed, getObjectCenter(
                this._type,
                placed.tileX - origin.x,
                placed.tileY - origin.y,
                placed.direction,
            ));
        }
        this._showStamps(chunkKey, batch);
    }

    /**
     * @param {StampBatch} batch
     * @param {PlacedObjectEntry} placed
     * @param {Point} center - from the chunk's corner
     * @returns {void}
     * @private
     */
    _addPlacedArt(batch, placed, center) {
        const {direction} = placed;
        const art = this.stampCache.get(placed.artName);
        for (const [index, quad] of art.quads.entries()) {
            batch.addQuad(quad, center.x, center.y, direction);
            // The fill lies on the body, under its outline.
            if (index === 0 && placed.bodyFill !== null) {
                batch.addQuad(this._createBodyFillQuad(placed.bodyFill, art), center.x, center.y, direction);
            }
        }
        addFaceArt({
            batch,
            stampCache: this.stampCache,
            faceArtName: placed.faceArtName,
            type: this._type,
            direction,
            center,
        });
        for (const pad of placed.pads) {
            const offset = turnOffset(pad.offset, direction);
            batch.addArt(this.stampCache.get(pad.artName), center.x + offset.x, center.y + offset.y, direction);
        }
    }

    /**
     * How full an object is: its color washed out and multiplied over the body, up from the bottom.
     * @param {BodyFill} fill
     * @param {StampArt} art
     * @returns {StampQuadEntry}
     * @private
     */
    _createBodyFillQuad(fill, art) {
        const body = getBodyRect(this._type);
        const height = (body.bottom - body.top) * Math.min(fill.fraction, 1);
        return new StampQuadEntry({
            centerX: (body.left + body.right - art.width) / 2,
            centerY: body.bottom - (height + art.height) / 2,
            halfWidth: (body.right - body.left) / 2,
            halfHeight: height / 2,
            turn: 0,
            color: tinted(getWashedColor(fill.color), BODY_FILL.color),
            frame: this.stampCache.solidFrame,
        });
    }

    /**
     * Draws every object in the chunk into its pooled Graphics: a line where its type draws one,
     * otherwise every tile of its footprint.
     * @param {number} chunkKey
     * @param {Graphics} graphics
     * @returns {void}
     */
    _drawChunkGeometry(chunkKey, graphics) {
        let color = BODY_STROKE.color;
        if (this._type.mapColor !== null) {
            color = this._type.mapColor.color;
        }
        for (const placed of this._getDrawnObjectsByChunkKey(chunkKey)) {
            const sides = this._getLineSidesByPlaced(placed);
            if (sides !== null) {
                traceMapLine(graphics, placed.tileX, placed.tileY, sides);
            } else {
                for (const cell of this._type.geometry.getTilesByDirection(placed.direction)) {
                    graphics.rect(
                        (placed.tileX + cell.x) * TILE_SIZE,
                        (placed.tileY + cell.y) * TILE_SIZE,
                        TILE_SIZE,
                        TILE_SIZE,
                    );
                }
            }
        }
        graphics.fill(color);
    }

    /**
     * @param {PlacedObjectEntry} placed
     * @returns {Direction[]|null}
     * @private
     */
    _getLineSidesByPlaced(placed) {
        return this._type.getLineSidesAt(this.cache.getPreviewView(), placed.tileX, placed.tileY, placed.direction, this.cache.get(placed.id).data);
    }
}
