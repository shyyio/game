import {AbstractChunkedDrawLayer} from "@/client/layers/AbstractChunkedDrawLayer.js";
import {TILE_SIZE} from "@/client/constants.js";
import {chunkKeyAt} from "@/common/util.js";
import {Direction} from "@/common/constants.js";
import {BODY_STROKE} from "@/common/schematicPalette.js";
import {ObjectClientEntry} from "@/client/state/ObjectsState.js";
import {ObjectSprite} from "@/client/layers/ObjectSprite.js";
import {Sprite, Graphics} from "pixi.js";
import {collectConnectedPads, getPadTextureName, getBodyRect, getFaceTextureOrNull, getUprightTextureName, shouldFlipPadCodes} from "@/client/schematic/objectSymbols.js";

// A tile and the four beside it.
const NEIGHBORHOOD_OFFSETS = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];

// How wide a conveyor's line draws in map mode, in world pixels.
export const MAP_LINE_WIDTH = TILE_SIZE / 4;
// How far off a line-drawn object's line, in world pixels, the pointer still counts as on it.
export const LINE_HOVER_REACH = 10;
const BOLD_SUFFIX = "-bold";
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
 * Traces a tile's map-mode line, from its center to each side's edge; a tile joined on no side
 * traces a dot.
 * @param {Graphics} graphics
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction[]} sides
 * @returns {void}
 */
export function traceMapLine(graphics, tileX, tileY, sides) {
    const centerX = (tileX + 0.5) * TILE_SIZE;
    const centerY = (tileY + 0.5) * TILE_SIZE;
    if (sides.length === 0) {
        // A round-capped stub too short to see as a line.
        graphics.moveTo(centerX - 0.5, centerY).lineTo(centerX + 0.5, centerY);
        return;
    }
    for (const side of sides) {
        graphics.moveTo(centerX, centerY).lineTo(centerX + Direction.dx(side) * TILE_SIZE / 2, centerY + Direction.dy(side) * TILE_SIZE / 2);
    }
}

/**
 * Strokes the lines traced since the last stroke or fill, in a map color.
 * @param {Graphics} graphics
 * @param {number} color
 * @returns {void}
 */
export function strokeMapLines(graphics, color) {
    graphics.stroke({color, width: MAP_LINE_WIDTH, cap: "round"});
}

/**
 * Renders one object type's placed sprites off the shared cache: the objects state owns the
 * entries, this layer mirrors them (a pure renderer — it never writes the cache). Bespoke
 * rendering (belts) hand-rolls a layer instead.
 */
export class ObjectDrawLayer extends AbstractChunkedDrawLayer {

    /**
     * @param {ObjectType} type
     */
    constructor(type) {
        super();
        this._type = type;
        /**
         * @type {Map<number, ObjectSprite>}
         */
        this._objects = new Map();
        /**
         * @type {Map<number, Sprite[]>}
         */
        this._padSprites = new Map();
        /**
         * @type {Set<number>}
         */
        this._boldIds = new Set();
        /**
         * @type {Map<number, Graphics>}
         */
        this._bodyFills = new Map();
    }

    get layerIndex() {
        return this._type.drawLayerIndex;
    }

    /**
     * Mirrors a set entry of this layer's type into a fresh sprite.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheSet(entry) {
        if (!(entry.data instanceof ObjectClientEntry)) {
            return;
        }
        if (entry.data.type === this._type) {
            this.removeObject(entry.id);
            this.addObject(entry.id, new ObjectSprite({
                id: entry.id,
                tileX: entry.tileX,
                tileY: entry.tileY,
                direction: entry.data.direction,
                texture: this.textureCache.get(this._getTextureName(entry)),
                type: this._type,
                faceTexture: this._getFaceTextureOrNull(entry),
            }));
        }
        this._rebuildAround([entry]);
    }

    /**
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheRemove(entry) {
        this.removeObject(entry.id);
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
     * Re-resolves a patched entry's state-dependent texture.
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
     * Re-resolves the texture and pads of this layer's objects on and beside the entries' cells,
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
     * Re-resolves one object's texture and lays a flooded pad over each of its connected ports;
     * hides it while the preview replaces it.
     * @param {CacheEntry} entry
     * @private
     */
    _rebuild(entry) {
        const sprite = this._objects.get(entry.id);
        if (sprite === undefined) {
            return;
        }
        sprite.visible = !this.cache.getPreviewView().isReplacedById(entry.id);
        sprite.texture = this.textureCache.get(this._getTextureName(entry));
        sprite.faceTexture = this._getFaceTextureOrNull(entry);
        // The map line may follow the neighbors too.
        this._dirtyChunks.add(chunkKeyAt(sprite.tileX, sprite.tileY));
        this._rebuildBodyFill(entry, sprite);
        if (!this._hasPads()) {
            return;
        }
        const previous = this._padSprites.get(entry.id);
        if (previous !== undefined) {
            for (const padSprite of previous) {
                padSprite.destroy();
            }
        }
        const padSprites = [];
        for (const connected of collectConnectedPads(this.cache.getPreviewView(), entry)) {
            const pad = connected.pad;
            const padSprite = new Sprite(this.textureCache.get(getPadTextureName(this._type, pad.port, connected.isFluid, shouldFlipPadCodes(entry.data.direction))));
            padSprite.position.set(pad.frame.x - sprite.texture.width / 2, pad.frame.y - sprite.texture.height / 2);
            sprite.addChild(padSprite);
            padSprites.push(padSprite);
        }
        this._padSprites.set(entry.id, padSprites);
    }

