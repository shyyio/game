import {Color} from "pixi.js";
import {getOrAdd} from "@/common/util.js";
import {THEME_DEFAULT, setActiveThemeId} from "@/common/ThemedColor.js";

// Central color palette for all client-side (pixi) rendering. Mods keep their own
// domain palettes; this holds shared HUD/panel colors and engine render colors.

// Neutral grey frames ruled in charcoal, recessed paper wells and slots, amber for the one thing
// selected or primary.
const DEFAULT_PALETTE = {
    PANEL_FILL: 0x1a1a1a,
    PANEL_BORDER: 0x555555,
    PANEL_TEXT: 0xffffff,
    ACTIVE_ACCENT: 0xe2a32b,
    ACCENT_EDGE: 0x9a6a12,
    ACCENT_HOVER: 0xedb446,
    ON_ACCENT: 0x1e1a12,
    LABEL_EMPHASIS: 0xffd24a,
    PANEL_TINT: 0xd8d5ce,
    FRAME_HIGHLIGHT: 0xe8e6e0,
    FRAME_LINE: 0x2b2926,
    WELL_TINT: 0xf7f6f2,
    WELL_BORDER: 0xa9a59c,
    SLOT_TINT: 0xe7e5df,
    SLOT_BORDER: 0xc2beb5,
    TRAY_TINT: 0xefede8,
    CHART_TINT: 0xffffff,
    DISABLED_FILL: 0xcfccc4,
    DISABLED_TEXT: 0x48443f,
    DASHED_LINE: 0x96928a,
    GRIP_DOT: 0xb4b0a8,
    ITEM_FOUND: 0x7b2d8e,
    ITEM_FOUND_TINT: 0xf3e4f2,
    SELECTION_TEAL: 0x14666b,
    SHADOW_COLOR: 0x282622,
    SCROLLBAR_TRACK_TINT: 0xe7e5df,
    PANEL_TINT_TEXT: 0x2a2420,
    SUBHEADER_TEXT: 0x33302c,
    MUTED_TEXT: 0x57534d,
    PANEL_TITLE_TEXT: 0x2b2926,
    CONNECTOR_COLOR: 0x14666b,
    PROGRESS_BAR_TINT: 0xb4e2bf,
    PROGRESS_TEXT_COLOR: 0x2a2420,
    PROGRESS_TEXT_STROKE: 0xffffff,
    WORKER_OK_TEXT: 0x1b5e20,
    WORKER_MISSING_TEXT: 0xa32020,
    SUCCESS_TEXT: 0x1b5e20,
};

// Every pairing clears WCAG AAA (see text-contrast.spec.js): white wells, black rules and text.
const HIGH_CONTRAST_PALETTE = {
    PANEL_FILL: 0x000000,
    PANEL_BORDER: 0x1a1a1a,
    PANEL_TEXT: 0xffffff,
    ACTIVE_ACCENT: 0xe2a32b,
    ACCENT_EDGE: 0x000000,
    ACCENT_HOVER: 0xedb446,
    ON_ACCENT: 0x000000,
    LABEL_EMPHASIS: 0xffe066,
    PANEL_TINT: 0xe6e6e6,
    FRAME_HIGHLIGHT: 0xffffff,
    FRAME_LINE: 0x000000,
    WELL_TINT: 0xffffff,
    WELL_BORDER: 0x000000,
    SLOT_TINT: 0xf2f2f2,
    SLOT_BORDER: 0x595959,
    TRAY_TINT: 0xf7f7f7,
    CHART_TINT: 0xffffff,
    DISABLED_FILL: 0xd9d9d9,
    DISABLED_TEXT: 0x000000,
    DASHED_LINE: 0x404040,
    GRIP_DOT: 0x808080,
    ITEM_FOUND: 0x500050,
    ITEM_FOUND_TINT: 0xf6e8f6,
    SELECTION_TEAL: 0x003c40,
    SHADOW_COLOR: 0x000000,
    SCROLLBAR_TRACK_TINT: 0xf2f2f2,
    PANEL_TINT_TEXT: 0x000000,
    SUBHEADER_TEXT: 0x000000,
    MUTED_TEXT: 0x333333,
    PANEL_TITLE_TEXT: 0x000000,
    CONNECTOR_COLOR: 0x003c40,
    PROGRESS_BAR_TINT: 0xc8f0d0,
    PROGRESS_TEXT_COLOR: 0x000000,
    PROGRESS_TEXT_STROKE: 0xffffff,
    WORKER_OK_TEXT: 0x004d16,
    WORKER_MISSING_TEXT: 0x8a0000,
    SUCCESS_TEXT: 0x00591a,
};

