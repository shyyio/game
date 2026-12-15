import {Container, Graphics, Sprite, Text} from "pixi.js";
import {GAME_FONT} from "@/client/constants.js";
import {
    ACTIVE_ACCENT,
    ACCENT_EDGE,
    ACCENT_HOVER,
    ON_ACCENT,
    WELL_TINT,
    WELL_BORDER,
    DISABLED_FILL,
    DISABLED_TEXT,
    DASHED_LINE,
    SLOT_TINT,
    PANEL_TINT_TEXT,
    MUTED_TEXT,
} from "@/client/Theme.js";
import {fitIcon, trackTap} from "@/client/layers/pixiUtils.js";
import {RAISE_HEIGHT, RULE_WIDTH, SLOT_ICON_INSET, drawFlatFace, drawRaisedEdge, slotSprite} from "@/client/hud/slotFrame.js";
import {DELETE_GLYPH_TEXTURE_NAME} from "@/client/schematic/hudGlyphs.js";
import {BUTTON_HEIGHT} from "@/client/hud/UiScale.js";
import Mobile from "@/client/Mobile.js";

const BUTTON_PADDING_X = 14;
export const BUTTON_FONT_SIZE = 13;
const BUTTON_FONT_WEIGHT = "600";
// The dashed outline of an add slot.
const DASH_LENGTH = 6;
const DASH_GAP = 4;
// A plain button lightens to white under the pointer.
const PLAIN_HOVER_FACE = 0xffffff;
// A segmented control's buttons sit this far inside its slot.
const SEGMENT_INSET = 3;
const SEGMENT_GAP = 2;

/**
 * How a button looks: amber for the one primary action, plain paper for the rest.
 * @enum {number}
 */
export const ButtonStyle = {
    PRIMARY: 0,
    PLAIN: 1,
};

/**
 * @typedef {Object} ButtonColors
 * @property {number} face
 * @property {number} hoverFace
 * @property {number} edge
 * @property {number} border
 * @property {number} text
 */

/**
 * @param {ButtonStyle} style
 * @returns {ButtonColors}
 */
export function getButtonColorsByStyle(style) {
    if (style === ButtonStyle.PRIMARY) {
        return {face: ACTIVE_ACCENT, hoverFace: ACCENT_HOVER, edge: ACCENT_EDGE, border: ACTIVE_ACCENT, text: ON_ACCENT};
    }
    return {face: WELL_TINT, hoverFace: PLAIN_HOVER_FACE, edge: WELL_BORDER, border: WELL_BORDER, text: PANEL_TINT_TEXT};
}

/**
 * @typedef {Object} ButtonFace
 * @property {Container} button
 * @property {Container} cap - the face and its content, sunk onto the edge while pressed
 * @property {Graphics} face
 * @property {ButtonColors} colors
 * @property {number} width
 * @property {number} height
 */

/**
 * A raised button `width` x `height`: a face in `style`'s colors standing on its edge.
 * @param {number} width
 * @param {number} height
 * @param {ButtonStyle} style
 * @returns {ButtonFace}
 */
export function buildButtonFace(width, height, style) {
    const colors = getButtonColorsByStyle(style);
    const button = new Container();
    button.addChild(drawRaisedEdge(new Graphics(), width, height, colors.edge));
    const cap = new Container();
    const face = drawFlatFace(new Graphics(), width, height - RAISE_HEIGHT, colors.face, colors.border);
    cap.addChild(face);
    button.addChild(cap);
    return {button, cap, face, colors, width, height};
}

/**
 * Repaints a built face in `fill`.
 * @param {ButtonFace} buttonFace
 * @param {number} fill
 * @returns {void}
 */
function paintFace({face, colors, width, height}, fill) {
    face.clear();
    drawFlatFace(face, width, height - RAISE_HEIGHT, fill, colors.border);
}

/**
 * Makes a built face respond: pointer cursor, the hover fill, the face sinking onto its edge while
 * pressed, and a tap firing `onClick`.
 * @param {ButtonFace} buttonFace
 * @param {function(): void} onClick
 * @returns {void}
 */
export function wireButtonPress(buttonFace, onClick) {
    const {button, cap, colors} = buttonFace;
    button.cursor = "pointer";
    button.on("pointerover", () => paintFace(buttonFace, colors.hoverFace));
    button.on("pointerout", () => {
        paintFace(buttonFace, colors.face);
        cap.y = 0;
    });
    button.on("pointerdown", () => cap.y = RAISE_HEIGHT);
    button.on("pointerup", () => cap.y = 0);
    button.on("pointerupoutside", () => cap.y = 0);
    trackTap(button, onClick);
}

/**
 * A button's label text.
 * @param {string} label
 * @param {number} fill
 * @returns {Text}
 */
