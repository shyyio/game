import {ResourceIconEntry, strokePolyline} from "@spup/sdk/client";
import {
    GraveyardResourceType,
    WaterResourceType,
    CoalDepositResourceType,
    OxideDepositResourceType,
    QuartzDepositResourceType,
} from "../common/resourceTypes.js";

const MOUND_HALF_WIDTH = 0.9;
const MOUND_FOOT_Y = 0.85;
const MOUND_PEAK_Y = 0.35;
const SOUL_HALF_WIDTH = 0.4;
const SOUL_HEAD_Y = -0.35;
const SOUL_HEM_Y = 0.35;
// The hem's notches rise this far above its points.
const SOUL_HEM_NOTCH = 0.15;
const SOUL_EYE_X = 0.15;
const SOUL_EYE_RADIUS = 0.07;
const DROP_TOP_Y = -0.95;
const DROP_HEIGHT = 1.05;
// The drop's width at its belly, as a fraction of its height.
const DROP_WIDTH_RATIO = 0.38;
const WAVE_YS = [0.4, 0.75];
const WAVE_HALF_WIDTH = 0.85;
const WAVE_AMPLITUDE = 0.1;
const WAVE_HUMPS = 4;
// The pile's tall boulder behind and squat boulder in front, each with its top face and ridge.
const TALL_BOULDER = [-0.75, 0.7, -0.85, 0.1, -0.45, -0.55, 0.15, -0.85, 0.7, -0.45, 0.9, 0.25, 0.55, 0.8];
const TALL_TOP_FACE = [-0.85, 0.1, -0.1, -0.05, 0.15, -0.85];
const TALL_RIDGE = [-0.1, -0.05, -0.05, 0.78];
const SQUAT_BOULDER = [-0.95, 0.35, -0.75, -0.25, -0.2, -0.6, 0.45, -0.55, 0.95, -0.05, 0.8, 0.55, 0.2, 0.75, -0.6, 0.7];
const SQUAT_TOP_FACE = [-0.75, -0.25, -0.05, -0.1, 0.45, -0.55];
const SQUAT_RIDGE = [-0.05, -0.1, 0.1, 0.74];
// Where the pile puts each boulder.
const PILE_BACK_X = 0.3;
const PILE_BACK_Y = -0.25;
const PILE_BACK_SCALE = 0.65;
const PILE_FRONT_X = -0.3;
const PILE_FRONT_Y = 0.4;
const PILE_FRONT_SCALE = 0.58;
// Quartz's glints: center x, center y and radius of each.
const GLINTS = [[-0.6, -0.45, 0.34], [-0.2, -0.85, 0.17]];
// A glint's waist, as a fraction of its radius.
const GLINT_WAIST_RATIO = 0.22;

/**
 * @param {number[]} points x, y pairs
 * @param {number} x
 * @param {number} y
 * @param {number} scale
 * @returns {number[]} the points scaled about the origin, then moved to (x, y)
 */
function placePoints(points, x, y, scale) {
    return points.map((value, index) => {
        if (index % 2 === 0) {
            return x + value * scale;
        }
        return y + value * scale;
    });
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number[]} points x, y pairs in units of `half`
 * @param {number} half
 */
function fillPolygon(context, points, half) {
    context.beginPath();
    context.moveTo(points[0] * half, points[1] * half);
    for (let index = 2; index < points.length; index += 2) {
        context.lineTo(points[index] * half, points[index + 1] * half);
    }
    context.closePath();
    context.fill();
}

/**
 * Clears what is drawn inside a polygon, so whatever lies under the icon shows through.
 * @param {CanvasRenderingContext2D} context
 * @param {number[]} points x, y pairs in units of `half`
 * @param {number} half
 */
function clearPolygon(context, points, half) {
    context.save();
    context.globalCompositeOperation = "destination-out";
    fillPolygon(context, points, half);
    context.restore();
}

/**
 * Strokes a gap through what is drawn, so whatever lies under the icon shows through.
 * @param {CanvasRenderingContext2D} context
 * @param {number[]} points x, y pairs in units of `half`
 * @param {number} half
 * @param {boolean} [isClosed]
 */
function cutPolyline(context, points, half, isClosed = false) {
    context.save();
    context.globalCompositeOperation = "destination-out";
    strokePolyline(context, points, half, isClosed);
    context.restore();
}

