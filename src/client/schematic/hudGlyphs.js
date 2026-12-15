import {createGlyphTextureEntry} from "@/client/schematic/objectSymbols.js";
import {strokePolyline, strokeCircle} from "@/client/schematic/iconStrokes.js";
import {ThemedColor} from "@/common/ThemedColor.js";

export const DELETE_GLYPH_TEXTURE_NAME = "hud/delete";
export const INSPECT_GLYPH_TEXTURE_NAME = "hud/inspect";
export const ERASER_GLYPH_TEXTURE_NAME = "hud/eraser";
export const COPY_GLYPH_TEXTURE_NAME = "hud/copy";
export const CUT_GLYPH_TEXTURE_NAME = "hud/cut";
export const PASTE_GLYPH_TEXTURE_NAME = "hud/paste";
export const SETTINGS_GLYPH_TEXTURE_NAME = "hud/settings";
export const FRIENDS_GLYPH_TEXTURE_NAME = "hud/friends";
export const STATISTICS_GLYPH_TEXTURE_NAME = "hud/statistics";
export const CLAIM_GLYPH_TEXTURE_NAME = "hud/claim";
export const HOME_GLYPH_TEXTURE_NAME = "hud/home";
export const ROTATE_GLYPH_TEXTURE_NAME = "hud/rotate";
// A button shows a glyph at half its texture size, so it strokes twice the icons' weight.
const HUD_GLYPH_LINE_WIDTH = 5;
// Edit tools draw in the HUD's outline color, apart from the game's colored objects.
export const HUD_GLYPH_STROKE = new ThemedColor([0x2B2926, 0x000000]);
const SCISSORS_RING_RADIUS = 0.25;
// A round button shows its glyph under half its texture size, so it strokes heavier still.
const BUTTON_GLYPH_LINE_WIDTH = 6;
const SLIDER_KNOB_RADIUS = 0.25;
const SMILEY_EYE_RADIUS = 0.13;
const ROTATE_RADIUS = 0.9;
// The arc runs clockwise from just right of the top, round to the arrowhead just left of it.
const ROTATE_ARC_START = -0.2 * Math.PI;
const ROTATE_ARC_END = 1.42 * Math.PI;
const ROTATE_HEAD_LENGTH = 0.5;
const ROTATE_HEAD_LEAD = 0.25;
const ROTATE_HEAD_SPREAD = 0.85;

/**
 * A round button's glyph, stroked in the HUD's outline color.
 * @param {string} name
 * @param {function(CanvasRenderingContext2D, number): void} draw - strokes it centered on the origin, in units of `half`
 * @returns {DrawnTextureEntry}
 */
