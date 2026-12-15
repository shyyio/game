import {SymbolIconEntry, BODY_FILL, strokePolyline, strokeCircle} from "@spup/sdk/client";
import {
    ExtractorType,
    GreenhouseType,
    BlenderType,
    SpawningPoolType,
    TormentChamberType,
    BrewType,
    BakeType,
    BlastFurnaceType,
    FormingMachineType,
    DelicateAssemblyType,
    FillType,
    AirFilterType,
} from "../common/objectTypes.js";

const HEAT_WAVE_XS = [-0.6, 0, 0.6];
const HEAT_WAVE_AMPLITUDE = 0.2;
const HEAT_WAVE_REACH = 0.95;
const HEAT_WAVE_STEPS = 32;

/**
 * Three rising waves, each one full sine period, filling a `half`-sized box centered at `centerY`.
 * @param {CanvasRenderingContext2D} context
 * @param {number} centerY
 * @param {number} half
 */
function strokeHeatWaves(context, centerY, half) {
    for (const waveX of HEAT_WAVE_XS) {
        context.beginPath();
        for (let step = 0; step <= HEAT_WAVE_STEPS; step++) {
            const progress = step / HEAT_WAVE_STEPS;
            const x = (waveX + HEAT_WAVE_AMPLITUDE * Math.sin(progress * 2 * Math.PI)) * half;
            const y = centerY + HEAT_WAVE_REACH * (1 - 2 * progress) * half;
            context.lineTo(x, y);
        }
        context.stroke();
    }
}

// Throat, stack widening to the bosh, then the hearth.
const FURNACE_SHAFT = [-0.25, -0.75, -0.45, 0.2, -0.35, 0.5, -0.35, 0.9, 0.35, 0.9, 0.35, 0.5, 0.45, 0.2, 0.25, -0.75];
const FURNACE_HEARTH_HALF_WIDTH = 0.35;
const FURNACE_TUYERE_Y = 0.55;
const FURNACE_TUYERE_REACH = 0.75;
const FURNACE_WAVE_CENTER_Y = 0.6;
const FURNACE_WAVE_SCALE = 0.24;
const BREW_FLASK_CENTER_Y = -0.32;
const BREW_FLASK_SCALE = 0.7;
// The flask's width over its height scale.
const BREW_FLASK_WIDTH = 1.15;
const BREW_WAVE_CENTER_Y = 0.6;
const BREW_WAVE_SCALE = 0.25;

const GEAR_ROOT_FRACTION = 0.78;
const FORMING_GEAR_TEETH = 8;
const FORMING_GEAR_RADIUS = 0.85;
const FORMING_GEAR_HUB_RADIUS = 0.28;
const ASSEMBLY_GEAR_TEETH = 6;
const ASSEMBLY_GEAR_RADIUS = 0.38;
const ASSEMBLY_GEAR_X = 0.5;
const ASSEMBLY_GEAR_Y = 0.45;
const ASSEMBLY_GLASS_X = -0.35;

/**
 * A gear outline centered on the origin, each tooth two tip edges followed by two root edges.
 * @param {CanvasRenderingContext2D} context
 * @param {number} teeth
 * @param {number} tipRadius
 */
function strokeGear(context, teeth, tipRadius) {
    const edgeCount = teeth * 4;
    context.beginPath();
    for (let edge = 0; edge < edgeCount; edge++) {
        let radius = tipRadius * GEAR_ROOT_FRACTION;
        if (edge % 4 < 2) {
            radius = tipRadius;
        }
        const fromAngle = (edge / edgeCount) * 2 * Math.PI;
        const toAngle = ((edge + 1) / edgeCount) * 2 * Math.PI;
        context.lineTo(radius * Math.cos(fromAngle), radius * Math.sin(fromAngle));
        context.lineTo(radius * Math.cos(toAngle), radius * Math.sin(toAngle));
    }
    context.closePath();
    context.stroke();
}

const GUST_START_X = -0.95;
// Where the curl's arc stops, short of closing the loop.
const GUST_CURL_END_ANGLE = -Math.PI * 0.9;
const AIR_FILTER_MESH_XS = [0.15, 0.45, 0.75];

/**
 * A gust of air: a line from the left that curls up over itself at `endX`.
 * @param {CanvasRenderingContext2D} context
 * @param {number} endX
 * @param {number} y
 * @param {number} curlRadius
 * @param {number} half
 */
