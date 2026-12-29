import {GlProgram, Shader} from "pixi.js";
import {PAGE_SIZE_PX} from "@/client/schematic/drawnAtlas.js";

const VERTEX_SOURCE = `#version 300 es
in vec2 aPoint;
in vec2 aPagePoint;
in vec4 aColorAndPage;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
uniform vec4 uWorldColorAlpha;
uniform vec2 uResolution;

out highp vec2 vPagePosition;
flat out vec4 vColor;
flat out int vPage;

void main() {
    mat3 toClip = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    ${/* The mesh moves in whole screen pixels, so its lines stay sharp through a pan. */ ""}
    vec2 halfScreen = uResolution / 2.0;
    vec2 origin = floor((toClip[2].xy + 1.0) * halfScreen + 0.5) / halfScreen - 1.0;
    gl_Position = vec4(origin + mat2(toClip) * aPoint, 0.0, 1.0);
    vPagePosition = aPagePoint / ${PAGE_SIZE_PX}.0;
    vColor = vec4(aColorAndPage.rgb / 255.0, 1.0) * uColor * uWorldColorAlpha;
    vPage = int(aColorAndPage.a + 0.5);
}`;

/**
 * @param {number} pageCount
 * @returns {string}
 */
function buildFragmentSource(pageCount) {
    const pages = Array.from({length: pageCount}, (_, page) => page);
    const uniforms = pages.map(page => `uniform sampler2D uPage${page};`).join("\n");
    const samples = pages.map(page => `if (vPage == ${page}) { coverage = texture(uPage${page}, vPagePosition).r; }`).join("\n    else ");
    return `#version 300 es
in highp vec2 vPagePosition;
flat in vec4 vColor;
flat in int vPage;
${uniforms}
out vec4 finalColor;

void main() {
    float coverage = 0.0;
    ${samples}
    finalColor = vColor * coverage;
}`;
}

/**
 * Tints single-channel stamps, choosing among the pages by quad.
 * @param {TextureSource[]} pages
 * @returns {Shader}
 */
export function createStampShader(pages) {
    const resources = {};
    for (const [page, source] of pages.entries()) {
        resources[`uPage${page}`] = source;
    }
    return new Shader({
        glProgram: GlProgram.from({name: "stamp", vertex: VERTEX_SOURCE, fragment: buildFragmentSource(pages.length)}),
        resources,
    });
}
