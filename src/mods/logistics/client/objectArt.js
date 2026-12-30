import {
    DrawnTextureEntry,
    SymbolIconEntry,
    DIRECTIONS,
    Direction,
    TILE_SIZE,
    BUS,
    BUS_LINE_WIDTH,
    BODY_STROKE,
    SIGNAL_LINE_WIDTH,
    SIGNAL,
    ROAD_EDGE,
    WIRE,
    WIRE_LINE_WIDTH,
    strokePolyline,
    getBoldTextureName,
    getContinuedTextureName,
    getSidesByMask,
    strokeSignalPin,
    SIGNAL_PIN_DOT_RADIUS,
    ThemedColor,
    getToolIconTextureName,
} from "@spup/sdk/client";
import {GateType, RoadType, SplitterType, TraceType, LogicTerminalType, HousingType} from "../common/objectTypes.js";
import {BOLD_WEIGHT, PLAIN_WEIGHT, drawLooseEnd} from "./beltArt.js";

const ROAD_FILL = new ThemedColor([0xDDD6C6, 0xC8C8C8]);
const ROAD_WIDTH = 26;
const ROAD_EDGE_WIDTH = 2;
const ROAD_DASH = [6, 6];
// The tool icon draws the road's edges and center line alone, so a selected tile can ink it.
const ROAD_ICON_LINE_WIDTH = 4;
const TRACE_JUNCTION_RADIUS = 5;
const GATE_CONTACT_OFFSET = 12;
// Wide enough to cover a pipe's rounded end.
const GATE_CONTACT_RADIUS = 5;
// The switch's bar and contacts are one width on belts and pipes alike.
const GATE_SWITCH_WIDTH = 4;
const GATE_BAR_HALF_LENGTH = 18;
// The gap between the closed gate's bar and its contacts.
const GATE_BAR_RELEASED_GAP = 6;
// The gate's ink runs from its pin at the tile's left edge to its contacts' right edge; its icon is
// shifted right to center that span.
const GATE_ICON_SHIFT = (TILE_SIZE / 2 - GATE_CONTACT_RADIUS) / 2;
const SPLITTER_NODE_RADIUS = 8;
// One side's arms: its first port's, its second's, or both.
const SPLITTER_SIDE_MASKS = [1, 2, 3];
// Inputs in the low bits, outputs above them.
const SPLITTER_OUTPUT_SHIFT = 2;
// The whole hourglass, which its tool shows.
const SPLITTER_MASK_ALL = 15;
// A road or trace joined up and down: the still its tool shows.
const MASK_STRAIGHT = (1 << Direction.UP) | (1 << Direction.DOWN);

/**
 * The road's and trace's join masks, the gate's four states, and the splitter.
 * @returns {DrawnTextureEntry[]}
 */
export function collectConveyorArt() {
    const entries = [];
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        entries.push(new DrawnTextureEntry(`${RoadType.textureName}/${mask}`, TILE_SIZE, TILE_SIZE, context => drawRoad(context, mask)));
    }
    entries.push(new DrawnTextureEntry(RoadType.textureName, TILE_SIZE, TILE_SIZE, context => drawRoad(context, MASK_STRAIGHT)));
    for (let mask = 0; mask < 1 << DIRECTIONS.length; mask += 1) {
        const name = `${TraceType.textureName}/${mask}`;
        entries.push(new DrawnTextureEntry(name, TILE_SIZE, TILE_SIZE, context => drawPlacedTrace(context, mask, PLAIN_WEIGHT)));
        entries.push(new DrawnTextureEntry(getBoldTextureName(name), TILE_SIZE, TILE_SIZE, context => drawPlacedTrace(context, mask, BOLD_WEIGHT)));
        entries.push(new DrawnTextureEntry(getContinuedTextureName(name), TILE_SIZE, TILE_SIZE, context => drawTrace(context, mask, PLAIN_WEIGHT)));
    }
    entries.push(new DrawnTextureEntry(TraceType.textureName, TILE_SIZE, TILE_SIZE, context => drawTrace(context, MASK_STRAIGHT, PLAIN_WEIGHT)));
    entries.push(new DrawnTextureEntry(GateType.textureName, TILE_SIZE, TILE_SIZE, context => drawGate(context, WIRE, WIRE_LINE_WIDTH, true)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/closed`, TILE_SIZE, TILE_SIZE, context => drawGate(context, WIRE, WIRE_LINE_WIDTH, false)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/fluid`, TILE_SIZE, TILE_SIZE, context => drawGate(context, BUS, BUS_LINE_WIDTH, true)));
    entries.push(new DrawnTextureEntry(`${GateType.textureName}/fluid-closed`, TILE_SIZE, TILE_SIZE, context => drawGate(context, BUS, BUS_LINE_WIDTH, false)));
    entries.push(new DrawnTextureEntry(SplitterType.textureName, 2 * TILE_SIZE, TILE_SIZE, context => drawSplitter(context, SPLITTER_MASK_ALL, PLAIN_WEIGHT)));
    for (const inputMask of SPLITTER_SIDE_MASKS) {
        for (const outputMask of SPLITTER_SIDE_MASKS) {
            const mask = inputMask | (outputMask << SPLITTER_OUTPUT_SHIFT);
            const name = `${SplitterType.textureName}/${mask}`;
            entries.push(new DrawnTextureEntry(name, 2 * TILE_SIZE, TILE_SIZE, context => drawSplitter(context, mask, PLAIN_WEIGHT)));
            entries.push(new DrawnTextureEntry(getBoldTextureName(name), 2 * TILE_SIZE, TILE_SIZE, context => drawSplitter(context, mask, BOLD_WEIGHT)));
        }
    }
    return entries;
}

