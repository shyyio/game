import {Particle, ParticleContainer, Texture} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {DisplayPool} from "@/client/layers/DisplayPool.js";
import {KeyedDisplayPool} from "@/client/layers/KeyedDisplayPool.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction, NO_TICK} from "@/common/constants.js";
import {getOrAdd} from "@/common/util.js";
import ReducedMotion from "@/client/ReducedMotion.js";

// Items glide to each new position over this long (the game tick is 600ms, so they
// arrive and briefly rest before the next move).
const MOVE_DURATION_MS = 190;
// An item in a tunnel, seen faded and shrunk through the ground.
const BURIED_ITEM_ALPHA = 0.3;
const BURIED_ITEM_SCALE = 0.8;

/**
 * One level's item layer. Renders item particles keyed by id, with glide, driven imperatively by
 * whatever computes item positions: lanes, and the items resting in objects' output ports.
 *
 * Items render as a ParticleContainer: gliding positions ride the per-frame dynamic buffer,
 * while texture/alpha changes and add/removes flag a static-buffer flush — so thousands of
 * moving items never re-pack a batch the way Sprite children would.
 */
export class ItemDrawLayer extends AbstractDrawLayer {

    /**
     * @param {ItemRegistry} items item types merged across mods
     * @param {ClockView} clock the sim clock an item's age is read against
     * @param {number} layerIndex
     */
    constructor(items, clock, layerIndex) {
        super();
        this._layerIndex = layerIndex;
        /**
         * @type {ClockView}
         * @private
         */
        this._clock = clock;
        /**
         * The particle view holding every item; all item textures share the one atlas source.
         * @type {ParticleContainer}
         * @private
         */
        this._particles = new ParticleContainer();
        this.addChild(this._particles);
        /**
         * Particles with a glide in flight; the only ones the per-frame tick advances.
         * @type {Set<ItemParticle>}
         * @private
         */
        this._gliding = new Set();
        /**
         * Consumed particles gliding out, detached from the key space and released on arrival.
         * @type {Set<ItemParticle>}
         * @private
         */
        this._dying = new Set();
        /**
         * Consumed particles parked inside their consumer, oldest first, until a move carries them on.
         * @type {Map<string, ParkedItemEntry[]>}
         * @private
         */
        this._handoffs = new Map();
        /**
         * The particle pool behind {@link _items}; also releases detached dying particles.
         * Idle particles await reuse parked in the container at alpha 0 and kept at the
         * high-water mark: pixi's removeParticle is a linear scan per call, so unload bursts
         * would go quadratic.
         * @type {DisplayPool}
         * @private
         */
        this._itemPool = new DisplayPool(
            texture => {
                const particle = new ItemParticle(texture, this._particles);
                this._particles.addParticle(particle);
                return particle;
            },
            particle => {
                particle.live = false;
                particle.setAlpha(0);
                this._gliding.delete(particle);
                this._dying.delete(particle);
                this._aging.delete(particle);
            },
            (particle, texture) => {
                // Parked particles are still attached; re-light in place.
                particle.setTexture(texture);
                particle.reset();
            },
        );
        /**
         * Live particles keyed by particle key — a number row id for belt items, a namespaced
         * string for items resting in output ports.
         * @type {KeyedDisplayPool}
         * @private
         */
        this._items = new KeyedDisplayPool(this._itemPool);
        /**
         * Item definitions merged across mods.
         * @type {ItemRegistry}
         * @private
         */
        this._itemRegistry = items;
        /**
         * Set when a move may have changed which items overlap which; the next tick re-sorts.
         * @type {boolean}
         * @private
         */
        this._isOrderStale = false;
        /**
         * Particles of an aging item type: the tick re-textures them as they age.
         * @type {Set<ItemParticle>}
         * @private
         */
        this._aging = new Set();
        /**
         * The clock the last age pass ran against; the pass is skipped until it moves.
         * @type {number}
         * @private
         */
        this._agedClock = NO_TICK;
    }

    get layerIndex() {
        return this._layerIndex;
    }

    /**
     * Advances each item's glide toward its target by the frame's elapsed time.
     * @param {number} frame unused — items move, they don't cycle frames
     * @param {number} deltaMS elapsed time since the previous tick, in ms
     * @param {Set<number>} visibleChunks unused — particles cull by chunk mount
     */
    tick(frame, deltaMS, visibleChunks) {
        this._applyAge();
        this._applyOrder();
        for (const particle of this._gliding) {
            particle.advance(deltaMS);
            if (!particle.gliding) {
                this._gliding.delete(particle);
                if (this._dying.delete(particle)) {
                    this._itemPool.release(particle);
                }
            }
        }
    }

