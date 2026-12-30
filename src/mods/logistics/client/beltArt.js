import {
    DrawnTextureEntry,
    Direction,
    TILE_SIZE,
    LANE_LIFT,
    LANE_LEVEL_BURIED,
    LANE_LEVEL_SURFACE,
    LANE_LEVEL_ELEVATED_1,
    PAPER,
    WHITE,
    WIRE,
    ELEVATED_WIRE,
    VIA,
    WIRE_LINE_WIDTH,
    getBoldTextureName,
    getLaneOffsetBySide,
    ThemedColor,
} from "@spup/sdk/client";
import {
    BELT_KIND_ENTRIES,
    getBeltShapes,
    getBeltShape,
    getBeltTextureName,
    getBeltEndTextureName,
} from "../common/constants.js";
import {getBeltTypeByKind} from "../common/objectTypes.js";

// How far along a cell's line its chevron sits: the center of a straight run, along the exit leg
// of a turn or level change, clear of the corner and the via.
const CHEVRON_AT_STRAIGHT = 0.5;
const CHEVRON_AT_BEND = 0.75;
const PATH_STEPS_PER_LEG = 8;
const CHEVRON_LINE_WIDTH = 3;
const CHEVRON_REACH = 4;
const CHEVRON_HALF_WIDTH = 7;
const VIA_RADIUS = 7;
const VIA_DRILL_RADIUS = 2.5;
const VIA_LINE_WIDTH = 2.5;
const LOOSE_END_RADIUS = 9;
const LOOSE_END_LINE_WIDTH = 3;
// The paper band an elevated belt draws under itself, cutting the ground belt it passes over.
export const ELEVATED_HALO_WIDTH = 14;
// The via's slate faded into the paper, as if seen through the ground; its chevron less so.
const BURIED_WIRE = new ThemedColor([0xC4C9CC, 0x8C969E]);
export const BURIED_CHEVRON = new ThemedColor([0x76899F, 0x5A6A7C]);
// How much wider a hovered belt or splitter strokes its lines.
export const BOLD_WEIGHT = 2;
export const PLAIN_WEIGHT = 1;

/**
 * @typedef {Object} BeltLine
 * @property {Point} start - the edge items enter at, in tile pixels
 * @property {Point} center
 * @property {Point} end - the edge items leave by
 */

/**
 * How one belt level draws: its wire, chevron and via colors.
 */
class BeltLevelStyleEntry {

    /**
     * @param {ThemedColor} wireColor
     * @param {ThemedColor} chevronColor
     * @param {ThemedColor} viaColor
     */
    constructor(wireColor, chevronColor, viaColor) {
        this.wireColor = wireColor;
        this.chevronColor = chevronColor;
        this.viaColor = viaColor;
    }
}

// Indexed by level, from the buried one up.
const BELT_LEVEL_STYLES = [
    new BeltLevelStyleEntry(BURIED_WIRE, BURIED_CHEVRON, VIA),
    new BeltLevelStyleEntry(WIRE, WIRE, WIRE),
    new BeltLevelStyleEntry(ELEVATED_WIRE, ELEVATED_WIRE, ELEVATED_WIRE),
];

/**
 * Every belt shape, plain and with its chevron, each also bold, and each belt type's still facing up.
 * @returns {DrawnTextureEntry[]}
 */
