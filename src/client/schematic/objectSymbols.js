import {Rectangle} from "pixi.js";
import {Direction, DIRECTIONS} from "@/common/constants.js";
import {CONVEYS_FLUID} from "@/common/ObjectType.js";
import {portAt} from "@/common/portGeometry.js";
import {TILE_SIZE} from "@/client/constants.js";
import {strokeText, measureStrokeText, TextAlign} from "@/client/schematic/strokeFont.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {BODY_LINE_WIDTH, SIGNAL_LINE_WIDTH} from "@/client/schematic/schematicStyle.js";
import {
    BODY_FILL,
    BODY_STROKE,
    BUS,
    LABEL,
    SIGNAL,
    WHITE,
    WIRE,
} from "@/common/schematicPalette.js";

const BODY_INSET = 8;
const PAD_HALF_WIDTH = 15;
const PAD_HALF_HEIGHT = 8;
const PAD_RADIUS = 4;
const PAD_LINE_WIDTH = 2;
// A pad's outer stroke edge lies on the footprint edge, and the body edge runs through its center.
const PORT_INSET = PAD_HALF_HEIGHT + PAD_LINE_WIDTH / 2;
const PAD_CODE_MAX_CAP = 6;
// A port carrying more distinct items than this shows the wildcard.
const PAD_CODE_MAX_ITEMS = 2;
const PAD_CODE_WILDCARD = "*";
const MIN_ICON_SIZE = 10;
export const SIGNAL_PIN_DOT_RADIUS = 6;
const LINE_SPACING = 1.6;
// The label never takes more of the body's height than this.
const LABEL_MAX_HEIGHT_FRACTION = 0.6;
const BODY_DASH = [6, 5];
const PAD_TEXTURE_PREFIX = "pad/";

/**
 * @typedef {Object} FootprintBounds
 * @property {number} minX
 * @property {number} minY
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {Object} BodyRect
 * @property {number} left
 * @property {number} top
 * @property {number} right
 * @property {number} bottom
 */

/**
 * Where a port's pad sits on its symbol, in symbol pixels.
 */
export class PortPadEntry {

    /**
     * @param {PortDefinition} port
     * @param {number} centerX
     * @param {number} centerY
     * @param {Rectangle} frame the pad's rect, its stroke included
     */
    constructor(port, centerX, centerY, frame) {
        this.port = port;
        this.centerX = centerX;
        this.centerY = centerY;
        this.frame = frame;
    }
}

/**
 * A connected port of a placed object, and what it is connected to.
 */
export class ConnectedPadEntry {

    /**
     * @param {PortPadEntry} pad
     * @param {boolean} isFluid
     */
    constructor(pad, isFluid) {
        this.pad = pad;
        this.isFluid = isFluid;
    }
}

/**
 * A type's symbol and the connected overlay of each of its ports, item- and fluid-fed.
 * @param {ModRegistry} modRegistry
 * @param {ObjectType} type
 * @param {SymbolIconEntry|null} icon
 * @returns {DrawnTextureEntry[]}
 */
export function collectSymbolTextures(modRegistry, type, icon) {
    const bounds = getFootprint(type);
    const entries = [new DrawnTextureEntry(
        type.textureName,
        bounds.width * TILE_SIZE,
        bounds.height * TILE_SIZE,
        context => drawSymbol(context, modRegistry, type, icon),
    )];
    for (const pad of getPortPads(type)) {
        const code = getPortCode(modRegistry, type, pad.port);
        for (const isFluid of [false, true]) {
            entries.push(new DrawnTextureEntry(
                getPadTextureName(type, pad.port, isFluid),
                pad.frame.width,
                pad.frame.height,
                context => {
                    context.translate(-pad.frame.x, -pad.frame.y);
                    drawConnectedPad(context, pad, code, isFluid);
                },
            ));
        }
    }
    return entries;
}

/**
 * The placed object's ports something is connected to: a belt by port, a pipe by adjacency.
 * @param {ObjectsView} cache
 * @param {CacheEntry} entry
 * @returns {ConnectedPadEntry[]}
 */
