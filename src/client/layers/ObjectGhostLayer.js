import {Container} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {ObjectGhostSprite} from "@/client/layers/ObjectGhostSprite.js";
import {getObjectCenter} from "@/client/layers/objectArtPlacement.js";
import Mouse from "@/client/input/Mouse.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";
import {GHOST_TINT, GHOST_ALPHA, GHOST_BLOCKED_TINT, GHOST_BLOCKED_ALPHA} from "@/client/Theme.js";

/**
 * Where an object lands: its origin tile and facing.
 */
export class ObjectPlacement {

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     */
    constructor(tileX, tileY, direction) {
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
    }
}

/**
 * Placement-preview ghost: one tinted ObjectGhostSprite at the hovered tile, pinned to screen center in
 * center-lock. The per-tile geometry feedback (red/blue/green) is the PlacementFeedbackLayer's job.
 * Driven by ObjectTool; Belt's multi-sprite ghost is bespoke.
 */
export class ObjectGhostLayer extends AbstractDrawLayer {

    /**
     * @param {ObjectType} type - the object type previewed (its geometry centers the sprite)
     */
    constructor(type) {
        super();
        this._type = type;
        this._sprite = null;
        // Holds the sprite so center-lock can offset it to screen center.
        this._spriteContainer = new Container();
        this.addChild(this._spriteContainer);
        this._centerLock = false;
        this._anchorTileX = null;
        this._anchorTileY = null;
        // Ghost floats on the cursor; `_snapCallback` re-evaluates placement on each new snapped tile.
        this._followCursor = false;
        this._snapCallback = null;
        /**
         * Sites the ghost beside the cursor; null for a type placed right at it.
         * @type {function(number, number): (ObjectPlacement|null)|null}
         */
        this._getSiteOrNull = null;
        this._direction = Direction.UP;
        // The facing the sprite has: `_direction`, or its site's.
        this._spriteDirection = Direction.UP;
        this._snapKey = null;
        /**
         * The last target a site was looked up for; null to look it up again.
         * @type {Point|null}
         */
        this._siteTarget = null;
        this._site = null;
    }

    get layerIndex() {
        return 200;
    }

    /**
     * Stays visible in map mode: the active placement preview reads at any zoom.
     * @param {boolean} value
     */
    set isMapMode(value) {}

    restyle() {
        if (this._sprite !== null) {
            this._sprite.restyle(this.stampCache);
        }
    }

    /**
     * Shows a single ghost at the tile facing `direction`, tinted red when blocked.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {boolean} [isBlocked]
     */
    showGhost(tileX, tileY, direction, isBlocked=false) {
        this.clear();
        this._anchorTileX = tileX;
        this._anchorTileY = tileY;
        this._direction = direction;
        this._spriteDirection = direction;
        const sprite = new ObjectGhostSprite(this._type, tileX, tileY, direction);
        sprite.setArt(this.stampCache, this._type.getTextureNameAt(this.cache.getPreviewView(), tileX, tileY, direction, null));
        let ghostTint;
        let ghostAlpha;
        if (isBlocked) {
            ghostTint = GHOST_BLOCKED_TINT;
            ghostAlpha = GHOST_BLOCKED_ALPHA;
        } else {
            ghostTint = GHOST_TINT;
            ghostAlpha = GHOST_ALPHA;
        }
        sprite.setGhost(ghostTint, ghostAlpha);
        this._sprite = sprite;
        this._spriteContainer.addChild(sprite);
        this._layoutCenterPin();
    }

    /**
     * Enables the cursor-follow preview: off center-lock the ghost floats centered on the cursor, and
     * on each new snapped tile `callback(baseX, baseY, direction)` re-evaluates placement (updating the
     * feedback) and returns whether it's blocked as a whole.
     * @param {function(number, number, Direction): boolean} callback
     */
    setFollowCursor(callback) {
        this._followCursor = true;
        this._snapCallback = callback;
    }

    /**
     * Rests the ghost on the site `getSiteOrNull(x, y)` finds for the cursor, in tiles, while it finds one.
     * @param {function(number, number): (ObjectPlacement|null)} getSiteOrNull
     * @returns {void}
     */
    setSiteLookup(getSiteOrNull) {
        this._getSiteOrNull = getSiteOrNull;
    }

    /**
     * Forces the next cursor-follow frame to re-evaluate placement even on the same tile (e.g. after a
     * placement changed positions).
     */
    invalidateSnap() {
        this._snapKey = null;
        this._siteTarget = null;
    }

    /**
     * Applies the current tint/alpha to the ghost sprite.
     * @param {boolean} isBlocked
     * @private
     */
    _tint(isBlocked) {
        let ghostTint;
        let ghostAlpha;
        if (isBlocked) {
            ghostTint = GHOST_BLOCKED_TINT;
            ghostAlpha = GHOST_BLOCKED_ALPHA;
        } else {
            ghostTint = GHOST_TINT;
            ghostAlpha = GHOST_ALPHA;
        }
        this._sprite.setGhost(ghostTint, ghostAlpha);
    }

    /**
     * Draws the ghost as it would join what stands around the snapped tile once placed.
     * @private
     * @param {number} baseX
     * @param {number} baseY
     * @param {Direction} direction
     * @returns {void}
     */
    _retexture(baseX, baseY, direction) {
        this._sprite.setArt(this.stampCache, this._type.getTextureNameAt(this.cache.getPreviewView(), baseX, baseY, direction, null));
    }

