import {DEFAULT_ITEM_TYPE} from "@/common/ItemRegistry.js";
import {strokeText, measureStrokeText, TextAlign} from "@/client/schematic/strokeFont.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {ITEM_STROKE, ITEM_TEXT, WHITE} from "@/common/schematicPalette.js";
import {ThemedColor, THEME_NAMES} from "@/common/ThemedColor.js";

const ITEM_SIZE = 32;
const ITEM_RADIUS = 12;
const ITEM_LINE_WIDTH = 2;
// How far an item glyph reaches from its center, ring stroke included.
export const ITEM_OUTER_RADIUS = ITEM_RADIUS + ITEM_LINE_WIDTH / 2;
const CODE_MAX_CAP = 9;
const CODE_MAX_WIDTH = 17;

/**
 * Every item type's glyph, and one per aging frame in that frame's color; an aging type at rest
 * wears its last frame's color.
 * @param {ItemRegistry} items
 * @returns {DrawnTextureEntry[]}
 */
export function collectItemGlyphTextures(items) {
    const entries = [];
    const itemTypes = Array.from(items.getEntries(), ([, itemType]) => itemType).concat([DEFAULT_ITEM_TYPE]);
    for (const itemType of itemTypes) {
        let restColor = ITEM_STROKE;
        for (const [index, frame] of itemType.ageFrames.entries()) {
            // An aging frame's color tells the item's age, the same in every theme.
            const color = new ThemedColor(THEME_NAMES.map(() => frame.color));
            entries.push(createGlyphEntry(itemType.getTextureNameByAgeFrame(index), itemType.code, color));
            restColor = color;
        }
        entries.push(createGlyphEntry(itemType.textureName, itemType.code, restColor));
    }
    return entries;
}

/**
 * @param {string} name
 * @param {string} code
 * @param {ThemedColor} color
 * @returns {DrawnTextureEntry}
 */
function createGlyphEntry(name, code, color) {
    return new DrawnTextureEntry(name, ITEM_SIZE, ITEM_SIZE, context => drawItem(context, code, color));
}

/**
 * An item: a ring in its color with its code in the stroke font.
 * @param {CanvasRenderingContext2D} context
 * @param {string} code
 * @param {ThemedColor} color
 */
function drawItem(context, code, color) {
    const center = ITEM_SIZE / 2;
    context.fillStyle = WHITE.css;
    context.strokeStyle = color.css;
    context.lineWidth = ITEM_LINE_WIDTH;
    context.beginPath();
    context.arc(center, center, ITEM_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    let capHeight = CODE_MAX_CAP;
    while (measureStrokeText(code, capHeight) > CODE_MAX_WIDTH) {
        capHeight -= 0.5;
    }
    context.strokeStyle = ITEM_TEXT.css;
    context.lineWidth = 1.6;
    strokeText(context, code, center, center, capHeight, TextAlign.CENTER);
}
