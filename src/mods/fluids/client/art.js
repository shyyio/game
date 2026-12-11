import {
    DrawnTextureEntry,
    SymbolIconEntry,
    DIRECTIONS,
    Direction,
    TILE_SIZE,
    BUS,
    BUS_LINE_WIDTH,
    getBoldTextureName,
    strokePolyline,
} from "@spup/sdk/client";
import {PipeType, TankType} from "../common/objectTypes.js";

// How much wider a hovered pipe strokes its bus.
const BOLD_WEIGHT = 1.6;
const PLAIN_WEIGHT = 1;
// A pipe joined up and down: the still its tool shows.
const PIPE_MASK_STRAIGHT = (1 << Direction.UP) | (1 << Direction.DOWN);

/**
 * The pipe's join masks, each also bold, and its still.
 * @returns {DrawnTextureEntry[]}
 */
export function collectPipeTextures() {
    const entries = [];
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        const name = `${PipeType.textureName}/${mask}`;
        entries.push(new DrawnTextureEntry(name, TILE_SIZE, TILE_SIZE, context => drawPipe(context, mask, PLAIN_WEIGHT)));
        entries.push(new DrawnTextureEntry(getBoldTextureName(name), TILE_SIZE, TILE_SIZE, context => drawPipe(context, mask, BOLD_WEIGHT)));
    }
    entries.push(new DrawnTextureEntry(PipeType.textureName, TILE_SIZE, TILE_SIZE, context => drawPipe(context, PIPE_MASK_STRAIGHT, PLAIN_WEIGHT)));
    return entries;
}

/**
 * The tank symbol's icon: a capacitor.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    return [new SymbolIconEntry(TankType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [0, -0.9, 0, -0.2], half);
        strokePolyline(context, [-0.7, -0.2, 0.7, -0.2], half);
        context.beginPath();
        context.arc(0, half * 0.75, half * 0.85, -Math.PI * 0.8, -Math.PI * 0.2);
        context.stroke();
        strokePolyline(context, [0, 0.1, 0, 0.9], half);
    })];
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
    for (const side of DIRECTIONS) {
        if ((mask & (1 << side)) !== 0) {
            context.moveTo(center, center);
            context.lineTo(center + Direction.dx(side) * center, center + Direction.dy(side) * center);
        }
    }
    context.stroke();
}
