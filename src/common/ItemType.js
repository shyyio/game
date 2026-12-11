/**
 * One frame of an item type's aging: the glyph color it shows from `fromAge` ticks old on.
 */
export class ItemAgeFrameEntry {

    /**
     * @param {number} color 0xRRGGBB
     * @param {number} fromAge ticks since the item was made
     */
    constructor(color, fromAge) {
        this.color = color;
        this.fromAge = fromAge;
    }
}

/**
 * One item type's definition, registered into the ItemRegistry at ModRegistry.freeze() from every
 * mod's declaration.items. The client draws it as a glyph lettered with its code.
 */
export class ItemType {

    /**
     * @param {string} name player-visible item name
     * @param {string} code one or two letters or digits the glyph shows
     * @param {ItemAgeFrameEntry[]} ageFrames the colors a fresh item cools through, youngest first
     */
    constructor(name, code, ageFrames = []) {
        this.name = name;
        this.code = code;
        this.ageFrames = ageFrames;
    }

    /**
     * @returns {string}
     */
    get textureName() {
        return `item/${this.name}`;
    }

    /**
     * @returns {boolean} whether the item's texture changes as it ages
     */
    get isAging() {
        return this.ageFrames.length > 0;
    }

    /**
     * @param {number} age ticks since the item was made
     * @returns {boolean} whether the age has reached the last frame, so the look stops changing
     */
    isFullyAged(age) {
        return age >= this.ageFrames[this.ageFrames.length - 1].fromAge;
    }

    /**
     * @param {number} age ticks since the item was made
     * @returns {string} texture name
     */
    getTextureByAge(age) {
        let texture = this.textureName;
        for (const [index, frame] of this.ageFrames.entries()) {
            if (frame.fromAge > age) {
                return texture;
            }
            texture = this.getTextureNameByAgeFrame(index);
        }
        return texture;
    }

    /**
     * @param {number} index into ageFrames
     * @returns {string}
     */
    getTextureNameByAgeFrame(index) {
        return `${this.textureName}/${index}`;
    }
}
