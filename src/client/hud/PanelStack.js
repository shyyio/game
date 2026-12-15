import {Container, Graphics, Rectangle} from "pixi.js";
import {panelText, fittedPanelText, TextRole} from "@/client/hud/PanelText.js";
import {PanelRow, ROW_HEIGHT, ROW_GAP} from "@/client/hud/PanelRow.js";
import {trackTap} from "@/client/layers/pixiUtils.js";
import {UIPanel} from "@/client/hud/UIPanel.js";
import {ScrollView} from "@/client/hud/ScrollView.js";
import {buildPanelButton, ButtonStyle} from "@/client/hud/panelButton.js";
import {FRAME_LINE} from "@/client/Theme.js";
import Mobile from "@/client/Mobile.js";

// A section is a well: its subheader over its content, padded inside the well's rule.
const SUBHEADER_HEIGHT = 16;
export const WELL_PADDING = 10;
const WELL_GAP = 8;
// Between wells, and between the rows of a list.
const SECTION_GAP = 6;
const LIST_ROW_GAP = 4;
// A list row's content sits this far inside its slot.
const SLOT_PADDING_X = 10;
// A selected row is marked by a bar down its left edge.
const SELECTED_BAR_WIDTH = 4;
const DEFAULT_VISIBLE_ROWS = 5;
// Mobile screens are shorter, so a section's viewport shows fewer rows before scrolling.
const DEFAULT_VISIBLE_ROWS_MOBILE = 3;
export const SWATCH_SIZE = 14;
// A legend row's sample of its series' line.
const LINE_SAMPLE_WIDTH = 24;
const LINE_SAMPLE_STROKE = 3;
const LINE_SAMPLE_GAP = 8;

/**
 * Declarative panel-body builder: appends header/text/row/scrollSection content top to bottom.
 */
export class PanelStack extends Container {

    /**
     * @param {TextureCache} textureCache
     * @param {number} contentWidth - the width available inside the panel this stack will be added to
     */
    constructor(textureCache, contentWidth) {
        super();
        this._textureCache = textureCache;
        this._contentWidth = contentWidth;
        this._y = 0;
        // The gap the last item left after itself, not part of the content's height.
        this._trailingGap = 0;
        this._overflow = 0;
    }

    /** @returns {number} width available inside the panel */
    get contentWidth() {
        return this._contentWidth;
    }

    /** @returns {number} total content height so far */
    get contentHeight() {
        return this._y - this._trailingGap;
    }

    /**
     * The worst overflow among the rows built so far, in pixels; anything above 0 means a row draws
     * its items on top of each other.
     * @returns {number}
     */
    get overflow() {
        return this._overflow;
    }

    /**
     * A well headed by `label`, with `rightLabel` (a count or a unit) at the subheader's other end;
     * `build` fills the well's own stack.
     * @param {string} label
     * @param {string} rightLabel
     * @param {function(PanelStack): void} build
     * @returns {void}
     */
    section(label, rightLabel, build) {
        this.well((inner) => {
            inner.subheader(label, rightLabel);
            build(inner);
        });
    }

    /**
     * A recessed well; `build` fills the well's own stack, padded inside its rule.
     * @param {function(PanelStack): void} build
     * @returns {void}
     */
    well(build) {
        const inner = new PanelStack(this._textureCache, this._contentWidth - WELL_PADDING * 2);
        build(inner);
        this._overflow = Math.max(this._overflow, inner.overflow);
        const height = inner.contentHeight + WELL_PADDING * 2;
        const well = new Container();
        well.addChild(UIPanel.wellSprite(this._contentWidth, height));
        inner.position.set(WELL_PADDING, WELL_PADDING);
        well.addChild(inner);
        this.block(well, height);
        this.gap();
    }

    /**
     * A small capitals label with `rightLabel` (a count or a unit) at its other end.
     * @param {string} label
     * @param {string} rightLabel
     * @returns {void}
     */
    subheader(label, rightLabel) {
        const row = new PanelRow(this._contentWidth, SUBHEADER_HEIGHT);
        row.pushLeft(panelText(label, TextRole.SUBHEADER));
        row.pushRight(panelText(rightLabel, TextRole.CAPTION));
        row.layout();
        this.block(row, SUBHEADER_HEIGHT + WELL_GAP);
        this._trailingGap = WELL_GAP;
    }

