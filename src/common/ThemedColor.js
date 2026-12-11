// A theme names one full set of colors. Ids are the dropdown's option indices: only append.
export const THEME_DEFAULT = 0;
export const THEME_HIGH_CONTRAST = 1;
export const THEME_NAMES = ["Default", "High contrast"];

const CSS_HEX_DIGITS = 6;
const HEX_RADIX = 16;

let activeThemeId = THEME_DEFAULT;

/**
 * Sets the theme every {@link ThemedColor} reads.
 * @param {number} themeId
 * @returns {void}
 */
export function setActiveThemeId(themeId) {
    if (THEME_NAMES[themeId] === undefined) {
        throw new Error(`Unknown theme id ${themeId}`);
    }
    activeThemeId = themeId;
}

/**
 * A color art draws with, one value per theme.
 */
export class ThemedColor {

    /**
     * @param {number[]} colors - 0xRRGGBB per theme, in theme id order
     */
    constructor(colors) {
        if (colors.length !== THEME_NAMES.length) {
            throw new Error(`A themed color needs ${THEME_NAMES.length} colors, got ${colors.length}`);
        }
        this._colors = colors;
    }

    /**
     * The active theme's value, 0xRRGGBB.
     * @returns {number}
     */
    get color() {
        return this.getColorByThemeId(activeThemeId);
    }

    /**
     * @param {number} themeId
     * @returns {number} that theme's value, 0xRRGGBB
     */
    getColorByThemeId(themeId) {
        return this._colors[themeId];
    }

    /**
     * The active theme's value as a css hex string.
     * @returns {string}
     */
    get css() {
        return `#${this.color.toString(HEX_RADIX).padStart(CSS_HEX_DIGITS, "0")}`;
    }
}
