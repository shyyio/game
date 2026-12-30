import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {GHOST_ALPHA, GHOST_BLOCKED_ALPHA, GHOST_BLOCKED_TINT, GHOST_TINT} from "@/client/Theme.js";
import {StampSprite} from "@/client/stamps/StampSprite.js";

/**
 * Draws the line a tool is about to place.
 * @abstract
 */
export class AbstractLineGhostLayer extends AbstractDrawLayer {

    constructor() {
        super();
        this._sprites = [];
    }

    get layerIndex() {
        return 200;
    }

    /**
     * Stays visible in map mode.
     * @param {boolean} value
     */
    set isMapMode(value) {}

    restyle() {
        for (const sprite of this._sprites) {
            sprite.restyle(this.stampCache);
        }
    }

    clear() {
        for (const sprite of this._sprites) {
            sprite.destroy({children: true});
        }
        this._sprites = [];
    }

    /**
     * @param {string} textureName
     * @param {number} x - its center, in world pixels
     * @param {number} y
     * @param {boolean} isBlocked
     * @returns {void}
     */
    _addSprite(textureName, x, y, isBlocked) {
        const sprite = new StampSprite();
        sprite.setArt(this.stampCache, textureName);
        sprite.position.set(x, y);
        sprite.tint = isBlocked ? GHOST_BLOCKED_TINT : GHOST_TINT;
        sprite.alpha = isBlocked ? GHOST_BLOCKED_ALPHA : GHOST_ALPHA;
        this._sprites.push(sprite);
        this.addChild(sprite);
    }
}