    /**
     * A single line of body text.
     * @param {string} label
     * @param {string} [role] - a TextRole value
     * @returns {Text}
     */
    text(label, role = TextRole.BODY) {
        const text = panelText(label, role);
        text.y = this._y;
        this.addChild(text);
        this._y += ROW_HEIGHT;
        this._trailingGap = 0;
        return text;
    }

    /**
     * Vertical space between wells.
     * @returns {void}
     */
    gap() {
        this._y += SECTION_GAP;
        this._trailingGap += SECTION_GAP;
    }

    /**
     * Appends a pre-built container of the given height at the current y.
     * @param {Container} container
     * @param {number} height
     * @returns {void}
     */
    block(container, height) {
        container.y = this._y;
        this.addChild(container);
        this._y += height;
        this._trailingGap = 0;
    }

    /**
     * A row at the current y; `build` fills it through the row's left/right/fill slots,
     * returned as a handle for later mutation.
     * @param {function(PanelRow): void} build
     * @returns {PanelRow}
     */
    row(build) {
        const row = new PanelRow(this._contentWidth);
        row.y = this._y;
        build(row);
        row.layout();
        this._overflow = Math.max(this._overflow, row.overflow);
        this.addChild(row);
        this._y += ROW_HEIGHT + ROW_GAP;
        this._trailingGap = ROW_GAP;
        return row;
    }

    /**
     * A row recessed in a slot, its content padded inside; `build` fills it like {@link row}.
     * @param {function(PanelRow): void} build
     * @returns {PanelRow}
     */
    slotRow(build) {
        const slot = new Container();
        slot.addChild(UIPanel.slotSprite(this._contentWidth, ROW_HEIGHT));
        const row = new PanelRow(this._contentWidth - SLOT_PADDING_X * 2);
        row.x = SLOT_PADDING_X;
        build(row);
        row.layout();
        this._overflow = Math.max(this._overflow, row.overflow);
        slot.addChild(row);
        this.block(slot, ROW_HEIGHT + LIST_ROW_GAP);
        this._trailingGap = LIST_ROW_GAP;
        return row;
    }

    /**
     * A row per item — swatch/label/right text and per-row or right-button actions —
     * scrolled past `visibleRows` instead of growing the panel.
     * @param {Array} items
     * @param {function(*, number): PanelRowDescriptor} describe
     * @param {string} emptyLabel - shown in place of rows when `items` is empty
     * @param {object} [options]
     * @param {number} [options.visibleRows]
     * @param {boolean} [options.hasFixedHeight] keeps the section at `visibleRows` tall regardless of
     *     item count, so the row set can change later
     * @param {number|null} [options.centerRow] the index of a row to scroll into the middle
     * @returns {ScrollSectionHandle|null} an rebuild handle for a hasFixedHeight section, null otherwise
     */
    scrollSection(items, describe, emptyLabel, {visibleRows, hasFixedHeight = false, centerRow = null} = {}) {
        // Always built at scrollbar-reserved width, so a short list never reflows crossing the threshold.
        const rowsWidth = ScrollView.getContentWidth(this._contentWidth);
        const rows = new Container();
        const rowsHeight = this._buildRows(rows, rowsWidth, items, describe, emptyLabel);

        let maxRows = visibleRows;
        if (maxRows === undefined) {
            if (Mobile.isEnabled) {
                maxRows = DEFAULT_VISIBLE_ROWS_MOBILE;
            } else {
                maxRows = DEFAULT_VISIBLE_ROWS;
            }
        }
        const viewportHeight = maxRows * (ROW_HEIGHT + LIST_ROW_GAP) - LIST_ROW_GAP;
        let visibleHeight = viewportHeight;
        if (!hasFixedHeight) {
            visibleHeight = Math.min(rowsHeight, viewportHeight);
        }

        if (hasFixedHeight) {
            // Always a ScrollView: the row set can grow past the viewport after later updates.
            const scrollView = this._buildScrollView(viewportHeight, rows, rowsHeight);
            this._centerRow(scrollView, viewportHeight, centerRow);
            this.addChild(scrollView);
            this._y += visibleHeight;
            this._trailingGap = 0;
            return new ScrollSectionHandle(scrollView, (container, nextItems) =>
                this._buildRows(container, rowsWidth, nextItems, describe, emptyLabel));
        }

        if (rowsHeight <= viewportHeight) {
            rows.y = this._y;
            this.addChild(rows);
        } else {
            const scrollView = this._buildScrollView(viewportHeight, rows, rowsHeight);
            this._centerRow(scrollView, viewportHeight, centerRow);
            this.addChild(scrollView);
        }
        this._y += visibleHeight;
        this._trailingGap = 0;
        return null;
    }

