import {Container} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {ObjectGhostSprite} from "@/client/layers/ObjectGhostSprite.js";
import Mouse from "@/client/input/Mouse.js";
import Keyboard from "@/client/input/Keyboard.js";
import {TILE_SIZE} from "@/client/constants.js";
import {getBlueprintAnchorAt} from "@/common/Blueprint.js";
import {ObjectClientEntry, ObjectPreviewEntry, PlacementPreviewView} from "@/client/state/ObjectsState.js";
import {GHOST_TINT, GHOST_ALPHA, GHOST_BLOCKED_TINT, GHOST_BLOCKED_ALPHA} from "@/client/Theme.js";

/** @typedef {number} GhostEntryState */
export const GHOST_ENTRY_STATE_CLEAR = 0;
export const GHOST_ENTRY_STATE_BLOCKED = 1;
export const GHOST_ENTRY_STATE_SKIPPED = 2;

// The key held to paste around blocked entries; the ghost re-evaluates when it changes.
export const FORCE_PASTE_KEY = "Shift";

/**
 * The preview entries that stand for `entries` of a blueprint landing at the anchor, in order.
 * @param {BlueprintEntry[]} entries
 * @param {ModRegistry} modRegistry
 * @param {number} anchorX
 * @param {number} anchorY
 * @returns {ObjectPreviewEntry[]}
 */
export function buildBlueprintPreviewEntries(entries, modRegistry, anchorX, anchorY) {
    return entries.map((entry, order) => new ObjectPreviewEntry(
        order,
        anchorX + entry.tileX,
        anchorY + entry.tileY,
        new ObjectClientEntry(modRegistry.getObjectTypeByTypeId(entry.objectTypeId), entry.direction),
    ));
}

/**
 * Placement-preview ghost for a blueprint: one tinted ObjectGhostSprite per entry, snapped as a whole
 * to the tile grid under the cursor (or the screen center in center-lock). The per-tile feedback
 * is the PlacementFeedbackLayer's job.
 */
export class BlueprintGhostLayer extends AbstractDrawLayer {

    /**
     * @param {ModRegistry} modRegistry
     */
    constructor(modRegistry) {
        super();
        this._modRegistry = modRegistry;
        this._blueprint = null;
        /** @type {ObjectGhostSprite[]} */
        this._sprites = [];
        // Holds the sprites at their entry offsets; moved as a whole onto the snapped anchor.
        this._spriteContainer = new Container();
        this.addChild(this._spriteContainer);
        // The bounds center relative to the anchor, in tiles, so the ghost pins on its middle.
        this._centerTileX = 0;
        this._centerTileY = 0;
        this._snapCallback = null;
        this._snapKey = null;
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
        for (const sprite of this._sprites) {
            sprite.restyle(this.stampCache);
        }
    }

    /**
     * Shows a ghost per entry, rebuilding them only for a different blueprint.
     * @param {Blueprint} blueprint
     * @returns {void}
     */
    show(blueprint) {
        this._spriteContainer.visible = true;
        if (blueprint === this._blueprint) {
            this._layoutPin();
            return;
        }
        this.clear();
        this._blueprint = blueprint;
        const bounds = blueprint.getBounds(this._modRegistry);
        this._centerTileX = (bounds.minTileX + bounds.maxTileX) / 2;
        this._centerTileY = (bounds.minTileY + bounds.maxTileY) / 2;
        for (const entry of blueprint.entries) {
            const sprite = new ObjectGhostSprite(
                this._modRegistry.getObjectTypeByTypeId(entry.objectTypeId),
                entry.tileX,
                entry.tileY,
                entry.direction,
            );
            sprite.setGhost(GHOST_TINT, GHOST_ALPHA);
            this._sprites.push(sprite);
            this._spriteContainer.addChild(sprite);
        }
        this._layoutPin();
    }

    /**
     * On each new snapped anchor (or force-paste key change) `callback(anchorX, anchorY)` evaluates
     * the placement and returns one state per entry, which tints or hides its ghost.
     * @param {function(number, number): GhostEntryState[]} callback
     * @returns {void}
     */
    setFollowCursor(callback) {
        this._snapCallback = callback;
    }

