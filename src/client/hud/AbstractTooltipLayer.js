import {Container, Graphics} from "pixi.js";
import {drawFrame, hardShadowSprite} from "@/client/hud/slotFrame.js";
import {clamp} from "@/common/util.js";
import {HudLayer} from "@/client/hud/HudLayer.js";

// Gap between the box's edges and its content: the frame's outline and its padding.
export const TOOLTIP_PADDING = 6;
// Clearance from the screen edges the box is nudged back inside.
export const TOOLTIP_SCREEN_MARGIN = 8;
// A tooltip is for resting on a target, not for sweeping past one.
export const TOOLTIP_HOVER_DELAY_MS = 350;

const SHADOW_OFFSET = 4;
const SHADOW_ALPHA = 0.3;

/**
 * @abstract
 *
 * A small frame anchored beside a world point, casting a hard shadow. Screen-anchored, so it neither scales nor rotates with the world. Subclasses add their
 * own content and place the box.
 */
export class AbstractTooltipLayer extends Container {

    /**
     * @param {Application} app
     */
    constructor(app) {
        super();
        this._app = app;
        // The game viewport, for mapping the target to the screen (set by the host).
        this.viewport = null;
        this.zIndex = HudLayer.TOOLTIP;
        this.visible = false;
        this.eventMode = "none";
        // The box's drawn size, so following it per frame costs no bounds walk.
        this._boxWidth = 0;
        this._boxHeight = 0;
        this._box = new Container();
        this.addChild(this._box);
    }

    /**
     * @returns {number}
     */
    get boxWidth() {
        return this._boxWidth;
    }

    /**
     * @returns {number}
     */
    get boxHeight() {
        return this._boxHeight;
    }

    /**
     * Repaints the box around content of the given size.
     * @param {number} contentWidth
     * @param {number} contentHeight
     * @returns {void}
     */
    drawBox(contentWidth, contentHeight) {
        this._boxWidth = contentWidth + TOOLTIP_PADDING * 2;
        this._boxHeight = contentHeight + TOOLTIP_PADDING * 2;
        for (const child of this._box.removeChildren()) {
            child.destroy();
        }
        this._box.addChild(hardShadowSprite(this._boxWidth, this._boxHeight, SHADOW_OFFSET, SHADOW_ALPHA));
        this._box.addChild(drawFrame(new Graphics(), this._boxWidth, this._boxHeight));
    }

    /**
     * Puts the box at a world point plus a screen-space offset, nudged back inside the screen.
     * @param {number} worldX
     * @param {number} worldY
     * @param {number} offsetX
     * @param {number} offsetY
     * @returns {void}
     */
    placeAt(worldX, worldY, offsetX, offsetY) {
        const anchor = this.viewport.toScreen(worldX, worldY);
        this.placeAtScreen(anchor.x, anchor.y, offsetX, offsetY);
    }

    /**
     * Puts the box at a screen point plus an offset, nudged back inside the screen.
     * @param {number} screenX
     * @param {number} screenY
     * @param {number} offsetX
     * @param {number} offsetY
     * @returns {void}
     */
    placeAtScreen(screenX, screenY, offsetX, offsetY) {
        const maxX = this._app.screen.width - this._boxWidth - TOOLTIP_SCREEN_MARGIN;
        const maxY = this._app.screen.height - this._boxHeight - TOOLTIP_SCREEN_MARGIN;
        this.x = clamp(screenX + offsetX, TOOLTIP_SCREEN_MARGIN, maxX);
        this.y = clamp(screenY + offsetY, TOOLTIP_SCREEN_MARGIN, maxY);
    }
}