/**
 * The icons the road's and gate's tools show.
 * @returns {DrawnTextureEntry[]}
 */
export function collectToolIconTextures() {
    return [
        new DrawnTextureEntry(getToolIconTextureName(RoadType), TILE_SIZE, TILE_SIZE, context => drawRoadIcon(context)),
        new DrawnTextureEntry(getToolIconTextureName(GateType), TILE_SIZE, TILE_SIZE, context => {
            context.translate(GATE_ICON_SHIFT, 0);
            drawGate(context, WIRE, WIRE_LINE_WIDTH, true);
        }),
    ];
}

/**
 * A splitter facing up: the arms a mask names, with a dot on the node.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask - the arms drawn, as SplitterType.getArmMaskAt names them
 * @param {number} weight - the multiple of the plain wire width to stroke at
 */
function drawSplitter(context, mask, weight) {
    const toPixels = coordinate => (coordinate + 0.5) * TILE_SIZE;
    context.strokeStyle = WIRE.css;
    context.fillStyle = WIRE.css;
    context.lineWidth = WIRE_LINE_WIDTH * weight;
    context.lineJoin = "round";
    const paths = SplitterType.getArmPaths(mask, Direction.UP);
    for (const path of paths) {
        context.beginPath();
        context.moveTo(toPixels(path[0].x), toPixels(path[0].y));
        for (const point of path.slice(1)) {
            context.lineTo(toPixels(point.x), toPixels(point.y));
        }
        context.stroke();
    }
    // Every arm ends on the node; the last, an output arm, starts there.
    const node = paths[paths.length - 1][0];
    context.beginPath();
    // The node grows as much as the lines do.
    const radius = SPLITTER_NODE_RADIUS + (weight - 1) * WIRE_LINE_WIDTH / 2;
    context.arc(toPixels(node.x), toPixels(node.y), radius, 0, 2 * Math.PI);
    context.fill();
}

/**
 * The icons inside the symbols of the logic terminal and housing.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    return [
        // An AND gate with two inputs and an output.
        new SymbolIconEntry(LogicTerminalType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [0.05, -0.65, -0.45, -0.65, -0.45, 0.65, 0.05, 0.65], half);
            context.beginPath();
            context.arc(0.05 * half, 0, half * 0.65, -Math.PI / 2, Math.PI / 2);
            context.stroke();
            strokePolyline(context, [-0.9, -0.32, -0.45, -0.32], half);
            strokePolyline(context, [-0.9, 0.32, -0.45, 0.32], half);
            strokePolyline(context, [0.7, 0, 0.95, 0], half);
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
    const arms = getSidesByMask(mask);
    context.lineCap = "butt";
    for (const [color, width] of [[ROAD_EDGE, ROAD_WIDTH + 2 * ROAD_EDGE_WIDTH], [ROAD_FILL, ROAD_WIDTH]]) {
        context.fillStyle = color.css;
        context.fillRect(center - width / 2, center - width / 2, width, width);
        context.strokeStyle = color.css;
        context.lineWidth = width;
        strokeArms(context, arms);
    }
    context.strokeStyle = ROAD_EDGE.css;
    context.lineWidth = ROAD_EDGE_WIDTH;
    context.setLineDash(ROAD_DASH);
    strokeArms(context, arms);
    context.setLineDash([]);
}

/**
 * A straight road in outline: its two edges and its dashed center line.
 * @param {CanvasRenderingContext2D} context
 */
