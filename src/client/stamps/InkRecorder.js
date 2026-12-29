// A rect at least this long on both sides, in world pixels, draws as stretched quads.
const MIN_BOX_SIDE = 32;
// The canvas compositing mode that clears what is drawn under a mark.
export const COMPOSITE_ERASE = "destination-out";
// How many points stand in for a curve when its bounds are measured.
const CURVE_SAMPLES = 32;

/**
 * @typedef {Object} InkBounds
 * @property {number} left
 * @property {number} top
 * @property {number} right
 * @property {number} bottom
 */

/**
 * One path segment in the drawing's own pixels: a canvas path method and its arguments.
 */
export class PathSegmentEntry {

    /**
     * @param {string} method
     * @param {Array<number|boolean>} args
     */
    constructor(method, args) {
        this.method = method;
        this.args = args;
    }
}

/**
 * One fill or stroke of a path.
 */
export class InkMarkEntry {

    /**
     * @param {PathSegmentEntry[]} segments
     * @param {InkBounds} bounds
     * @param {StrokeStyleEntry|null} strokeStyle - null for a fill
     * @param {boolean} isErasing - whether it clears its layer's earlier marks
     */
    constructor(segments, bounds, strokeStyle, isErasing) {
        this.segments = segments;
        this.bounds = bounds;
        this.strokeStyle = strokeStyle;
        this.isErasing = isErasing;
    }
}

/**
 * How a stroked mark's line draws, in the drawing's own pixels.
 */
export class StrokeStyleEntry {

    /**
     * @param {number} lineWidth
     * @param {string} lineCap
     * @param {string} lineJoin
     * @param {number[]} lineDash
     */
    constructor(lineWidth, lineCap, lineJoin, lineDash) {
        this.lineWidth = lineWidth;
        this.lineCap = lineCap;
        this.lineJoin = lineJoin;
        this.lineDash = lineDash;
    }
}

/**
 * Marks drawn one after another in one color.
 */
export class InkLayerEntry {

    /**
     * @param {number} color
     */
    constructor(color) {
        this.color = color;
        /**
         * @type {InkMarkEntry[]}
         */
        this.marks = [];
    }

    /**
     * @returns {InkBounds}
     */
    getBounds() {
        const inked = this.marks.filter(mark => !mark.isErasing);
        return {
            left: inked.reduce((least, mark) => Math.min(least, mark.bounds.left), Infinity),
            top: inked.reduce((least, mark) => Math.min(least, mark.bounds.top), Infinity),
            right: inked.reduce((most, mark) => Math.max(most, mark.bounds.right), -Infinity),
            bottom: inked.reduce((most, mark) => Math.max(most, mark.bounds.bottom), -Infinity),
        };
    }
}

/**
 * A large upright rect, filled when `lineWidth` is null and outlined otherwise.
 */
export class InkBoxEntry {

    /**
     * @param {number} color
     * @param {InkBounds} bounds - of the rect itself, its line's outer half left out
     * @param {number|null} lineWidth
     */
    constructor(color, bounds, lineWidth) {
        this.color = color;
        this.bounds = bounds;
        this.lineWidth = lineWidth;
    }
}

/**
 * Stands in for a canvas context while a drawing runs, and splits it into its single-color layers.
 */
export class InkRecorder {

    constructor() {
        /**
         * @type {(InkLayerEntry|InkBoxEntry)[]}
         */
        this.layers = [];
        this.strokeStyle = "#000000";
        this.fillStyle = "#000000";
        this.lineWidth = 1;
        this.lineCap = "round";
        this.lineJoin = "round";
        this.globalCompositeOperation = "source-over";
        this._lineDash = [];
        // The current transform: a uniform scale and turn, then a move.
        this._scale = 1;
        this._angle = 0;
        this._x = 0;
        this._y = 0;
        this._stack = [];
        /**
         * @type {PathSegmentEntry[]}
         */
        this._segments = [];
        /**
         * @type {Point[]}
         */
        this._points = [];
    }

    save() {
        this._stack.push({
            strokeStyle: this.strokeStyle,
            fillStyle: this.fillStyle,
            lineWidth: this.lineWidth,
            lineCap: this.lineCap,
            lineJoin: this.lineJoin,
            globalCompositeOperation: this.globalCompositeOperation,
            _lineDash: this._lineDash,
            _scale: this._scale,
            _angle: this._angle,
            _x: this._x,
            _y: this._y,
        });
    }

