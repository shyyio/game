import {Container} from "pixi.js";
import {HUD_BOTTOM_OFFSET, ViewMode} from "@/client/constants.js";
import {CircleButtonSprite} from "@/client/hud/CircleButtonSprite.js";
import {HudLayer} from "@/client/hud/HudLayer.js";
import {CIRCLE_BUTTON_RADIUS as BUTTON_RADIUS} from "@/client/hud/UiScale.js";

const BUTTON_GAP = 10;
const MARGIN = 16;

/**
 * One entry in the map button stack: its display and whether it is shown.
 */
class MapButton {

    /**
     * @param {string} id
     * @param {CircleButtonSprite} sprite
     */
    constructor(id, sprite) {
        this.id = id;
        this.sprite = sprite;
        this.isShown = true;
    }
}

/**
 * Contextual map-mode buttons: bottom-right stack, zoomed-out only, each a one-shot action or
 * a mode entry (the mode's own bars take over once inside).
 */
export class MapButtonsLayer extends Container {

    /**
     * @param {Application} app
     */
    constructor(app) {
        super();
        this._app = app;
        this.zIndex = HudLayer.CONTROL;
        this.visible = false;
        this._zoomedOut = false;
        /**
         * @type {MapButton[]}
         */
        this._buttons = [];
        app.renderer.on("resize", () => this._layout());
    }

    /**
     * Registers a button; order in the stack follows registration order, bottom-up.
     * @param {string} id
     * @param {string} glyphTextureName
     * @param {function(): void} onPress
     * @returns {void}
     */
    addButton(id, glyphTextureName, onPress) {
        const button = new MapButton(id, new CircleButtonSprite(glyphTextureName, onPress));
        this._buttons.push(button);
        this.addChild(button.sprite);
        this._resync();
    }

    /**
     * @param {TextureCache} textureCache
     */
    set textureCache(textureCache) {
        for (const button of this._buttons) {
            button.sprite.textureCache = textureCache;
        }
    }

    /**
     * @param {string} id
     * @param {boolean} isShown
     * @returns {void}
     */
    setButtonVisible(id, isShown) {
        const button = this._require(id);
        if (button.isShown === isShown) {
            return;
        }
        button.isShown = isShown;
        this._resync();
    }

    /**
     * Shown zoomed out (map and overworld) only.
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this._zoomedOut = mode !== ViewMode.WORLD;
        this._resync();
    }

    /**
     * @private
     * @param {string} id
     * @returns {MapButton}
     */
    _require(id) {
        const button = this._buttons.find(b => b.id === id);
        if (button === undefined) {
            throw new RangeError(`Unknown map button: ${id}`);
        }
        return button;
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        for (const button of this._buttons) {
            button.sprite.restyle();
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _resync() {
        for (const button of this._buttons) {
            button.sprite.visible = button.isShown;
        }
        this.visible = this._zoomedOut && this._buttons.some(b => b.isShown);
        this._layout();
    }

    /**
     * Bottom-right stack, growing upward.
     * @private
     * @returns {void}
     */
    _layout() {
        const x = this._app.screen.width - MARGIN - BUTTON_RADIUS;
        let y = this._app.screen.height - HUD_BOTTOM_OFFSET - BUTTON_RADIUS;
        for (const button of this._buttons) {
            if (!button.isShown) {
                continue;
            }
            button.sprite.x = x;
            button.sprite.y = y;
            y -= BUTTON_RADIUS * 2 + BUTTON_GAP;
        }
    }
}
