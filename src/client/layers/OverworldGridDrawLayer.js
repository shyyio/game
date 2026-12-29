import {Graphics} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {CHUNK_PX, ViewMode} from "@/client/constants.js";
import {REGION_SIZE} from "@/common/constants.js";
import {REGION_HALF} from "@/common/util.js";

const REGION_HALF_PX = REGION_HALF * CHUNK_PX;

/**
 * The region's chunk outlines in overworld mode, under everything standing on the ground.
 */
export class OverworldGridDrawLayer extends AbstractDrawLayer {

    constructor() {
        super();
        /**
         * Null until first shown.
         * @type {Graphics|null}
         */
        this._grid = null;
        this.visible = false;
    }

    get layerIndex() {
        return 0;
    }

    /**
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this.visible = mode === ViewMode.OVERWORLD;
        if (this.visible && this._grid === null) {
            this._grid = this.addChild(buildGrid());
        }
    }
}

/**
 * @returns {Graphics}
 */
function buildGrid() {
    const graphics = new Graphics();
    for (let i = 0; i <= REGION_SIZE; i += 1) {
        const offset = -REGION_HALF_PX + i * CHUNK_PX;
        graphics
            .moveTo(offset, -REGION_HALF_PX)
            .lineTo(offset, REGION_HALF_PX)
            .moveTo(-REGION_HALF_PX, offset)
            .lineTo(REGION_HALF_PX, offset);
    }
    graphics.stroke({color: 0x000000, pixelLine: true, alpha: 0.2});
    return graphics;
}
