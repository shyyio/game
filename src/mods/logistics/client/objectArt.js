import {
    DrawnTextureEntry,
    SymbolIconEntry,
    DIRECTIONS,
    Direction,
    TILE_SIZE,
    BUS,
    BUS_LINE_WIDTH,
    WHITE,
    WIRE,
    WIRE_LINE_WIDTH,
    strokeCircle,
    strokePolyline,
} from "@spup/sdk/client";
import {GateType, RoadType, SplitterType, PoleType, LogicTerminalType, HousingType} from "../common/objectTypes.js";

export const WIRE_TOOL_TEXTURE = "logistics/wire-tool";
const ROAD_FILL = "#D8D6CC";
const ROAD_EDGE = "#9C9A90";
const ROAD_WIDTH = 26;
const ROAD_EDGE_WIDTH = 2;
const ROAD_DASH = [6, 6];
const LOGIC_WIRE = "#008080";
const GATE_BAR_HALF_WIDTH = 12;
const GATE_BAR_WIDTH = 5;
// A road joined up and down: the still its tool shows.
const ROAD_MASK_STRAIGHT = (1 << Direction.UP) | (1 << Direction.DOWN);

/**
 * The road's join masks, the gate's four states, and the wire tool's icon.
 * @returns {DrawnTextureEntry[]}
 */
export function collectObjectTextures() {
    const entries = [];
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        entries.push(new DrawnTextureEntry(`${RoadType.textureName}/${mask}`, TILE_SIZE, TILE_SIZE, context => drawRoad(context, mask)));
    }
    entries.push(new DrawnTextureEntry(RoadType.textureName, TILE_SIZE, TILE_SIZE, context => drawRoad(context, ROAD_MASK_STRAIGHT)));
    entries.push(new DrawnTextureEntry(GateType.textureName, TILE_SIZE, TILE_SIZE, context => drawGate(context, WIRE, WIRE_LINE_WIDTH, true)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/closed`, TILE_SIZE, TILE_SIZE, context => drawGate(context, WIRE, WIRE_LINE_WIDTH, false)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/fluid`, TILE_SIZE, TILE_SIZE, context => drawGate(context, BUS, BUS_LINE_WIDTH, true)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/fluid-closed`, TILE_SIZE, TILE_SIZE, context => drawGate(context, BUS, BUS_LINE_WIDTH, false)));
    entries.push(new DrawnTextureEntry(WIRE_TOOL_TEXTURE, TILE_SIZE, TILE_SIZE, drawWireTool));
    return entries;
}

/**
 * The icons inside the symbols of the splitter, pole, logic terminal and housing.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    return [
        // A fork: one way in, two ways out.
        new SymbolIconEntry(SplitterType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [0, 0.9, 0, 0], half);
            strokePolyline(context, [-0.7, -0.9, -0.7, -0.4, 0, 0, 0.7, -0.4, 0.7, -0.9], half);
        }),
        // A junction: a node with wires off it.
        new SymbolIconEntry(PoleType, (context, size) => {
            const half = size / 2;
            strokeCircle(context, 0, 0, half * 0.35);
            strokePolyline(context, [-0.95, 0, -0.35, 0], half);
            strokePolyline(context, [0.35, 0, 0.95, 0], half);
        }),
        // An AND gate.
        new SymbolIconEntry(LogicTerminalType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [0, -0.7, -0.7, -0.7, -0.7, 0.7, 0, 0.7], half);
            context.beginPath();
            context.arc(0, 0, half * 0.7, -Math.PI / 2, Math.PI / 2);
            context.stroke();
        }),
        // A house.
        new SymbolIconEntry(HousingType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [-0.9, -0.05, 0, -0.9, 0.9, -0.05], half);
            strokePolyline(context, [-0.65, -0.25, -0.65, 0.85, 0.65, 0.85, 0.65, -0.25], half);
            strokePolyline(context, [-0.2, 0.85, -0.2, 0.3, 0.2, 0.3, 0.2, 0.85], half);
        }),
    ];
}

/**
 * A road: a gray band from the center to each joined edge, with a dashed center line.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask one bit per joined direction
 */
function drawRoad(context, mask) {
    const center = TILE_SIZE / 2;
    const arms = DIRECTIONS.filter(side => (mask & (1 << side)) !== 0);
    context.lineCap = "butt";
    for (const [color, width] of [[ROAD_EDGE, ROAD_WIDTH + 2 * ROAD_EDGE_WIDTH], [ROAD_FILL, ROAD_WIDTH]]) {
        context.fillStyle = color;
        context.fillRect(center - width / 2, center - width / 2, width, width);
        context.strokeStyle = color;
        context.lineWidth = width;
        strokeArms(context, arms);
    }
    context.strokeStyle = ROAD_EDGE;
    context.lineWidth = ROAD_EDGE_WIDTH;
    context.setLineDash(ROAD_DASH);
    strokeArms(context, arms);
    context.setLineDash([]);
}

/**
 * A line from the tile center to each side's edge.
 * @param {CanvasRenderingContext2D} context
 * @param {Direction[]} sides
 */
function strokeArms(context, sides) {
    const center = TILE_SIZE / 2;
    context.beginPath();
    for (const side of sides) {
        context.moveTo(center, center);
        context.lineTo(center + Direction.dx(side) * center, center + Direction.dy(side) * center);
    }
    context.stroke();
}

/**
 * A gate on its conveyor, facing up: the line runs through when open, and a bar stops it at the
 * center when closed.
 * @param {CanvasRenderingContext2D} context
 * @param {string} color
 * @param {number} lineWidth
 * @param {boolean} isOpen
 */
function drawGate(context, color, lineWidth, isOpen) {
    const center = TILE_SIZE / 2;
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.beginPath();
    context.moveTo(center, TILE_SIZE);
    if (isOpen) {
        context.lineTo(center, 0);
    } else {
        context.lineTo(center, center + GATE_BAR_WIDTH);
        context.moveTo(center, center - GATE_BAR_WIDTH);
        context.lineTo(center, 0);
    }
    context.stroke();
    context.lineWidth = GATE_BAR_WIDTH;
    context.beginPath();
    if (isOpen) {
        context.fillStyle = WHITE;
        context.arc(center, center, GATE_BAR_HALF_WIDTH / 2, 0, 2 * Math.PI);
        context.fill();
        context.lineWidth = 2;
        context.stroke();
    } else {
        context.moveTo(center - GATE_BAR_HALF_WIDTH, center);
        context.lineTo(center + GATE_BAR_HALF_WIDTH, center);
        context.stroke();
    }
}

/**
 * A logic wire sagging between two pole heads.
 * @param {CanvasRenderingContext2D} context
 */
function drawWireTool(context) {
    context.strokeStyle = LOGIC_WIRE;
    context.fillStyle = LOGIC_WIRE;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(12, 20);
    context.quadraticCurveTo(TILE_SIZE / 2, 56, TILE_SIZE - 12, 20);
    context.stroke();
    for (const x of [12, TILE_SIZE - 12]) {
        context.beginPath();
        context.arc(x, 20, 5, 0, 2 * Math.PI);
        context.fill();
    }
}
