import {Container} from "pixi.js";
import Haptics from "@/client/Haptics.js";
import {HUD_BOTTOM_OFFSET} from "@/client/constants.js";
import {HudLayer} from "@/client/hud/HudLayer.js";
import {CircleButtonSprite} from "@/client/hud/CircleButtonSprite.js";
import {ROTATE_GLYPH_TEXTURE_NAME} from "@/client/schematic/hudGlyphs.js";
import {CIRCLE_BUTTON_RADIUS as BUTTON_RADIUS} from "@/client/hud/UiScale.js";

const MARGIN_RIGHT = 16;

/**
 * On-screen pixi button that rotates the active tool clockwise, toggled with the tool selection.
 */
export class RotateButtonsLayer extends Container {

    /**
     * @param {Application} app - the canvas/stage this button lives in (screen space)
     * @param {ClientViewport} viewport - the game area; its screen width anchors the
     *     button, since the canvas can be inset from the right edge of the window
     */
    constructor(app, viewport) {
        super();
        this._app = app;
        this._viewport = viewport;
        this._onRotate = null;
        this.visible = false;
        this.zIndex = HudLayer.ROTATE_CONTROL;

        // stopNativePropagation: the press must not reach the viewport (pan) or be read as a
        // tap-to-place on the world beneath.
        this._button = new CircleButtonSprite(ROTATE_GLYPH_TEXTURE_NAME, () => {
            Haptics.tap();
            this._invoke(this._onRotate);
        }, {stopNativePropagation: true});
        this.addChild(this._button);

        // Re-anchor every frame so the button tracks the game area through window
        // resizes and changes to the canvas inset (which don't fire a renderer resize).
        this._layout();
        this._app.ticker.add(() => this._layout());
    }

    /**
     * @param {TextureCache} textureCache
     */
    set textureCache(textureCache) {
        this._button.textureCache = textureCache;
    }

    /**
     * Registers the click callback for the rotate (clockwise) button.
     * @param {function(): void} rotate
     */
    onRotate(rotate) {
        this._onRotate = rotate;
    }

    /**
     * @param {boolean} visible
     */
    setVisible(visible) {
        this.visible = visible;
    }

    /**
     * Toggles hit-testing of the buttons, off mid-drag so a pan crossing one isn't captured.
     * @param {boolean} enabled
     */
    setInteractive(enabled) {
        this.interactiveChildren = enabled;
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
     * @param {function(): void|null} callback
     */
    _invoke(callback) {
        if (callback != null) {
            callback();
        }
    }

    /**
     * Anchors the rotate button to the bottom-right, above the toolbar (the map buttons' spot,
     * which is free whenever a tool is active).
     * @private
     */
    _layout() {
        this._button.x = this._viewport.screenWidth - MARGIN_RIGHT - BUTTON_RADIUS;
        this._button.y = this._app.screen.height - HUD_BOTTOM_OFFSET - BUTTON_RADIUS;
    }
}
