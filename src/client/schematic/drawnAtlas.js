import {CanvasSource, Rectangle, Texture} from "pixi.js";

const FRAME_PADDING = 3;
// The texture side every WebGL2 device accepts.
export const PAGE_SIZE_PX = 2048;

/**
 * Where one entry lands on its atlas page.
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
 * One page of the drawn textures' atlas: its canvas, the source its textures sample, and where each frame lies.
 */
export class AtlasPageEntry {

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
 * Paints the drawn textures onto atlas pages and adds them to the cache, each group sharp at its
 * closest scale on this screen.
 * @param {TextureCache} textureCache
 * @param {DrawnTextureGroupEntry[]} groups
 * @returns {AtlasPageEntry[]}
 */
export function installDrawnTextures(textureCache, groups) {
    const pages = groups.flatMap(group => buildPages(group.textures, group.closestScale * window.devicePixelRatio));
    const texturesByName = new Map();
    for (const page of pages) {
        paintPage(page);
        for (const frame of page.frames) {
            texturesByName.set(frame.drawn.name, new Texture({
                source: page.source,
                frame: new Rectangle(frame.x, frame.y, frame.drawn.width, frame.drawn.height),
            }));
        }
    }
    textureCache.addTextures(texturesByName);
    return pages;
}

/**
 * Paints the pages over again in place, so every texture on them shows the colors now in force.
 * @param {AtlasPageEntry[]} pages
 * @returns {void}
 */
export function repaintDrawnTextures(pages) {
    for (const page of pages) {
        paintPage(page);
        page.source.update();
    }
}

/**
 * @param {DrawnTextureEntry[]} entries
 * @param {number} sharpResolution canvas pixels per world pixel that stay sharp at the closest zoom
 * @returns {AtlasPageEntry[]}
 */
function buildPages(entries, sharpResolution) {
    const longestSide = entries.reduce((longest, entry) => Math.max(longest, entry.width, entry.height), 0);
    const resolution = Math.min(sharpResolution, PAGE_SIZE_PX / (longestSide + 2 * FRAME_PADDING));
    return packPages(entries, PAGE_SIZE_PX / resolution, FRAME_PADDING).map(frames => buildPage(frames, resolution));
}

/**
 * @param {PackedFrameEntry[]} frames
 * @param {number} resolution canvas pixels per world pixel
 * @returns {AtlasPageEntry}
 */
function buildPage(frames, resolution) {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE_SIZE_PX;
    const usedHeight = frames.reduce((bottom, frame) => Math.max(bottom, frame.y + frame.drawn.height + FRAME_PADDING), 0);
    canvas.height = Math.ceil(usedHeight * resolution);
    const source = new CanvasSource({
        resource: canvas,
        resolution,
        scaleMode: "linear",
        autoGenerateMipmaps: true,
    });
    return new AtlasPageEntry(canvas, source, frames, resolution);
}

/**
 * Draws every frame onto the page's canvas, cleared first.
 * @param {AtlasPageEntry} page
 * @returns {void}
 */
function paintPage(page) {
    const resolution = page.resolution;
    const context = page.canvas.getContext("2d");
    context.clearRect(0, 0, page.canvas.width, page.canvas.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    for (const frame of page.frames) {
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
 * Shelf-packs the entries left to right, tallest first, onto as many square pages as they fill.
 * @param {DrawnTextureEntry[]} entries
 * @param {number} pageSize a page's side
 * @param {number} padding clear room round each entry, in the entries' unit
 * @returns {PackedFrameEntry[][]} each page's frames
 */
export function packPages(entries, pageSize, padding) {
    const pages = [];
    let frames = [];
    let x = padding;
    let y = padding;
    let shelfHeight = 0;
    for (const entry of entries.toSorted((a, b) => b.height - a.height)) {
        if (x + entry.width + padding > pageSize) {
            x = padding;
            y += shelfHeight + 2 * padding;
            shelfHeight = 0;
        }
        if (y + entry.height + padding > pageSize) {
            pages.push(frames);
            frames = [];
            x = padding;
            y = padding;
            shelfHeight = 0;
        }
        frames.push(new PackedFrameEntry(entry, x, y));
        x += entry.width + 2 * padding;
        shelfHeight = Math.max(shelfHeight, entry.height);
    }
    pages.push(frames);
    return pages;
}
