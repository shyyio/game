import {BufferImageSource} from "pixi.js";
import {MAX_VIEWPORT_SCALE, TILE_SIZE} from "@/client/constants.js";
import {packPages, PAGE_SIZE_PX} from "@/client/schematic/drawnAtlas.js";
import {COMPOSITE_ERASE, InkBoxEntry, InkRecorder} from "@/client/stamps/InkRecorder.js";
import {StampArt, StampFrameEntry, StampQuadEntry} from "@/client/stamps/StampArt.js";
import {createStampShader} from "@/client/stamps/stampShader.js";

// Stamps start on this grid, in page pixels, so they stay whole in the mipmaps world zoom samples.
const STAMP_GRID = 8;
// A stamp's corner lies on this many page pixels, one screen pixel at 1:1 zoom, so its mipmaps stay sharp.
const ORIGIN_STEP = 2;
// Clear room round each stamp, in page pixels.
const STAMP_PADDING = STAMP_GRID;
// The world-pixel length of the stamps that boxes stretch.
const BOX_STAMP_LENGTH = 8;
// Mark coordinates this many parts of a page pixel apart are the same.
const KEY_PRECISION = 16;
const RESOLUTION_STEP = 0.9;
const COLOR_CHANNELS = 4;

/**
 * Which sides of a stamp its quad cuts off, so its edge pixels run on past them.
 */
class StampCutEntry {

    /**
     * @param {boolean} left
     * @param {boolean} top
     * @param {boolean} right
     * @param {boolean} bottom
     */
    constructor(left, top, right, bottom) {
        this.left = left;
        this.top = top;
        this.right = right;
        this.bottom = bottom;
    }
}

const CUT_NONE = new StampCutEntry(false, false, false, false);
const CUT_ENDS = new StampCutEntry(true, false, true, false);
const CUT_ALL = new StampCutEntry(true, true, true, true);

/**
 * One distinct single-color shape, baked once however many arts use it.
 */
class StampEntry {

    /**
     * @param {Object} config
     * @param {InkMarkEntry[]} config.marks
     * @param {number} config.originX - the drawing pixel at the stamp's left edge
     * @param {number} config.originY
     * @param {number} config.pixelWidth
     * @param {number} config.pixelHeight
     * @param {StampCutEntry} config.cut
     */
    constructor({
        marks,
        originX,
        originY,
        pixelWidth,
        pixelHeight,
        cut,
    }) {
        this.marks = marks;
        this.originX = originX;
        this.originY = originY;
        this.pixelWidth = pixelWidth;
        this.pixelHeight = pixelHeight;
        this.cut = cut;
        // The room it packs into.
        this.width = Math.ceil(pixelWidth / STAMP_GRID) * STAMP_GRID;
        this.height = Math.ceil(pixelHeight / STAMP_GRID) * STAMP_GRID;
    }
}

/**
 * The world art baked as single-channel stamps, and each art's tinted quads by name.
 */
export class StampCache {

    constructor() {
        /**
         * @type {Map<string, StampArt>}
         */
        this._arts = new Map();
        /**
         * @type {BufferImageSource[]}
         */
        this._sources = [];
        /**
         * @type {Shader|null}
         */
        this.shader = null;
        /**
         * @type {StampFrameEntry|null}
         */
        this.solidFrame = null;
    }

    /**
     * Bakes the drawings in the theme now in force, sharp at the closest zoom on this screen.
     * @param {DrawnTextureEntry[]} entries
     * @param {number} maxPages - how many textures one draw may sample
     * @returns {void}
     */
    rebuild(entries, maxPages) {
        const recordings = new Map();
        for (const entry of entries) {
            const recorder = new InkRecorder();
            entry.draw(recorder, entry.width, entry.height);
            recordings.set(entry, recorder.layers);
        }
        let resolution = roundResolution(MAX_VIEWPORT_SCALE * window.devicePixelRatio);
        let sheet = new StampSheet(recordings, resolution);
        while (sheet.pages.length > maxPages) {
            resolution = roundResolution(resolution * RESOLUTION_STEP);
            sheet = new StampSheet(recordings, resolution);
        }
        this.destroy();
        this._sources = sheet.bakePages().map(alphas => new BufferImageSource({
            resource: alphas,
            width: PAGE_SIZE_PX,
            height: PAGE_SIZE_PX,
            format: "r8unorm",
            scaleMode: "linear",
            autoGenerateMipmaps: true,
            alphaMode: "no-premultiply-alpha",
        }));
        this.shader = createStampShader(this._sources);
        const framesByStamp = sheet.buildFrames();
        this.solidFrame = framesByStamp.get(sheet.solidStamp);
        this._arts = sheet.buildArts(framesByStamp);
    }

