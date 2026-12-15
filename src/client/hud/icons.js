import {PANEL_TEXT} from "@/client/Theme.js";

// Vector glyphs for world markers; each paints around (0, 0).

export const ICON_STROKE = 2.5;

/**
 * The home icon: a house outline.
 * @param {Graphics} face
 * @param {number} [color]
 * @param {number} [width]
 * @returns {void}
 */
export function drawHomeIcon(face, color = PANEL_TEXT, width = ICON_STROKE) {
    face
        .moveTo(-10, 1)
        .lineTo(0, -9)
        .lineTo(10, 1)
        .stroke({color, width, join: "round", cap: "round"});
    face
        .rect(-7, 1, 14, 9)
        .stroke({color, width});
}

/**
 * The friend-access badge: two overlapping head-and-shoulders glyphs.
 * @param {Graphics} face
 * @param {number} [color]
 * @param {number} [width]
 * @returns {void}
 */
export function drawFriendIcon(face, color = PANEL_TEXT, width = ICON_STROKE) {
    face
        .circle(-3, -5, 3)
        .stroke({color, width});
    face
        .circle(3, -5, 3)
        .stroke({color, width});
    face
        .moveTo(-9, 2)
        .arc(-3, 2, 6, Math.PI, 0, false)
        .stroke({color, width});
    face
        .moveTo(-3, 2)
        .arc(3, 2, 6, Math.PI, 0, false)
        .stroke({color, width});
}