    /**
     * Places or repositions an item at a belt tile, with the texture for its item type.
     * @param {Object} move
     * @param {number|string} move.key - particle key (row id for belt items, namespaced string for output port items)
     * @param {number} move.tileX
     * @param {number} move.tileY
     * @param {boolean} move.halfTile
     * @param {Direction} move.sourceDirection - toward the parent belt (the input/bend edge)
     * @param {number} move.type - item type, selecting the texture
     * @param {boolean} [move.snap] - place at the target without animating (a re-sync)
     * @param {Point|null} [move.origin] - where a new item glides in from; null for a half-tile
     *     toward its source
     * @param {string|null} [move.handoffKey] - a new item carries on an item parked under it, if any
     */
    moveItem({key, tileX, tileY, halfTile, sourceDirection, type, birthTick=NO_TICK, snap=false, origin=null, handoffKey=null}) {
        if (!this._items.has(key) && this._handoffs.has(handoffKey)) {
            this._adoptHandoff(handoffKey, key, type);
        }
        const isNew = !this._items.has(key);
        const particle = this._acquireItem(key, type, birthTick, false);
        // Reduced motion puts the item on its new tile outright, no glide.
        const isSnapped = snap || ReducedMotion.isEnabled;
        particle.moveTo(tileX, tileY, halfTile, sourceDirection, isSnapped);
        if (isNew && origin !== null && !isSnapped) {
            particle.glideFrom(origin);
        }
        if (particle.gliding) {
            this._gliding.add(particle);
        } else {
            particle.settleBurial();
        }
    }

    /**
     * The live particle under a key, lit with an item type's texture and ready to be
     * aimed; a move sets it stale so the next tick re-sorts.
     * @private
     * @param {number|string} key
     * @param {number} type - item type, selecting the texture
     * @param {number} birthTick - the tick the item was made on
     * @param {boolean} isBuried - the item rides a tunnel
     * @returns {ItemParticle}
     */
    _acquireItem(key, type, birthTick, isBuried) {
        const definition = this._itemRegistry.getItemTypeOrDefaultByTypeId(type);
        const texture = this.textureCache.get(this._getTextureName(definition, birthTick));
        this._isOrderStale = true;
        const isNew = !this._items.has(key);
        const particle = this._items.acquire(key, texture);
        particle.live = true;
        particle.itemTypeId = type;
        particle.birthTick = birthTick;
        particle.setTexture(texture);
        particle.isBuried = isBuried;
        if (definition.isAging) {
            this._aging.add(particle);
        } else {
            this._aging.delete(particle);
        }
        if (isNew) {
            particle.placeBurial(isBuried);
        } else {
            particle.buryTo(isBuried);
        }
        return particle;
    }

    /**
     * The texture an item type shows for an item born on `birthTick`.
     * @private
     * @param {ItemType} definition
     * @param {number} birthTick
     * @returns {string} texture name
     */
    _getTextureName(definition, birthTick) {
        if (!definition.isAging) {
            return definition.textureName;
        }
        return definition.getTextureByAge(this._clock.tick() - birthTick);
    }

    /**
     * Re-textures the aging items against the clock, and drops the ones that have reached their
     * last frame. The clock moves once a sim tick, so a frame that shares one does no work.
     * @private
     * @returns {void}
     */
    _applyAge() {
        const clock = this._clock.tick();
        if (clock === this._agedClock) {
            return;
        }
        this._agedClock = clock;
        for (const particle of this._aging) {
            const definition = this._itemRegistry.getItemTypeOrDefaultByTypeId(particle.itemTypeId);
            const age = clock - particle.birthTick;
            particle.setTexture(this.textureCache.get(definition.getTextureByAge(age)));
            if (definition.isFullyAged(age)) {
                this._aging.delete(particle);
            }
        }
    }

    /**
     * The visible item nearest a world point, within `reach` of it on both axes; null if none is.
     * Picking by point, not by tile, so half-tile items straddling a tile edge are pickable.
     * @param {number} x - world pixels
     * @param {number} y - world pixels
     * @param {number} reach - world pixels from the point an item's center may sit
     * @returns {ItemParticle|null}
     */
    getItemAtOrNull(x, y, reach) {
        let nearest = null;
        let nearestDistance = 0;
        for (const particle of this._items.values()) {
            if (!particle.pickable) {
                continue;
            }
            const dx = Math.abs(particle.x - x);
            const dy = Math.abs(particle.y - y);
            if (dx > reach || dy > reach) {
                continue;
            }
            const distance = dx + dy;
            if (nearest === null || distance < nearestDistance) {
                nearest = particle;
                nearestDistance = distance;
            }
        }
        return nearest;
    }