export function collectBeltArt() {
    const entries = [];
    for (const shape of getBeltShapes()) {
        for (const hasChevron of [false, true]) {
            const name = getBeltTextureName(shape.direction, shape.kind, hasChevron);
            entries.push(new DrawnTextureEntry(
                name,
                TILE_SIZE,
                TILE_SIZE,
                context => drawBelt(context, shape, hasChevron, PLAIN_WEIGHT),
            ));
            entries.push(new DrawnTextureEntry(
                getBoldTextureName(name),
                TILE_SIZE,
                TILE_SIZE,
                context => drawBelt(context, shape, hasChevron, BOLD_WEIGHT),
            ));
        }
    }
    for (const level of [LANE_LEVEL_SURFACE, LANE_LEVEL_ELEVATED_1]) {
        entries.push(new DrawnTextureEntry(
            getBeltEndTextureName(level),
            TILE_SIZE,
            TILE_SIZE,
            context => drawLooseEnd(context, getBeltLevelStyleByLevel(level).wireColor),
        ));
    }
    for (const kindEntry of BELT_KIND_ENTRIES) {
        entries.push(new DrawnTextureEntry(
            getBeltTypeByKind(kindEntry.kind).textureName,
            TILE_SIZE,
            TILE_SIZE,
            context => drawBelt(context, getBeltShape(Direction.UP, kindEntry.kind), true, PLAIN_WEIGHT),
        ));
    }
    return entries;
}

/**
 * The line a belt shape strokes: in at its entry edge on its in-level's lane, to the center between
 * the two levels, out at its exit edge on its out-level's lane.
 * @param {BeltShapeEntry} shape
 * @returns {BeltLine}
 */
export function getBeltLine(shape) {
    const meanLevel = (shape.inLevel + shape.outLevel) / 2;
    return {
        start: getLaneEdgePoint(Direction.invert(shape.incoming), shape.inLevel),
        center: {
            x: TILE_SIZE / 2 + LANE_LIFT.x * meanLevel,
            y: TILE_SIZE / 2 + LANE_LIFT.y * meanLevel,
        },
        end: getLaneEdgePoint(shape.direction, shape.outLevel),
    };
}

/**
 * Where a loose end's circle sits on a belt: on its line, just inside the tile.
 * @param {BeltShapeEntry} shape
 * @param {boolean} isTail
 * @returns {Point} in tile pixels
 */
export function getLooseEndPoint(shape, isTail) {
    const line = getBeltLine(shape);
    const edge = isTail ? line.end : line.start;
    const inset = (LOOSE_END_RADIUS + LOOSE_END_LINE_WIDTH / 2) / (TILE_SIZE / 2);
    return {
        x: edge.x + (line.center.x - edge.x) * inset,
        y: edge.y + (line.center.y - edge.y) * inset,
    };
}

/**
 * @param {LaneLevel} level
 * @returns {BeltLevelStyleEntry}
 */
function getBeltLevelStyleByLevel(level) {
    const clamped = Math.min(Math.max(level, LANE_LEVEL_BURIED), LANE_LEVEL_ELEVATED_1);
    return BELT_LEVEL_STYLES[clamped - LANE_LEVEL_BURIED];
}

/**
 * A tile edge's midpoint on a level's lane.
 * @param {Direction} side
 * @param {LaneLevel} level
 * @returns {Point}
 */
function getLaneEdgePoint(side, level) {
    const offset = getLaneOffsetBySide(side, level);
    return {
        x: TILE_SIZE / 2 + Direction.dx(side) * TILE_SIZE / 2 + offset.x,
        y: TILE_SIZE / 2 + Direction.dy(side) * TILE_SIZE / 2 + offset.y,
    };
}

/**
 * A belt on its level's lane: green on the ground, amber above it on a paper band, faded slate
 * below it; a ramp or tunnel mouth jogs between the lanes and switches style at a via halfway.
 * @param {CanvasRenderingContext2D} context
 * @param {BeltShapeEntry} shape
 * @param {boolean} hasChevron
 * @param {number} weight - the multiple of the plain line widths to stroke at
 */