    /**
     * Forces the next frame to re-evaluate placement even on the same anchor.
     * @returns {void}
     */
    invalidateSnap() {
        this._snapKey = null;
    }

    /**
     * Hides the ghost, keeping its sprites for the next {@link show} of the same blueprint.
     * @returns {void}
     */
    hide() {
        this._spriteContainer.visible = false;
        this._snapKey = null;
    }

    clear() {
        for (const sprite of this._sprites) {
            this._spriteContainer.removeChild(sprite);
            sprite.destroy({children: true});
        }
        this._sprites = [];
        this._blueprint = null;
        this._snapKey = null;
    }

    /**
     * @param {number} frame
     * @param {number} deltaMS
     * @param {Set<number>} visibleChunks
     */
    tick(frame, deltaMS, visibleChunks) {
        this._layoutPin();
    }

    /**
     * The anchor tile the ghost snaps to now, or null without a live target.
     * @returns {Point|null}
     */
    snapAnchor() {
        if (this._blueprint === null) {
            return null;
        }
        const target = Mouse.aimPoint();
        if (target === null) {
            return null;
        }
        return getBlueprintAnchorAt(target.x / TILE_SIZE, target.y / TILE_SIZE, this._centerTileX, this._centerTileY);
    }

    /**
     * Snaps the ghost onto the anchor under its target each frame, re-evaluating on a new anchor.
     * @private
     * @returns {void}
     */
    _layoutPin() {
        if (!this._spriteContainer.visible) {
            return;
        }
        const anchor = this.snapAnchor();
        if (anchor === null) {
            return;
        }
        const key = `${anchor.x},${anchor.y},${Keyboard.isKeyDown(FORCE_PASTE_KEY)}`;
        if (key !== this._snapKey) {
            this._snapKey = key;
            const states = this._snapCallback(anchor.x, anchor.y);
            this._applyStates(states);
            this._retexture(anchor.x, anchor.y, states);
        }
        this._spriteContainer.position.set(anchor.x * TILE_SIZE, anchor.y * TILE_SIZE);
    }

    /**
     * Draws each entry joined to the shown entries and to what the preview leaves standing, as the
     * blueprint would land at the anchor.
     * @private
     * @param {number} anchorX
     * @param {number} anchorY
     * @param {GhostEntryState[]} states
     * @returns {void}
     */
    _retexture(anchorX, anchorY, states) {
        const objects = this._getGhostView(anchorX, anchorY, states);
        for (const [index, entry] of this._blueprint.entries.entries()) {
            if (states[index] !== GHOST_ENTRY_STATE_SKIPPED) {
                const type = this._modRegistry.getObjectTypeByTypeId(entry.objectTypeId);
                this._sprites[index].setArt(this.stampCache, type.getTextureNameAt(objects, anchorX + entry.tileX, anchorY + entry.tileY, entry.direction, null));
            }
        }
    }

    /**
     * The view the ghost joins: the previewed placement, or while it is blocked, the world with every
     * shown entry standing at the anchor.
     * @private
     * @param {number} anchorX
     * @param {number} anchorY
     * @param {GhostEntryState[]} states
     * @returns {PlacementPreviewView}
     */
    _getGhostView(anchorX, anchorY, states) {
        if (!states.includes(GHOST_ENTRY_STATE_BLOCKED)) {
            return this.cache.getPreviewView();
        }
        const shown = this._blueprint.entries.filter((entry, index) => states[index] !== GHOST_ENTRY_STATE_SKIPPED);
        return new PlacementPreviewView(this.cache, buildBlueprintPreviewEntries(shown, this._modRegistry, anchorX, anchorY), []);
    }

    /**
     * @private
     * @param {GhostEntryState[]} states
     * @returns {void}
     */
    _applyStates(states) {
        for (const [index, sprite] of this._sprites.entries()) {
            const state = states[index];
            sprite.visible = state !== GHOST_ENTRY_STATE_SKIPPED;
            if (state === GHOST_ENTRY_STATE_BLOCKED) {
                sprite.setGhost(GHOST_BLOCKED_TINT, GHOST_BLOCKED_ALPHA);
            } else {
                sprite.setGhost(GHOST_TINT, GHOST_ALPHA);
            }
        }
    }
}