    /**
     * Places or repositions an item along a lane's path.
     * @param {Object} move
     * @param {number|string} move.key - particle key
     * @param {LanePath} move.path - the lane's path
     * @param {number} move.distance - world pixels from the lane's input edge
     * @param {number} move.entryDistance - the slot behind it, where a fresh sprite glides in from
     * @param {number} move.type - item type, selecting the texture
     * @param {boolean} [move.snap] - place at the target without animating (a re-sync)
     * @param {boolean} [move.isBuried] - the item rides a tunnel
     */
    moveItemAlong({key, path, distance, entryDistance, type, birthTick=NO_TICK, snap=false, isBuried=false}) {
        const particle = this._acquireItem(key, type, birthTick, isBuried);
        particle.moveAlong(path, distance, entryDistance, snap || ReducedMotion.isEnabled);
        if (particle.gliding) {
            this._gliding.add(particle);
        } else {
            particle.settleBurial();
        }
    }

    /**
     * Sorts the particles top to bottom, so a lower item draws over a higher one and overlaps
     * read as depth. Ranked on where a move aimed each item, not where its glide currently has
     * it, so the order settles once a tick rather than every frame.
     * @private
     * @returns {void}
     */
    _applyOrder() {
        if (!this._isOrderStale) {
            return;
        }
        this._isOrderStale = false;
        this._particles.particleChildren.sort((a, b) => a.sortOrder - b.sortOrder);
        this._particles.update();
    }

    /**
     * Whether a live item holds the key.
     * @param {number|string} key
     * @returns {boolean}
     */
    hasItem(key) {
        return this._items.has(key);
    }

    /**
     * Glides a consumed item a half-tile on into the consumer, then drops it; the key frees
     * immediately, so the port's next item can take it while the exit plays out.
     * @param {number|string} key
     * @param {Direction} sourceDirection - toward the parent belt/port (as in moveItem)
     * @returns {void}
     */
    consumeItem(key, sourceDirection) {
        const particle = this._items.get(key);
        if (particle === undefined) {
            return;
        }
        if (ReducedMotion.isEnabled) {
            this.removeItem(key);
            return;
        }
        this._items.detach(key);
        this._aging.delete(particle);
        particle.consumeAlong(Direction.invert(sourceDirection));
        this._gliding.add(particle);
        this._dying.add(particle);
    }

    /**
     * Glides a consumed item into the consumer and parks it there under a handoff key, until a move
     * naming that key carries it on; the item key frees immediately. A lone parked item waits on
     * the center, two or more each on their own side.
     * @param {Object} handover
     * @param {number|string} handover.key
     * @param {Point} handover.center
     * @param {Point} handover.sidePoint
     * @param {string} handover.handoffKey
     * @param {number} handover.capacity - how many items the consumer holds inside
     * @returns {void}
     */
    handOverItem({key, center, sidePoint, handoffKey, capacity}) {
        const particle = this._items.detach(key);
        if (particle === undefined) {
            return;
        }
        if (ReducedMotion.isEnabled) {
            this._itemPool.release(particle);
            return;
        }
        const entries = getOrAdd(this._handoffs, handoffKey, () => []);
        // With this one, one past capacity may still leave this tick; anything older is stale.
        this._releaseOldestParkedItems(entries, capacity);
        entries.push(new ParkedItemEntry(particle, center, sidePoint, this._clock.tick(), capacity));
        this._layoutParkedItems(entries);
    }

    /**
     * Glides parked items to where they wait: a lone one on the center, more each on its side.
     * @private
     * @param {ParkedItemEntry[]} entries
     * @returns {void}
     */
    _layoutParkedItems(entries) {
        for (const entry of entries) {
            if (entries.length === 1) {
                entry.particle.glideTo(entry.center);
            } else {
                entry.particle.glideTo(entry.sidePoint);
            }
            this._gliding.add(entry.particle);
        }
    }

    /**
     * Releases the oldest parked items until at most `keepCount` remain.
     * @private
     * @param {ParkedItemEntry[]} entries
     * @param {number} keepCount
     * @returns {void}
     */
    _releaseOldestParkedItems(entries, keepCount) {
        while (entries.length > keepCount) {
            this._itemPool.release(entries.shift().particle);
        }
    }

