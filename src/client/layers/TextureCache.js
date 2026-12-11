import {Assets, Spritesheet, Texture} from "pixi.js";

export class TextureCache {

    constructor() {
        /**
         * @type {Object.<string, Texture>}
         */
        this.textures = {};
        /**
         * Frames grouped into ordered sequences by base name, so animated sprites index frames as an array.
         * @type {Object.<string, Texture[]>}
         */
        this.animations = {};
    }

    /**
     * Loads the atlases in the order given, so a frame name two of them share belongs to the later
     * one: the core atlas first, then the mods in load order, and a mod can replace any texture.
     * @param {TextureAtlas[]} atlases
     * @returns {Promise<void>}
     */
    async load(atlases) {
        for (const atlas of atlases) {
            await this._loadAtlas(atlas);
        }
        this._buildAnimations();
    }

    /**
     * @private
     * @param {TextureAtlas} atlas
     * @returns {Promise<void>}
     */
    async _loadAtlas(atlas) {
        // A packaged mod's atlas arrives as a blob URL, which carries no extension for pixi to
        // pick a parser from; naming the texture parser makes both that and a plain URL work.
        const imageTexture = await Assets.load({src: atlas.imageUrl, parser: "texture"});
        imageTexture.source.scaleMode = "nearest";
        // TexturePacker sets scale=2 because source art was upscaled 2x; override so Pixi renders frames at actual pixel size.
        const data = {...atlas.sheetData, meta: {...atlas.sheetData.meta, scale: "1"}};
        const sheet = new Spritesheet(imageTexture, data);
        await sheet.parse();
        Object.assign(this.textures, sheet.textures);
    }

    /**
     * Adds textures drawn outside an atlas, replacing any of the same name.
     * @param {Map<string, Texture>} texturesByName
     * @returns {void}
     */
    addTextures(texturesByName) {
        for (const [name, texture] of texturesByName) {
            this.textures[name] = texture;
        }
        this._buildAnimations();
    }

    /**
     * Groups every "<base>/<index>" frame into this.animations[base][index].
     * @private
     */
    _buildAnimations() {
        this.animations = {};
        for (const name of Object.keys(this.textures)) {
            const slash = name.lastIndexOf("/");
            if (slash === -1) {
                continue;
            }
            const index = Number(name.slice(slash + 1));
            if (!Number.isInteger(index)) {
                continue;
            }
            const base = name.slice(0, slash);
            if (this.animations[base] === undefined) {
                this.animations[base] = [];
            }
            this.animations[base][index] = this.textures[name];
        }
    }

    /**
     * @param {string} name
     * @returns {boolean}
     */
    hasTexture(name) {
        return this.textures[name] !== undefined;
    }

    /**
     * The texture for `name`, throwing if it isn't loaded (a missing texture is a content bug).
     * @param {string} name
     * @returns {Texture}
     */
    get(name) {
        const texture = this.textures[name];
        if (texture === undefined) {
            throw new Error(`Unknown texture: "${name}"`);
        }
        return texture;
    }

    /**
     * The ordered frame textures for an animation sequence, throwing if no frames are grouped
     * under that base name.
     * @param {string} name base sequence name (e.g. "worker-walk")
     * @returns {Texture[]}
     */
    getAnimation(name) {
        const frames = this.animations[name];
        if (frames === undefined) {
            throw new Error(`Unknown animation sequence: "${name}"`);
        }
        return frames;
    }
}
