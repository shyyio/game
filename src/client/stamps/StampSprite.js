import {Container} from "pixi.js";
import {StampBatch, StampMesh} from "@/client/stamps/StampMesh.js";

/**
 * One art drawn on its own, centered on its position.
 */
export class StampSprite extends Container {

    constructor() {
        super();
        /**
         * @type {string|null}
         */
        this._artName = null;
    }

    /**
     * @param {StampCache} stampCache
     * @param {string} artName
     * @returns {void}
     */
    setArt(stampCache, artName) {
        if (artName === this._artName) {
            return;
        }
        this._artName = artName;
        this.restyle(stampCache);
    }

    /**
     * Draws the art over again from the cache, which a theme change bakes anew.
     * @param {StampCache} stampCache
     * @returns {void}
     */
    restyle(stampCache) {
        for (const child of this.removeChildren()) {
            child.destroy();
        }
        if (this._artName === null) {
            return;
        }
        const batch = new StampBatch();
        this._addArt(batch, stampCache, this._artName);
        this.addChild(new StampMesh(stampCache, batch));
    }

    /**
     * Optional hook: lays the art around the origin; by default as it was drawn.
     * @param {StampBatch} batch
     * @param {StampCache} stampCache
     * @param {string} artName
     * @returns {void}
     */
    _addArt(batch, stampCache, artName) {
        batch.addArt(stampCache.get(artName), 0, 0, 0);
    }
}
