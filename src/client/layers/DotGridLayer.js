import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {Geometry, GlProgram, Mesh, Shader} from "pixi.js";
import {chunkPosition} from "@/common/util.js";
import {CHUNK_PX, TILE_SIZE} from "@/client/constants.js";
import {ChunkSubscribeEvent, ChunkUnsubscribeEvent} from "@/common/CoreEvents.js";
import {GRID_DOT} from "@/common/schematicPalette.js";

const GRID_DOT_RADIUS = 1.6;

const VERTEX_SOURCE = `#version 300 es
in vec2 aPosition;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out highp vec2 vPosition;

void main() {
    vPosition = aPosition;
    gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}`;

const FRAGMENT_SOURCE = `#version 300 es
in highp vec2 vPosition;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
out vec4 finalColor;

void main() {
    highp vec2 fromCorner = (fract(vPosition / ${TILE_SIZE}.0 + 0.5) - 0.5) * ${TILE_SIZE}.0;
    highp float screenPixel = fwidth(vPosition.x) + fwidth(vPosition.y);
    ${/* Half of the summed derivative is one screen pixel at any quarter turn. */ ""}
    float coverage = clamp((${GRID_DOT_RADIUS} - length(fromCorner)) / (screenPixel * 0.5) + 0.5, 0.0, 1.0);
    finalColor = uColor * uWorldColorAlpha * coverage;
}`;

/**
 * The paper's dot at every tile corner, over each subscribed chunk.
 */
export class DotGridLayer extends AbstractDrawLayer {

    constructor() {
        super();
        /**
         * @type {Map<number, Mesh>}
         */
        this._chunks = new Map();
        // Every chunk is the same square, its dots drawn by the shader.
        this._chunkGeometry = new Geometry({
            attributes: {aPosition: [0, 0, CHUNK_PX, 0, CHUNK_PX, CHUNK_PX, 0, CHUNK_PX]},
            indexBuffer: [0, 1, 2, 0, 2, 3],
        });
        this._shader = new Shader({
            glProgram: GlProgram.from({name: "dot-grid", vertex: VERTEX_SOURCE, fragment: FRAGMENT_SOURCE}),
            resources: {},
        });
        this.restyle();
    }

    restyle() {
        this.tint = GRID_DOT.color;
    }

    get layerIndex() {
        return -10;
    }

    get eventClasses() {
        return [ChunkSubscribeEvent, ChunkUnsubscribeEvent];
    }

    onEvent(event) {
        if (event instanceof ChunkSubscribeEvent) {
            this._addChunk(event.chunkKey);
        } else if (event instanceof ChunkUnsubscribeEvent) {
            this._removeChunk(event.chunkKey);
        }
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _addChunk(chunkKey) {
        if (this._chunks.has(chunkKey)) {
            return;
        }
        const {x, y} = chunkPosition(chunkKey);
        const dots = new Mesh({geometry: this._chunkGeometry, shader: this._shader});
        dots.position.set(x * CHUNK_PX, y * CHUNK_PX);
        this._chunks.set(chunkKey, dots);
        this.addChild(dots);
    }

    /**
     * @private
     * @param {number} chunkKey
     * @returns {void}
     */
    _removeChunk(chunkKey) {
        const dots = this._chunks.get(chunkKey);
        if (dots === undefined) {
            return;
        }
        this.removeChild(dots);
        dots.destroy();
        this._chunks.delete(chunkKey);
    }
}