function drawRoadIcon(context) {
    const center = TILE_SIZE / 2;
    const edgeOffset = (ROAD_WIDTH + ROAD_ICON_LINE_WIDTH) / 2;
    context.strokeStyle = ROAD_EDGE.css;
    context.lineWidth = ROAD_ICON_LINE_WIDTH;
    context.lineCap = "butt";
    context.beginPath();
    for (const x of [center - edgeOffset, center + edgeOffset]) {
        context.moveTo(x, 0);
        context.lineTo(x, TILE_SIZE);
    }
    context.stroke();
    context.setLineDash(ROAD_DASH);
    context.beginPath();
    context.moveTo(center, 0);
    context.lineTo(center, TILE_SIZE);
    context.stroke();
    context.setLineDash([]);
}

/**
 * A signal trace, its loose end marked with an open ring when it joins one side at most.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask one bit per joined direction
 * @param {number} weight - the multiple of the plain trace width to stroke at
 */
function drawPlacedTrace(context, mask, weight) {
    drawTrace(context, mask, weight);
    if (getSidesByMask(mask).length <= 1) {
        drawLooseEnd(context, SIGNAL);
    }
}

/**
 * A signal trace: a thin line from the center to each joined side, and a dot where three or more
 * meet.
 * @param {CanvasRenderingContext2D} context
 * @param {number} mask one bit per joined direction
 * @param {number} weight - the multiple of the plain trace width to stroke at
 */
function drawTrace(context, mask, weight) {
    const center = TILE_SIZE / 2;
    const arms = getSidesByMask(mask);
    context.strokeStyle = SIGNAL.css;
    context.fillStyle = SIGNAL.css;
    context.lineCap = "round";
    context.lineWidth = SIGNAL_LINE_WIDTH * weight;
    strokeArms(context, arms);
    if (arms.length <= 2) {
        return;
    }
    // The dot grows as much as the line does.
    const radius = TRACE_JUNCTION_RADIUS + (weight - 1) * SIGNAL_LINE_WIDTH / 2;
    context.beginPath();
    context.arc(center, center, radius, 0, 2 * Math.PI);
    context.fill();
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
 * A gate on its conveyor, facing up, as a momentary push button under the line: a plunger from
 * the pin presses a bar onto two contacts when open, and holds it off them when closed.
 * @param {CanvasRenderingContext2D} context
 * @param {ThemedColor} color
 * @param {number} lineWidth
 * @param {boolean} isOpen
 */
function drawGate(context, color, lineWidth, isOpen) {
    const center = TILE_SIZE / 2;
    let barX = center;
    if (!isOpen) {
        barX = center - GATE_CONTACT_RADIUS - GATE_BAR_RELEASED_GAP - GATE_SWITCH_WIDTH / 2;
    }
    strokeSignalPin(context, GateType, SIGNAL_PIN_DOT_RADIUS);
    context.lineCap = "round";
    context.strokeStyle = BODY_STROKE.css;
    context.lineWidth = GATE_SWITCH_WIDTH;
    context.beginPath();
    context.moveTo(SIGNAL_PIN_DOT_RADIUS, center);
    context.lineTo(barX, center);
    context.moveTo(barX, center - GATE_BAR_HALF_LENGTH);
    context.lineTo(barX, center + GATE_BAR_HALF_LENGTH);
    context.stroke();
    context.strokeStyle = color.css;
    context.lineWidth = lineWidth;
    context.beginPath();
    context.moveTo(center, 0);
    context.lineTo(center, center - GATE_CONTACT_OFFSET);
    context.moveTo(center, center + GATE_CONTACT_OFFSET);
    context.lineTo(center, TILE_SIZE);
    context.stroke();
    context.fillStyle = BODY_STROKE.css;
    for (const contactY of [center - GATE_CONTACT_OFFSET, center + GATE_CONTACT_OFFSET]) {
        context.beginPath();
        context.arc(center, contactY, GATE_CONTACT_RADIUS, 0, 2 * Math.PI);
        context.fill();
    }
}
