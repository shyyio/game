import {Container, Graphics, Text} from "pixi.js";
import {GAME_FONT} from "@/client/constants.js";
import {FRAME_LINE, WELL_TINT, ACTIVE_ACCENT} from "@/client/Theme.js";
import {HudLayer} from "@/client/hud/HudLayer.js";
import {hardShadowSprite} from "@/client/hud/slotFrame.js";
import {LIFTED_SHADOW_ALPHA} from "@/client/hud/UIPanel.js";
import {Tween, easeOutBack} from "@/client/layers/Tween.js";
import ReducedMotion from "@/client/ReducedMotion.js";
import SafeArea from "@/client/SafeArea.js";

const MARGIN_TOP = 16;
const HEIGHT = 40;
const RADIUS = 3;
const PADDING_LEFT = 14;
const PADDING_RIGHT = 16;
const MARKER_SIZE = 8;
const MARKER_GAP = 12;
const SHADOW_OFFSET = 4;
export const NOTICE_FONT_SIZE = 13;
// The snackbar drops in from above the screen's top edge.
const DROP_DURATION_MS = 400;
const DROP_DISTANCE = 70;

// How long a notice stays up; a new notify() call restarts this from the current message.
const NOTICE_DURATION_MS = 3000;

/**
 * Top-center snackbar (discoveries, claim rejections, session disconnects); host drives it via
 * {@link NoticeLayer#notify}.
 */
export class NoticeLayer extends Container {

    /**
     * @param {Application} app
     */
    constructor(app) {
        super();
        this._app = app;
        // Display-only: never a hit target (the stage is interactive for mobile pinch).
        this.eventMode = "none";
        this.zIndex = HudLayer.NOTICE;
        this.visible = false;
        this._timer = null;
        this._drop = new Tween(0, DROP_DURATION_MS);
        this._width = 0;

        this._panel = new Container();
        this._background = new Container();
        this._panel.addChild(this._background);
        this._text = new Text({
            text: "",
            style: {fontFamily: GAME_FONT, fontSize: NOTICE_FONT_SIZE, fill: WELL_TINT, fontWeight: "500"},
        });
        this._panel.addChild(this._text);
        this.addChild(this._panel);
        app.renderer.on("resize", () => this._center());
        app.ticker.add(() => this._advance(app.ticker.deltaMS));
    }

    /**
     * Shows a message for {@link NOTICE_DURATION_MS}, replacing and re-timing any notice
     * already showing.
     * @param {string} text
     * @returns {void}
     */
    notify(text) {
        this._text.text = text;
        this._draw();
        if (!this.visible && !ReducedMotion.isEnabled) {
            this._drop.reset(-DROP_DISTANCE);
            this._drop.to(0, easeOutBack);
        }
        this._center();
        this.visible = true;
        if (this._timer !== null) {
            window.clearTimeout(this._timer);
        }
        this._timer = window.setTimeout(() => {
            this._timer = null;
            this.visible = false;
        }, NOTICE_DURATION_MS);
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        this._text.style.fill = WELL_TINT;
        this._draw();
    }

    /**
     * Draws the dark bar and its amber marker around the text.
     * @private
     * @returns {void}
     */
    _draw() {
        for (const child of this._background.removeChildren()) {
            child.destroy();
        }
        const textX = PADDING_LEFT + MARKER_SIZE + MARKER_GAP;
        const width = Math.ceil(textX + this._text.width + PADDING_RIGHT);
        this._background.addChild(hardShadowSprite(width, HEIGHT, SHADOW_OFFSET, LIFTED_SHADOW_ALPHA));
        this._background.addChild(new Graphics()
            .roundRect(0, 0, width, HEIGHT, RADIUS)
            .fill(FRAME_LINE)
            .rect(PADDING_LEFT, (HEIGHT - MARKER_SIZE) / 2, MARKER_SIZE, MARKER_SIZE)
            .fill(ACTIVE_ACCENT));
        this._text.position.set(textX, Math.round((HEIGHT - this._text.height) / 2));
        this._width = width;
    }

    /**
     * @private
     * @param {number} deltaMS
     * @returns {void}
     */
    _advance(deltaMS) {
        if (!this.visible) {
            return;
        }
        this._drop.advance(deltaMS);
        this._center();
    }

    /**
     * @private
     * @returns {void}
     */
    _center() {
        this._panel.x = Math.round((this._app.screen.width - this._width) / 2);
        this._panel.y = SafeArea.insets().top + MARGIN_TOP + this._drop.value;
    }
}
