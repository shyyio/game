import {Text} from "pixi.js";
import {GAME_FONT} from "@/client/constants.js";
import {PANEL_TINT_TEXT, SUBHEADER_TEXT, MUTED_TEXT} from "@/client/Theme.js";

export const TextRole = {
    SUBHEADER: "subheader",
    HEADER: "header",
    BODY: "body",
    NUMBER: "number",
    MUTED: "muted",
    CAPTION: "caption",
};

export const PANEL_TEXT_SIZE = 13;
const SUBHEADER_SIZE = 11;
const SUBHEADER_LETTER_SPACING = 0.88;
const CAPTION_SIZE = 12;
const ELLIPSIS = "…";

/**
 * Built per call, not once: the palette swaps with the theme.
 * @param {string} role - a TextRole value
 * @returns {object} a pixi text style
 */
function styleFor(role) {
    if (role === TextRole.SUBHEADER) {
        return {
            fontFamily: GAME_FONT,
            fontSize: SUBHEADER_SIZE,
            fill: SUBHEADER_TEXT,
            fontWeight: "500",
            letterSpacing: SUBHEADER_LETTER_SPACING,
        };
    }
    if (role === TextRole.HEADER) {
        return {fontFamily: GAME_FONT, fontSize: PANEL_TEXT_SIZE, fill: PANEL_TINT_TEXT, fontWeight: "600"};
    }
    if (role === TextRole.NUMBER) {
        return {fontFamily: GAME_FONT, fontSize: PANEL_TEXT_SIZE, fill: PANEL_TINT_TEXT, fontWeight: "500"};
    }
    if (role === TextRole.MUTED) {
        return {fontFamily: GAME_FONT, fontSize: PANEL_TEXT_SIZE, fill: MUTED_TEXT};
    }
    if (role === TextRole.CAPTION) {
        return {fontFamily: GAME_FONT, fontSize: CAPTION_SIZE, fill: MUTED_TEXT};
    }
    return {fontFamily: GAME_FONT, fontSize: PANEL_TEXT_SIZE, fill: PANEL_TINT_TEXT};
}

/**
 * A Text styled for its panel role; a subheader reads in capitals.
 * @param {string} label
 * @param {string} role - a TextRole value
 * @returns {Text}
 */
export function panelText(label, role) {
    if (role === TextRole.SUBHEADER) {
        return new Text({text: label.toUpperCase(), style: styleFor(role)});
    }
    return new Text({text: label, style: styleFor(role)});
}

/**
 * A {@link panelText} trimmed to `maxWidth`, ending in an ellipsis when the label does not fit.
 * For labels that come from data (an item's name, a player's username), where the panel has a
 * fixed width and the string has no length anyone controls.
 * @param {string} label
 * @param {string} role - a TextRole value
 * @param {number} maxWidth
 * @returns {Text}
 */
export function fittedPanelText(label, role, maxWidth) {
    const text = panelText(label, role);
    if (text.width <= maxWidth) {
        return text;
    }
    // Longest prefix that fits with the ellipsis; the label is short enough that a linear walk in
    // from the end costs less than the layout churn of a binary search.
    for (let length = label.length - 1; length > 0; length -= 1) {
        text.text = `${label.slice(0, length)}${ELLIPSIS}`;
        if (text.width <= maxWidth) {
            return text;
        }
    }
    text.text = ELLIPSIS;
    if (text.width > maxWidth) {
        // Nothing at all fits; drawing the ellipsis would overrun whatever sits beside it.
        text.text = "";
    }
    return text;
}