/**
 * A soul rising from a grave mound.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawGraveyard(context, size) {
    const half = size / 2;
    context.beginPath();
    context.moveTo(-MOUND_HALF_WIDTH * half, MOUND_FOOT_Y * half);
    context.quadraticCurveTo(0, MOUND_PEAK_Y * half, MOUND_HALF_WIDTH * half, MOUND_FOOT_Y * half);
    context.stroke();
    context.beginPath();
    context.moveTo(-SOUL_HALF_WIDTH * half, SOUL_HEM_Y * half);
    context.lineTo(-SOUL_HALF_WIDTH * half, SOUL_HEAD_Y * half);
    context.arc(0, SOUL_HEAD_Y * half, SOUL_HALF_WIDTH * half, Math.PI, 0);
    context.lineTo(SOUL_HALF_WIDTH * half, SOUL_HEM_Y * half);
    const notchY = SOUL_HEM_Y - SOUL_HEM_NOTCH;
    context.lineTo(SOUL_HALF_WIDTH / 2 * half, notchY * half);
    context.lineTo(0, SOUL_HEM_Y * half);
    context.lineTo(-SOUL_HALF_WIDTH / 2 * half, notchY * half);
    context.closePath();
    context.stroke();
    for (const eyeX of [-SOUL_EYE_X, SOUL_EYE_X]) {
        context.beginPath();
        context.arc(eyeX * half, SOUL_HEAD_Y * half, SOUL_EYE_RADIUS * half, 0, 2 * Math.PI);
        context.fill();
    }
}

/**
 * A drop over two waves.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawWater(context, size) {
    const half = size / 2;
    const top = DROP_TOP_Y * half;
    const height = DROP_HEIGHT * half;
    const width = DROP_HEIGHT * DROP_WIDTH_RATIO * half;
    context.beginPath();
    context.moveTo(0, top);
    context.bezierCurveTo(-width * 0.3, top + height * 0.35, -width, top + height * 0.5, -width, top + height * 0.7);
    context.bezierCurveTo(-width, top + height * 1.02, width, top + height * 1.02, width, top + height * 0.7);
    context.bezierCurveTo(width, top + height * 0.5, width * 0.3, top + height * 0.35, 0, top);
    context.stroke();
    const humpWidth = 2 * WAVE_HALF_WIDTH / WAVE_HUMPS;
    for (const waveY of WAVE_YS) {
        context.beginPath();
        context.moveTo(-WAVE_HALF_WIDTH * half, waveY * half);
        for (let hump = 0; hump < WAVE_HUMPS; hump++) {
            const fromX = -WAVE_HALF_WIDTH + hump * humpWidth;
            let crestY = waveY - 2 * WAVE_AMPLITUDE;
            if (hump % 2 === 1) {
                crestY = waveY + 2 * WAVE_AMPLITUDE;
            }
            context.quadraticCurveTo((fromX + humpWidth / 2) * half, crestY * half, (fromX + humpWidth) * half, waveY * half);
        }
        context.stroke();
    }
}

/**
 * A tall and a squat solid boulder, their faces cut out, the front one parted from the back one.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawCoal(context, size) {
    const half = size / 2;
    fillPolygon(context, placePoints(TALL_BOULDER, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half);
    cutPolyline(context, placePoints(TALL_TOP_FACE, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half);
    cutPolyline(context, placePoints(TALL_RIDGE, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half);
    const front = placePoints(SQUAT_BOULDER, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE);
    cutPolyline(context, front, half, true);
    fillPolygon(context, front, half);
    cutPolyline(context, placePoints(SQUAT_TOP_FACE, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE), half);
    cutPolyline(context, placePoints(SQUAT_RIDGE, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE), half);
}

/**
 * Coal's pile outlined, the front boulder hiding the back one.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawOxide(context, size) {
    const half = size / 2;
    strokePolyline(context, placePoints(TALL_BOULDER, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half, true);
    strokePolyline(context, placePoints(TALL_TOP_FACE, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half);
    strokePolyline(context, placePoints(TALL_RIDGE, PILE_BACK_X, PILE_BACK_Y, PILE_BACK_SCALE), half);
    const front = placePoints(SQUAT_BOULDER, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE);
    clearPolygon(context, front, half);
    strokePolyline(context, front, half, true);
    strokePolyline(context, placePoints(SQUAT_TOP_FACE, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE), half);
    strokePolyline(context, placePoints(SQUAT_RIDGE, PILE_FRONT_X, PILE_FRONT_Y, PILE_FRONT_SCALE), half);
}

/**
 * Oxide's pile with two glints beside it.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawQuartz(context, size) {
    drawOxide(context, size);
    const half = size / 2;
    for (const [x, y, radius] of GLINTS) {
        const waist = radius * GLINT_WAIST_RATIO;
        fillPolygon(context, [x, y - radius, x + waist, y - waist, x + radius, y, x + waist, y + waist, x, y + radius, x - waist, y + waist, x - radius, y, x - waist, y - waist], half);
    }
}

/**
 * The icons the base game's resource patches show.
 * @returns {ResourceIconEntry[]}
 */
export function collectResourceIcons() {
    return [
        new ResourceIconEntry(GraveyardResourceType, drawGraveyard),
        new ResourceIconEntry(WaterResourceType, drawWater),
        new ResourceIconEntry(OxideDepositResourceType, drawOxide),
        new ResourceIconEntry(CoalDepositResourceType, drawCoal),
        new ResourceIconEntry(QuartzDepositResourceType, drawQuartz),
    ];
}
