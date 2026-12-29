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
// How far a pad's code stays clear of its outline.
const PAD_CODE_MARGIN = 5;
// How far a fluid pad's code reaches into each of its points.
const PAD_CODE_POINT_OVERLAP = 1;
const PAD_LINE_WIDTH = 2;
// A pad's outer stroke edge lies on the footprint edge, and the body edge runs through its center.
const PORT_INSET = PAD_HALF_HEIGHT + PAD_LINE_WIDTH / 2;
const PAD_CODE_MAX_CAP = 6;
// A port carrying more distinct items than this shows the wildcard.
const PAD_CODE_MAX_ITEMS = 2;
const PAD_CODE_WILDCARD = "*";
const MIN_ICON_SIZE = 10;
// The icon never takes more of the body's width than this.
const ICON_MAX_WIDTH_FRACTION = 0.75;
// A tool icon's side, and the icon's own clearance inside it for its stroke.
const TOOL_ICON_SIZE = TILE_SIZE;
const TOOL_ICON_MARGIN = 4;
export const SIGNAL_PIN_DOT_RADIUS = 6;
const LINE_SPACING = 1.6;
// The label never takes more of the body's height than this.
const LABEL_MAX_HEIGHT_FRACTION = 0.6;
const LABEL_MAX_CAP_HEIGHT = 8;
const SMALL_LABEL_MAX_CAP_HEIGHT = 4;
const LABEL_BOTTOM_MARGIN = 3;
// The least room kept between the body's sides and the label or icon.
const FACE_SIDE_MARGIN = 6;
// The least room kept between a pad and the label or icon beside it.
const PAD_GAP = 2;
const PAD_ART_PREFIX = "pad/";
const FLIPPED_SUFFIX = "/flipped";

/**
 * @typedef {Object} FootprintBounds
 * @property {number} minX
 * @property {number} minY
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {Object} LabelFit
 * @property {string[]} lines
 * @property {number} capHeight
 * @property {number} lineHeight
 * @property {number} width - the longest line's width
 * @property {number} inkHeight - from the first line's cap top to the last line's baseline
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
 * A type's symbol and each of its symbol variants with their upright faces for each facing,
 * and the connected overlay of each of its ports, item- and fluid-fed.
 * @param {ModRegistry} modRegistry
 * @param {ObjectType} type
 * @param {SymbolIconEntry|null} icon
 * @returns {DrawnTextureEntry[]}
 */
export function collectSymbolArt(modRegistry, type, icon) {
    const entries = collectSymbolVariantArt({
        modRegistry,
        type,
        icon,
        textureName: type.textureName,
        pads: getPortPads(type),
    });
    for (const variant of type.symbolVariants) {
        const variantEntries = collectSymbolVariantArt({
            modRegistry,
            type,
            icon,
            textureName: type.getTextureNameBySymbolVariant(variant),
            pads: getVariantPads(type, variant),
        });
        for (const entry of variantEntries) {
            entries.push(entry);
        }
    }
    for (const pad of getPortPads(type)) {
        const code = getPortCode(modRegistry, type, pad.port);
        for (const isFluid of [false, true]) {
            for (const isFlipped of [false, true]) {
                entries.push(new DrawnTextureEntry(
                    getPadArtName(type, pad.port, isFluid, isFlipped),
                    pad.frame.width,
                    pad.frame.height,
                    context => {
                        context.translate(-pad.frame.x, -pad.frame.y);
                        drawConnectedPad(context, pad, code, isFluid, isFlipped);
                    },
                ));
            }
        }
    }
    return entries;
}

/**
 * @param {SymbolIconEntry} icon
 * @returns {DrawnTextureEntry} the type's icon alone, for its tool
 */
export function createToolIconTextureEntry(icon) {
    return new DrawnTextureEntry(
        getToolIconTextureName(icon.type),
        TOOL_ICON_SIZE,
        TOOL_ICON_SIZE,
        context => drawFittedToolIcon(context, icon),
    );
}

/**
 * One symbol with the given pads, and its upright face for each facing.
 * @param {Object} config
 * @param {ModRegistry} config.modRegistry
 * @param {ObjectType} config.type
 * @param {SymbolIconEntry|null} config.icon
 * @param {string} config.textureName
 * @param {PortPadEntry[]} config.pads
 * @returns {DrawnTextureEntry[]}
 */