const PALETTES = [DEFAULT_PALETTE, HIGH_CONTRAST_PALETTE];

export let PANEL_FILL = DEFAULT_PALETTE.PANEL_FILL;
export let PANEL_BORDER = DEFAULT_PALETTE.PANEL_BORDER;
export let PANEL_TEXT = DEFAULT_PALETTE.PANEL_TEXT; // light text on dark fills

// Amber: the selected tool, the primary button, the focus ring and the drop marker, nothing else.
export let ACTIVE_ACCENT = DEFAULT_PALETTE.ACTIVE_ACCENT;
export let ACCENT_EDGE = DEFAULT_PALETTE.ACCENT_EDGE; // the raised edge under an amber face
export let ACCENT_HOVER = DEFAULT_PALETTE.ACCENT_HOVER;
export let ON_ACCENT = DEFAULT_PALETTE.ON_ACCENT; // text and icons on amber
export let LABEL_EMPHASIS = DEFAULT_PALETTE.LABEL_EMPHASIS;

export let PANEL_TINT = DEFAULT_PALETTE.PANEL_TINT; // a window's frame
export let FRAME_HIGHLIGHT = DEFAULT_PALETTE.FRAME_HIGHLIGHT; // the lit line inside a frame's top
export let FRAME_LINE = DEFAULT_PALETTE.FRAME_LINE; // the outline around every frame
export let WELL_TINT = DEFAULT_PALETTE.WELL_TINT; // a recessed content area, and a plain button's face
export let WELL_BORDER = DEFAULT_PALETTE.WELL_BORDER; // a well's rule and a plain button's edge
export let SLOT_TINT = DEFAULT_PALETTE.SLOT_TINT; // a recessed cell inside a well
export let SLOT_BORDER = DEFAULT_PALETTE.SLOT_BORDER;
export let TRAY_TINT = DEFAULT_PALETTE.TRAY_TINT; // the tray behind a row of item slots
export let CHART_TINT = DEFAULT_PALETTE.CHART_TINT; // the slot a chart is plotted on
export let DISABLED_FILL = DEFAULT_PALETTE.DISABLED_FILL;
export let DISABLED_TEXT = DEFAULT_PALETTE.DISABLED_TEXT;
export let DASHED_LINE = DEFAULT_PALETTE.DASHED_LINE; // an undiscovered item's ring, an empty drop slot
export let GRIP_DOT = DEFAULT_PALETTE.GRIP_DOT; // the dot texture on a draggable bar
export let ITEM_FOUND = DEFAULT_PALETTE.ITEM_FOUND; // a discovered item's slot rule and corner flag
export let ITEM_FOUND_TINT = DEFAULT_PALETTE.ITEM_FOUND_TINT;
export let SELECTION_TEAL = DEFAULT_PALETTE.SELECTION_TEAL; // the selected building's window
export let SHADOW_COLOR = DEFAULT_PALETTE.SHADOW_COLOR; // hard drop shadows
export let SCROLLBAR_TRACK_TINT = DEFAULT_PALETTE.SCROLLBAR_TRACK_TINT;
export let PANEL_TINT_TEXT = DEFAULT_PALETTE.PANEL_TINT_TEXT; // body text
export let SUBHEADER_TEXT = DEFAULT_PALETTE.SUBHEADER_TEXT;
export let MUTED_TEXT = DEFAULT_PALETTE.MUTED_TEXT; // secondary text, axis labels
export let PANEL_TITLE_TEXT = DEFAULT_PALETTE.PANEL_TITLE_TEXT; // a window's title
export let CONNECTOR_COLOR = DEFAULT_PALETTE.CONNECTOR_COLOR; // machine<->panel connector curve
export let PROGRESS_BAR_TINT = DEFAULT_PALETTE.PROGRESS_BAR_TINT; // progress bar fill
export let PROGRESS_TEXT_COLOR = DEFAULT_PALETTE.PROGRESS_TEXT_COLOR;
export let PROGRESS_TEXT_STROKE = DEFAULT_PALETTE.PROGRESS_TEXT_STROKE; // halo behind progress/worker text
export let WORKER_OK_TEXT = DEFAULT_PALETTE.WORKER_OK_TEXT; // staffed machine's status row
export let WORKER_MISSING_TEXT = DEFAULT_PALETTE.WORKER_MISSING_TEXT; // understaffed machine's status row
export let SUCCESS_TEXT = DEFAULT_PALETTE.SUCCESS_TEXT; // a completed goal's text

