/**
 * One texture the client draws at startup: its name, world-pixel size, and the strokes that paint
 * it into a canvas context whose origin is the frame's top-left corner.
 */
export class DrawnTextureEntry {

    /**
     * @param {string} name
     * @param {number} width
     * @param {number} height
     * @param {function(CanvasRenderingContext2D, number, number): void} draw
     */
    constructor(name, width, height, draw) {
        this.name = name;
        this.width = width;
        this.height = height;
        this.draw = draw;
    }
}

/**
 * Textures shown no closer than one scale, which their resolution follows.
 */
export class DrawnTextureGroupEntry {

    /**
     * @param {DrawnTextureEntry[]} textures
     * @param {number} closestScale - screen pixels per texture pixel, before the device's pixel ratio
     */
    constructor(textures, closestScale) {
        this.textures = textures;
        this.closestScale = closestScale;
    }
}