function collectSymbolVariantArt({
    modRegistry,
    type,
    icon,
    textureName,
    pads,
}) {
    const bounds = getFootprint(type);
    const entries = [];
    for (const isFlipped of [false, true]) {
        entries.push(new DrawnTextureEntry(
            getSymbolTextureName(textureName, isFlipped),
            bounds.width * TILE_SIZE,
            bounds.height * TILE_SIZE,
            context => drawSymbol(context, modRegistry, type, pads, isFlipped),
        ));
    }
    for (const direction of DIRECTIONS) {
        const body = getTurnedBodyRect(type, direction);
        entries.push(new DrawnTextureEntry(
            getFaceArtName(textureName, direction),
            body.width,
            body.height,
            context => drawFace(context, type, pads, icon, direction),
        ));
    }
    return entries;
}

/**
 * The pads of the ports a symbol variant draws, or of every port with no variant.
 * @param {ObjectType} type
 * @param {SymbolVariantDefinition|null} variant
 * @returns {PortPadEntry[]}
 */
function getVariantPads(type, variant) {
    const pads = getPortPads(type);
    if (variant === null) {
        return pads;
    }
    return pads.filter(pad => variant.portNames.includes(pad.port.name));
}

/**
 * The placed object's ports something is connected to: a belt by port, a pipe by adjacency.
 * @param {ObjectsView} cache
 * @param {CacheEntry} entry
 * @returns {ConnectedPadEntry[]}
 */
export function collectConnectedPads(cache, entry) {
    const type = entry.data.type;
    const linkedPortNames = new Set(cache.connectedPorts(entry).map(connection => connection.key));
    const isOutputByName = new Set(type.outputPorts.map(port => port.name));
    const connected = [];
    for (const pad of getVariantPads(type, type.getSymbolVariantOrNull(entry.data))) {
        const placed = portAt(pad.port, entry.tileX, entry.tileY, entry.data.direction);
        let neighborX = placed.x;
        let neighborY = placed.y;
        if (!isOutputByName.has(pad.port.name)) {
            neighborX -= Direction.dx(placed.direction);
            neighborY -= Direction.dy(placed.direction);
        }
        const isPiped = isFluidConveyorAt(cache, neighborX, neighborY);
        if (isPiped || linkedPortNames.has(pad.port.name)) {
            connected.push(new ConnectedPadEntry(pad, isPiped || pad.port.fluid));
        }
    }
    return connected;
}

/**
 * The icon and label, upright over a symbol turned to face the direction.
 * @param {string} textureName the symbol's
 * @param {Direction} direction
 * @returns {string}
 */
function getFaceArtName(textureName, direction) {
    return `${textureName}/face/${direction}`;
}

/**
 * @param {StampCache} stampCache
 * @param {string} artName the art an object draws with
 * @param {Direction} direction
 * @returns {string|null} that art's upright face for the facing; null for art that is not a symbol
 */
export function getFaceArtNameOrNull(stampCache, artName, direction) {
    const faceArtName = getFaceArtName(artName, direction);
    if (!stampCache.hasArt(faceArtName)) {
        return null;
    }
    return faceArtName;
}

/**
 * @param {Direction} direction
 * @returns {boolean} whether a symbol facing the direction turns its pad codes to read upright
 */
export function shouldFlipPadCodes(direction) {
    return direction === Direction.DOWN;
}

/**
 * @param {string} textureName the symbol's
 * @param {boolean} isFlipped whether its pad codes are turned to read upright facing down
 * @returns {string}
 */
function getSymbolTextureName(textureName, isFlipped) {
    if (isFlipped) {
        return `${textureName}${FLIPPED_SUFFIX}`;
    }
    return textureName;
}

/**
 * @param {StampCache} stampCache
 * @param {string} artName the art an object draws with
 * @param {Direction} direction its facing
 * @returns {string} that art with its pad codes upright at the facing, where the art is a symbol
 */
export function getUprightArtName(stampCache, artName, direction) {
    const flippedArtName = `${artName}${FLIPPED_SUFFIX}`;
    if (shouldFlipPadCodes(direction) && stampCache.hasArt(flippedArtName)) {
        return flippedArtName;
    }
    return artName;
}

