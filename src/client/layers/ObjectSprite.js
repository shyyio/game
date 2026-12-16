import {Sprite} from "pixi.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";
import {getFaceOffset, getFaceTextureOrNull, getUprightTextureName} from "@/client/schematic/objectSymbols.js";

/**
 * Object sprite, centered on its type's geometry and rotated to its facing, with its symbol's face
 * kept upright over it. The derived Object layers build it from a type + texture.
 */
export class ObjectSprite extends Sprite {

    /**
     * @param {Object} config
     * @param config.id {number}
     * @param config.tileX {number}
     * @param config.tileY {number}
     * @param config.direction {Direction}
     * @param config.texture {Texture} already resolved
     * @param config.type {ObjectType} for the geometry the sprite centers on
     * @param [config.faceTexture] {Texture|null} the symbol's icon and label for this facing
     */
    constructor({
        id,
        tileX,
        tileY,
        direction,
        texture,
        type,
        faceTexture = null,
    }) {
        super(texture);

        this.id = id;
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
        this.anchor = 0.5;
        this.angle = Direction.angle(direction);

        // Center on the geometry's centroid: a 1x1 sits on its tile, a 1x2 on its midpoint.
        const cells = type.geometry.getTilesByDirection(direction);
        const sum = cells.reduce((acc, cell) => ({x: acc.x + cell.x, y: acc.y + cell.y}), {x: 0, y: 0});
        this.position.set(
            (tileX + sum.x / cells.length) * TILE_SIZE + TILE_SIZE / 2,
            (tileY + sum.y / cells.length) * TILE_SIZE + TILE_SIZE / 2,
        );
        this._faceOffset = getFaceOffset(type);
        /**
         * @type {Sprite|null}
         * @private
         */
        this._face = null;
        this.faceTexture = faceTexture;
    }

    /**
     * Shows the symbol's icon and label upright over it; null shows none.
     * @param {Texture|null} faceTexture
     */
    set faceTexture(faceTexture) {
        if (this._face !== null) {
            this._face.destroy();
            this._face = null;
        }
        if (faceTexture === null) {
            return;
        }
        this._face = this.addChild(new Sprite(faceTexture));
        this._face.anchor.set(0.5);
        this._face.position.set(this._faceOffset.x, this._faceOffset.y);
        this._face.angle = -this.angle;
    }

    /**
     * Draws the art `artTextureName` names at this sprite's facing, its face upright over it.
     * @param {TextureCache} textureCache
     * @param {string} artTextureName
     * @returns {void}
     */
    setArt(textureCache, artTextureName) {
        this.texture = textureCache.get(getUprightTextureName(textureCache, artTextureName, this.direction));
        this.faceTexture = getFaceTextureOrNull(textureCache, artTextureName, this.direction);
    }

    /**
     * Renders this sprite as a placement-preview ghost in the given tint and alpha.
     * @param {number} tint
     * @param {number} [alpha]
     */
    setGhost(tint, alpha=1) {
        this.tint = tint;
        this.alpha = alpha;
    }
}
