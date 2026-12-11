import {
    DrawnTextureEntry,
    SymbolIconEntry,
    DIRECTIONS,
    Direction,
    TILE_SIZE,
    BUS,
    BUS_LINE_WIDTH,
    strokePolyline,
} from "@spup/sdk/client";
import {PipeType, TankType} from "../common/objectTypes.js";

// A pipe joined up and down: the still its tool shows.
const PIPE_MASK_STRAIGHT = (1 << Direction.UP) | (1 << Direction.DOWN);

/**
 * The pipe's join masks, and its still.
 * @returns {DrawnTextureEntry[]}
 */
export function collectPipeTextures() {
    const entries = [];
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        entries.push(new DrawnTextureEntry(`${PipeType.textureName}/${mask}`, TILE_SIZE, TILE_SIZE, context => drawPipe(context, mask)));
    }
    entries.push(new DrawnTextureEntry(PipeType.textureName, TILE_SIZE, TILE_SIZE, context => drawPipe(context, PIPE_MASK_STRAIGHT)));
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
 */
function drawPipe(context, mask) {
    const center = TILE_SIZE / 2;
    context.strokeStyle = BUS;
    context.lineWidth = BUS_LINE_WIDTH;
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
