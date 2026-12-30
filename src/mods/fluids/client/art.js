import {
    DrawnTextureEntry,
    SymbolIconEntry,
    DIRECTIONS,
    Direction,
    TILE_SIZE,
    BUS,
    BUS_LINE_WIDTH,
    WHITE,
    getBoldTextureName,
    getContinuedTextureName,
    getSidesByMask,
} from "@spup/sdk/client";
import {PipeType, TankType} from "../common/objectTypes.js";

// How much wider a hovered pipe strokes its bus.
const BOLD_WEIGHT = 1.6;
const PLAIN_WEIGHT = 1;
// A pipe joined up and down: the still its tool shows.
const PIPE_MASK_STRAIGHT = (1 << Direction.UP) | (1 << Direction.DOWN);
const LOOSE_END_RADIUS = 10;
const LOOSE_END_LINE_WIDTH = 4;
const DRUM_HALF_WIDTH = 0.6;
const DRUM_RIM_HALF_HEIGHT = 0.2;
const DRUM_TOP_Y = -0.6;
const DRUM_BOTTOM_Y = 0.6;

/**
 * The pipe's join masks, each also bold and as carried on from, and its still.
 * @returns {DrawnTextureEntry[]}
 */
export function collectPipeArt() {
    const entries = [];
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        const name = `${PipeType.textureName}/${mask}`;
        entries.push(new DrawnTextureEntry(name, TILE_SIZE, TILE_SIZE, context => drawPlacedPipe(context, mask, PLAIN_WEIGHT)));
        entries.push(new DrawnTextureEntry(getBoldTextureName(name), TILE_SIZE, TILE_SIZE, context => drawPlacedPipe(context, mask, BOLD_WEIGHT)));
        entries.push(new DrawnTextureEntry(getContinuedTextureName(name), TILE_SIZE, TILE_SIZE, context => drawPipe(context, mask, PLAIN_WEIGHT)));
    }
    entries.push(new DrawnTextureEntry(PipeType.textureName, TILE_SIZE, TILE_SIZE, context => drawPipe(context, PIPE_MASK_STRAIGHT, PLAIN_WEIGHT)));
    return entries;
}

/**
 * The tank symbol's icon: a cylinder.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    return [new SymbolIconEntry(TankType, (context, size) => {
        const half = size / 2;
        const radiusX = DRUM_HALF_WIDTH * half;
        const radiusY = DRUM_RIM_HALF_HEIGHT * half;
        const topY = DRUM_TOP_Y * half;
        const bottomY = DRUM_BOTTOM_Y * half;
        context.beginPath();
        context.ellipse(0, topY, radiusX, radiusY, 0, 0, 2 * Math.PI);
        context.stroke();
        context.beginPath();
        context.moveTo(-radiusX, topY);
        context.lineTo(-radiusX, bottomY);
        context.ellipse(0, bottomY, radiusX, radiusY, 0, Math.PI, 0, true);
        context.lineTo(radiusX, topY);
        context.stroke();
    })];
}

/**
 * A pipe, its loose end marked with an open ring when it joins one side at most.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask one bit per joined direction
 * @param {number} weight - the multiple of the plain bus width to stroke at
 */
function drawPlacedPipe(context, mask, weight) {
    drawPipe(context, mask, weight);
    if (getSidesByMask(mask).length > 1) {
        return;
    }
    context.fillStyle = WHITE.css;
    context.lineWidth = LOOSE_END_LINE_WIDTH;
    context.beginPath();
    context.arc(TILE_SIZE / 2, TILE_SIZE / 2, LOOSE_END_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
}

/**
 * A bus segment from the center to each joined edge, round at the center.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask one bit per joined direction
 * @param {number} weight - the multiple of the plain bus width to stroke at
 */
function drawPipe(context, mask, weight) {
    const center = TILE_SIZE / 2;
    context.strokeStyle = BUS.css;
    context.lineWidth = BUS_LINE_WIDTH * weight;
    context.beginPath();
    context.moveTo(center, center);
    context.lineTo(center + 0.01, center);
    for (const side of getSidesByMask(mask)) {
        context.moveTo(center, center);
        context.lineTo(center + Direction.dx(side) * center, center + Direction.dy(side) * center);
    }
    context.stroke();
}