    /**
     * Drops the items parked under a handoff key.
     * @param {string} handoffKey
     * @returns {void}
     */
    removeHandoffs(handoffKey) {
        const entries = this._handoffs.get(handoffKey);
        if (entries === undefined) {
            return;
        }
        for (const entry of entries) {
            this._itemPool.release(entry.particle);
        }
        this._handoffs.delete(handoffKey);
    }

    /**
     * Binds the oldest item of a type parked under a handoff key before this tick to an item key,
     * or the oldest of any type when none matches; an item parked this tick is still inside.
     * @private
     * @param {string} handoffKey
     * @param {number|string} key
     * @param {number} type
     * @returns {void}
     */
    _adoptHandoff(handoffKey, key, type) {
        const entries = this._handoffs.get(handoffKey);
        const tick = this._clock.tick();
        const waiting = entries.filter(entry => entry.parkedTick < tick);
        if (waiting.length === 0) {
            return;
        }
        let adopted = waiting.find(entry => entry.particle.itemTypeId === type);
        if (adopted === undefined) {
            adopted = waiting[0];
        }
        entries.splice(entries.indexOf(adopted), 1);
        this._items.attach(key, adopted.particle);
        this._releaseOldestParkedItems(entries, adopted.capacity);
        if (entries.length === 0) {
            this._handoffs.delete(handoffKey);
        } else {
            this._layoutParkedItems(entries);
        }
    }

    /**
     * Drops an item; a no-op for an unknown key.
     * @param {number|string} key
     */
    removeItem(key) {
        // A released particle is parked in place at alpha 0, so the order of what remains holds.
        this._items.release(key);
    }
}

/**
 * An item parked inside its consumer: where it waits alone, and where beside others.
 */
class ParkedItemEntry {

    /**
     * @param {ItemParticle} particle
     * @param {Point} center
     * @param {Point} sidePoint
     * @param {number} parkedTick - the last tick the client had seen when the item parked
     * @param {number} capacity - how many items its consumer holds inside
     */
    constructor(particle, center, sidePoint, parkedTick, capacity) {
        this.particle = particle;
        this.center = center;
        this.sidePoint = sidePoint;
        this.parkedTick = parkedTick;
        this.capacity = capacity;
    }
}

class ItemParticle extends Particle {

    /**
     * @param {Texture} texture
     * @param {ParticleContainer} container the container whose static buffer this particle rides
     */
    constructor(texture, container) {
        super({texture, anchorX: 0.5, anchorY: 0.5});
        this._container = container;
        // The item type on show, so a picked particle can be named.
        this.itemTypeId = null;
        // The tick the item was made on, which its age is read against.
        this.birthTick = NO_TICK;
        // False once released to the pool.
        this.live = false;
        // Riding a tunnel: drawn faded and smaller, and not pickable.
        this.isBuried = false;
        // Glide state: start/target pixels and ms elapsed into the current move.
        // _startX is null when not gliding (freshly placed or arrived).
        this._startX = null;
        this._startY = null;
        this._targetX = null;
        this._targetY = null;
        this._elapsed = 0;
        // The lane ridden, when riding one: the glide then runs along its path instead of in a
        // straight line, so a bend curves.
        /** @type {LanePath|null} */
        this._path = null;
        this._startDistance = null;
        this._targetDistance = null;
        this._distance = 0;
        // Draw depth: the world y this item's current move aims at.
        this.sortOrder = 0;
        // How far into the ground the item is drawn, 0 on the surface to 1 in a tunnel; it eases
        // from start to target over the glide.
        this._burial = 0;
        this._startBurial = 0;
        this._targetBurial = 0;
    }

    /**
     * Whether the item can be picked out of the world: on show, and not in a tunnel.
     * @returns {boolean}
     */
    get pickable() {
        return this.live && !this.isBuried;
    }

    /**
     * @returns {boolean}
     */
    get gliding() {
        return this._startX !== null || this._startDistance !== null;
    }

    /**
     * Swaps the texture; a static (uv) particle property, so a change flags the container flush.
     * @param {Texture} texture
     * @returns {void}
     */
    setTexture(texture) {
        if (this.texture === texture) {
            return;
        }
        this.texture = texture;
        this._container.update();
    }

    /**
     * Draws a fresh item at its depth outright.
     * @param {boolean} isBuried
     * @returns {void}
     */
    placeBurial(isBuried) {
        const burial = getBurial(isBuried);
        this._startBurial = burial;
        this._targetBurial = burial;
        this._applyBurial(burial);
    }