    /**
     * Redraws one object's body fill: its color washed out and multiplied over the body, so the
     * symbol's strokes stay on top.
     * @param {CacheEntry} entry
     * @param {ObjectSprite} sprite
     * @private
     */
    _rebuildBodyFill(entry, sprite) {
        const fill = this._type.getBodyFillOrNull(entry.data);
        let graphics = this._bodyFills.get(entry.id);
        if (fill === null) {
            if (graphics !== undefined) {
                graphics.clear();
            }
            return;
        }
        if (graphics === undefined) {
            graphics = new Graphics();
            graphics.blendMode = "multiply";
            // Under the face and pads, so their strokes stay on top.
            sprite.addChildAt(graphics, 0);
            this._bodyFills.set(entry.id, graphics);
        }
        const body = getBodyRect(this._type);
        const height = (body.bottom - body.top) * Math.min(fill.fraction, 1);
        graphics.clear();
        graphics.rect(body.left - sprite.texture.width / 2, body.bottom - height - sprite.texture.height / 2, body.right - body.left, height);
        graphics.fill(getWashedColor(fill.color));
    }

    /**
     * Whether this type draws as a symbol whose ports carry pads.
     * @returns {boolean}
     * @private
     */
    _hasPads() {
        const ports = this._type.inputPorts.concat(this._type.outputPorts);
        return ports.length > 0 && this.textureCache.hasTexture(getPadTextureName(this._type, ports[0], false, false));
    }

    /**
     * @param {CacheEntry} entry
     * @returns {string} the art the object draws with, before turning its pad codes upright
     * @private
     */
    _getArtTextureName(entry) {
        return this._type.getTextureNameAt(this.cache.getPreviewView(), entry.tileX, entry.tileY, entry.data.direction, entry.data);
    }

    /**
     * @param {CacheEntry} entry
     * @returns {Texture|null}
     * @private
     */
    _getFaceTextureOrNull(entry) {
        return getFaceTextureOrNull(this.textureCache, this._getArtTextureName(entry), entry.data.direction);
    }

    /**
     * @param {CacheEntry} entry
     * @returns {string}
     * @private
     */
    _getTextureName(entry) {
        const direction = entry.data.direction;
        const textureName = getUprightTextureName(this.textureCache, this._getArtTextureName(entry), direction);
        if (this._boldIds.has(entry.id)) {
            return getBoldTextureName(textureName);
        }
        return textureName;
    }

    /**
     * @param {number} id
     * @param {Sprite} sprite
     */
    addObject(id, sprite) {
        this._objects.set(id, sprite);
        const chunkKey = chunkKeyAt(sprite.tileX, sprite.tileY);
        this._node(chunkKey).sprites.addChild(sprite);
        this._memberAdded(chunkKey);
    }

    /**
     * @param {number} id
     */
    removeObject(id) {
        const sprite = this._objects.get(id);
        if (sprite === undefined) {
            return;
        }

        const chunkKey = chunkKeyAt(sprite.tileX, sprite.tileY);
        // Scans only its own chunk's children, and detaches from its parent.
        sprite.destroy({children: true});
        this._objects.delete(id);
        this._padSprites.delete(id);
        this._bodyFills.delete(id);
        this._boldIds.delete(id);

        const node = this._chunks.get(chunkKey);
        this._memberRemoved(chunkKey, node === undefined || node.isEmpty);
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
        const preview = this.cache.getPreviewView();
        const sprites = this._chunks.get(chunkKey).spriteList.filter(sprite => !preview.isReplacedById(sprite.id));
        for (const sprite of sprites) {
            const sides = this._getLineSidesBySprite(sprite);
            if (sides !== null) {
                traceMapLine(graphics, sprite.tileX, sprite.tileY, sides);
            }
        }
        strokeMapLines(graphics, color);
        for (const sprite of sprites) {
            if (this._getLineSidesBySprite(sprite) === null) {
                for (const cell of this._type.geometry.getTilesByDirection(sprite.direction)) {
                    graphics.rect(
                        (sprite.tileX + cell.x) * TILE_SIZE,
                        (sprite.tileY + cell.y) * TILE_SIZE,
                        TILE_SIZE,
                        TILE_SIZE,
                    );
                }
            }
        }
        graphics.fill(color);
    }

    /**
     * @param {ObjectSprite} sprite
     * @returns {Direction[]|null}
     * @private
     */
    _getLineSidesBySprite(sprite) {
        return this._type.getLineSidesAt(this.cache.getPreviewView(), sprite.tileX, sprite.tileY, sprite.direction, this.cache.get(sprite.id).data);
    }
}
