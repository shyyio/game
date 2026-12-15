import {Color} from "pixi.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {FRAME_HIGHLIGHT, FRAME_LINE, PANEL_TINT, SHADOW_COLOR} from "@/client/Theme.js";
import {RAISE_HEIGHT} from "@/client/hud/slotFrame.js";
import {LIFTED_SHADOW_ALPHA} from "@/client/hud/UIPanel.js";

export const CIRCLE_BUTTON_BASE_TEXTURE_NAME = "hud/circle-button-base";
export const CIRCLE_BUTTON_FACE_TEXTURE_NAME = "hud/circle-button-face";
export const CIRCLE_BUTTON_FACE_HOVER_TEXTURE_NAME = "hud/circle-button-face-hover";
// The radius the textures are drawn at; a button of another size scales them.
export const CIRCLE_BUTTON_TEXTURE_RADIUS = 24;
// Each texture is square and centered on the button, with room for antialiasing at its edge.
const EDGE_PADDING = 2;
const RING_WIDTH = 2;
const SHADOW_OFFSET = 3;
// The face is lit along its upper rim: an arc inside the ring, lifted to meet it at the top.
const RIM_LIGHT_INSET = 4;
const RIM_LIGHT_LIFT = RIM_LIGHT_INSET - RING_WIDTH;
const RIM_LIGHT_START = 1.15 * Math.PI;
const RIM_LIGHT_END = 1.85 * Math.PI;

/**
 * The round buttons' parts: the lip and shadow a face stands on, and the face idle and hovered.
 * @returns {DrawnTextureEntry[]}
 */
export function collectCircleButtonTextures() {
    const baseSide = 2 * (CIRCLE_BUTTON_TEXTURE_RADIUS + SHADOW_OFFSET + RAISE_HEIGHT + EDGE_PADDING);
    const faceSide = 2 * (CIRCLE_BUTTON_TEXTURE_RADIUS + EDGE_PADDING);
    return [
        new DrawnTextureEntry(CIRCLE_BUTTON_BASE_TEXTURE_NAME, baseSide, baseSide, context => drawBase(context, baseSide / 2)),
        new DrawnTextureEntry(CIRCLE_BUTTON_FACE_TEXTURE_NAME, faceSide, faceSide, context => drawFace(context, faceSide / 2, PANEL_TINT)),
        new DrawnTextureEntry(CIRCLE_BUTTON_FACE_HOVER_TEXTURE_NAME, faceSide, faceSide, context => drawFace(context, faceSide / 2, FRAME_HIGHLIGHT)),
    ];
}

/**
 * The hard shadow and the dark lip, centered on (`center`, `center`).
 * @param {CanvasRenderingContext2D} context
 * @param {number} center
 * @returns {void}
 */
function drawBase(context, center) {
    context.fillStyle = new Color(SHADOW_COLOR).setAlpha(LIFTED_SHADOW_ALPHA).toRgbaString();
    context.beginPath();
    context.arc(center + SHADOW_OFFSET, center + SHADOW_OFFSET + RAISE_HEIGHT, CIRCLE_BUTTON_TEXTURE_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = new Color(FRAME_LINE).toHex();
    context.beginPath();
    context.arc(center, center + RAISE_HEIGHT, CIRCLE_BUTTON_TEXTURE_RADIUS, 0, 2 * Math.PI);
    context.fill();
}

/**
 * The ringed face in `fill`, lit along its upper rim, centered on (`center`, `center`).
 * @param {CanvasRenderingContext2D} context
 * @param {number} center
 * @param {number} fill
 * @returns {void}
 */
function drawFace(context, center, fill) {
    context.fillStyle = new Color(fill).toHex();
    context.strokeStyle = new Color(FRAME_LINE).toHex();
    context.lineWidth = RING_WIDTH;
    context.beginPath();
    context.arc(center, center, CIRCLE_BUTTON_TEXTURE_RADIUS - RING_WIDTH / 2, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.strokeStyle = new Color(FRAME_HIGHLIGHT).toHex();
    context.beginPath();
    context.arc(center, center - RIM_LIGHT_LIFT, CIRCLE_BUTTON_TEXTURE_RADIUS - RIM_LIGHT_INSET, RIM_LIGHT_START, RIM_LIGHT_END);
    context.stroke();
}