function strokeGust(context, endX, y, curlRadius, half) {
    context.beginPath();
    context.moveTo(GUST_START_X * half, y * half);
    context.lineTo(endX * half, y * half);
    context.arc(endX * half, (y - curlRadius) * half, curlRadius * half, Math.PI / 2, GUST_CURL_END_ANGLE, true);
    context.stroke();
}

const BELL_JAR_RADIUS = 0.7;
const BELL_JAR_DOME_Y = -0.2;
const BELL_JAR_FOOT_Y = 0.85;
// How far a leaf's sides bow out from the line from its base to its tip.
const LEAF_BULGE = 0.5;

/**
 * A leaf from the origin to its tip, one side bowed further than the other.
 * @param {CanvasRenderingContext2D} context
 * @param {number} tipX
 * @param {number} tipY
 * @param {number} half
 */
function strokeLeaf(context, tipX, tipY, half) {
    context.beginPath();
    context.moveTo(0, 0);
    context.quadraticCurveTo((tipX * 0.1 - tipY * LEAF_BULGE) * half, (tipY * 0.1 + tipX * LEAF_BULGE) * half, tipX * half, tipY * half);
    context.quadraticCurveTo((tipX * 0.9 + tipY * LEAF_BULGE) * half, (tipY * 0.9 - tipX * LEAF_BULGE) * half, 0, 0);
    context.stroke();
}

const TORMENT_HEAD_Y = 0.22;
// Up, and up to either side, in degrees clockwise from the x axis.
const NAIL_ANGLES = [-90, -38, -142];
const NAIL_FROM = 0.3;
const NAIL_TO = 1.02;
const NAIL_HEAD_HALF_WIDTH = 0.13;
// How much wider than a stroke the gap a nail cuts through the wall is.
const NAIL_GAP_WEIGHT = 3;

/**
 * A nail aimed at the Torment Chamber's head, cutting a gap in the wall it passes through.
 * @param {CanvasRenderingContext2D} context
 * @param {number} angle degrees clockwise from the x axis
 * @param {number} half
 */
function strokeNail(context, angle, half) {
    const radians = angle * Math.PI / 180;
    const unitX = Math.cos(radians);
    const unitY = Math.sin(radians);
    const points = [NAIL_FROM * unitX, TORMENT_HEAD_Y + NAIL_FROM * unitY, NAIL_TO * unitX, TORMENT_HEAD_Y + NAIL_TO * unitY];
    const lineWidth = context.lineWidth;
    context.save();
    context.strokeStyle = BODY_FILL.css;
    context.lineWidth = lineWidth * NAIL_GAP_WEIGHT;
    strokePolyline(context, points, half);
    context.restore();
    strokePolyline(context, points, half);
    const headX = points[2];
    const headY = points[3];
    strokePolyline(context, [
        headX + unitY * NAIL_HEAD_HALF_WIDTH,
        headY - unitX * NAIL_HEAD_HALF_WIDTH,
        headX - unitY * NAIL_HEAD_HALF_WIDTH,
        headY + unitX * NAIL_HEAD_HALF_WIDTH,
    ], half);
}