    /**
     * @param {string} name
     * @returns {boolean}
     */
    hasArt(name) {
        return this._arts.has(name);
    }

    /**
     * @param {string} name
     * @returns {StampArt}
     */
    get(name) {
        const art = this._arts.get(name);
        if (art === undefined) {
            throw new Error(`Unknown art: "${name}"`);
        }
        return art;
    }

    /**
     * @returns {void}
     */
    destroy() {
        if (this.shader !== null) {
            this.shader.destroy();
            this.shader = null;
        }
        for (const source of this._sources) {
            source.destroy();
        }
        this._sources = [];
    }
}

/**
 * @param {number} resolution
 * @returns {number} the nearest at which half a tile, and so any tile side, is whole page pixels
 */
function roundResolution(resolution) {
    const halfTile = TILE_SIZE / 2;
    return Math.round(resolution * halfTile) / halfTile;
}

/**
 * Where one art's quad lies and the stamp it samples, before the stamps have a place on a page.
 */
class PlacedStampEntry {

    /**
     * @param {StampEntry} stamp
     * @param {Object} quad - a {@link StampQuadEntry}'s config, less its frame
     */
    constructor(stamp, quad) {
        this.stamp = stamp;
        this.quad = quad;
    }
}

/**
 * Lays recorded drawings out as distinct stamps on pages, at one resolution.
 */
export class StampSheet {

    /**
     * @param {Map<DrawnTextureEntry, (InkLayerEntry|InkBoxEntry)[]>} recordings
     * @param {number} resolution - page pixels per world pixel
     */
    constructor(recordings, resolution) {
        this._resolution = resolution;
        /**
         * @type {Map<string, StampEntry>}
         */
        this._stamps = new Map();
        /**
         * @type {Map<DrawnTextureEntry, PlacedStampEntry[]>}
         */
        this._placed = new Map();
        // Full ink, for a quad of any size.
        this.solidStamp = this._getOrAddBoxStamp(BOX_STAMP_LENGTH, CUT_ALL);
        for (const [entry, layers] of recordings) {
            const placed = [];
            for (const layer of layers) {
                if (layer instanceof InkBoxEntry) {
                    for (const side of this._placeBox(entry, layer)) {
                        placed.push(side);
                    }
                } else {
                    placed.push(this._placeLayer(entry, layer));
                }
            }
            this._placed.set(entry, placed);
        }
        /**
         * @type {PackedFrameEntry[][]}
         */
        this.pages = packPages(Array.from(this._stamps.values()), PAGE_SIZE_PX, STAMP_PADDING);
    }

    /**
     * @returns {Uint8Array[]} each page's coverage
     */
    bakePages() {
        const canvas = new OffscreenCanvas(PAGE_SIZE_PX, PAGE_SIZE_PX);
        const context = canvas.getContext("2d", {willReadFrequently: true});
        return this.pages.map(frames => {
            context.clearRect(0, 0, PAGE_SIZE_PX, PAGE_SIZE_PX);
            for (const frame of frames) {
                this._paintStamp(context, frame);
            }
            const pixels = context.getImageData(0, 0, PAGE_SIZE_PX, PAGE_SIZE_PX).data;
            const alphas = new Uint8Array(PAGE_SIZE_PX * PAGE_SIZE_PX);
            for (let index = 0; index < alphas.length; index += 1) {
                alphas[index] = pixels[index * COLOR_CHANNELS + 3];
            }
            for (const frame of frames) {
                extendCutSides(alphas, frame);
            }
            return alphas;
        });
    }

    /**
     * @returns {Map<StampEntry, StampFrameEntry>} where each stamp lies on its page
     */
    buildFrames() {
        const framesByStamp = new Map();
        for (const [page, frames] of this.pages.entries()) {
            for (const {drawn, x, y} of frames) {
                framesByStamp.set(drawn, new StampFrameEntry(page, x, y, x + drawn.pixelWidth, y + drawn.pixelHeight));
            }
        }
        return framesByStamp;
    }

    /**
     * @param {Map<StampEntry, StampFrameEntry>} framesByStamp
     * @returns {Map<string, StampArt>} the arts by name
     */
    buildArts(framesByStamp) {
        const arts = new Map();
        for (const [entry, placed] of this._placed) {
            const quads = placed.map(({stamp, quad}) => new StampQuadEntry({...quad, frame: framesByStamp.get(stamp)}));
            arts.set(entry.name, new StampArt(entry.width, entry.height, quads));
        }
        return arts;
    }

