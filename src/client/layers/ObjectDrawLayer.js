import {AbstractChunkedDrawLayer} from "@/client/layers/AbstractChunkedDrawLayer.js";
import {TILE_SIZE} from "@/client/constants.js";
import {chunkKeyAt} from "@/common/util.js";
import {Direction} from "@/common/constants.js";
import {MAP_TILE_COLOR} from "@/client/Theme.js";
import {ObjectClientEntry} from "@/client/state/ObjectsState.js";
import {ObjectSprite} from "@/client/layers/ObjectSprite.js";
import {Sprite} from "pixi.js";
import {collectConnectedPads, getPadTextureName} from "@/client/schematic/objectSymbols.js";

// A tile and the four beside it.
const NEIGHBORHOOD_OFFSETS = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];

// How wide a conveyor's line draws in map mode, in world pixels.
export const MAP_LINE_WIDTH = TILE_SIZE / 4;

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
            }));
        }
        this._rebuildAround(entry);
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
        this._rebuildAround(entry);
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
     * Re-resolves the texture and pads of this layer's objects on and beside the entry's cells,
     * whose look may follow what stands beside them.
     * @param {CacheEntry} entry
     * @private
     */
    _rebuildAround(entry) {
        const rebuiltIds = new Set();
        for (const cell of entry.cells) {
            for (const [offsetX, offsetY] of NEIGHBORHOOD_OFFSETS) {
                for (const neighbor of this.cache.getObjectsAt(cell.x + offsetX, cell.y + offsetY, this._type.positionLayer)) {
                    if (neighbor.data.type === this._type && !rebuiltIds.has(neighbor.id)) {
                        rebuiltIds.add(neighbor.id);
                        this._rebuild(neighbor);
                    }
                }
            }
        }
    }

    /**
     * Re-resolves one object's texture and lays a flooded pad over each of its connected ports.
     * @param {CacheEntry} entry
     * @private
     */
    _rebuild(entry) {
        const sprite = this._objects.get(entry.id);
        if (sprite === undefined) {
            return;
        }
        sprite.texture = this.textureCache.get(this._getTextureName(entry));
        // The map line may follow the neighbors too.
        this._dirtyChunks.add(chunkKeyAt(sprite.tileX, sprite.tileY));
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
        for (const connected of collectConnectedPads(this.cache, entry)) {
            const pad = connected.pad;
            const padSprite = new Sprite(this.textureCache.get(getPadTextureName(this._type, pad.port, connected.isFluid)));
            padSprite.position.set(pad.frame.x - sprite.texture.width / 2, pad.frame.y - sprite.texture.height / 2);
            sprite.addChild(padSprite);
            padSprites.push(padSprite);
        }
        this._padSprites.set(entry.id, padSprites);
    }

    /**
     * Whether this type draws as a symbol whose ports carry pads.
     * @returns {boolean}
     * @private
     */
    _hasPads() {
        const ports = this._type.inputPorts.concat(this._type.outputPorts);
        return ports.length > 0 && this.textureCache.hasTexture(getPadTextureName(this._type, ports[0], false));
    }

    /**
     * @param {CacheEntry} entry
     * @returns {string}
     * @private
     */
    _getTextureName(entry) {
        return this._type.getTextureNameAt(this.cache, entry.tileX, entry.tileY, entry.data.direction, entry.data);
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
        let color;
        if (this._type.mapColor !== null) {
            color = this._type.mapColor;
        } else {
            color = MAP_TILE_COLOR;
        }
        const sprites = this._chunks.get(chunkKey).spriteList;
        for (const sprite of sprites) {
            const sides = this._getMapSidesBySprite(sprite);
            if (sides !== null) {
                traceMapLine(graphics, sprite.tileX, sprite.tileY, sides);
            }
        }
        strokeMapLines(graphics, color);
        for (const sprite of sprites) {
            if (this._getMapSidesBySprite(sprite) === null) {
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
    _getMapSidesBySprite(sprite) {
        return this._type.getMapSidesAt(this.cache, sprite.tileX, sprite.tileY, sprite.direction, this.cache.get(sprite.id).data);
    }
}
