import {Graphics} from "pixi.js";
import {
    FRAME_LINE,
    FRAME_HIGHLIGHT,
    PANEL_TINT,
    WELL_TINT,
    WELL_BORDER,
    SLOT_TINT,
    SLOT_BORDER,
    SHADOW_COLOR,
} from "@/client/Theme.js";

// A window's outline.
export const FRAME_BORDER_WIDTH = 2;
const FRAME_RADIUS = 3;
const FRAME_HIGHLIGHT_HEIGHT = 2;
// The rule around a well, a slot or a button.
export const RULE_WIDTH = 1;
const RULE_RADIUS = 2;
// A recessed box is shaded along its top edge.
const WELL_SHADE_HEIGHT = 3;
const WELL_SHADE_ALPHA = 0.12;
const SLOT_SHADE_HEIGHT = 2;
const SLOT_SHADE_ALPHA = 0.16;
// A raised face stands on an edge this tall; pressing it sinks the face onto that edge.
export const RAISE_HEIGHT = 2;
// An icon's clearance inside a slot.
export const SLOT_ICON_INSET = 6;

/**
 * Draws a window's frame onto `graphics`: the grey face in its outline, lit along the top.
 * @param {Graphics} graphics
 * @param {number} width
 * @param {number} height
 * @param {number} [outline]
 * @returns {Graphics}
 */
export function drawFrame(graphics, width, height, outline = FRAME_LINE) {
    const half = FRAME_BORDER_WIDTH / 2;
    return graphics
        .roundRect(half, half, width - FRAME_BORDER_WIDTH, height - FRAME_BORDER_WIDTH, FRAME_RADIUS)
        .fill(PANEL_TINT)
        .rect(FRAME_BORDER_WIDTH, FRAME_BORDER_WIDTH, width - FRAME_BORDER_WIDTH * 2, FRAME_HIGHLIGHT_HEIGHT)
        .fill(FRAME_HIGHLIGHT)
        .roundRect(half, half, width - FRAME_BORDER_WIDTH, height - FRAME_BORDER_WIDTH, FRAME_RADIUS)
        .stroke({color: outline, width: FRAME_BORDER_WIDTH});
}

/**
 * A hard drop shadow for a `width` x `height` box, offset down and right.
 * @param {number} width
 * @param {number} height
 * @param {number} offset
 * @param {number} alpha
 * @returns {Graphics}
 */
export function hardShadowSprite(width, height, offset, alpha) {
    return new Graphics()
        .roundRect(offset, offset, width, height, FRAME_RADIUS)
        .fill({color: SHADOW_COLOR, alpha});
}

/**
 * A recessed box: a face in its rule, shaded along its top.
 * @param {number} width
 * @param {number} height
 * @param {number} tint
 * @param {number} border
 * @param {number} shadeHeight
 * @param {number} shadeAlpha
 * @returns {Graphics}
 */
function recessedSprite(width, height, tint, border, shadeHeight, shadeAlpha) {
    const half = RULE_WIDTH / 2;
    return new Graphics()
        .roundRect(half, half, width - RULE_WIDTH, height - RULE_WIDTH, RULE_RADIUS)
        .fill(tint)
        .rect(RULE_WIDTH, RULE_WIDTH, width - RULE_WIDTH * 2, shadeHeight)
        .fill({color: SHADOW_COLOR, alpha: shadeAlpha})
        .roundRect(half, half, width - RULE_WIDTH, height - RULE_WIDTH, RULE_RADIUS)
        .stroke({color: border, width: RULE_WIDTH});
}

/**
 * A recessed paper well, the content area inside a window.
 * @param {number} width
 * @param {number} height
 * @returns {Graphics}
 */
export function wellSprite(width, height) {
    return recessedSprite(width, height, WELL_TINT, WELL_BORDER, WELL_SHADE_HEIGHT, WELL_SHADE_ALPHA);
}

/**
 * A recessed cell inside a well, for one row, one item or one value.
 * @param {number} width
 * @param {number} height
 * @param {number} [tint]
 * @param {number} [border]
 * @returns {Graphics}
 */
export function slotSprite(width, height, tint = SLOT_TINT, border = SLOT_BORDER) {
    return recessedSprite(width, height, tint, border, SLOT_SHADE_HEIGHT, SLOT_SHADE_ALPHA);
}

/**
 * Draws the edge a raised face stands on: a `width` wide block of `edge` showing
 * {@link RAISE_HEIGHT} below a face `height` - RAISE_HEIGHT tall.
 * @param {Graphics} graphics
 * @param {number} width
 * @param {number} height
 * @param {number} edge
 * @returns {Graphics}
 */
export function drawRaisedEdge(graphics, width, height, edge) {
    return graphics
        .roundRect(0, RAISE_HEIGHT, width, height - RAISE_HEIGHT, RULE_RADIUS)
        .fill(edge);
}

/**
 * Draws a flat face onto `graphics`: `face` in a rule of `border`, the whole `height` tall.
 * @param {Graphics} graphics
 * @param {number} width
 * @param {number} height
 * @param {number} face
 * @param {number} border
 * @returns {Graphics}
 */
export function drawFlatFace(graphics, width, height, face, border) {
    const half = RULE_WIDTH / 2;
    return graphics
        .roundRect(half, half, width - RULE_WIDTH, height - RULE_WIDTH, RULE_RADIUS)
        .fill(face)
        .stroke({color: border, width: RULE_WIDTH});
}
