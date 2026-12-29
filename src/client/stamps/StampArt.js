/**
 * A tinted rect of an art: where it lies from the art's center, and the stamp stretched over it.
 */
export class StampQuadEntry {

    /**
     * @param {Object} config
     * @param {number} config.centerX - in world pixels from the art's center
     * @param {number} config.centerY
     * @param {number} config.halfWidth
     * @param {number} config.halfHeight
     * @param {number} config.turn - clockwise quarter turns
     * @param {number} config.color
     * @param {StampFrameEntry} config.frame
     */
    constructor({
        centerX,
        centerY,
        halfWidth,
        halfHeight,
        turn,
        color,
        frame,
    }) {
        this.centerX = centerX;
        this.centerY = centerY;
        this.halfWidth = halfWidth;
        this.halfHeight = halfHeight;
        this.turn = turn;
        this.color = color;
        this.frame = frame;
    }
}

/**
 * The part of a stamp page a quad samples, in page pixels.
 */
export class StampFrameEntry {

    /**
     * @param {number} page
     * @param {number} left
     * @param {number} top
     * @param {number} right
     * @param {number} bottom
     */
    constructor(page, left, top, right, bottom) {
        this.page = page;
        this.left = left;
        this.top = top;
        this.right = right;
        this.bottom = bottom;
    }
}

/**
 * One named drawing as the tinted stamps that make it up, bottom first.
 */
export class StampArt {

    /**
     * @param {number} width - in world pixels
     * @param {number} height
     * @param {StampQuadEntry[]} quads
     */
    constructor(width, height, quads) {
        this.width = width;
        this.height = height;
        this.quads = quads;
    }
}