function buttonText(label, fill) {
    return new Text({
        text: label,
        style: {fontFamily: GAME_FONT, fontSize: BUTTON_FONT_SIZE, fill, fontWeight: BUTTON_FONT_WEIGHT},
    });
}

const KEYCAP_PADDING_X = 4;
const KEYCAP_RADIUS = 3;
const KEYCAP_BOTTOM_WIDTH = 2;

/**
 * A keycap naming `key`, its label `fontSize` tall.
 * @param {string} key
 * @param {number} fontSize
 * @returns {Container}
 */
export function buildKeycap(key, fontSize) {
    const keycap = new Container();
    const text = new Text({text: key, style: {fontFamily: GAME_FONT, fontSize, fontWeight: "600", fill: PANEL_TINT_TEXT}});
    const width = Math.ceil(text.width) + KEYCAP_PADDING_X * 2;
    const height = Math.ceil(text.height) + KEYCAP_BOTTOM_WIDTH;
    keycap.addChild(new Graphics()
        .roundRect(0, 0, width, height, KEYCAP_RADIUS)
        .fill(MUTED_TEXT)
        .roundRect(RULE_WIDTH, RULE_WIDTH, width - RULE_WIDTH * 2, height - RULE_WIDTH - KEYCAP_BOTTOM_WIDTH, KEYCAP_RADIUS)
        .fill(WELL_TINT));
    text.position.set(KEYCAP_PADDING_X, RULE_WIDTH);
    keycap.addChild(text);
    return keycap;
}

/**
 * A key as the player reads it; single-character keys display uppercase.
 * @param {string} key
 * @returns {string}
 */
export function keyLabel(key) {
    if (key.length === 1) {
        return key.toUpperCase();
    }
    return key;
}

/**
 * A button label carrying its keyboard hint in brackets, dropped on touch input and on an
 * unbound key.
 * @param {string} label
 * @param {string} key
 * @returns {string}
 */
export function hotkeyLabel(label, key) {
    if (Mobile.isEnabled || key === "") {
        return label;
    }
    return `${label} [${keyLabel(key)}]`;
}

/**
 * A raised button sized to its label; tap fires onClick. A disabled one lies flat and grayed, and
 * drops interactivity.
 * @param {string} label
 * @param {ButtonStyle} style
 * @param {function(): void} onClick
 * @param {boolean} [isDisabled]
 * @returns {Container}
 */
export function buildPanelButton(label, style, onClick, isDisabled = false) {
    if (isDisabled) {
        return buildDisabledButton(label);
    }
    return buildLabeledButton(label, style, BUTTON_HEIGHT, onClick);
}

/**
 * A raised button `height` tall, sized to its label.
 * @param {string} label
 * @param {ButtonStyle} style
 * @param {number} height
 * @param {function(): void} onClick
 * @returns {Container}
 */
function buildLabeledButton(label, style, height, onClick) {
    const colors = getButtonColorsByStyle(style);
    const text = buttonText(label, colors.text);
    const buttonFace = buildButtonFace(Math.ceil(text.width) + BUTTON_PADDING_X * 2, height, style);
    text.x = BUTTON_PADDING_X;
    text.y = Math.round((height - RAISE_HEIGHT - text.height) / 2);
    buttonFace.cap.addChild(text);
    wireButtonPress(buttonFace, onClick);
    return buttonFace.button;
}

/**
 * A flat grayed button that does nothing.
 * @param {string} label
 * @returns {Container}
 */
function buildDisabledButton(label) {
    const text = buttonText(label, DISABLED_TEXT);
    const width = Math.ceil(text.width) + BUTTON_PADDING_X * 2;
    const button = new Container();
    button.addChild(drawFlatFace(new Graphics(), width, BUTTON_HEIGHT, DISABLED_FILL, WELL_BORDER));
    text.x = BUTTON_PADDING_X;
    text.y = Math.round((BUTTON_HEIGHT - text.height) / 2);
    button.addChild(text);
    return button;
}

/**
 * A square plain button showing an icon instead of a label; tap fires onClick.
 * @param {TextureCache} textureCache
 * @param {string} iconTextureName
 * @param {function(): void} onClick
 * @returns {Container}
 */
export function buildIconButton(textureCache, iconTextureName, onClick) {
    const buttonFace = buildButtonFace(BUTTON_HEIGHT, BUTTON_HEIGHT, ButtonStyle.PLAIN);
    const icon = new Sprite(textureCache.get(iconTextureName));
    fitIcon(icon, BUTTON_HEIGHT - RAISE_HEIGHT, SLOT_ICON_INSET);
    icon.x = BUTTON_HEIGHT / 2;
    buttonFace.cap.addChild(icon);
    wireButtonPress(buttonFace, onClick);
    return buttonFace.button;
}

