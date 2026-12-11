// A single-stroke vector font: every glyph is polylines on a 4-wide, 6-tall cell, y down.

const GLYPH_WIDTH = 4;
const GLYPH_HEIGHT = 6;
const GLYPH_ADVANCE = 6;

const O_RING = [1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0];
const P_BOWL = [0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3];

/** @type {Object.<string, number[][]>} */
const GLYPHS = {
    "A": [[0, 6, 2, 0, 4, 6], [0.7, 4, 3.3, 4]],
    "B": [[0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 0, 3], [3, 3, 4, 4, 4, 5, 3, 6, 0, 6, 0, 0]],
    "C": [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5]],
    "D": [[0, 0, 2.5, 0, 4, 1.5, 4, 4.5, 2.5, 6, 0, 6, 0, 0]],
    "E": [[4, 0, 0, 0, 0, 6, 4, 6], [0, 3, 3, 3]],
    "F": [[4, 0, 0, 0, 0, 6], [0, 3, 3, 3]],
    "G": [[4, 1, 3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 3, 2, 3]],
    "H": [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3, 4, 3]],
    "I": [[1, 0, 3, 0], [2, 0, 2, 6], [1, 6, 3, 6]],
    "J": [[4, 0, 4, 5, 3, 6, 1, 6, 0, 5]],
    "K": [[0, 0, 0, 6], [4, 0, 0, 4], [1.5, 2.5, 4, 6]],
    "L": [[0, 0, 0, 6, 4, 6]],
    "M": [[0, 6, 0, 0, 2, 3, 4, 0, 4, 6]],
    "N": [[0, 6, 0, 0, 4, 6, 4, 0]],
    "O": [O_RING],
    "P": [P_BOWL],
    "Q": [O_RING, [2.5, 4.5, 4, 6]],
    "R": [P_BOWL, [2, 3, 4, 6]],
    "S": [[4, 1, 3, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
    "T": [[0, 0, 4, 0], [2, 0, 2, 6]],
    "U": [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0]],
    "V": [[0, 0, 2, 6, 4, 0]],
    "W": [[0, 0, 1, 6, 2, 3, 3, 6, 4, 0]],
    "X": [[0, 0, 4, 6], [4, 0, 0, 6]],
    "Y": [[0, 0, 2, 3, 4, 0], [2, 3, 2, 6]],
    "Z": [[0, 0, 4, 0, 0, 6, 4, 6]],
    "0": [O_RING, [3.5, 1.5, 0.5, 4.5]],
    "1": [[1, 1, 2, 0, 2, 6], [1, 6, 3, 6]],
    "2": [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 0, 6, 4, 6]],
    "3": [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1.5, 3], [3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
    "4": [[3, 6, 3, 0, 0, 4, 4, 4]],
    "5": [[4, 0, 0, 0, 0, 3, 3, 3, 4, 4, 4, 5, 3, 6, 1, 6, 0, 5]],
    "6": [[3, 0, 1, 0, 0, 1, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3, 0, 3]],
    "7": [[0, 0, 4, 0, 1.5, 6]],
    "8": [[1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1, 3, 0, 4, 0, 5, 1, 6, 3, 6, 4, 5, 4, 4, 3, 3]],
    "9": [[4, 3, 1, 3, 0, 2, 0, 1, 1, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6]],
    "-": [[1, 3, 3, 3]],
    "+": [[2, 1.5, 2, 4.5], [0.5, 3, 3.5, 3]],
    "*": [[2, 1, 2, 5], [0.3, 2, 3.7, 4], [3.7, 2, 0.3, 4]],
    ".": [[1.8, 5.6, 2.2, 6]],
    "/": [[0, 6, 4, 0]],
    "?": [[0, 1, 1, 0, 3, 0, 4, 1, 4, 2, 2, 3.5, 2, 4.3], [1.8, 5.6, 2.2, 6]],
    "$": [[4, 1, 3, 0.5, 1, 0.5, 0, 1.5, 1, 3, 3, 3, 4, 4.5, 3, 5.5, 1, 5.5, 0, 5], [2, -0.5, 2, 6.5]],
    " ": [],
};

/** @enum {number} */
export const TextAlign = {
    LEFT: 0,
    CENTER: 0.5,
    RIGHT: 1,
};

/**
 * The drawn width of `text` at a cap height.
 * @param {string} text
 * @param {number} capHeight
 * @returns {number}
 */
export function measureStrokeText(text, capHeight) {
    if (text.length === 0) {
        return 0;
    }
    const scale = capHeight / GLYPH_HEIGHT;
    return ((text.length - 1) * GLYPH_ADVANCE + GLYPH_WIDTH) * scale;
}

/**
 * Strokes `text` with its vertical center at `y`; the caller sets strokeStyle and lineWidth.
 * @param {CanvasRenderingContext2D} context
 * @param {string} text
 * @param {number} x the anchor `align` places
 * @param {number} y
 * @param {number} capHeight
 * @param {TextAlign} align
 * @returns {void}
 */
export function strokeText(context, text, x, y, capHeight, align) {
    const scale = capHeight / GLYPH_HEIGHT;
    const left = x - measureStrokeText(text, capHeight) * align;
    const top = y - capHeight / 2;
    context.beginPath();
    let index = 0;
    for (const character of text.toUpperCase()) {
        const glyph = GLYPHS[character];
        if (glyph === undefined) {
            throw new Error(`No stroke glyph for "${character}"`);
        }
        const originX = left + index * GLYPH_ADVANCE * scale;
        for (const line of glyph) {
            context.moveTo(originX + line[0] * scale, top + line[1] * scale);
            for (let point = 2; point < line.length; point += 2) {
                context.lineTo(originX + line[point] * scale, top + line[point + 1] * scale);
            }
        }
        index += 1;
    }
    context.stroke();
}