export function createButtonGlyphTextureEntry(name, draw) {
    return createGlyphTextureEntry(name, (context, size) => {
        context.lineWidth = BUTTON_GLYPH_LINE_WIDTH;
        draw(context, size / 2);
    }, HUD_GLYPH_STROKE);
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @returns {void}
 */
function fillDot(context, x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fill();
}

/**
 * The round buttons' glyphs.
 * @returns {DrawnTextureEntry[]}
 */
function collectButtonGlyphTextures() {
    return [
        // Three sliders, each a line with a knob.
        createButtonGlyphTextureEntry(SETTINGS_GLYPH_TEXTURE_NAME, (context, half) => {
            for (const [y, knobX] of [[-0.7, -0.3], [0, 0.4], [0.7, -0.4]]) {
                strokePolyline(context, [-0.9, y, 0.9, y], half);
                fillDot(context, knobX * half, y * half, SLIDER_KNOB_RADIUS * half);
            }
        }),
        // A smiley face.
        createButtonGlyphTextureEntry(FRIENDS_GLYPH_TEXTURE_NAME, (context, half) => {
            strokeCircle(context, 0, 0, 0.9 * half);
            fillDot(context, -0.36 * half, -0.28 * half, SMILEY_EYE_RADIUS * half);
            fillDot(context, 0.36 * half, -0.28 * half, SMILEY_EYE_RADIUS * half);
            context.beginPath();
            context.moveTo(-0.48 * half, 0.2 * half);
            context.quadraticCurveTo(0, 0.68 * half, 0.48 * half, 0.2 * half);
            context.stroke();
        }),
        // Three bars, rising.
        createButtonGlyphTextureEntry(STATISTICS_GLYPH_TEXTURE_NAME, (context, half) => {
            for (const [x, top] of [[-0.7, 0], [0, -0.5], [0.7, -1]]) {
                strokePolyline(context, [x, 0.8, x, top], half);
            }
        }),
        // A 2x2 grid of chunks.
        createButtonGlyphTextureEntry(CLAIM_GLYPH_TEXTURE_NAME, (context, half) => {
            for (const [left, top] of [[-0.95, -0.95], [0.15, -0.95], [-0.95, 0.15], [0.15, 0.15]]) {
                strokePolyline(context, [left, top, left + 0.8, top, left + 0.8, top + 0.8, left, top + 0.8], half, true);
            }
        }),
        // A house: its roof over its walls.
        createButtonGlyphTextureEntry(HOME_GLYPH_TEXTURE_NAME, (context, half) => {
            strokePolyline(context, [-1, 0.1, 0, -0.9, 1, 0.1], half);
            strokePolyline(context, [-0.7, 0.1, 0.7, 0.1, 0.7, 1, -0.7, 1], half, true);
        }),
        // A clockwise open circle arrow, its head on the circle past the arc's end.
        createButtonGlyphTextureEntry(ROTATE_GLYPH_TEXTURE_NAME, (context, half) => {
            const radius = ROTATE_RADIUS * half;
            context.beginPath();
            context.arc(0, 0, radius, ROTATE_ARC_START, ROTATE_ARC_END);
            context.stroke();
            const tipAngle = ROTATE_ARC_END + ROTATE_HEAD_LEAD / ROTATE_RADIUS;
            const baseAngle = tipAngle - ROTATE_HEAD_LENGTH / ROTATE_RADIUS;
            const tipX = radius * Math.cos(tipAngle);
            const tipY = radius * Math.sin(tipAngle);
            const baseX = radius * Math.cos(baseAngle);
            const baseY = radius * Math.sin(baseAngle);
            const chord = Math.hypot(tipX - baseX, tipY - baseY);
            const axisX = (tipX - baseX) / chord;
            const axisY = (tipY - baseY) / chord;
            const spread = ROTATE_HEAD_LENGTH * ROTATE_HEAD_SPREAD * half;
            context.beginPath();
            context.moveTo(baseX + axisY * spread, baseY - axisX * spread);
            context.lineTo(tipX, tipY);
            context.lineTo(baseX - axisY * spread, baseY + axisX * spread);
            context.stroke();
        }),
    ];
}

/**
 * The HUD's own glyphs, drawn in the machine icons' style.
 * @returns {DrawnTextureEntry[]}
 */
export function collectHudGlyphTextures() {
    return [
        ...collectButtonGlyphTextures(),
        // A bin: its lid with a handle, a tapered can, and two ribs.
        createGlyphTextureEntry(DELETE_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokePolyline(context, [-0.9, -0.55, 0.9, -0.55], half);
            strokePolyline(context, [-0.3, -0.55, -0.3, -0.85, 0.3, -0.85, 0.3, -0.55], half);
            strokePolyline(context, [-0.65, -0.55, -0.5, 0.9, 0.5, 0.9, 0.65, -0.55], half);
            strokePolyline(context, [-0.2, -0.25, -0.2, 0.6], half);
            strokePolyline(context, [0.2, -0.25, 0.2, 0.6], half);
        }, HUD_GLYPH_STROKE),
        // A mouse pointer, tail and all.
        createGlyphTextureEntry(INSPECT_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokePolyline(context, [-0.55, -0.85, -0.55, 0.55, -0.2, 0.22, 0.08, 0.82, 0.32, 0.7, 0.05, 0.12, 0.5, 0.12], half, true);
        }, HUD_GLYPH_STROKE),
        // An eraser block, tilted, with its sleeve band.
        createGlyphTextureEntry(ERASER_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokePolyline(context, [-0.9, 0.3, 0.1, -0.7, 0.9, 0.1, -0.1, 1.1], half, true);
            strokePolyline(context, [-0.45, -0.15, 0.35, 0.65], half);
        }, HUD_GLYPH_STROKE),
        // Two stacked sheets.
        createGlyphTextureEntry(COPY_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokePolyline(context, [-0.35, 0.35, -0.8, 0.35, -0.8, -0.85, 0.35, -0.85, 0.35, -0.35], half);
            strokePolyline(context, [-0.35, -0.35, 0.8, -0.35, 0.8, 0.85, -0.35, 0.85], half, true);
        }, HUD_GLYPH_STROKE),
        // Open scissors, rings down.
        createGlyphTextureEntry(CUT_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokeCircle(context, -0.45 * half, 0.6 * half, SCISSORS_RING_RADIUS * half);
            strokeCircle(context, 0.45 * half, 0.6 * half, SCISSORS_RING_RADIUS * half);
            strokePolyline(context, [-0.3, 0.4, 0.45, -0.9], half);
            strokePolyline(context, [0.3, 0.4, -0.45, -0.9], half);
        }, HUD_GLYPH_STROKE),
        // A clipboard with lines of text.
        createGlyphTextureEntry(PASTE_GLYPH_TEXTURE_NAME, (context, size) => {
            const half = size / 2;
            context.lineWidth = HUD_GLYPH_LINE_WIDTH;
            strokePolyline(context, [-0.7, -0.7, 0.7, -0.7, 0.7, 0.9, -0.7, 0.9], half, true);
            strokePolyline(context, [-0.3, -0.9, 0.3, -0.9, 0.3, -0.5, -0.3, -0.5], half, true);
            strokePolyline(context, [-0.35, -0.1, 0.35, -0.1], half);
            strokePolyline(context, [-0.35, 0.25, 0.35, 0.25], half);
            strokePolyline(context, [-0.35, 0.6, 0.1, 0.6], half);
        }, HUD_GLYPH_STROKE),
    ];
}
