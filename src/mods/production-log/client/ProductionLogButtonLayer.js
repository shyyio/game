import {CircleButtonLayer, createButtonGlyphTextureEntry, strokePolyline} from "@spup/sdk/client";

const BUTTON_SLOT = 3;
export const LOG_GLYPH_TEXTURE_NAME = "production-log/log";

/**
 * The production log glyph: a checklist, three ticked rows.
 * @returns {DrawnTextureEntry}
 */
export function createLogGlyphTextureEntry() {
    return createButtonGlyphTextureEntry(LOG_GLYPH_TEXTURE_NAME, (context, half) => {
        for (const y of [-0.8, 0, 0.8]) {
            strokePolyline(context, [-1, y, -0.6, y + 0.3, -0.2, y - 0.3], half);
            strokePolyline(context, [0.3, y, 1, y], half);
        }
    });
}

/**
 * Always-visible top-right production log button, left of the terrain button.
 */
export class ProductionLogButtonLayer extends CircleButtonLayer {

    /**
     * @param {Application} app
     */
    constructor(app) {
        super(app, LOG_GLYPH_TEXTURE_NAME);
    }

    /**
     * @protected
     * @returns {number}
     */
    _x() {
        return this._slotX(BUTTON_SLOT);
    }
}
