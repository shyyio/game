import {CanvasSource, Rectangle, Texture} from "pixi.js";
import {MAX_VIEWPORT_SCALE} from "@/client/constants.js";

const FRAME_PADDING = 3;
// Shelf packing wastes some area; widening the square by this keeps it near square.
const ATLAS_SLACK = 1.1;

/**
 * Where one drawn texture lands in its atlas, in world pixels.
 */
export class PackedFrameEntry {

    /**
     * @param {DrawnTextureEntry} drawn
     * @param {number} x
     * @param {number} y
     */
    constructor(drawn, x, y) {
        this.drawn = drawn;
        this.x = x;
        this.y = y;
    }
}

/**
 * The drawn textures' atlas: its canvas, the source its textures sample, and where each frame lies.
 */
export class DrawnAtlasEntry {

    /**
     * @param {HTMLCanvasElement} canvas
     * @param {CanvasSource} source
     * @param {PackedFrameEntry[]} frames
     * @param {number} resolution canvas pixels per world pixel
     */
    constructor(canvas, source, frames, resolution) {
        this.canvas = canvas;
        this.source = source;
        this.frames = frames;
        this.resolution = resolution;
    }
}

/**
 * Paints the drawn textures into one atlas and adds them to the cache, sharp at the closest zoom on
 * this screen as far as the GPU's texture size allows.
 * @param {TextureCache} textureCache
 * @param {DrawnTextureEntry[]} entries
 * @returns {DrawnAtlasEntry}
 */
export function installDrawnTextures(textureCache, entries) {
    const atlas = buildAtlas(entries, MAX_VIEWPORT_SCALE * window.devicePixelRatio, getMaxTextureSize());
    paintAtlas(atlas);
    const texturesByName = new Map();
    for (const frame of atlas.frames) {
        texturesByName.set(frame.drawn.name, new Texture({
            source: atlas.source,
            frame: new Rectangle(frame.x, frame.y, frame.drawn.width, frame.drawn.height),
        }));
    }
    textureCache.addTextures(texturesByName);
    return atlas;
}

/**
 * Paints the atlas over again in place, so every texture on it shows the colors now in force.
 * @param {DrawnAtlasEntry} atlas
 * @returns {void}
 */
export function repaintDrawnTextures(atlas) {
    paintAtlas(atlas);
    atlas.source.update();
}

/**
 * @param {DrawnTextureEntry[]} entries
 * @param {number} sharpResolution canvas pixels per world pixel that stay sharp at the closest zoom
 * @param {number} maxTextureSize
 * @returns {DrawnAtlasEntry}
 */
function buildAtlas(entries, sharpResolution, maxTextureSize) {
    const width = getAtlasWidth(entries);
    const frames = packFrames(entries, width);
    const height = frames.reduce((bottom, frame) => Math.max(bottom, frame.y + frame.drawn.height), 0) + FRAME_PADDING;
    // One pixel short of the limit, so rounding the canvas up still fits.
    const resolution = Math.min(sharpResolution, (maxTextureSize - 1) / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * resolution);
    canvas.height = Math.ceil(height * resolution);
    const source = new CanvasSource({
        resource: canvas,
        resolution,
        scaleMode: "linear",
        autoGenerateMipmaps: true,
    });
    return new DrawnAtlasEntry(canvas, source, frames, resolution);
}

/**
 * Draws every frame onto the atlas canvas, cleared first.
 * @param {DrawnAtlasEntry} atlas
 * @returns {void}
 */
function paintAtlas(atlas) {
    const resolution = atlas.resolution;
    const context = atlas.canvas.getContext("2d");
    context.clearRect(0, 0, atlas.canvas.width, atlas.canvas.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const frame of atlas.frames) {
        const drawn = frame.drawn;
        context.save();
        context.scale(resolution, resolution);
        context.beginPath();
        context.rect(
            frame.x - FRAME_PADDING,
            frame.y - FRAME_PADDING,
            drawn.width + 2 * FRAME_PADDING,
            drawn.height + 2 * FRAME_PADDING,
        );
        context.clip();
        context.translate(frame.x, frame.y);
        drawn.draw(context, drawn.width, drawn.height);
        context.restore();
    }
}

/**
 * A width that packs the entries into a roughly square atlas, so neither side hits the GPU limit
 * first.
 * @param {DrawnTextureEntry[]} entries
 * @returns {number} world pixels
 */
function getAtlasWidth(entries) {
    let area = 0;
    let widest = 0;
    for (const entry of entries) {
        area += (entry.width + 2 * FRAME_PADDING) * (entry.height + 2 * FRAME_PADDING);
        widest = Math.max(widest, entry.width + 2 * FRAME_PADDING);
    }
    return Math.max(widest, Math.ceil(Math.sqrt(area) * ATLAS_SLACK));
}

/**
 * The largest texture side this device's WebGL accepts.
 * @returns {number}
 */
function getMaxTextureSize() {
    const gl = document.createElement("canvas").getContext("webgl2");
    const size = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.getExtension("WEBGL_lose_context").loseContext();
    return size;
}

/**
 * Shelf-packs the entries left to right, tallest first.
 * @param {DrawnTextureEntry[]} entries
 * @param {number} width the atlas width in world pixels
 * @returns {PackedFrameEntry[]}
 */
function packFrames(entries, width) {
    const frames = [];
    let x = FRAME_PADDING;
    let y = FRAME_PADDING;
    let shelfHeight = 0;
    for (const entry of entries.toSorted((a, b) => b.height - a.height)) {
        if (x + entry.width + FRAME_PADDING > width) {
            x = FRAME_PADDING;
            y += shelfHeight + 2 * FRAME_PADDING;
            shelfHeight = 0;
        }
        frames.push(new PackedFrameEntry(entry, x, y));
        x += entry.width + 2 * FRAME_PADDING;
        shelfHeight = Math.max(shelfHeight, entry.height);
    }
    return frames;
}
