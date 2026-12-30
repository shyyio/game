import {Graphics} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {FRAME_LINE, WELL_TINT} from "@/client/Theme.js";
import {Axis} from "@/common/constants.js";

const BADGE_RADIUS = 15;
const STROKE_WIDTH = 2.5;
const ARROW_REACH = 9;
const ARROW_HEAD = 4;

/**
 * The badge on a selected segment, its two-way arrow along the axis the segment drags on.
 */
export class LineDragArrowLayer extends AbstractDrawLayer {

    constructor() {
        super();
        this._graphics = new Graphics();
        this._graphics.visible = false;
        this.addChild(this._graphics);
        this._draw();
    }

    get layerIndex() {
        // Over the objects and ghosts.
        return 250;
    }

    restyle() {
        this._draw();
    }

    /**
     * @param {Point} point - in world pixels
     * @param {Axis} axis - the one it points along
     * @returns {void}
     */
    show(point, axis) {
        this._graphics.position.copyFrom(point);
        this._graphics.angle = axis === Axis.HORIZONTAL ? 0 : 90;
        this._graphics.visible = true;
    }

    clear() {
        this._graphics.visible = false;
    }

    /**
     * @private
     * @returns {void}
     */
    _draw() {
        const stroke = {width: STROKE_WIDTH, color: FRAME_LINE};
        const headX = ARROW_REACH - ARROW_HEAD;
        this._graphics.clear()
            .circle(0, 0, BADGE_RADIUS)
            .fill(WELL_TINT)
            .stroke(stroke)
            .moveTo(-ARROW_REACH, 0)
            .lineTo(ARROW_REACH, 0)
            .moveTo(-headX, -ARROW_HEAD)
            .lineTo(-ARROW_REACH, 0)
            .lineTo(-headX, ARROW_HEAD)
            .moveTo(headX, -ARROW_HEAD)
            .lineTo(ARROW_REACH, 0)
            .lineTo(headX, ARROW_HEAD)
            .stroke(stroke);
    }
}