export function collectConnectedPads(cache, entry) {
    const linkedPortNames = new Set(cache.connectedPorts(entry).map(connection => connection.key));
    const isOutputByName = new Set(entry.data.type.outputPorts.map(port => port.name));
    const connected = [];
    for (const pad of getPortPads(entry.data.type)) {
        const placed = portAt(pad.port, entry.tileX, entry.tileY, entry.data.direction);
        let neighborX = placed.x;
        let neighborY = placed.y;
        if (!isOutputByName.has(pad.port.name)) {
            neighborX -= Direction.dx(placed.direction);
            neighborY -= Direction.dy(placed.direction);
        }
        const isPiped = isFluidConveyorAt(cache, neighborX, neighborY);
        if (isPiped || linkedPortNames.has(pad.port.name)) {
            connected.push(new ConnectedPadEntry(pad, isPiped));
        }
    }
    return connected;
}

/**
 * The connected overlay for a type's port, in the conveyor's color.
 * @param {ObjectType} type
 * @param {PortDefinition} port
 * @param {boolean} isFluid
 * @returns {string}
 */
export function getPadTextureName(type, port, isFluid) {
    let conveyor = "item";
    if (isFluid) {
        conveyor = "fluid";
    }
    return `${PAD_TEXTURE_PREFIX}${type.name}/${port.name}/${conveyor}`;
}

/**
 * @param {ObjectsView} cache
 * @param {number} tileX
 * @param {number} tileY
 * @returns {boolean}
 */
function isFluidConveyorAt(cache, tileX, tileY) {
    return cache.getAtTile(tileX, tileY).some(entry => entry.data.type.conveys === CONVEYS_FLUID);
}

/**
 * A type's symbol body, in symbol pixels.
 * @param {ObjectType} type
 * @returns {BodyRect}
 */
export function getBodyRect(type) {
    const bounds = getFootprint(type);
    // Pads straddle the top and bottom edges, so a ported body leaves them room.
    let insetY = BODY_INSET;
    if (type.inputPorts.length + type.outputPorts.length > 0) {
        insetY = PORT_INSET;
    }
    return {
        left: BODY_INSET,
        top: insetY,
        right: bounds.width * TILE_SIZE - BODY_INSET,
        bottom: bounds.height * TILE_SIZE - insetY,
    };
}

/**
 * The footprint's tile bounds facing up.
 * @param {ObjectType} type
 * @returns {FootprintBounds}
 */
function getFootprint(type) {
    const tiles = type.geometry.getTilesByDirection(Direction.UP);
    const xs = tiles.map(tile => tile.x);
    const ys = tiles.map(tile => tile.y);
    const minX = xs.reduce((a, b) => Math.min(a, b));
    const minY = ys.reduce((a, b) => Math.min(a, b));
    const maxX = xs.reduce((a, b) => Math.max(a, b));
    const maxY = ys.reduce((a, b) => Math.max(a, b));
    return {minX, minY, width: maxX - minX + 1, height: maxY - minY + 1};
}

/**
 * A component symbol: body, an open pad at each port, icon, and its name in the stroke font.
 * @param {CanvasRenderingContext2D} context
 * @param {ModRegistry} modRegistry
 * @param {ObjectType} type
 * @param {SymbolIconEntry|null} icon
 */
