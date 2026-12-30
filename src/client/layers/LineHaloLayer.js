import {AlphaFilter, Graphics} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {ACTIVE_ACCENT} from "@/client/Theme.js";

export const LINE_HALO_WIDTH = 30;
const HALO_ALPHA = 0.42;

/**
 * A straight stretch of a drawn line, in world pixels.
 * @typedef {Object} LineLeg
 * @property {Point} from
 * @property {Point} to
 */

/**
 * The amber band behind the selected stretch of a line.
 */
export class LineHaloLayer extends AbstractDrawLayer {

    /**
     * @param {number} layerIndex
     */
    constructor(layerIndex) {
        super();
        this._layerIndex = layerIndex;
        /** @type {LineLeg[]} */
        this._legs = [];
        this._width = LINE_HALO_WIDTH;
        this._graphics = new Graphics();
        // Fades the band as one shape, so its joints show no overlap.
        this._graphics.filters = [new AlphaFilter({alpha: HALO_ALPHA, resolution: "inherit", antialias: "inherit"})];
        this.addChild(this._graphics);
    }

    get layerIndex() {
        return this._layerIndex;
    }

    /**
     * Stays visible in map mode: the selection reads at any zoom.
     * @param {boolean} value
     */
    set isMapMode(value) {}

    restyle() {
        this._draw();
    }

    /**
     * Replaces the band.
     * @param {LineLeg[]} legs
     * @param {number} width - in world pixels
     * @returns {void}
     */
    show(legs, width) {
        this._legs = legs;
        this._width = width;
        this._draw();
    }

    clear() {
        this._legs = [];
        this._draw();
    }

    /**
     * @private
     * @returns {void}
     */
    _draw() {
        this._graphics.clear();
        this._graphics.visible = this._legs.length > 0;
        for (const {from, to} of this._legs) {
            this._graphics.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({width: this._width, color: ACTIVE_ACCENT});
            for (const end of [from, to]) {
                this._graphics.circle(end.x, end.y, this._width / 2).fill(ACTIVE_ACCENT);
            }
        }
    }
}