const themeListeners = [];
let currentTheme = THEME_DEFAULT;

/**
 * @returns {number} the theme in force
 */
export function activeTheme() {
    return currentTheme;
}

/**
 * Swaps the palette. The colors above are live bindings, so anything reading one at paint time
 * gets the new value; already-painted pixels need their layer's restyle().
 * @param {number} themeId
 * @returns {void}
 */
export function applyTheme(themeId) {
    const palette = PALETTES[themeId];
    if (palette === undefined) {
        throw new Error(`Unknown theme id ${themeId}`);
    }
    currentTheme = themeId;
    setActiveThemeId(themeId);
    PANEL_FILL = palette.PANEL_FILL;
    PANEL_BORDER = palette.PANEL_BORDER;
    PANEL_TEXT = palette.PANEL_TEXT;
    ACTIVE_ACCENT = palette.ACTIVE_ACCENT;
    ACCENT_EDGE = palette.ACCENT_EDGE;
    ACCENT_HOVER = palette.ACCENT_HOVER;
    ON_ACCENT = palette.ON_ACCENT;
    LABEL_EMPHASIS = palette.LABEL_EMPHASIS;
    PANEL_TINT = palette.PANEL_TINT;
    FRAME_HIGHLIGHT = palette.FRAME_HIGHLIGHT;
    FRAME_LINE = palette.FRAME_LINE;
    WELL_TINT = palette.WELL_TINT;
    WELL_BORDER = palette.WELL_BORDER;
    SLOT_TINT = palette.SLOT_TINT;
    SLOT_BORDER = palette.SLOT_BORDER;
    TRAY_TINT = palette.TRAY_TINT;
    CHART_TINT = palette.CHART_TINT;
    DISABLED_FILL = palette.DISABLED_FILL;
    DISABLED_TEXT = palette.DISABLED_TEXT;
    DASHED_LINE = palette.DASHED_LINE;
    GRIP_DOT = palette.GRIP_DOT;
    ITEM_FOUND = palette.ITEM_FOUND;
    ITEM_FOUND_TINT = palette.ITEM_FOUND_TINT;
    SELECTION_TEAL = palette.SELECTION_TEAL;
    SHADOW_COLOR = palette.SHADOW_COLOR;
    SCROLLBAR_TRACK_TINT = palette.SCROLLBAR_TRACK_TINT;
    PANEL_TINT_TEXT = palette.PANEL_TINT_TEXT;
    SUBHEADER_TEXT = palette.SUBHEADER_TEXT;
    MUTED_TEXT = palette.MUTED_TEXT;
    PANEL_TITLE_TEXT = palette.PANEL_TITLE_TEXT;
    CONNECTOR_COLOR = palette.CONNECTOR_COLOR;
    PROGRESS_BAR_TINT = palette.PROGRESS_BAR_TINT;
    PROGRESS_TEXT_COLOR = palette.PROGRESS_TEXT_COLOR;
    PROGRESS_TEXT_STROKE = palette.PROGRESS_TEXT_STROKE;
    WORKER_OK_TEXT = palette.WORKER_OK_TEXT;
    WORKER_MISSING_TEXT = palette.WORKER_MISSING_TEXT;
    SUCCESS_TEXT = palette.SUCCESS_TEXT;
    for (const listener of themeListeners) {
        listener(themeId);
    }
}