/**
 * The type's symbol icon alone, drawn only for a type with one.
 * @param {ObjectType} type
 * @returns {string}
 */
export function getToolIconTextureName(type) {
    return `tool/${type.name}`;
}

/**
 * The type's symbol icon, or its whole art for a type drawn without one.
 * @param {TextureCache} textureCache
 * @param {ObjectType} type
 * @returns {string}
 */
export function getIconTextureNameByType(textureCache, type) {
    const toolIconTextureName = getToolIconTextureName(type);
    if (textureCache.hasTexture(toolIconTextureName)) {
        return toolIconTextureName;
    }
    return type.textureName;
}

/**
 * The connected overlay for a type's port, in the conveyor's color.
 * @param {ObjectType} type
 * @param {PortDefinition} port
 * @param {boolean} isFluid
 * @param {boolean} isFlipped whether its code is turned to read upright on a symbol facing down
 * @returns {string}
 */
export function getPadArtName(type, port, isFluid, isFlipped) {
    let conveyor = "item";
    if (isFluid) {
        conveyor = "fluid";
    }
    let name = `${PAD_ART_PREFIX}${type.name}/${port.name}/${conveyor}`;
    if (isFlipped) {
        name = `${name}${FLIPPED_SUFFIX}`;
    }
    return name;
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
 * Where the type's face sits on its symbol facing up: its body's center, from the symbol's center.
 * @param {ObjectType} type
 * @returns {Point}
 */
export function getFaceOffset(type) {
    const bounds = getFootprint(type);
    const body = getBodyRect(type);
    return {
        x: (body.left + body.right - bounds.width * TILE_SIZE) / 2,
        y: (body.top + body.bottom - bounds.height * TILE_SIZE) / 2,
    };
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
 * A component symbol facing up: body, an open pad at each of the pads' ports and its signal pin.
 * @param {CanvasRenderingContext2D} context
 * @param {ModRegistry} modRegistry
 * @param {ObjectType} type
 * @param {PortPadEntry[]} pads
 * @param {boolean} isFlipped whether the pad codes are turned to read upright facing down
 */
function drawSymbol(context, modRegistry, type, pads, isFlipped) {
    const body = getBodyRect(type);
    const bodyWidth = body.right - body.left;
    const bodyHeight = body.bottom - body.top;
    context.lineWidth = BODY_LINE_WIDTH;
    context.strokeStyle = BODY_STROKE.css;
    context.fillStyle = BODY_FILL.css;
    context.fillRect(body.left, body.top, bodyWidth, bodyHeight);
    context.strokeRect(body.left, body.top, bodyWidth, bodyHeight);
    for (const pad of pads) {
        drawOpenPad(context, pad, getPortCode(modRegistry, type, pad.port), isFlipped);
    }
    if (type.signalPin !== null) {
        strokeSignalPin(context, type, BODY_INSET);
    }
}

/**
 * @param {ObjectType} type
 * @param {Direction} direction
 * @returns {Rectangle} the body of the symbol turned to face the direction, in its pixels
 */
function getTurnedBodyRect(type, direction) {
    const body = getBodyRect(type);
    return turnRect(new Rectangle(body.left, body.top, body.right - body.left, body.bottom - body.top), getFootprint(type), direction);
}

/**
 * @param {Rectangle} rect in the symbol's pixels facing up
 * @param {FootprintBounds} bounds the symbol's footprint
 * @param {Direction} direction
 * @returns {Rectangle} the rect in the symbol turned clockwise to face the direction, in its pixels
 */
function turnRect(rect, bounds, direction) {
    let x = rect.x;
    let y = rect.y;
    let width = rect.width;
    let height = rect.height;
    let symbolWidth = bounds.width * TILE_SIZE;
    let symbolHeight = bounds.height * TILE_SIZE;
    for (let turn = 0; turn < direction; turn++) {
        // A quarter turn clockwise: the left edge becomes the top.
        [x, y, width, height] = [symbolHeight - (y + height), x, height, width];
        [symbolWidth, symbolHeight] = [symbolHeight, symbolWidth];
    }
    return new Rectangle(x, y, width, height);
}

/**
 * A symbol's icon and name in the stroke font, upright in its body turned to face the direction,
 * clear of the pads there.
 * @param {CanvasRenderingContext2D} context
 * @param {ObjectType} type
 * @param {PortPadEntry[]} pads
 * @param {SymbolIconEntry|null} icon
 * @param {Direction} direction
 */
function drawFace(context, type, pads, icon, direction) {
    const bounds = getFootprint(type);
    const body = getTurnedBodyRect(type, direction);
    const padFrames = pads.map(pad => turnRect(pad.frame, bounds, direction));
    context.translate(-body.x, -body.y);
    let roomLeft = body.left + FACE_SIDE_MARGIN;
    let roomRight = body.right - FACE_SIDE_MARGIN;
    for (const frame of padFrames) {
        if (frame.left <= body.left && body.left <= frame.right) {
            roomLeft = Math.max(roomLeft, frame.right + PAD_GAP);
        }
        if (frame.left <= body.right && body.right <= frame.right) {
            roomRight = Math.min(roomRight, frame.left - PAD_GAP);
        }
    }
    const roomWidth = roomRight - roomLeft;
    const centerX = (roomLeft + roomRight) / 2;
    let maxCapHeight = LABEL_MAX_CAP_HEIGHT;
    if (body.width < TILE_SIZE) {
        maxCapHeight = SMALL_LABEL_MAX_CAP_HEIGHT;
    }
    const maxLabelHeight = body.height * LABEL_MAX_HEIGHT_FRACTION;
    const fit = fitLabel(type.label, roomWidth, maxLabelHeight, maxCapHeight);
    let labelBottom = body.bottom - PAD_HALF_HEIGHT - LABEL_BOTTOM_MARGIN;
    if (!hasPadOnEdge(padFrames, body.bottom)) {
        labelBottom = body.bottom - BODY_LINE_WIDTH - LABEL_BOTTOM_MARGIN;
    }
    const labelTop = labelBottom - fit.inkHeight;
    strokeLabelLines(context, fit, centerX, labelTop + fit.capHeight / 2);
    const maxIconWidth = Math.min(roomWidth, body.width * ICON_MAX_WIDTH_FRACTION);
    const freeIconTop = body.top + BODY_LINE_WIDTH;
    const freeIconSize = Math.min(maxIconWidth, labelTop - freeIconTop - PAD_HALF_HEIGHT);
    let iconTop = body.top + PAD_HALF_HEIGHT;
    if (getFreeHalfWidthAt(padFrames, body.top, centerX) - PAD_GAP >= freeIconSize / 2) {
        iconTop = freeIconTop;
    }
    const iconSize = Math.min(maxIconWidth, labelTop - iconTop - PAD_HALF_HEIGHT);
    drawIcon(context, icon, centerX, (iconTop + labelTop) / 2, iconSize);
}

/**
 * @param {Rectangle[]} padFrames
 * @param {number} edgeY
 * @returns {boolean}
 */
function hasPadOnEdge(padFrames, edgeY) {
    return padFrames.some(frame => frame.top <= edgeY && edgeY <= frame.bottom);
}

/**
 * How far either side of `centerX` the edge at `edgeY` runs before it meets a pad.
 * @param {Rectangle[]} padFrames
 * @param {number} edgeY
 * @param {number} centerX
 * @returns {number} 0 when a pad covers `centerX`, Infinity when the edge has no pads
 */
function getFreeHalfWidthAt(padFrames, edgeY, centerX) {
    let freeHalfWidth = Infinity;
    for (const frame of padFrames) {
        const isOnEdge = frame.top <= edgeY && edgeY <= frame.bottom;
        if (isOnEdge) {
            const gapBefore = centerX - frame.right;
            const gapAfter = frame.left - centerX;
            freeHalfWidth = Math.min(freeHalfWidth, Math.max(0, gapBefore, gapAfter));
        }
    }
    return freeHalfWidth;
}

/**
 * @param {number} iconSize
 * @returns {number} the stroke width an icon of that size draws with
 */
export function getIconLineWidth(iconSize) {
    return Math.max(2, iconSize / 22);
}

/**
 * The icon centered on a point, when there is room for it.
 * @param {CanvasRenderingContext2D} context
 * @param {SymbolIconEntry|null} icon
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} iconSize
 */
function drawIcon(context, icon, centerX, centerY, iconSize) {
    if (icon === null || iconSize < MIN_ICON_SIZE) {
        return;
    }
    strokeIconAt(context, icon.draw, centerX, centerY, iconSize, BODY_STROKE);
}

/**
 * The icon scaled and centered so its ink fills the tool icon's box, whatever room its drawing leaves.
 * @param {CanvasRenderingContext2D} context
 * @param {SymbolIconEntry} icon
 */
function drawFittedToolIcon(context, icon) {
    const box = TOOL_ICON_SIZE - 2 * TOOL_ICON_MARGIN;
    const center = TOOL_ICON_SIZE / 2;
    const ink = measureIconInk(icon, box);
    const scale = box / Math.max(ink.width, ink.height);
    strokeIconAt(context, icon.draw, center - ink.offsetX * scale, center - ink.offsetY * scale, box * scale, BODY_STROKE);
}

/**
 * @typedef {Object} IconInkBounds
 * @property {number} width
 * @property {number} height
 * @property {number} offsetX - the ink's center right of the drawing's
 * @property {number} offsetY - the ink's center below the drawing's
 */

/**
 * The bounds of the pixels an icon strokes at `iconSize`.
 * @param {SymbolIconEntry} icon
 * @param {number} iconSize
 * @returns {IconInkBounds}
 */
function measureIconInk(icon, iconSize) {
    const canvasSize = TOOL_ICON_SIZE;
    const context = new OffscreenCanvas(canvasSize, canvasSize).getContext("2d");
    strokeIconAt(context, icon.draw, canvasSize / 2, canvasSize / 2, iconSize, BODY_STROKE);
    const alpha = context.getImageData(0, 0, canvasSize, canvasSize).data;
    let minX = canvasSize;
    let minY = canvasSize;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < canvasSize; y++) {
        for (let x = 0; x < canvasSize; x++) {
            if (alpha[(y * canvasSize + x) * 4 + 3] > 0) {
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x + 1);
                maxY = Math.max(maxY, y + 1);
            }
        }
    }
    return {
        width: maxX - minX,
        height: maxY - minY,
        offsetX: (minX + maxX - canvasSize) / 2,
        offsetY: (minY + maxY - canvasSize) / 2,
    };
}