    restore() {
        Object.assign(this, this._stack.pop());
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    translate(x, y) {
        const point = this._toDrawing(x, y);
        this._x = point.x;
        this._y = point.y;
    }

    /**
     * @param {number} angle
     */
    rotate(angle) {
        this._angle += angle;
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    scale(x, y) {
        if (x !== y || x <= 0) {
            throw new Error(`Art cannot scale unevenly: ${x}, ${y}`);
        }
        this._scale *= x;
    }

    /**
     * @param {number[]} lineDash
     */
    setLineDash(lineDash) {
        this._lineDash = lineDash;
    }

    beginPath() {
        this._segments = [];
        this._points = [];
    }

    closePath() {
        this._segments.push(new PathSegmentEntry("closePath", []));
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    moveTo(x, y) {
        this._pushPoints("moveTo", [x, y]);
    }

    /**
     * @param {number} x
     * @param {number} y
     */
    lineTo(x, y) {
        this._pushPoints("lineTo", [x, y]);
    }

    /**
     * @param {number} controlX
     * @param {number} controlY
     * @param {number} x
     * @param {number} y
     */
    quadraticCurveTo(controlX, controlY, x, y) {
        this._pushPoints("quadraticCurveTo", [controlX, controlY, x, y]);
    }

    /**
     * @param {number} fromControlX
     * @param {number} fromControlY
     * @param {number} toControlX
     * @param {number} toControlY
     * @param {number} x
     * @param {number} y
     */
    bezierCurveTo(fromControlX, fromControlY, toControlX, toControlY, x, y) {
        this._pushPoints("bezierCurveTo", [fromControlX, fromControlY, toControlX, toControlY, x, y]);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} radius
     * @param {number} startAngle
     * @param {number} endAngle
     * @param {boolean} [isCounterclockwise]
     */
    arc(x, y, radius, startAngle, endAngle, isCounterclockwise = false) {
        this.ellipse(x, y, radius, radius, 0, startAngle, endAngle, isCounterclockwise);
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} radiusX
     * @param {number} radiusY
     * @param {number} rotation
     * @param {number} startAngle
     * @param {number} endAngle
     * @param {boolean} [isCounterclockwise]
     */
    ellipse(x, y, radiusX, radiusY, rotation, startAngle, endAngle, isCounterclockwise = false) {
        const center = this._toDrawing(x, y);
        this._segments.push(new PathSegmentEntry("ellipse", [
            center.x,
            center.y,
            radiusX * this._scale,
            radiusY * this._scale,
            rotation + this._angle,
            startAngle,
            endAngle,
            isCounterclockwise,
        ]));
        const sweep = getArcSweep(startAngle, endAngle, isCounterclockwise);
        for (let sample = 0; sample <= CURVE_SAMPLES; sample += 1) {
            const angle = startAngle + sweep * sample / CURVE_SAMPLES;
            const alongX = radiusX * Math.cos(angle);
            const alongY = radiusY * Math.sin(angle);
            this._points.push(this._toDrawing(
                x + alongX * Math.cos(rotation) - alongY * Math.sin(rotation),
                y + alongX * Math.sin(rotation) + alongY * Math.cos(rotation),
            ));
        }
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} width
     * @param {number} height
     */
    rect(x, y, width, height) {
        this.moveTo(x, y);
        this.lineTo(x + width, y);
        this.lineTo(x + width, y + height);
        this.lineTo(x, y + height);
        this.closePath();
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} width
     * @param {number} height
     * @param {number} radius
     */
    roundRect(x, y, width, height, radius) {
        const right = x + width;
        const bottom = y + height;
        this.moveTo(x + radius, y);
        this.arc(right - radius, y + radius, radius, -Math.PI / 2, 0);
        this.arc(right - radius, bottom - radius, radius, 0, Math.PI / 2);
        this.arc(x + radius, bottom - radius, radius, Math.PI / 2, Math.PI);
        this.arc(x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
        this.closePath();
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} width
     * @param {number} height
     */
    fillRect(x, y, width, height) {
        if (this._isBox(width, height)) {
            this.layers.push(new InkBoxEntry(parseColor(this.fillStyle), this._getBoxBounds(x, y, width, height), null));
        } else {
            this.beginPath();
            this.rect(x, y, width, height);
            this.fill();
        }
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} width
     * @param {number} height
     */
    strokeRect(x, y, width, height) {
        if (this._isBox(width, height)) {
            this.layers.push(new InkBoxEntry(
                parseColor(this.strokeStyle),
                this._getBoxBounds(x, y, width, height),
                this.lineWidth * this._scale,
            ));
        } else {
            this.beginPath();
            this.rect(x, y, width, height);
            this.stroke();
        }
    }

    fill() {
        this._pushMark(this.fillStyle, 0, null);
    }

    stroke() {
        const lineWidth = this.lineWidth * this._scale;
        this._pushMark(this.strokeStyle, lineWidth / 2, new StrokeStyleEntry(
            lineWidth,
            this.lineCap,
            this.lineJoin,
            this._lineDash.map(length => length * this._scale),
        ));
    }

    /**
     * @param {string} style
     * @param {number} reach - how far the ink runs past the path
     * @param {StrokeStyleEntry|null} strokeStyle
     * @returns {void}
     * @private
     */
    _pushMark(style, reach, strokeStyle) {
        if (this._points.length === 0) {
            return;
        }
        const isErasing = this.globalCompositeOperation === COMPOSITE_ERASE;
        const color = parseColor(style);
        let layer = this.layers[this.layers.length - 1];
        if (!(layer instanceof InkLayerEntry) || layer.color !== color) {
            layer = new InkLayerEntry(color);
            this.layers.push(layer);
        }
        const bounds = {
            left: this._points.reduce((least, point) => Math.min(least, point.x), Infinity) - reach,
            top: this._points.reduce((least, point) => Math.min(least, point.y), Infinity) - reach,
            right: this._points.reduce((most, point) => Math.max(most, point.x), -Infinity) + reach,
            bottom: this._points.reduce((most, point) => Math.max(most, point.y), -Infinity) + reach,
        };
        layer.marks.push(new InkMarkEntry(this._segments.slice(), bounds, strokeStyle, isErasing));
    }

    /**
     * Pushes a segment whose arguments are all points, its control points counted into the bounds.
     * @param {string} method
     * @param {number[]} coordinates - flat x, y pairs
     * @returns {void}
     * @private
     */
    _pushPoints(method, coordinates) {
        const args = [];
        for (let index = 0; index < coordinates.length; index += 2) {
            const point = this._toDrawing(coordinates[index], coordinates[index + 1]);
            args.push(point.x, point.y);
            this._points.push(point);
        }
        this._segments.push(new PathSegmentEntry(method, args));
    }

    /**
     * @param {number} width
     * @param {number} height
     * @returns {boolean}
     * @private
     */
    _isBox(width, height) {
        return this._angle === 0 && Math.min(width, height) * this._scale >= MIN_BOX_SIDE;
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} width
     * @param {number} height
     * @returns {InkBounds}
     * @private
     */
    _getBoxBounds(x, y, width, height) {
        const from = this._toDrawing(x, y);
        const to = this._toDrawing(x + width, y + height);
        return {left: from.x, top: from.y, right: to.x, bottom: to.y};
    }

    /**
     * @param {number} x
     * @param {number} y
     * @returns {Point}
     * @private
     */
    _toDrawing(x, y) {
        const cos = Math.cos(this._angle) * this._scale;
        const sin = Math.sin(this._angle) * this._scale;
        return {x: this._x + x * cos - y * sin, y: this._y + x * sin + y * cos};
    }
}

/**
 * @param {number} startAngle
 * @param {number} endAngle
 * @param {boolean} isCounterclockwise
 * @returns {number} the signed angle a canvas arc covers
 */
function getArcSweep(startAngle, endAngle, isCounterclockwise) {
    const turn = 2 * Math.PI;
    const sweep = endAngle - startAngle;
    if (isCounterclockwise) {
        if (sweep <= -turn) {
            return -turn;
        }
        return -((-sweep % turn + turn) % turn);
    }
    if (sweep >= turn) {
        return turn;
    }
    return (sweep % turn + turn) % turn;
}

/**
 * @param {string} style
 * @returns {number}
 */
function parseColor(style) {
    if (!/^#[0-9a-f]{6}$/i.test(style)) {
        throw new Error(`Art color "${style}" is not #rrggbb`);
    }
    return Number.parseInt(style.slice(1), 16);
}