    clear() {
        if (this._sprite !== null) {
            this._sprite.destroy({children: true});
            this._spriteContainer.removeChild(this._sprite);
            this._sprite = null;
        }
        this._anchorTileX = null;
        this._anchorTileY = null;
        this.invalidateSnap();
    }

    /**
     * Toggles center-lock presentation: pin the ghost to screen center.
     * @param {boolean} enabled
     */
    setCenterLock(enabled) {
        this._centerLock = enabled;
        this._layoutCenterPin();
    }

    /**
     * Re-pins the floating ghost to its target (cursor, or screen center in center-lock) each frame.
     * @param {number} frame animation frame, in [0, 8)
     * @param {number} deltaMS
     * @param {Set<number>} visibleChunks
     */
    tick(frame, deltaMS, visibleChunks) {
        this._layoutCenterPin();
    }

    /**
     * Each frame, floats the ghost's centroid onto its target — the cursor, or the screen center in
     * center-lock — snapping placement to the tile nearest that target (re-evaluating on each new tile).
     * @private
     */
    _layoutCenterPin() {
        if (this._sprite === null || this.viewport === null) {
            this._spriteContainer.position.set(0, 0);
            return;
        }
        const target = this._targetPoint();
        if (target === null) {
            this._spriteContainer.position.set(0, 0);
            return;
        }
        if (this._followCursor) {
            const placement = this._getPlacementAt(target, this._direction);
            const key = `${placement.tileX},${placement.tileY},${placement.direction}`;
            if (key !== this._snapKey) {
                this._snapKey = key;
                this._turnTo(placement.direction);
                this._tint(this._snapCallback(placement.tileX, placement.tileY, placement.direction));
                this._retexture(placement.tileX, placement.tileY, placement.direction);
            }
            if (placement === this._site) {
                const center = getObjectCenter(this._type, placement.tileX, placement.tileY, placement.direction);
                this._pinCentroidTo(center.x, center.y);
                return;
            }
        }
        this._pinCentroidTo(target.x, target.y);
    }

    /**
     * Turns the ghost to face `direction`.
     * @private
     * @param {Direction} direction
     * @returns {void}
     */
    _turnTo(direction) {
        if (direction === this._spriteDirection) {
            return;
        }
        this._spriteDirection = direction;
        this._spriteContainer.removeChild(this._sprite);
        this._sprite.destroy({children: true});
        this._sprite = new ObjectGhostSprite(this._type, this._anchorTileX, this._anchorTileY, direction);
        this._spriteContainer.addChild(this._sprite);
    }

    /**
     * Where the ghost currently lands facing `direction`, or the site found for it with a facing of
     * its own; null when there's no live target (no ghost/viewport, or the cursor hasn't moved yet).
     * Synchronous, so a tap reads it without waiting for the ticker.
     * @param {Direction} direction
     * @returns {ObjectPlacement|null}
     */
    getPlacementOrNull(direction) {
        if (this._sprite === null || this.viewport === null) {
            return null;
        }
        const target = this._targetPoint();
        if (target === null) {
            return null;
        }
        return this._getPlacementAt(target, direction);
    }

    /**
     * The site found for a world point, looked up once while the point rests.
     * @private
     * @param {Point} target
     * @returns {ObjectPlacement|null}
     */
    _getTargetSiteOrNull(target) {
        if (this._getSiteOrNull === null) {
            return null;
        }
        const isResting = this._siteTarget !== null && this._siteTarget.x === target.x && this._siteTarget.y === target.y;
        if (!isResting) {
            this._siteTarget = {x: target.x, y: target.y};
            this._site = this._getSiteOrNull(target.x / TILE_SIZE, target.y / TILE_SIZE);
        }
        return this._site;
    }

    /**
     * The site found for a world point, or the placement centered nearest it.
     * @private
     * @param {Point} target
     * @param {Direction} direction
     * @returns {ObjectPlacement}
     */
    _getPlacementAt(target, direction) {
        const site = this._getTargetSiteOrNull(target);
        if (site !== null) {
            return site;
        }
        const centroid = this._type.geometry.getCenterOffsetByDirection(direction);
        return new ObjectPlacement(
            Math.round(target.x / TILE_SIZE - centroid.x - 0.5),
            Math.round(target.y / TILE_SIZE - centroid.y - 0.5),
            direction,
        );
    }

    /**
     * The world point the ghost centers on: the screen center in center-lock, else the cursor.
     * @private
     * @returns {Point|null}
     */
    _targetPoint() {
        if (this._centerLock) {
            return this.viewport.toWorld(this.viewport.screenWidth / 2, this.viewport.screenHeight / 2);
        }
        if (Mouse.currentX === null || Mouse.currentY === null) {
            return null;
        }
        return {x: Mouse.currentX, y: Mouse.currentY};
    }

    /**
     * Offsets the container so the ghost sprite's centroid lands on world (`x`, `y`).
     * @private
     */
    _pinCentroidTo(x, y) {
        this._spriteContainer.position.set(x - this._sprite.position.x, y - this._sprite.position.y);
    }
}