/**
 * Registers a listener fired after every {@link applyTheme}.
 * @param {function(number): void} listener
 * @returns {function(): void} removes it again
 */
export function onThemeChange(listener) {
    themeListeners.push(listener);
    return () => {
        const index = themeListeners.indexOf(listener);
        if (index >= 0) {
            themeListeners.splice(index, 1);
        }
    };
}

/**
 * The keys every palette must define.
 * @returns {string[]}
 */
export function themedColorNames() {
    return Object.keys(DEFAULT_PALETTE);
}

/**
 * @param {number} themeId
 * @returns {object} that theme's palette
 */
export function palette(themeId) {
    const found = PALETTES[themeId];
    if (found === undefined) {
        throw new Error(`Unknown theme id ${themeId}`);
    }
    return found;
}

export const GHOST_TINT = 0xFFFFFF;
export const GHOST_ALPHA = 0.9; // ghosts are always semi-transparent
export const GHOST_BLOCKED_TINT = 0xF23030; // placement blocked (red)
export const GHOST_BLOCKED_ALPHA = 0.8;

export const BLOCKED_TILE_COLOR = 0xF23030; // red
export const OVERWRITE_TILE_COLOR = 0x3098F2; // blue

// Green marker on the locked placement target tile in center-lock mode: an inset square
// with a semi-transparent fill and an opaque border.
export const TARGET_TILE_COLOR = 0x4CFF50;
export const TARGET_TILE_FILL_ALPHA = 0.22;
export const TARGET_TILE_BORDER_WIDTH = 3;


export const CLAIM_FILL_ALPHA = 0.2;
export const CLAIM_BORDER_ALPHA = 0.9;

export const CHUNK_SELECT_COLOR = 0x5bb5ff;
export const CHUNK_SELECT_ALPHA = 0.9;
export const CHUNK_SELECT_FILL_ALPHA = 0.45;
export const CHUNK_HOVER_COLOR = 0x444444; // dark: must read on the white map background
export const CHUNK_HOVER_ALPHA = 0.5;

const CLAIM_COLORS = new Map();

/**
 * A color with every channel scaled by `factor`, e.g. 0.3 for a dimmed icon.
 * @param {number} color 0xRRGGBB
 * @param {number} factor
 * @returns {number}
 */
export function scaleColor(color, factor) {
    return new Color(color).multiply([factor, factor, factor]).toNumber();
}

/**
 * A stable, distinct claim color per player, identical on every client: golden-angle hue steps
 * keep neighboring ids far apart on the wheel.
 * @param {number} playerRef
 * @returns {number}
 */
export function claimColor(playerRef) {
    return getOrAdd(CLAIM_COLORS, playerRef, () => {
        const hue = (playerRef * 137.508) % 360;
        return new Color({h: hue, s: 70, l: 45}).toNumber();
    });
}

// Saturated, distinct hues chosen to stay legible over belts on the white
// background; pale tints and bright yellows wash out, so they are avoided.
const DEBUG_COLORS = [
    0xe6194b, // red
    0xf58231, // orange
    0x3cb44b, // green
    0x4363d8, // blue
    0x911eb4, // purple
    0xf032e6, // magenta
    0x008080, // teal
    0x9a6324, // brown
    0x800000, // maroon
    0x808000, // olive
    0x000075, // navy
    0xff4500, // orange-red
    0xff1493, // deep pink
    0x1e90ff, // sky blue
    0x32cd32, // lime green
    0x8b008b, // dark magenta
    0xb8860b, // dark goldenrod
    0x2e8b57, // sea green
];

export const DEBUG_COLOR = (n) => DEBUG_COLORS[Number(n) % DEBUG_COLORS.length];
