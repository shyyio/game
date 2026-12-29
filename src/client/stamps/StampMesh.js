import {Buffer, BufferUsage, Geometry, Mesh} from "pixi.js";

const VERTEX_BYTES = 16;
const QUAD_VERTICES = 4;
const QUAD_BYTES = VERTEX_BYTES * QUAD_VERTICES;
const VERTEX_WORDS = VERTEX_BYTES / 4;
const QUAD_CORNER_INDICES = [0, 1, 2, 0, 2, 3];
// The most vertices 16-bit indices reach.
const MAX_SHORT_VERTICES = 0x10000;
const INITIAL_QUAD_CAPACITY = 64;
// Each corner's side of its quad, clockwise from the top left.
const CORNER_X = [-1, 1, 1, -1];
const CORNER_Y = [-1, -1, 1, 1];
// Axis components by clockwise quarter turn.
const TURN_COS = [1, 0, -1, 0];
const TURN_SIN = [0, 1, 0, -1];

/**
 * Collects placed arts' quads into the vertices a {@link StampMesh} draws.
 */
export class StampBatch {

    constructor() {
        this._quadCount = 0;
        this._grow(INITIAL_QUAD_CAPACITY);
    }

    /**
     * @returns {number}
     */
    get quadCount() {
        return this._quadCount;
    }

    /**
     * @param {StampArt} art
     * @param {number} x - its center, in the mesh's pixels
     * @param {number} y
     * @param {number} turn - clockwise quarter turns
     * @returns {void}
     */
    addArt(art, x, y, turn) {
        for (const quad of art.quads) {
            this.addQuad(quad, x, y, turn);
        }
    }

    /**
     * @param {StampQuadEntry} quad
     * @param {number} x - its art's center, in the mesh's pixels
     * @param {number} y
     * @param {number} turn - clockwise quarter turns
     * @returns {void}
     */
    addQuad(quad, x, y, turn) {
        if ((this._quadCount + 1) * QUAD_BYTES > this._bytes.byteLength) {
            this._grow(2 * this._quadCount);
        }
        const {frame, color} = quad;
        const centerX = x + TURN_COS[turn] * quad.centerX - TURN_SIN[turn] * quad.centerY;
        const centerY = y + TURN_SIN[turn] * quad.centerX + TURN_COS[turn] * quad.centerY;
        const quadTurn = (turn + quad.turn) % TURN_COS.length;
        const cos = TURN_COS[quadTurn];
        const sin = TURN_SIN[quadTurn];
        for (let corner = 0; corner < QUAD_VERTICES; corner += 1) {
            const word = (this._quadCount * QUAD_VERTICES + corner) * VERTEX_WORDS;
            const alongX = CORNER_X[corner] * quad.halfWidth;
            const alongY = CORNER_Y[corner] * quad.halfHeight;
            this._floats[word] = centerX + cos * alongX - sin * alongY;
            this._floats[word + 1] = centerY + sin * alongX + cos * alongY;
            const pageX = CORNER_X[corner] < 0 ? frame.left : frame.right;
            const pageY = CORNER_Y[corner] < 0 ? frame.top : frame.bottom;
            const short = (word + 2) * 2;
            this._shorts[short] = pageX;
            this._shorts[short + 1] = pageY;
            const byte = (word + 3) * 4;
            this._bytes[byte] = color >> 16;
            this._bytes[byte + 1] = color >> 8;
            this._bytes[byte + 2] = color;
            this._bytes[byte + 3] = frame.page;
        }
        this._quadCount += 1;
    }

    /**
     * @returns {Uint8Array} a copy of the collected quads
     */
    getBytes() {
        return this._bytes.slice(0, this._quadCount * QUAD_BYTES);
    }

    /**
     * @param {number} quadCapacity
     * @returns {void}
     * @private
     */
    _grow(quadCapacity) {
        const buffer = new ArrayBuffer(quadCapacity * QUAD_BYTES);
        const bytes = new Uint8Array(buffer);
        if (this._quadCount > 0) {
            bytes.set(this._bytes);
        }
        this._bytes = bytes;
        this._floats = new Float32Array(buffer);
        this._shorts = new Uint16Array(buffer);
    }
}

/**
 * Draws a batch of stamp quads in one call.
 */
export class StampMesh extends Mesh {

    /**
     * @param {StampCache} stampCache
     * @param {StampBatch} batch
     */
    constructor(stampCache, batch) {
        const vertexBuffer = new Buffer({data: batch.getBytes(), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST});
        const indexBuffer = new Buffer({data: buildQuadIndices(batch.quadCount), usage: BufferUsage.INDEX | BufferUsage.COPY_DST});
        super({geometry: createStampGeometry(vertexBuffer, indexBuffer), shader: stampCache.shader});
    }

    /**
     * @returns {void}
     */
    destroy() {
        const geometry = this.geometry;
        super.destroy();
        geometry.destroy(true);
    }
}

/**
 * @param {number} quadCount
 * @returns {Uint16Array|Uint32Array} two triangles per quad
 */
function buildQuadIndices(quadCount) {
    const length = quadCount * QUAD_CORNER_INDICES.length;
    let indices;
    if (quadCount * QUAD_VERTICES > MAX_SHORT_VERTICES) {
        indices = new Uint32Array(length);
    } else {
        indices = new Uint16Array(length);
    }
    for (let index = 0; index < length; index += 1) {
        const quad = Math.floor(index / QUAD_CORNER_INDICES.length);
        indices[index] = quad * QUAD_VERTICES + QUAD_CORNER_INDICES[index % QUAD_CORNER_INDICES.length];
    }
    return indices;
}

/**
 * @param {Buffer} buffer
 * @param {Buffer} indexBuffer
 * @returns {Geometry}
 */
function createStampGeometry(buffer, indexBuffer) {
    const createAttribute = (format, offset) => ({buffer, format, offset, stride: VERTEX_BYTES});
    return new Geometry({
        attributes: {
            aPoint: createAttribute("float32x2", 0),
            aPagePoint: createAttribute("uint16x2", 8),
            aColorAndPage: createAttribute("uint8x4", 12),
        },
        indexBuffer,
    });
}