function drawSymbol(context, modRegistry, type, icon) {
    const body = getBodyRect(type);
    const bodyWidth = body.right - body.left;
    const bodyHeight = body.bottom - body.top;
    context.lineWidth = BODY_LINE_WIDTH;
    context.strokeStyle = BODY_STROKE.css;
    if (icon !== null && icon.isBodyDashed) {
        context.setLineDash(BODY_DASH);
        context.strokeRect(body.left, body.top, bodyWidth, bodyHeight);
        context.setLineDash([]);
    } else {
        context.fillStyle = BODY_FILL.css;
        context.fillRect(body.left, body.top, bodyWidth, bodyHeight);
        context.strokeRect(body.left, body.top, bodyWidth, bodyHeight);
    }
    for (const pad of getPortPads(type)) {
        drawOpenPad(context, pad, getPortCode(modRegistry, type, pad.port));
    }
    if (type.signalPin !== null) {
        strokeSignalPin(context, type, BODY_INSET);
    }
    const labelHeight = drawLabel(context, type.label, body, bodyWidth < TILE_SIZE);
    const iconSize = Math.min(bodyWidth - 12, bodyHeight - labelHeight - 2 * PAD_HALF_HEIGHT);
    if (icon !== null && iconSize >= MIN_ICON_SIZE) {
        context.save();
        context.translate((body.left + body.right) / 2, body.top + (bodyHeight - labelHeight) / 2 + 1);
        context.strokeStyle = BODY_STROKE.css;
        context.fillStyle = BODY_STROKE.css;
        context.lineWidth = Math.max(2, iconSize / 22);
        icon.draw(context, iconSize);
        context.restore();
    }
}

/**
 * The type's signal pin facing up: a trace-colored stub inward from the footprint edge it leaves
 * by, under a dot on that edge.
 * @param {CanvasRenderingContext2D} context
 * @param {ObjectType} type
 * @param {number} length - the stub's length in symbol pixels
 * @returns {void}
 */
export function strokeSignalPin(context, type, length) {
    const bounds = getFootprint(type);
    const pin = type.signalPin;
    const tiles = type.geometry.getTilesByDirection(Direction.UP);
    const side = DIRECTIONS.find(direction => tiles.some(tile => tile.x === pin.x + Direction.dx(direction) && tile.y === pin.y + Direction.dy(direction)));
    const dx = Direction.dx(side);
    const dy = Direction.dy(side);
    const edgeX = (pin.x - bounds.minX + 0.5 + dx / 2) * TILE_SIZE;
    const edgeY = (pin.y - bounds.minY + 0.5 + dy / 2) * TILE_SIZE;
    context.strokeStyle = SIGNAL.css;
    context.lineWidth = SIGNAL_LINE_WIDTH;
    context.beginPath();
    context.moveTo(edgeX, edgeY);
    context.lineTo(edgeX + dx * length, edgeY + dy * length);
    context.stroke();
    context.fillStyle = BODY_STROKE.css;
    context.beginPath();
    context.arc(edgeX + dx * SIGNAL_PIN_DOT_RADIUS, edgeY + dy * SIGNAL_PIN_DOT_RADIUS, SIGNAL_PIN_DOT_RADIUS, 0, 2 * Math.PI);
    context.fill();
}

/**
 * The name, wrapped to the body's width, along the body's bottom.
 * @param {CanvasRenderingContext2D} context
 * @param {string} label
 * @param {BodyRect} body
 * @param {boolean} isSmall
 * @returns {number} the height the label takes
 */
function drawLabel(context, label, body, isSmall) {
    const maxWidth = body.right - body.left - 12;
    let maxCapHeight = 8;
    if (isSmall) {
        maxCapHeight = 5;
    }
    let lines = [label];
    if (measureStrokeText(label, maxCapHeight) > maxWidth) {
        lines = label.split(" ");
    }
    const longest = lines.reduce((a, b) => (a.length >= b.length ? a : b));
    const maxHeight = (body.bottom - body.top) * LABEL_MAX_HEIGHT_FRACTION;
    let capHeight = maxCapHeight;
    while (measureStrokeText(longest, capHeight) > maxWidth || lines.length * capHeight * LINE_SPACING > maxHeight) {
        capHeight -= 0.5;
    }
    const lineHeight = capHeight * LINE_SPACING;
    const centerX = (body.left + body.right) / 2;
    context.strokeStyle = LABEL.css;
    context.lineWidth = Math.max(1, capHeight / 6);
    let y = body.bottom - PAD_HALF_HEIGHT - 3 - (lines.length - 1) * lineHeight - capHeight / 2;
    for (const line of lines) {
        strokeText(context, line, centerX, y, capHeight, TextAlign.CENTER);
        y += lineHeight;
    }
    return lines.length * lineHeight + PAD_HALF_HEIGHT + 3;
}

