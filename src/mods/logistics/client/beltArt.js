import {
    DrawnTextureEntry,
    Direction,
    TILE_SIZE,
    LANE_LIFT,
    LANE_LEVEL_BURIED,
    LANE_LEVEL_ELEVATED_1,
    PAPER,
    WHITE,
    WIRE,
    WIRE_LINE_WIDTH,
    getLaneOffsetBySide,
} from "@spup/sdk/client";
import {BELT_KIND_ENTRIES, getBeltShapes, getBeltShapeName, getBeltTextureName} from "../common/constants.js";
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
// The paper band an elevated belt draws under itself, cutting the ground belt it passes over.
const ELEVATED_HALO_WIDTH = 14;
const ELEVATED_WIRE = "#B86A00";
const BURIED_VIA = "#3A5A80";
// The via's slate faded into the paper, as if seen through the ground; its chevron less so.
const BURIED_WIRE = "#BEC7CE";
const BURIED_CHEVRON = "#8FA0B2";

/**
 * How one belt level draws: its wire, chevron and via colors.
 */
class BeltLevelStyleEntry {

    /**
     * @param {string} wireColor
     * @param {string} chevronColor
     * @param {string} viaColor
     */
    constructor(wireColor, chevronColor, viaColor) {
        this.wireColor = wireColor;
        this.chevronColor = chevronColor;
        this.viaColor = viaColor;
    }
}

// Indexed by level, from the buried one up.
const BELT_LEVEL_STYLES = [
    new BeltLevelStyleEntry(BURIED_WIRE, BURIED_CHEVRON, BURIED_VIA),
    new BeltLevelStyleEntry(WIRE, WIRE, WIRE),
    new BeltLevelStyleEntry(ELEVATED_WIRE, ELEVATED_WIRE, ELEVATED_WIRE),
];

/**
 * Every belt shape, plain and with its chevron, and each belt type's still facing up.
 * @returns {DrawnTextureEntry[]}
 */
export function collectBeltTextures() {
    const entries = [];
    for (const shape of getBeltShapes()) {
        for (const hasChevron of [false, true]) {
            entries.push(new DrawnTextureEntry(
                getBeltTextureName(shape.incoming, shape.direction, shape.kind, hasChevron),
                TILE_SIZE,
                TILE_SIZE,
                context => drawBelt(context, shape, hasChevron),
            ));
        }
    }
    for (const kindEntry of BELT_KIND_ENTRIES) {
        const name = getBeltShapeName(Direction.UP, Direction.UP, kindEntry.kind);
        entries.push(new DrawnTextureEntry(
            getBeltTypeByKind(kindEntry.kind).textureName,
            TILE_SIZE,
            TILE_SIZE,
            context => drawBelt(context, getBeltShapes().find(shape => shape.name === name), true),
        ));
    }
    return entries;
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
 */
function drawBelt(context, shape, hasChevron) {
    const inLevel = shape.inLevel;
    const outLevel = shape.outLevel;
    const start = getLaneEdgePoint(Direction.invert(shape.incoming), inLevel);
    const end = getLaneEdgePoint(shape.direction, outLevel);
    const meanLevel = (inLevel + outLevel) / 2;
    const center = {
        x: TILE_SIZE / 2 + LANE_LIFT.x * meanLevel,
        y: TILE_SIZE / 2 + LANE_LIFT.y * meanLevel,
    };
    const path = sampleBeltPath(start, center, end);
    const middle = Math.floor(path.length / 2);
    const halves = [path.slice(0, middle + 1), path.slice(middle)];
    const halfLevels = [inLevel, outLevel];

    for (const [index, half] of halves.entries()) {
        if (halfLevels[index] === LANE_LEVEL_ELEVATED_1) {
            context.strokeStyle = PAPER;
            context.lineWidth = ELEVATED_HALO_WIDTH;
            strokePath(context, half);
        }
    }
    for (const [index, half] of halves.entries()) {
        context.strokeStyle = getBeltLevelStyleByLevel(halfLevels[index]).wireColor;
        context.lineWidth = WIRE_LINE_WIDTH;
        strokePath(context, half);
    }
    if (hasChevron) {
        let t = CHEVRON_AT_BEND;
        if (shape.incoming === shape.direction && inLevel === outLevel) {
            t = CHEVRON_AT_STRAIGHT;
        }
        drawChevron(context, path, t, getBeltLevelStyleByLevel(outLevel).chevronColor);
    }
    if (inLevel !== outLevel) {
        // One end is on the surface, so the sum is the level off the ground, which colors the via.
        drawVia(context, path[middle], getBeltLevelStyleByLevel(inLevel + outLevel).viaColor);
    }
}

/**
 * A level change's mark: a ring and drill hole.
 * @param {CanvasRenderingContext2D} context
 * @param {Point} point
 * @param {string} color
 */
function drawVia(context, point, color) {
    context.fillStyle = WHITE;
    context.strokeStyle = color;
    context.lineWidth = VIA_LINE_WIDTH;
    context.beginPath();
    context.arc(point.x, point.y, VIA_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.fillStyle = color;
    context.beginPath();
    context.arc(point.x, point.y, VIA_DRILL_RADIUS, 0, 2 * Math.PI);
    context.fill();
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
 * @param {string} color
 */
function drawChevron(context, path, t, color) {
    const at = t * (path.length - 1);
    const index = Math.min(Math.floor(at), path.length - 2);
    const fraction = at - index;
    const a = path[index];
    const b = path[index + 1];
    context.save();
    context.translate(a.x + (b.x - a.x) * fraction, a.y + (b.y - a.y) * fraction);
    context.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    context.strokeStyle = color;
    context.lineWidth = CHEVRON_LINE_WIDTH;
    context.beginPath();
    context.moveTo(-CHEVRON_REACH, -CHEVRON_HALF_WIDTH);
    context.lineTo(CHEVRON_REACH, 0);
    context.lineTo(-CHEVRON_REACH, CHEVRON_HALF_WIDTH);
    context.stroke();
    context.restore();
}