    /**
     * A layer cropped to its ink; art filling whole tiles is cut at the tile's edge, so it meets the
     * next tile's.
     * @param {DrawnTextureEntry} entry
     * @param {InkLayerEntry} layer
     * @returns {PlacedStampEntry}
     * @private
     */
    _placeLayer(entry, layer) {
        const bounds = layer.getBounds();
        let cut = CUT_NONE;
        if (entry.width % TILE_SIZE === 0 && entry.height % TILE_SIZE === 0) {
            cut = new StampCutEntry(bounds.left <= 0, bounds.top <= 0, bounds.right >= entry.width, bounds.bottom >= entry.height);
        }
        const left = cut.left ? 0 : bounds.left;
        const top = cut.top ? 0 : bounds.top;
        const right = cut.right ? entry.width : bounds.right;
        const bottom = cut.bottom ? entry.height : bounds.bottom;
        const stamp = this._getOrAddStamp(layer.marks, {left, top, right, bottom}, cut);
        const origin = this._getOrigin(left, top, cut);
        const halfWidth = stamp.pixelWidth / this._resolution / 2;
        const halfHeight = stamp.pixelHeight / this._resolution / 2;
        return new PlacedStampEntry(stamp, {
            centerX: origin.x + halfWidth - entry.width / 2,
            centerY: origin.y + halfHeight - entry.height / 2,
            halfWidth,
            halfHeight,
            turn: 0,
            color: layer.color,
        });
    }

    /**
     * A box as one stretched quad, or as one per side of its outline.
     * @param {DrawnTextureEntry} entry
     * @param {InkBoxEntry} box
     * @returns {PlacedStampEntry[]}
     * @private
     */
    _placeBox(entry, box) {
        const {left, top, right, bottom} = box.bounds;
        const centerX = (left + right - entry.width) / 2;
        const centerY = (top + bottom - entry.height) / 2;
        const halfWidth = (right - left) / 2;
        const halfHeight = (bottom - top) / 2;
        if (box.lineWidth === null) {
            return [new PlacedStampEntry(this.solidStamp, {centerX, centerY, halfWidth, halfHeight, turn: 0, color: box.color})];
        }
        const stamp = this._getOrAddBoxStamp(box.lineWidth, CUT_ENDS);
        const halfLine = stamp.pixelHeight / this._resolution / 2;
        // How far the stamp's middle lies below its line's.
        const shift = stamp.originY + halfLine - box.lineWidth / 2;
        const sides = [];
        for (const sign of [-1, 1]) {
            sides.push(new PlacedStampEntry(stamp, {
                centerX,
                centerY: centerY + sign * halfHeight + shift,
                halfWidth: halfWidth + box.lineWidth / 2,
                halfHeight: halfLine,
                turn: 0,
                color: box.color,
            }));
            sides.push(new PlacedStampEntry(stamp, {
                centerX: centerX + sign * halfWidth - shift,
                centerY,
                halfWidth: halfHeight + box.lineWidth / 2,
                halfHeight: halfLine,
                turn: 1,
                color: box.color,
            }));
        }
        return sides;
    }

    /**
     * The bar of ink a box's quads stretch lengthwise.
     * @param {number} thickness
     * @param {StampCutEntry} cut
     * @returns {StampEntry}
     * @private
     */
    _getOrAddBoxStamp(thickness, cut) {
        const recorder = new InkRecorder();
        recorder.rect(0, 0, BOX_STAMP_LENGTH, thickness);
        recorder.fill();
        return this._getOrAddStamp(recorder.layers[0].marks, {left: 0, top: 0, right: BOX_STAMP_LENGTH, bottom: thickness}, cut);
    }

    /**
     * @param {InkMarkEntry[]} marks
     * @param {InkBounds} bounds
     * @param {StampCutEntry} cut
     * @returns {StampEntry}
     * @private
     */
    _getOrAddStamp(marks, bounds, cut) {
        const origin = this._getOrigin(bounds.left, bounds.top, cut);
        const stamp = new StampEntry({
            marks,
            originX: origin.x,
            originY: origin.y,
            pixelWidth: this._getPixelLength(origin.x, bounds.right, cut.right),
            pixelHeight: this._getPixelLength(origin.y, bounds.bottom, cut.bottom),
            cut,
        });
        const key = this._getStampKey(stamp);
        if (!this._stamps.has(key)) {
            this._stamps.set(key, stamp);
        }
        return this._stamps.get(key);
    }

    /**
     * A stamp's corner in the drawing, at least a page pixel clear of any side it does not cut.
     * @param {number} left
     * @param {number} top
     * @param {StampCutEntry} cut
     * @returns {Point}
     * @private
     */
    _getOrigin(left, top, cut) {
        const marginX = cut.left ? 0 : 1;
        const marginY = cut.top ? 0 : 1;
        return {
            x: Math.floor((left * this._resolution - marginX) / ORIGIN_STEP) * ORIGIN_STEP / this._resolution,
            y: Math.floor((top * this._resolution - marginY) / ORIGIN_STEP) * ORIGIN_STEP / this._resolution,
        };
    }

