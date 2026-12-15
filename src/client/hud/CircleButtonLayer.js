import {Container} from "pixi.js";
import {CircleButtonSprite} from "@/client/hud/CircleButtonSprite.js";
import SafeArea from "@/client/SafeArea.js";
import {HudLayer} from "@/client/hud/HudLayer.js";
import {CIRCLE_BUTTON_RADIUS} from "@/client/hud/UiScale.js";

export {CIRCLE_BUTTON_RADIUS} from "@/client/hud/UiScale.js";
export const CIRCLE_BUTTON_MARGIN = 16;
export const CIRCLE_BUTTON_GAP = 12;

/**
 * Always-visible circular icon button, screen-space on app.stage; subclass draws its own icon.
 */
export class CircleButtonLayer extends Container {

    /**
     * @param {Application} app
     * @param {string} glyphTextureName
     */
    constructor(app, glyphTextureName) {
        super();
        this._app = app;
        this.zIndex = HudLayer.OVERLAY_BUTTON;
        this._topOffset = 0;
        this._onPress = null;
        // suppressTouchGhostClick: avoids the dialog's click-outside directive seeing the ghost click.
        this._button = new CircleButtonSprite(glyphTextureName, () => {
            if (this._onPress !== null) {
                this._onPress();
            }
        }, {suppressTouchGhostClick: true});
        this.addChild(this._button);
        this._layout();
        app.renderer.on("resize", () => this._layout());
    }

    /**
     * @param {function(): void} callback
     * @returns {void}
     */
    onPress(callback) {
        this._onPress = callback;
    }

    /**
     * @param {TextureCache} textureCache
     */
    set textureCache(textureCache) {
        this._button.textureCache = textureCache;
    }

    /**
     * @returns {number} the button circle's bottom edge, for anchoring things below it
     */
    get bottomY() {
        return this.y + CIRCLE_BUTTON_RADIUS;
    }

    /**
     * Shifts the button down by `offset` px, clearing whatever currently occupies the top edge.
     * @param {number} offset
     * @returns {void}
     */
    setTopOffset(offset) {
        if (offset === this._topOffset) {
            return;
        }
        this._topOffset = offset;
        this._layout();
    }

    /**
     * This button's x position; the default sits alone in the top-right corner.
     * @protected
     * @returns {number}
     */
    _x() {
        return this._slotX(0);
    }

    /**
     * X position of the nth button slot from the top-right corner.
     * @protected
     * @param {number} slot
     * @returns {number}
     */
    _slotX(slot) {
        return this._app.screen.width - SafeArea.insets().right - CIRCLE_BUTTON_MARGIN - CIRCLE_BUTTON_RADIUS
            - slot * (2 * CIRCLE_BUTTON_RADIUS + CIRCLE_BUTTON_GAP);
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        this._button.restyle();
    }

    /**
     * @private
     * @returns {void}
     */
    _layout() {
        this.x = this._x();
        this.y = CIRCLE_BUTTON_MARGIN + CIRCLE_BUTTON_RADIUS + this._topOffset;
    }
}