/**
 * The pads of a type's ports, inputs then outputs.
 * @param {ObjectType} type
 * @returns {PortPadEntry[]}
 */
function getPortPads(type) {
    const bounds = getFootprint(type);
    const pads = [];
    for (const port of type.inputPorts) {
        pads.push(createPortPad(port, bounds, true));
    }
    for (const port of type.outputPorts) {
        pads.push(createPortPad(port, bounds, false));
    }
    return pads;
}

/**
 * @param {PortDefinition} port
 * @param {FootprintBounds} bounds
 * @param {boolean} isInput
 * @returns {PortPadEntry}
 */
function createPortPad(port, bounds, isInput) {
    const stepY = Direction.dy(port.direction);
    if (stepY === 0) {
        throw new Error(`Port "${port.name}" faces sideways; symbol pads sit on the top and bottom edges`);
    }
    // The conveyor arrives on the port tile's edge facing away from the flow.
    const centerX = (port.x - bounds.minX + 0.5) * TILE_SIZE;
    const edgeY = (port.y - bounds.minY + 0.5 - stepY / 2) * TILE_SIZE;
    let inward = -1;
    if (isInput) {
        inward = 1;
    }
    const centerY = edgeY + stepY * PORT_INSET * inward;
    const frame = new Rectangle(
        centerX - PAD_HALF_WIDTH - PAD_LINE_WIDTH / 2,
        centerY - PORT_INSET,
        2 * (PAD_HALF_WIDTH + PAD_LINE_WIDTH / 2),
        2 * PORT_INSET,
    );
    return new PortPadEntry(port, centerX, centerY, frame);
}

/**
 * The item codes a port's pad shows: one or two codes, the wildcard past that, empty with none.
 * @param {ModRegistry} modRegistry
 * @param {ObjectType} type
 * @param {PortDefinition} port
 * @returns {string}
 */
function getPortCode(modRegistry, type, port) {
    const itemTypeIds = type.behavior.getItemTypeIdsByPortName(port.name);
    if (itemTypeIds.length > PAD_CODE_MAX_ITEMS) {
        return PAD_CODE_WILDCARD;
    }
    return itemTypeIds.map(itemTypeId => modRegistry.items.getItemTypeByTypeId(itemTypeId).code).join("/");
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 */
function tracePad(context, pad) {
    context.beginPath();
    context.roundRect(
        pad.centerX - PAD_HALF_WIDTH,
        pad.centerY - PAD_HALF_HEIGHT,
        2 * PAD_HALF_WIDTH,
        2 * PAD_HALF_HEIGHT,
        PAD_RADIUS,
    );
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 * @param {ThemedColor} color
 */
function strokePadCode(context, pad, code, color) {
    if (code.length === 0) {
        return;
    }
    let capHeight = PAD_CODE_MAX_CAP;
    while (measureStrokeText(code, capHeight) > 2 * PAD_HALF_WIDTH - 5) {
        capHeight -= 0.25;
    }
    context.strokeStyle = color.css;
    context.lineWidth = 1.1;
    strokeText(context, code, pad.centerX, pad.centerY, capHeight, TextAlign.CENTER);
}

/**
 * A pad nothing is connected to: white, outlined and lettered in the port's color.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 */
function drawOpenPad(context, pad, code) {
    let color = BODY_STROKE;
    if (pad.port.fluid) {
        color = BUS;
    }
    tracePad(context, pad);
    context.fillStyle = WHITE.css;
    context.fill();
    context.strokeStyle = color.css;
    context.lineWidth = PAD_LINE_WIDTH;
    context.stroke();
    strokePadCode(context, pad, code, color);
}

/**
 * A connected pad, flooded in its conveyor's color.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 * @param {boolean} isFluid
 */
function drawConnectedPad(context, pad, code, isFluid) {
    let color = WIRE;
    if (isFluid) {
        color = BUS;
    }
    context.strokeStyle = color.css;
    tracePad(context, pad);
    context.fillStyle = color.css;
    context.fill();
    context.lineWidth = PAD_LINE_WIDTH;
    context.stroke();
    strokePadCode(context, pad, code, WHITE);
}