    /**
     * Scrolls a row into the middle of the section; the ends clamp.
     * @private
     * @param {ScrollView} scrollView
     * @param {number} viewportHeight
     * @param {number|null} row
     * @returns {void}
     */
    _centerRow(scrollView, viewportHeight, row) {
        if (row === null) {
            return;
        }
        const rowTop = row * (ROW_HEIGHT + LIST_ROW_GAP);
        scrollView.scrollY = rowTop - (viewportHeight - ROW_HEIGHT) / 2;
    }

    /**
     * A section's ScrollView over its rows.
     * @private
     * @param {number} viewportHeight
     * @param {Container} rows
     * @param {number} rowsHeight
     * @returns {ScrollView}
     */
    _buildScrollView(viewportHeight, rows, rowsHeight) {
        const scrollView = new ScrollView(this._textureCache, this._contentWidth, viewportHeight);
        scrollView.y = this._y;
        scrollView.content.addChild(rows);
        scrollView.setContentHeight(rowsHeight);
        return scrollView;
    }

    /**
     * @private
     * @param {Container} container
     * @param {number} width
     * @param {Array} items
     * @param {function(*, number): PanelRowDescriptor} describe
     * @param {string} emptyLabel
     * @returns {number} the built rows' total height, from the first row's top to the last row's bottom
     */
    _buildRows(container, width, items, describe, emptyLabel) {
        if (items.length === 0) {
            const slot = new Container();
            slot.addChild(UIPanel.slotSprite(width, ROW_HEIGHT));
            const empty = panelText(emptyLabel, TextRole.MUTED);
            empty.position.set(SLOT_PADDING_X, Math.round((ROW_HEIGHT - empty.height) / 2));
            slot.addChild(empty);
            container.addChild(slot);
            return ROW_HEIGHT;
        }
        let y = 0;
        for (const [index, item] of items.entries()) {
            const descriptor = describe(item, index);
            const slot = new Container();
            slot.y = y;
            slot.addChild(UIPanel.slotSprite(width, ROW_HEIGHT));
            if (descriptor.isSelected === true) {
                slot.addChild(new Graphics().rect(0, 0, SELECTED_BAR_WIDTH, ROW_HEIGHT).fill(FRAME_LINE));
            }
            const row = new PanelRow(width - SLOT_PADDING_X * 2);
            row.x = SLOT_PADDING_X;
            if (descriptor.lineColor !== undefined) {
                row.pushLeft(buildLineSample(descriptor.lineColor, descriptor.lineDash), LINE_SAMPLE_GAP);
            }
            if (descriptor.rightLabel !== undefined) {
                row.pushRight(panelText(descriptor.rightLabel, TextRole.NUMBER));
            }
            if (descriptor.buttonLabel !== null && descriptor.buttonLabel !== undefined) {
                let style = descriptor.buttonStyle;
                if (style === undefined) {
                    style = ButtonStyle.PLAIN;
                }
                row.pushRight(buildPanelButton(descriptor.buttonLabel, style, descriptor.onClick));
            }
            // The label takes what the trailing items leave: it comes from data, so its length is
            // nobody's to promise.
            row.fill(available => fittedPanelText(descriptor.label, TextRole.BODY, available));
            row.layout();
            this._overflow = Math.max(this._overflow, row.overflow);
            slot.addChild(row);
            if (descriptor.onRowClick !== undefined) {
                this._wireRowTap(slot, width, descriptor.onRowClick);
            }
            container.addChild(slot);
            y += ROW_HEIGHT + LIST_ROW_GAP;
        }
        return y - LIST_ROW_GAP;
    }

