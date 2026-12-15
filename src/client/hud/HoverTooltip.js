import {Container, Graphics, Text} from "pixi.js";
import Mobile from "@/client/Mobile.js";
import {GAME_FONT} from "@/client/constants.js";
import {FRAME_LINE, WELL_TINT, MUTED_TEXT, PANEL_TINT_TEXT, DISABLED_TEXT} from "@/client/Theme.js";
import {wellSprite} from "@/client/hud/slotFrame.js";
import {buildKeycap} from "@/client/hud/panelButton.js";
import {
    AbstractTooltipLayer,
    TOOLTIP_HOVER_DELAY_MS,
    TOOLTIP_PADDING,
} from "@/client/hud/AbstractTooltipLayer.js";

// Clearance from the hovered target.
export const TARGET_CLEARANCE = 6;
export const TOOLTIP_TITLE_SIZE = 12;
export const TOOLTIP_ROW_SIZE = 12;
export const TOOLTIP_HINT_SIZE = 11;
const MIN_WIDTH = 180;
const SECTION_GAP = 4;
const TITLE_PADDING_X = 8;
const TITLE_PADDING_Y = 5;
const WELL_PADDING = 8;
const ROW_GAP = 4;
const COLUMN_GAP = 12;
// The hint line sits in from the well's edge.
const HINT_INSET_X = 4;
const HINT_GAP = 6;

/**
 * Which edge of the target the tooltip box sits beside.
 * @enum
 */
export const TooltipSide = {
    RIGHT: 0,
    BELOW: 1,
};

/**
 * One label/value line of a tooltip.
 */
export class TooltipRowEntry {

    /**
     * @param {string} label
     * @param {string} value
     */
    constructor(label, value) {
        this.label = label;
        this.value = value;
    }
}

/**
 * What a tooltip shows: a title strip with an optional code at its end, label/value rows, a line
 * of prose, and a hint naming the key that acts on the target.
 */
export class TooltipContent {

    /**
     * @param {string} title
     * @param {object} [options]
     * @param {string} [options.code] - an item's code or a tool's key, at the title's end
     * @param {TooltipRowEntry[]} [options.rows]
     * @param {string} [options.note]
     * @param {string} [options.hintKey]
     * @param {string} [options.hintText]
     */
    constructor(title, {code = "", rows = [], note = "", hintKey = "", hintText = ""} = {}) {
        this.title = title;
        this.code = code;
        this.rows = rows;
        this.note = note;
        this.hintKey = hintKey;
        this.hintText = hintText;
    }

    /**
     * Whether two contents draw the same box.
     * @param {TooltipContent} other
     * @returns {boolean}
     */
    isSameAs(other) {
        return other !== null && this.title === other.title && this.code === other.code && this.note === other.note
            && this.hintKey === other.hintKey && this.hintText === other.hintText
            && this.rows.length === other.rows.length
            && this.rows.every((row, index) => row.label === other.rows[index].label && row.value === other.rows[index].value);
    }
}

/**
 * @param {string} text
 * @param {number} fontSize
 * @param {number} fill
 * @param {string} fontWeight
 * @returns {Text}
 */
function buildTooltipLabel(text, fontSize, fill, fontWeight) {
    return new Text({text, style: {fontFamily: GAME_FONT, fontSize, fill, fontWeight}});
}

/**
 * A hovered target's `tooltipContent`, in a tooltip box beside it once the pointer has rested there.
 */
export class HoverTooltip extends AbstractTooltipLayer {

    /**
     * @param {Application} app
     * @param {number} side a TooltipSide
     * @param {number} zIndex a HudLayer band
     */
    constructor(app, side, zIndex) {
        super(app);
        this.zIndex = zIndex;
        this._side = side;
        // The hovered target, and how long it has been held.
        this._target = null;
        this._heldMS = 0;
        this._content = null;
        this._body = new Container();
        this.addChild(this._body);
        app.ticker.add(() => this._advance(app.ticker.deltaMS));
    }

    /**
     * Points the tooltip at a target; a new target restarts the dwell.
     * @param {Container} target exposes `tooltipContent`
     * @returns {void}
     */
    setTarget(target) {
        if (target === this._target) {
            return;
        }
        this._target = target;
        this._heldMS = 0;
    }

    /**
     * Drops a target's tooltip, ignoring a leave from a target that no longer holds it.
     * @param {Container} target
     * @returns {void}
     */
    clearTarget(target) {
        if (target === this._target) {
            this._target = null;
        }
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        if (this._content !== null) {
            this._draw(this._content);
        }
    }

