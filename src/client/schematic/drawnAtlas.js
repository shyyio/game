import {CanvasSource, Rectangle, Texture} from "pixi.js";
import {MAX_VIEWPORT_SCALE} from "@/client/constants.js";

const FRAME_PADDING = 3;
// Shelf packing wastes some area; widening the square by this keeps it near square.
const ATLAS_SLACK = 1.1;

/**
 * Where one drawn texture lands in its atlas, in world pixels.
 */
class PackedFrameEntry {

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
 * Paints the drawn textures into one atlas and adds them to the cache, sharp at the closest zoom on
 * this screen.
 * @param {TextureCache} textureCache
 * @param {DrawnTextureEntry[]} entries
 * @returns {void}
 */
export function installDrawnTextures(textureCache, entries) {
    const resolution = MAX_VIEWPORT_SCALE * window.devicePixelRatio;
    textureCache.addTextures(drawAtlas(entries, resolution, getMaxTextureSize()));
}

/**
 * @param {DrawnTextureEntry[]} entries
 * @param {number} resolution canvas pixels per world pixel
 * @param {number} maxTextureSize
 * @returns {Map<string, Texture>}
 */
function drawAtlas(entries, resolution, maxTextureSize) {
    const width = getAtlasWidth(entries);
    const frames = packFrames(entries, width);
    const height = frames.reduce((bottom, frame) => Math.max(bottom, frame.y + frame.drawn.height), 0) + FRAME_PADDING;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * resolution);
    canvas.height = Math.ceil(height * resolution);
    if (Math.max(canvas.width, canvas.height) > maxTextureSize) {
        throw new Error(`Drawn atlas ${canvas.width}x${canvas.height} exceeds the GPU's ${maxTextureSize}px limit`);
    }
    const context = canvas.getContext("2d");
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const frame of frames) {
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
    const source = new CanvasSource({
        resource: canvas,
        resolution,
        scaleMode: "linear",
        autoGenerateMipmaps: true,
    });
    const texturesByName = new Map();
    for (const frame of frames) {
        texturesByName.set(frame.drawn.name, new Texture({
            source,
            frame: new Rectangle(frame.x, frame.y, frame.drawn.width, frame.drawn.height),
        }));
    }
    return texturesByName;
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