function drawBelt(context, shape, hasChevron, weight) {
    const inLevel = shape.inLevel;
    const outLevel = shape.outLevel;
    const line = getBeltLine(shape);
    const path = sampleBeltPath(line.start, line.center, line.end);
    const middle = Math.floor(path.length / 2);
    const halves = [path.slice(0, middle + 1), path.slice(middle)];
    const halfLevels = [inLevel, outLevel];

    for (const [index, half] of halves.entries()) {
        if (halfLevels[index] === LANE_LEVEL_ELEVATED_1) {
            context.strokeStyle = PAPER.css;
            context.lineWidth = ELEVATED_HALO_WIDTH + (weight - 1) * WIRE_LINE_WIDTH;
            strokePath(context, half);
        }
    }
    for (const [index, half] of halves.entries()) {
        context.strokeStyle = getBeltLevelStyleByLevel(halfLevels[index]).wireColor.css;
        context.lineWidth = WIRE_LINE_WIDTH * weight;
        strokePath(context, half);
    }
    if (hasChevron) {
        let t = CHEVRON_AT_BEND;
        if (shape.incoming === shape.direction && inLevel === outLevel) {
            t = CHEVRON_AT_STRAIGHT;
        }
        drawChevron(context, path, t, getBeltLevelStyleByLevel(outLevel).chevronColor, weight);
    }
    if (inLevel !== outLevel) {
        // One end is on the surface, so the sum is the level off the ground, which colors the via.
        drawVia(context, path[middle], getBeltLevelStyleByLevel(inLevel + outLevel).viaColor, weight);
    }
}

/**
 * A level change's mark: a ring and drill hole.
 * @param {CanvasRenderingContext2D} context
 * @param {Point} point
 * @param {ThemedColor} color
 * @param {number} weight
 */
function drawVia(context, point, color, weight) {
    context.fillStyle = WHITE.css;
    context.strokeStyle = color.css;
    context.lineWidth = VIA_LINE_WIDTH * weight;
    context.beginPath();
    context.arc(point.x, point.y, VIA_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.fillStyle = color.css;
    context.beginPath();
    context.arc(point.x, point.y, VIA_DRILL_RADIUS, 0, 2 * Math.PI);
    context.fill();
}

/**
 * A loose end's mark: an open ring.
 * @param {CanvasRenderingContext2D} context
 * @param {ThemedColor} color
 */
export function drawLooseEnd(context, color) {
    context.fillStyle = WHITE.css;
    context.strokeStyle = color.css;
    context.lineWidth = LOOSE_END_LINE_WIDTH;
    context.beginPath();
    context.arc(TILE_SIZE / 2, TILE_SIZE / 2, LOOSE_END_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
}

/**
 * @param {Point} start
 * @param {Point} center
 * @param {Point} end
 * @returns {Point[]} evenly spaced along the two straight legs, the middle sample on the center
 */
function sampleBeltPath(start, center, end) {
    const samples = [];
    for (const [from, to] of [[start, center], [center, end]]) {
        for (let step = 0; step < PATH_STEPS_PER_LEG; step += 1) {
            const t = step / PATH_STEPS_PER_LEG;
            samples.push({x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y)});
        }
    }
    samples.push(end);
    return samples;
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {Point[]} path
 */
function strokePath(context, path) {
    context.beginPath();
    context.moveTo(path[0].x, path[0].y);
    for (const point of path.slice(1)) {
        context.lineTo(point.x, point.y);
    }
    context.stroke();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {Point[]} path
 * @param {number} t 0..1 along the path
 * @param {ThemedColor} color
 * @param {number} weight
 */
function drawChevron(context, path, t, color, weight) {
    const at = t * (path.length - 1);
    const index = Math.min(Math.floor(at), path.length - 2);
    const fraction = at - index;
    const a = path[index];
    const b = path[index + 1];
    context.save();
    context.translate(a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction);
    context.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    context.strokeStyle = color.css;
    context.lineWidth = CHEVRON_LINE_WIDTH * weight;
    context.beginPath();
    context.moveTo(-CHEVRON_REACH, -CHEVRON_HALF_WIDTH);
    context.lineTo(CHEVRON_REACH, 0);
    context.lineTo(-CHEVRON_REACH, CHEVRON_HALF_WIDTH);
    context.stroke();
    context.restore();
}
