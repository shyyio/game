import {Sprite} from "pixi.js";
import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {getObjectCenter} from "@/client/layers/objectArtPlacement.js";
import {Direction} from "@/common/constants.js";

/**
 * A texture centered on an object's geometry and turned to its facing.
 */
class ObjectSprite extends Sprite {

    /**
     * @param {Object} config
     * @param {number} config.tileX
     * @param {number} config.tileY
     * @param {Direction} config.direction
     * @param {Texture} config.texture
     * @param {ObjectType} config.type
     */
    constructor({
        tileX,
        tileY,
        direction,
        texture,
        type,
    }) {
        super(texture);
        this.anchor = 0.5;
        this.angle = Direction.angle(direction);
        this.position.copyFrom(getObjectCenter(type, tileX, tileY, direction));
    }
}

/**
 * Draws inspect highlights on hover. Mods drive it with InspectHighlights.
 */
export class InspectLayer extends AbstractDrawLayer {

    constructor() {
        super();
        this._sprites = [];
    }

    get layerIndex() {
        // Above object/overlay/ghost layers.
        return 300;
    }

    /**
     * Stays visible in map mode: the hover highlight reads at any zoom.
     * @param {boolean} value
     */
    set isMapMode(value) {}

    /**
     * Replaces the current highlights (empty clears).
     * @param {InspectHighlightSprite[]} highlights
     */
    show(highlights) {
        this.clear();
        for (const highlight of highlights) {
            let variantSuffix;
            if (highlight.alt) {
                variantSuffix = "-alt";
            } else {
                variantSuffix = "";
            }
            const texture = this.textureCache.get(`inspect/${highlight.type.geometryName}${variantSuffix}`);
            const sprite = new ObjectSprite({
                tileX: highlight.tileX,
                tileY: highlight.tileY,
                direction: highlight.direction,
                texture,
                type: highlight.type,
            });
            this.addChild(sprite);
            this._sprites.push(sprite);
        }
    }

    /**
     * Hides or reveals the highlights; a bracketed item outranks them. Rides `renderable`, since
     * the view-mode machinery owns `visible`.
     * @param {boolean} isSuppressed
     * @returns {void}
     */
    setSuppressed(isSuppressed) {
        this.renderable = !isSuppressed;
    }

    clear() {
        for (const sprite of this._sprites) {
            sprite.destroy();
            this.removeChild(sprite);
        }
        this._sprites.splice(0);
    }
}