/**
 * Strokes an icon centered on a point in `color`, at its size's line width.
 * @param {CanvasRenderingContext2D} context
 * @param {function(CanvasRenderingContext2D, number): void} draw - strokes it centered on the origin within a `size` box
 * @param {number} centerX
 * @param {number} centerY
 * @param {number} iconSize
 * @param {ThemedColor} color
 */
function strokeIconAt(context, draw, centerX, centerY, iconSize, color) {
    context.save();
    context.translate(centerX, centerY);
    context.strokeStyle = color.css;
    context.fillStyle = color.css;
    context.lineWidth = getIconLineWidth(iconSize);
    draw(context, iconSize);
    context.restore();
}

/**
 * A HUD glyph drawn the way a tool shows its machine's icon.
 * @param {string} name
 * @param {function(CanvasRenderingContext2D, number): void} draw - strokes it centered on the origin within a `size` box
 * @param {ThemedColor} color
 * @returns {DrawnTextureEntry}
 */
export function createGlyphTextureEntry(name, draw, color) {
    return new DrawnTextureEntry(name, TOOL_ICON_SIZE, TOOL_ICON_SIZE,
        context => strokeIconAt(context, draw, TOOL_ICON_SIZE / 2, TOOL_ICON_SIZE / 2, TOOL_ICON_SIZE - 2 * TOOL_ICON_MARGIN, color));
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
 * The label's lines and the largest cap height up to `maxCapHeight` that fits them in the box.
 * @param {string} label
 * @param {number} maxWidth
 * @param {number} maxHeight
 * @param {number} maxCapHeight
 * @returns {LabelFit}
 */
function fitLabel(label, maxWidth, maxHeight, maxCapHeight) {
    let lines = [label];
    if (measureStrokeText(label, maxCapHeight) > maxWidth) {
        lines = label.split(" ");
    }
    const longest = lines.reduce((a, b) => (a.length >= b.length ? a : b));
    let capHeight = maxCapHeight;
    while (measureStrokeText(longest, capHeight) > maxWidth || lines.length * capHeight * LINE_SPACING > maxHeight) {
        capHeight -= 0.5;
    }
    const lineHeight = capHeight * LINE_SPACING;
    return {
        lines,
        capHeight,
        lineHeight,
        width: measureStrokeText(longest, capHeight),
        inkHeight: (lines.length - 1) * lineHeight + capHeight,
    };
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {LabelFit} fit
 * @param {number} centerX
 * @param {number} firstLineY - the first line's vertical center
 */
function strokeLabelLines(context, fit, centerX, firstLineY) {
    context.strokeStyle = LABEL.css;
    context.lineWidth = Math.max(1, fit.capHeight / 6);
    let y = firstLineY;
    for (const line of fit.lines) {
        strokeText(context, line, centerX, y, fit.capHeight, TextAlign.CENTER);
        y += fit.lineHeight;
    }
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
    const itemTypeIds = type.behavior.getItemTypeIdsByPortName(port.name, modRegistry);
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
    if (pad.port.fluid) {
        traceFluidPad(context, pad);
    } else {
        traceItemPad(context, pad);
    }
}

/**
 * An item port: a square-cornered slot.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 */
function traceItemPad(context, pad) {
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
 * A fluid port: a hexagon pointed at both ends, told apart from an item slot by shape alone.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 */
function traceFluidPad(context, pad) {
    const left = pad.centerX - PAD_HALF_WIDTH;
    const right = pad.centerX + PAD_HALF_WIDTH;
    const top = pad.centerY - PAD_HALF_HEIGHT;
    const bottom = pad.centerY + PAD_HALF_HEIGHT;
    context.beginPath();
    context.moveTo(left, pad.centerY);
    context.lineTo(left + PAD_HALF_HEIGHT, top);
    context.lineTo(right - PAD_HALF_HEIGHT, top);
    context.lineTo(right, pad.centerY);
    context.lineTo(right - PAD_HALF_HEIGHT, bottom);
    context.lineTo(left + PAD_HALF_HEIGHT, bottom);
    context.closePath();
}

/**
 * How wide a pad's code may run: a fluid pad's pointed ends leave less room.
 * @param {PortPadEntry} pad
 * @returns {number}
 */
function getPadCodeWidth(pad) {
    if (pad.port.fluid) {
        return 2 * (PAD_HALF_WIDTH - PAD_HALF_HEIGHT + PAD_CODE_POINT_OVERLAP);
    }
    return 2 * PAD_HALF_WIDTH - PAD_CODE_MARGIN;
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 * @param {ThemedColor} color
 * @param {boolean} isFlipped whether the code is turned to read upright on a symbol facing down
 */
function strokePadCode(context, pad, code, color, isFlipped) {
    if (code.length === 0) {
        return;
    }
    let capHeight = PAD_CODE_MAX_CAP;
    while (measureStrokeText(code, capHeight) > getPadCodeWidth(pad)) {
        capHeight -= 0.25;
    }
    context.strokeStyle = color.css;
    context.lineWidth = 1.1;
    context.save();
    context.translate(pad.centerX, pad.centerY);
    if (isFlipped) {
        context.rotate(Math.PI);
    }
    strokeText(context, code, 0, 0, capHeight, TextAlign.CENTER);
    context.restore();
}

/**
 * A pad nothing is connected to: white, outlined and lettered in the port's color.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 * @param {boolean} isFlipped
 */
function drawOpenPad(context, pad, code, isFlipped) {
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
    strokePadCode(context, pad, code, color, isFlipped);
}

/**
 * A connected pad, flooded in its conveyor's color.
 * @param {CanvasRenderingContext2D} context
 * @param {PortPadEntry} pad
 * @param {string} code
 * @param {boolean} isFluid
 * @param {boolean} isFlipped
 */
function drawConnectedPad(context, pad, code, isFluid, isFlipped) {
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
    strokePadCode(context, pad, code, WHITE, isFlipped);
}