    /**
     * Aims the item's depth, eased in over its next glide.
     * @param {boolean} isBuried
     * @returns {void}
     */
    buryTo(isBuried) {
        const burial = getBurial(isBuried);
        if (burial === this._targetBurial) {
            return;
        }
        this._startBurial = this._burial;
        this._targetBurial = burial;
    }

    /**
     * Draws the item at its aimed depth and ends the ease, at a glide's end or for a move with no
     * glide to ease it over.
     * @returns {void}
     */
    settleBurial() {
        this._startBurial = this._targetBurial;
        if (this._burial !== this._targetBurial) {
            this._applyBurial(this._targetBurial);
        }
    }

    /**
     * Eases the depth along a glide `t` of the way through.
     * @private
     * @param {number} t
     * @returns {void}
     */
    _easeBurial(t) {
        if (this._startBurial !== this._targetBurial) {
            this._applyBurial(this._startBurial + t * (this._targetBurial - this._startBurial));
        }
    }

    /**
     * Fades and shrinks the item by its depth; static particle properties, so a change flags the
     * container flush.
     * @private
     * @param {number} burial
     * @returns {void}
     */
    _applyBurial(burial) {
        this._burial = burial;
        const scale = 1 + burial * (BURIED_ITEM_SCALE - 1);
        this.alpha = 1 + burial * (BURIED_ITEM_ALPHA - 1);
        this.scaleX = scale;
        this.scaleY = scale;
        this._container.update();
    }

    /**
     * Sets the alpha; a static particle property, so a change flags the container flush.
     * @param {number} alpha
     * @returns {void}
     */
    setAlpha(alpha) {
        if (this.alpha === alpha) {
            return;
        }
        this.alpha = alpha;
        this._container.update();
    }

    /**
     * Clears glide and cover state for reuse from the pool.
     * @returns {void}
     */
    reset() {
        this.itemTypeId = null;
        this.birthTick = NO_TICK;
        this.isBuried = false;
        this._clearPath();
        this._distance = 0;
        this.sortOrder = 0;
        this._startX = null;
        this._startY = null;
        this._targetX = null;
        this._targetY = null;
        this._elapsed = 0;
        this._burial = 0;
        this._startBurial = 0;
        this._targetBurial = 0;
    }

    /**
     * Aims the item at a belt tile. When straddling (half-tile) it sits a half-tile
     * toward `sourceDirection` — the parent belt — so on a bend it lands on the
     * input edge, not simply opposite the flow. A new item glides in from a further
     * half-tile that way; later moves glide from the item's current position.
     * @param {number} tileX
     * @param {number} tileY
     * @param {boolean} halfTile
     * @param {Direction} sourceDirection - toward the source (parent) belt
     * @param {boolean} [snap] - jump straight to the target without gliding (a re-sync: the
     *     item was re-keyed in place, not moved, so animating it would look like motion)
     */
    moveTo(tileX, tileY, halfTile, sourceDirection, snap=false) {
        this._clearPath();
        const half = TILE_SIZE / 2;
        const sdx = Direction.dx(sourceDirection);
        const sdy = Direction.dy(sourceDirection);
        let offsetX = 0;
        let offsetY = 0;
        if (halfTile) {
            offsetX = sdx * half;
            offsetY = sdy * half;
        }
        const targetX = tileX * TILE_SIZE + half + offsetX;
        const targetY = tileY * TILE_SIZE + half + offsetY;
        this.sortOrder = targetY;
        if (snap) {
            this.x = targetX;
            this.y = targetY;
            this._startX = null;
            this._targetX = targetX;
            this._targetY = targetY;
            return;
        }
        if (this._targetX === null) {
            // First placement of a new item entering the belt: start a half-tile further
            // toward the source so it slides in along the flow. (A re-sync snaps instead.)
            this.x = targetX + sdx * half;
            this.y = targetY + sdy * half;
            this._startX = this.x;
            this._startY = this.y;
            this._elapsed = 0;
        } else if (targetX !== this._targetX || targetY !== this._targetY) {
            // New target: glide from wherever the item currently is (picking up any
            // glide still in flight).
            this._startX = this.x;
            this._startY = this.y;
            this._elapsed = 0;
        }
        this._targetX = targetX;
        this._targetY = targetY;
    }