    /**
     * Follows the hovered target once its dwell is served.
     * @param {number} deltaMS
     * @returns {void}
     * @private
     */
    _advance(deltaMS) {
        // A removed or rebuilt target is destroyed without a leave event.
        if (this._target !== null && (this._target.destroyed || !this._target.visible)) {
            this._target = null;
        }
        if (this._target === null) {
            this.visible = false;
            return;
        }
        this._heldMS += deltaMS;
        // A tap is deliberate already, so touch skips the dwell.
        if (!Mobile.isEnabled && this._heldMS < TOOLTIP_HOVER_DELAY_MS) {
            this.visible = false;
            return;
        }
        const content = this._target.tooltipContent;
        if (!content.isSameAs(this._content)) {
            this._draw(content);
        }
        this.visible = true;
        // The layer is the unscaled stage-origin HUD, so a target's global position is its screen one.
        const anchor = this._target.getGlobalPosition();
        if (this._side === TooltipSide.RIGHT) {
            this.placeAtScreen(anchor.x, anchor.y, this._target.width + TARGET_CLEARANCE, 0);
        } else {
            this.placeAtScreen(anchor.x, anchor.y, 0, this._target.height + TARGET_CLEARANCE);
        }
    }

    /**
     * Rebuilds the box for `content`.
     * @param {TooltipContent} content
     * @returns {void}
     * @private
     */
    _draw(content) {
        this._content = content;
        for (const child of this._body.removeChildren()) {
            child.destroy({children: true});
        }
        const parts = [];
        const title = buildTooltipLabel(content.title, TOOLTIP_TITLE_SIZE, WELL_TINT, "600");
        const code = buildTooltipLabel(content.code, TOOLTIP_TITLE_SIZE - 1, WELL_TINT, "500");
        const rowTexts = content.rows.map(row => [
            buildTooltipLabel(row.label, TOOLTIP_ROW_SIZE, MUTED_TEXT, "400"),
            buildTooltipLabel(row.value, TOOLTIP_ROW_SIZE, PANEL_TINT_TEXT, "500"),
        ]);
        const note = buildTooltipLabel(content.note, TOOLTIP_ROW_SIZE, PANEL_TINT_TEXT, "400");
        let width = Math.max(MIN_WIDTH, title.width + code.width + COLUMN_GAP + TITLE_PADDING_X * 2);
        for (const [label, value] of rowTexts) {
            width = Math.max(width, label.width + value.width + COLUMN_GAP + WELL_PADDING * 2);
        }
        width = Math.max(width, note.width + WELL_PADDING * 2);
        width = Math.ceil(width);

        const strip = new Container();
        const stripHeight = Math.ceil(title.height) + TITLE_PADDING_Y * 2;
        strip.addChild(new Graphics().rect(0, 0, width, stripHeight).fill(FRAME_LINE));
        title.position.set(TITLE_PADDING_X, TITLE_PADDING_Y);
        strip.addChild(title);
        code.position.set(width - TITLE_PADDING_X - code.width, Math.round((stripHeight - code.height) / 2));
        strip.addChild(code);
        parts.push([strip, stripHeight]);

        if (rowTexts.length > 0 || content.note !== "") {
            parts.push(this._buildWell(width, rowTexts, note, content.note !== ""));
        } else {
            note.destroy();
        }
        if (content.hintKey !== "") {
            parts.push(this._buildHint(content.hintKey, content.hintText));
        }
        let y = 0;
        for (const [part, height] of parts) {
            part.y = y;
            this._body.addChild(part);
            y += height + SECTION_GAP;
        }
        this._body.position.set(TOOLTIP_PADDING, TOOLTIP_PADDING);
        this.drawBox(width, y - SECTION_GAP);
    }

    /**
     * The well of label/value rows, then the note.
     * @param {number} width
     * @param {Text[][]} rowTexts
     * @param {Text} note
     * @param {boolean} hasNote
     * @returns {Array} the well and its height
     * @private
     */
    _buildWell(width, rowTexts, note, hasNote) {
        const well = new Container();
        let y = WELL_PADDING;
        const lines = new Container();
        for (const [label, value] of rowTexts) {
            label.position.set(WELL_PADDING, y);
            value.position.set(width - WELL_PADDING - value.width, y);
            lines.addChild(label);
            lines.addChild(value);
            y += Math.ceil(label.height) + ROW_GAP;
        }
        if (hasNote) {
            note.position.set(WELL_PADDING, y);
            lines.addChild(note);
            y += Math.ceil(note.height) + ROW_GAP;
        } else {
            note.destroy();
        }
        const height = y - ROW_GAP + WELL_PADDING;
        well.addChild(wellSprite(width, height));
        well.addChild(lines);
        return [well, height];
    }

    /**
     * The hint line: a keycap, then what that key does.
     * @param {string} key
     * @param {string} text
     * @returns {Array} the line and its height
     * @private
     */
    _buildHint(key, text) {
        const line = new Container();
        const keycap = buildKeycap(key, TOOLTIP_HINT_SIZE - 1);
        line.addChild(keycap);
        const hint = buildTooltipLabel(text, TOOLTIP_HINT_SIZE, DISABLED_TEXT, "400");
        hint.position.set(keycap.width + HINT_GAP, Math.round((keycap.height - hint.height) / 2));
        line.addChild(hint);
        line.x = HINT_INSET_X;
        return [line, keycap.height];
    }
}
