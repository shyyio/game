import {Circle, Container, Sprite} from "pixi.js";
import {trackTap} from "@/client/layers/pixiUtils.js";
import {RAISE_HEIGHT} from "@/client/hud/slotFrame.js";
import {CIRCLE_BUTTON_RADIUS} from "@/client/hud/UiScale.js";
import {
    CIRCLE_BUTTON_BASE_TEXTURE_NAME,
    CIRCLE_BUTTON_FACE_HOVER_TEXTURE_NAME,
    CIRCLE_BUTTON_FACE_TEXTURE_NAME,
    CIRCLE_BUTTON_TEXTURE_RADIUS,
} from "@/client/schematic/circleButtonTextures.js";

// The glyph texture's side, as a share of the button's radius.
const GLYPH_SIZE_PER_RADIUS = 1.2;

/**
 * A round raised button: a ringed face standing on its lip, sinking onto it while pressed, with
 * a drawn glyph at its center. Shows nothing until its textures are handed over.
 */
export class CircleButtonSprite extends Container {

    /**
     * @param {string} glyphTextureName
     * @param {function(): void} onPress
     * @param {Object} [tapOptions] - passed to trackTap
     */
    constructor(glyphTextureName, onPress, tapOptions) {
        super();
        this._glyphTextureName = glyphTextureName;
        this._faceTexture = null;
        this._faceHoverTexture = null;
        this.cursor = "pointer";
        this.hitArea = new Circle(0, 0, CIRCLE_BUTTON_TEXTURE_RADIUS);
        this._base = new Sprite();
        this._base.anchor.set(0.5);
        this.addChild(this._base);
        this._cap = new Container();
        this._face = new Sprite();
        this._face.anchor.set(0.5);
        this._cap.addChild(this._face);
        this._glyph = new Sprite();
        this._glyph.anchor.set(0.5);
        this._cap.addChild(this._glyph);
        this.addChild(this._cap);
        trackTap(this, onPress, tapOptions);
        this.on("pointerover", () => this._face.texture = this._faceHoverTexture);
        this.on("pointerout", () => {
            this._face.texture = this._faceTexture;
            this._cap.y = 0;
        });
        this.on("pointerdown", () => this._cap.y = RAISE_HEIGHT);
        this.on("pointerup", () => this._cap.y = 0);
        this.on("pointerupoutside", () => this._cap.y = 0);
        this.restyle();
    }

    /**
     * Resizes for the current UI scale; the drawn textures carry the theme.
     * @returns {void}
     */
    restyle() {
        this.scale.set(CIRCLE_BUTTON_RADIUS / CIRCLE_BUTTON_TEXTURE_RADIUS);
    }

    /**
     * @param {TextureCache} textureCache
     */
    set textureCache(textureCache) {
        this._faceTexture = textureCache.get(CIRCLE_BUTTON_FACE_TEXTURE_NAME);
        this._faceHoverTexture = textureCache.get(CIRCLE_BUTTON_FACE_HOVER_TEXTURE_NAME);
        this._base.texture = textureCache.get(CIRCLE_BUTTON_BASE_TEXTURE_NAME);
        this._face.texture = this._faceTexture;
        this._glyph.texture = textureCache.get(this._glyphTextureName);
        const glyphSide = CIRCLE_BUTTON_TEXTURE_RADIUS * GLYPH_SIZE_PER_RADIUS;
        this._glyph.setSize(glyphSide, glyphSide);
    }
}