    /**
     * Row-wide tap wiring; propagation is left alone, so a scroll drag starting on the row still
     * scrolls it.
     * @private
     * @param {Container} row
     * @param {number} width
     * @param {function(): void} onRowClick
     * @returns {void}
     */
    _wireRowTap(row, width, onRowClick) {
        row.cursor = "pointer";
        row.hitArea = new Rectangle(0, 0, width, ROW_HEIGHT);
        trackTap(row, onRowClick, {stopPropagation: false});
    }
}

/**
 * A short stretch of a chart line in `color`, dashed by `dash`.
 * @param {string} color
 * @param {number[]} dash
 * @returns {Graphics}
 */
function buildLineSample(color, dash) {
    const sample = new Graphics();
    const y = LINE_SAMPLE_STROKE / 2;
    if (dash.length === 0) {
        sample.moveTo(0, y).lineTo(LINE_SAMPLE_WIDTH, y);
    } else {
        let x = 0;
        let index = 0;
        while (x < LINE_SAMPLE_WIDTH) {
            const end = Math.min(x + dash[index % dash.length], LINE_SAMPLE_WIDTH);
            if (index % 2 === 0) {
                sample.moveTo(x, y).lineTo(end, y);
            }
            x = end;
            index += 1;
        }
    }
    return sample.stroke({color, width: LINE_SAMPLE_STROKE});
}

/**
 * One scrollSection row's content and actions.
 */
export class PanelRowDescriptor {

    /**
     * @param {object} fields
     * @param {string} fields.label
     * @param {string} [fields.lineColor] a sample of a chart line at the left
     * @param {number[]} [fields.lineDash] the sample's dash and gap lengths, empty for solid
     * @param {string} [fields.rightLabel] right-aligned text (not combined with a button)
     * @param {boolean} [fields.isSelected] accent row background
     * @param {function(): void} [fields.onRowClick] fired on a tap anywhere on the row
     * @param {string} [fields.buttonLabel] right button
     * @param {ButtonStyle} [fields.buttonStyle]
     * @param {function(): void} [fields.onClick] fired by the right button
     */
    constructor({label, lineColor, lineDash, rightLabel, isSelected, onRowClick, buttonLabel, buttonStyle, onClick}) {
        this.label = label;
        this.lineColor = lineColor;
        this.lineDash = lineDash;
        this.rightLabel = rightLabel;
        this.isSelected = isSelected;
        this.onRowClick = onRowClick;
        this.buttonLabel = buttonLabel;
        this.buttonStyle = buttonStyle;
        this.onClick = onClick;
    }
}

/**
 * Handle to a hasFixedHeight scrollSection: swaps the row set in place, keeping the inset and
 * scroll machinery (and scroll position, clamped) alive.
 */
export class ScrollSectionHandle {

    /**
     * @param {ScrollView} scrollView
     * @param {function(Container, Array): number} buildRows fills a container, returns its height
     */
    constructor(scrollView, buildRows) {
        this._scrollView = scrollView;
        this._buildRows = buildRows;
        this._rows = null;
    }

    /**
     * @param {Array} items
     * @returns {void}
     */
    rebuild(items) {
        if (this._rows !== null) {
            this._rows.destroy({children: true});
        } else {
            // The initial rows were built by scrollSection itself.
            for (const child of this._scrollView.content.removeChildren()) {
                child.destroy({children: true});
            }
        }
        this._rows = new Container();
        const height = this._buildRows(this._rows, items);
        this._scrollView.content.addChild(this._rows);
        this._scrollView.setContentHeight(height);
    }
}