    /**
     * Aims the item at a distance along a lane's path. A new item glides in from the slot behind
     * its target, so it picks up where the sprite it replaces left off; later moves glide from
     * where it currently stands.
     * @param {LanePath} path
     * @param {number} distance - world pixels from the lane's input edge
     * @param {number} entryDistance - the slot behind the target
     * @param {boolean} [snap] - jump straight to the target without gliding (a re-sync)
     * @returns {void}
     */
    moveAlong(path, distance, entryDistance, snap=false) {
        const isSamePath = this._path === path;
        this._path = path;
        this._startX = null;
        this._targetX = null;
        const target = path.getPointByDistance(distance);
        this.sortOrder = target.y;
        if (snap) {
            this._startDistance = null;
            this._targetDistance = distance;
            this._distance = distance;
            this.x = target.x;
            this.y = target.y;
            return;
        }
        if (!isSamePath || this._targetDistance === null) {
            // First placement on this lane: start on the slot behind so it slides in along the
            // flow. A bend's stretch is shorter than a tile, so a fixed step would start behind it.
            this._startDistance = entryDistance;
            this._targetDistance = distance;
            this._elapsed = 0;
            this._applyDistance(this._startDistance);
            return;
        }
        if (distance !== this._targetDistance) {
            this._startDistance = this._distance;
            this._targetDistance = distance;
            this._elapsed = 0;
        }
    }

    /**
     * Leaves path mode, so the next advance lerps in a straight line.
     * @private
     * @returns {void}
     */
    _clearPath() {
        this._path = null;
        this._startDistance = null;
        this._targetDistance = null;
    }

    /**
     * Puts the sprite on the point a distance along its path.
     * @private
     * @param {number} distance
     * @returns {void}
     */
    _applyDistance(distance) {
        this._distance = distance;
        const point = this._path.getPointByDistance(distance);
        this.x = point.x;
        this.y = point.y;
    }

    /**
     * Starts the consumed glide: from the current position a half-tile along `direction`.
     * @param {Direction} direction - the travel direction into the consumer
     * @returns {void}
     */
    consumeAlong(direction) {
        const half = TILE_SIZE / 2;
        this.glideTo({x: this.x + Direction.dx(direction) * half, y: this.y + Direction.dy(direction) * half});
    }

    /**
     * Starts a straight glide from the current position to a point.
     * @param {Point} point
     * @returns {void}
     */
    glideTo(point) {
        this._clearPath();
        this._startX = this.x;
        this._startY = this.y;
        this._targetX = point.x;
        this._targetY = point.y;
        this._elapsed = 0;
    }

    /**
     * Restarts the glide toward the current target from a point, for an item that enters from
     * somewhere other than its source edge.
     * @param {Point} point
     * @returns {void}
     */
    glideFrom(point) {
        this.x = point.x;
        this.y = point.y;
        this._startX = point.x;
        this._startY = point.y;
        this._elapsed = 0;
    }

    /**
     * Advances an in-flight glide toward the target; a no-op once arrived or unplaced.
     * @param {number} deltaMS elapsed time since the previous tick, in ms
     */
    advance(deltaMS) {
        if (this._startDistance !== null) {
            this._advanceAlongPath(deltaMS);
            return;
        }
        if (this._startX === null) {
            return;
        }
        this._elapsed += deltaMS;
        if (this._elapsed >= MOVE_DURATION_MS) {
            this.x = this._targetX;
            this.y = this._targetY;
            this._startX = null;
            this.settleBurial();
            return;
        }
        const t = this._elapsed / MOVE_DURATION_MS;
        this.x = this._startX + t * (this._targetX - this._startX);
        this.y = this._startY + t * (this._targetY - this._startY);
        this._easeBurial(t);
    }

    /**
     * Advances a glide that rides a lane's path: the distance lerps, the point comes off the
     * path, so a bend carries the item round its corner.
     * @private
     * @param {number} deltaMS
     * @returns {void}
     */
    _advanceAlongPath(deltaMS) {
        this._elapsed += deltaMS;
        if (this._elapsed >= MOVE_DURATION_MS) {
            this._applyDistance(this._targetDistance);
            this._startDistance = null;
            this.settleBurial();
            return;
        }
        const t = this._elapsed / MOVE_DURATION_MS;
        this._applyDistance(this._startDistance + t * (this._targetDistance - this._startDistance));
        this._easeBurial(t);
    }
}

/**
 * An item's depth: 1 in a tunnel, 0 on the surface.
 * @param {boolean} isBuried
 * @returns {number}
 */
function getBurial(isBuried) {
    if (isBuried) {
        return 1;
    }
    return 0;
}