/**
 * A square plain button showing a bin; tap fires onClick.
 * @param {TextureCache} textureCache
 * @param {function(): void} onClick
 * @returns {Container}
 */
export function buildDeleteButton(textureCache, onClick) {
    return buildIconButton(textureCache, DELETE_GLYPH_TEXTURE_NAME, onClick);
}

/**
 * A recessed dashed slot `width` wide that adds the next entry of a list; tap fires onClick.
 * Disabled grays it out and drops interactivity.
 * @param {string} label
 * @param {number} width
 * @param {function(): void} onClick
 * @param {boolean} [isDisabled]
 * @returns {Container}
 */
export function buildAddSlotButton(label, width, onClick, isDisabled = false) {
    const slot = new Container();
    const outline = new Graphics();
    drawDashedRect(outline, width, BUTTON_HEIGHT);
    slot.addChild(outline);
    const text = buttonText(label, MUTED_TEXT);
    text.x = Math.round((width - text.width) / 2);
    text.y = Math.round((BUTTON_HEIGHT - text.height) / 2);
    slot.addChild(text);
    if (isDisabled) {
        text.style.fill = DISABLED_TEXT;
        return slot;
    }
    slot.cursor = "pointer";
    slot.on("pointerover", () => text.style.fill = PANEL_TINT_TEXT);
    slot.on("pointerout", () => text.style.fill = MUTED_TEXT);
    trackTap(slot, onClick);
    return slot;
}

/**
 * Strokes a dashed outline just inside `width` x `height`.
 * @param {Graphics} graphics
 * @param {number} width
 * @param {number} height
 * @returns {void}
 */
export function drawDashedRect(graphics, width, height) {
    const inset = RULE_WIDTH;
    const right = width - inset;
    const bottom = height - inset;
    for (let x = inset; x < right; x += DASH_LENGTH + DASH_GAP) {
        const dashEnd = Math.min(x + DASH_LENGTH, right);
        graphics.moveTo(x, inset).lineTo(dashEnd, inset);
        graphics.moveTo(x, bottom).lineTo(dashEnd, bottom);
    }
    for (let y = inset; y < bottom; y += DASH_LENGTH + DASH_GAP) {
        const dashEnd = Math.min(y + DASH_LENGTH, bottom);
        graphics.moveTo(inset, y).lineTo(inset, dashEnd);
        graphics.moveTo(right, y).lineTo(right, dashEnd);
    }
    graphics.stroke({color: DASHED_LINE, width: RULE_WIDTH * 2});
}

/**
 * A segmented control: a slot holding one button per option, the option matching `current` a
 * primary button and the rest plain text; tapping one selects it via `onSelect`.
 * @param {Array<{value: *, label: string}>} options
 * @param {*} current
 * @param {function(value: *): void} onSelect
 * @returns {Container}
 */
export function buildToggleRow(options, current, onSelect) {
    const row = new Container();
    const segmentHeight = BUTTON_HEIGHT - SEGMENT_INSET * 2;
    let x = SEGMENT_INSET;
    const segments = [];
    for (const {value, label} of options) {
        const segment = buildSegment(label, value === current, segmentHeight, () => onSelect(value));
        segment.position.set(x, SEGMENT_INSET);
        segments.push(segment);
        x += segment.width + SEGMENT_GAP;
    }
    const width = x - SEGMENT_GAP + SEGMENT_INSET;
    row.addChild(slotSprite(width, BUTTON_HEIGHT, SLOT_TINT));
    for (const segment of segments) {
        row.addChild(segment);
    }
    return row;
}

/**
 * One option of a segmented control: a primary button when active, plain text otherwise.
 * @param {string} label
 * @param {boolean} isActive
 * @param {number} height
 * @param {function(): void} onClick
 * @returns {Container}
 */
function buildSegment(label, isActive, height, onClick) {
    if (isActive) {
        return buildLabeledButton(label, ButtonStyle.PRIMARY, height, onClick);
    }
    const segment = new Container();
    const text = buttonText(label, DISABLED_TEXT);
    const width = Math.ceil(text.width) + BUTTON_PADDING_X * 2;
    segment.addChild(new Graphics().rect(0, 0, width, height).fill({color: 0xffffff, alpha: 0}));
    text.x = BUTTON_PADDING_X;
    text.y = Math.round((height - text.height) / 2);
    segment.addChild(text);
    segment.cursor = "pointer";
    segment.on("pointerover", () => text.style.fill = PANEL_TINT_TEXT);
    segment.on("pointerout", () => text.style.fill = DISABLED_TEXT);
    trackTap(segment, onClick);
    return segment;
}