/**
 * The icons inside the base game's symbols.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    const icons = [];
    // An arrow up out of the ground.
    icons.push(new SymbolIconEntry(ExtractorType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [-0.95, 0.65, 0.95, 0.65], half);
        strokePolyline(context, [0, 0.95, 0, -0.9], half);
        strokePolyline(context, [-0.45, -0.45, 0, -0.9, 0.45, -0.45], half);
    }));
    // A sprout under a bell jar.
    icons.push(new SymbolIconEntry(GreenhouseType, (context, size) => {
        const half = size / 2;
        context.beginPath();
        context.moveTo(-BELL_JAR_RADIUS * half, BELL_JAR_FOOT_Y * half);
        context.lineTo(-BELL_JAR_RADIUS * half, BELL_JAR_DOME_Y * half);
        context.arc(0, BELL_JAR_DOME_Y * half, BELL_JAR_RADIUS * half, Math.PI, 0);
        context.lineTo(BELL_JAR_RADIUS * half, BELL_JAR_FOOT_Y * half);
        context.stroke();
        strokePolyline(context, [-0.95, BELL_JAR_FOOT_Y, 0.95, BELL_JAR_FOOT_Y], half);
        strokePolyline(context, [0, BELL_JAR_FOOT_Y, 0, 0.05], half);
        context.save();
        context.translate(0, 0.3 * half);
        strokeLeaf(context, -0.4, -0.3, half);
        context.translate(0, -0.2 * half);
        strokeLeaf(context, 0.4, -0.35, half);
        context.restore();
    }));
    // An agitated vessel: a dished tank, its shaft, and a two-bladed propeller.
    icons.push(new SymbolIconEntry(BlenderType, (context, size) => {
        const half = size / 2;
        context.beginPath();
        context.moveTo(-0.7 * half, -0.6 * half);
        context.lineTo(-0.7 * half, 0.4 * half);
        context.bezierCurveTo(-0.7 * half, 0.95 * half, 0.7 * half, 0.95 * half, 0.7 * half, 0.4 * half);
        context.lineTo(0.7 * half, -0.6 * half);
        context.closePath();
        context.stroke();
        strokePolyline(context, [0, -0.95, 0, 0.45], half);
        for (const bladeX of [-0.24, 0.24]) {
            context.beginPath();
            context.ellipse(bladeX * half, 0.45 * half, 0.22 * half, 0.09 * half, 0, 0, 2 * Math.PI);
            context.stroke();
        }
    }));
    // A bioreactor: a vessel dished at both ends, its sparger, and bubbles rising from it.
    icons.push(new SymbolIconEntry(SpawningPoolType, (context, size) => {
        const half = size / 2;
        context.beginPath();
        context.moveTo(-0.6 * half, -0.45 * half);
        context.bezierCurveTo(-0.6 * half, -0.9 * half, 0.6 * half, -0.9 * half, 0.6 * half, -0.45 * half);
        context.lineTo(0.6 * half, 0.45 * half);
        context.bezierCurveTo(0.6 * half, 0.9 * half, -0.6 * half, 0.9 * half, -0.6 * half, 0.45 * half);
        context.closePath();
        context.stroke();
        strokePolyline(context, [-0.35, 0.58, 0.35, 0.58], half);
        for (const [bubbleX, bubbleY] of [[-0.2, 0.3], [0.15, 0.08], [-0.05, -0.18], [0.2, -0.42]]) {
            strokeCircle(context, bubbleX * half, bubbleY * half, 0.07 * half);
        }
    }));
    // A figure in a chamber, nails driven through its wall at the head.
    icons.push(new SymbolIconEntry(TormentChamberType, (context, size) => {
        const half = size / 2;
        context.beginPath();
        context.moveTo(-0.72 * half, 0.9 * half);
        context.lineTo(-0.72 * half, -0.2 * half);
        context.bezierCurveTo(-0.72 * half, -0.8 * half, 0.72 * half, -0.8 * half, 0.72 * half, -0.2 * half);
        context.lineTo(0.72 * half, 0.9 * half);
        context.stroke();
        for (const angle of NAIL_ANGLES) {
            strokeNail(context, angle, half);
        }
        strokeCircle(context, 0, TORMENT_HEAD_Y * half, 0.2 * half);
        context.beginPath();
        context.moveTo(-0.42 * half, 0.9 * half);
        context.bezierCurveTo(-0.42 * half, 0.67 * half, -0.22 * half, 0.52 * half, 0, 0.52 * half);
        context.bezierCurveTo(0.22 * half, 0.52 * half, 0.42 * half, 0.67 * half, 0.42 * half, 0.9 * half);
        context.stroke();
    }));
    // A flask over the heat waves.
    icons.push(new SymbolIconEntry(BrewType, (context, size) => {
        const half = size / 2;
        const flaskHalf = BREW_FLASK_SCALE * half;
        const flaskHalfWidth = BREW_FLASK_WIDTH * flaskHalf;
        context.save();
        context.translate(0, BREW_FLASK_CENTER_Y * half);
        context.beginPath();
        context.moveTo(-0.18 * flaskHalfWidth, -0.9 * flaskHalf);
        context.lineTo(-0.18 * flaskHalfWidth, -0.35 * flaskHalf);
        context.lineTo(-0.65 * flaskHalfWidth, 0.55 * flaskHalf);
        context.bezierCurveTo(-0.7 * flaskHalfWidth, 0.65 * flaskHalf, -0.65 * flaskHalfWidth, 0.72 * flaskHalf, -0.55 * flaskHalfWidth, 0.72 * flaskHalf);
        context.lineTo(0.55 * flaskHalfWidth, 0.72 * flaskHalf);
        context.bezierCurveTo(0.65 * flaskHalfWidth, 0.72 * flaskHalf, 0.7 * flaskHalfWidth, 0.65 * flaskHalf, 0.65 * flaskHalfWidth, 0.55 * flaskHalf);
        context.lineTo(0.18 * flaskHalfWidth, -0.35 * flaskHalf);
        context.lineTo(0.18 * flaskHalfWidth, -0.9 * flaskHalf);
        context.stroke();
        strokePolyline(context, [-0.3 * BREW_FLASK_WIDTH, -0.9, 0.3 * BREW_FLASK_WIDTH, -0.9], flaskHalf);
        strokePolyline(context, [-0.5 * BREW_FLASK_WIDTH, 0.3, 0.5 * BREW_FLASK_WIDTH, 0.3], flaskHalf);
        context.restore();
        strokeHeatWaves(context, BREW_WAVE_CENTER_Y * half, BREW_WAVE_SCALE * half);
    }));
    // Three heat waves rising.
    icons.push(new SymbolIconEntry(BakeType, (context, size) => {
        strokeHeatWaves(context, 0, size / 2);
    }));
    // A blast furnace: the shaft, a tuyere either side, heat in the hearth.
    icons.push(new SymbolIconEntry(BlastFurnaceType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, FURNACE_SHAFT, half, true);
        strokePolyline(context, [-FURNACE_TUYERE_REACH, FURNACE_TUYERE_Y, -FURNACE_HEARTH_HALF_WIDTH, FURNACE_TUYERE_Y], half);
        strokePolyline(context, [FURNACE_HEARTH_HALF_WIDTH, FURNACE_TUYERE_Y, FURNACE_TUYERE_REACH, FURNACE_TUYERE_Y], half);
        strokeHeatWaves(context, FURNACE_WAVE_CENTER_Y * half, FURNACE_WAVE_SCALE * half);
    }));
    // A gear: the steel parts it makes.
    icons.push(new SymbolIconEntry(FormingMachineType, (context, size) => {
        const half = size / 2;
        strokeGear(context, FORMING_GEAR_TEETH, FORMING_GEAR_RADIUS * half);
        strokeCircle(context, 0, 0, FORMING_GEAR_HUB_RADIUS * half);
    }));
    // The fragile-goods wine glass beside a gear: glass and steel parts.
    icons.push(new SymbolIconEntry(DelicateAssemblyType, (context, size) => {
        const half = size / 2;
        context.save();
        context.translate(ASSEMBLY_GLASS_X * half, 0);
        context.beginPath();
        context.moveTo(-0.45 * half, -0.9 * half);
        context.bezierCurveTo(-0.45 * half, -0.1 * half, 0.45 * half, -0.1 * half, 0.45 * half, -0.9 * half);
        context.stroke();
        strokePolyline(context, [-0.45, -0.9, 0.45, -0.9], half);
        strokePolyline(context, [0, -0.3, 0, 0.75], half);
        strokePolyline(context, [-0.35, 0.75, 0.35, 0.75], half);
        context.restore();
        context.save();
        context.translate(ASSEMBLY_GEAR_X * half, ASSEMBLY_GEAR_Y * half);
        strokeGear(context, ASSEMBLY_GEAR_TEETH, ASSEMBLY_GEAR_RADIUS * half);
        context.restore();
    }));
    // An arrow down into an open container.
    icons.push(new SymbolIconEntry(FillType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [-0.8, -0.3, -0.8, 0.95, 0.8, 0.95, 0.8, -0.3], half);
        strokePolyline(context, [0, -1, 0, 0.5], half);
        strokePolyline(context, [-0.3, 0.2, 0, 0.5, 0.3, 0.2], half);
    }));
    // Two gusts of air blowing into a mesh.
    icons.push(new SymbolIconEntry(AirFilterType, (context, size) => {
        const half = size / 2;
        strokeGust(context, -0.2, -0.35, 0.18, half);
        strokeGust(context, -0.35, 0.3, 0.15, half);
        for (const meshX of AIR_FILTER_MESH_XS) {
            strokePolyline(context, [meshX, -0.9, meshX, 0.9], half);
        }
    }));
    return icons;
}
