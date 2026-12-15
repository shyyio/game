import {Tween, easeOutBack} from "@/client/layers/Tween.js";
import ReducedMotion from "@/client/ReducedMotion.js";
import {moveWithin} from "@/client/input/ToolOrder.js";

// How large the picked-up tile grows, and how long it takes to get there.
const LIFT_SCALE = 1.12;
const LIFT_DURATION_MS = 150;

/**
 * One in-progress toolbar reorder drag: the lifted tile and its scale tween, plus the working copy
 * of the tile order that reorders live as the drag crosses slots.
 */
export class ToolReorderMode {

    /**
     * @param {AbstractTool} tool - the dragged tool
     * @param {Container} tile - the lifted copy of its tile, following the pointer
     * @param {Array<AbstractTool|InspectToolbarEntry>} startOrder - the tile order the drag picked up from
     * @param {function(): void} detachTracking - releases the window-level pointer tracking
     */
    constructor(tool, tile, startOrder, detachTracking) {
        this.tool = tool;
        this.tile = tile;
        this.order = Array.from(startOrder);
        this._startOrder = startOrder;
        this._tileBaseScale = tile.scale.x;
        this._detachTracking = detachTracking;
        this._lift = new Tween(1, LIFT_DURATION_MS);
        if (ReducedMotion.isEnabled) {
            this._lift.reset(LIFT_SCALE);
        } else {
            this._lift.to(LIFT_SCALE, easeOutBack);
        }
    }

    /**
     * @returns {boolean} whether the working order differs from the one the drag picked up from
     */
    get reordered() {
        return this.order.some((tool, i) => tool !== this._startOrder[i]);
    }

    /**
     * Moves the dragged tool to `index` in the working order.
     * @param {number} index
     * @returns {boolean} whether the order changed
     */
    moveTo(index) {
        if (index === this.order.indexOf(this.tool)) {
            return false;
        }
        moveWithin(this.order, this.tool, index);
        return true;
    }

    /**
     * Advances the lift tween by `deltaMs` and scales the tile to it.
     * @param {number} deltaMs
     * @returns {void}
     */
    advanceLift(deltaMs) {
        this.tile.scale.set(this._tileBaseScale * this._lift.advance(deltaMs));
    }

    /**
     * Releases the pointer tracking and destroys the lifted tile, committing nothing.
     * @returns {void}
     */
    cancel() {
        this._detachTracking();
        this.tile.destroy({children: true});
    }
}