    /**
     * @param {number} from
     * @param {number} to
     * @param {boolean} isCut - whether the stamp ends at `to` with no pixel to spare
     * @returns {number}
     * @private
     */
    _getPixelLength(from, to, isCut) {
        const length = Math.ceil((to - from) * this._resolution);
        if (isCut) {
            return length;
        }
        return length + 1;
    }

    /**
     * What a stamp's pixels depend on: its marks from its own corner, its size and its cut sides.
     * @param {StampEntry} stamp
     * @returns {string}
     * @private
     */
    _getStampKey(stamp) {
        const {originX, originY, cut} = stamp;
        const origin = [originX, originY];
        const toKey = value => Math.round(value * this._resolution * KEY_PRECISION);
        const marks = stamp.marks.map(mark => {
            const segments = mark.segments.map(({method, args}) => {
                if (method === "ellipse") {
                    const [x, y, ...shape] = args;
                    return [method, toKey(x - originX), toKey(y - originY), ...shape.map(value => Number(value).toFixed(3))];
                }
                return [method, ...args.map((value, index) => toKey(value - origin[index % 2]))];
            });
            return [mark.strokeStyle, mark.isErasing, segments];
        });
        return JSON.stringify([stamp.pixelWidth, stamp.pixelHeight, cut, marks]);
    }

    /**
     * @param {OffscreenCanvasRenderingContext2D} context
     * @param {PackedFrameEntry} frame
     * @returns {void}
     * @private
     */
    _paintStamp(context, frame) {
        const stamp = frame.drawn;
        context.save();
        context.beginPath();
        context.rect(frame.x, frame.y, stamp.pixelWidth, stamp.pixelHeight);
        context.clip();
        context.translate(frame.x, frame.y);
        context.scale(this._resolution, this._resolution);
        context.translate(-stamp.originX, -stamp.originY);
        for (const mark of stamp.marks) {
            context.globalCompositeOperation = "source-over";
            if (mark.isErasing) {
                context.globalCompositeOperation = COMPOSITE_ERASE;
            }
            context.beginPath();
            for (const segment of mark.segments) {
                Reflect.apply(context[segment.method], context, segment.args);
            }
            if (mark.strokeStyle === null) {
                context.fill();
            } else {
                context.lineWidth = mark.strokeStyle.lineWidth;
                context.lineCap = mark.strokeStyle.lineCap;
                context.lineJoin = mark.strokeStyle.lineJoin;
                context.setLineDash(mark.strokeStyle.lineDash);
                context.stroke();
            }
        }
        context.restore();
    }
}

/**
 * Runs a stamp's edge pixels on past each side its quad cuts, so filtering there meets full ink.
 * @param {Uint8Array} alphas - the page's coverage
 * @param {PackedFrameEntry} frame
 * @returns {void}
 */
function extendCutSides(alphas, frame) {
    const {pixelWidth, pixelHeight, cut} = frame.drawn;
    const right = frame.x + pixelWidth;
    const bottom = frame.y + pixelHeight;
    for (let y = frame.y; y < bottom; y += 1) {
        const row = y * PAGE_SIZE_PX;
        if (cut.left) {
            alphas.fill(alphas[row + frame.x], row + frame.x - STAMP_PADDING, row + frame.x);
        }
        if (cut.right) {
            alphas.fill(alphas[row + right - 1], row + right, row + right + STAMP_PADDING);
        }
    }
    // Takes in the columns just extended, so a cut corner is full too.
    for (let distance = 1; distance <= STAMP_PADDING; distance += 1) {
        if (cut.top) {
            copyRowSpan(alphas, frame, frame.y, frame.y - distance);
        }
        if (cut.bottom) {
            copyRowSpan(alphas, frame, bottom - 1, bottom - 1 + distance);
        }
    }
}

/**
 * @param {Uint8Array} alphas - the page's coverage
 * @param {PackedFrameEntry} frame - whose columns to copy, its padding included
 * @param {number} fromY
 * @param {number} toY
 * @returns {void}
 */
function copyRowSpan(alphas, frame, fromY, toY) {
    const left = frame.x - STAMP_PADDING;
    const right = frame.x + frame.drawn.pixelWidth + STAMP_PADDING;
    alphas.copyWithin(toY * PAGE_SIZE_PX + left, fromY * PAGE_SIZE_PX + left, fromY * PAGE_SIZE_PX + right);
}
