import {Container, Graphics, Rectangle, Sprite, Text} from "pixi.js";
import {ScrollView} from "@/client/hud/ScrollView.js";
import {PANEL_TINT_TEXT, WELL_TINT, FRAME_LINE, MUTED_TEXT, TRAY_TINT, ITEM_FOUND, ITEM_FOUND_TINT} from "@/client/Theme.js";
import {fitIcon, trackTap} from "@/client/layers/pixiUtils.js";
import {ICON_CELL_SIZE as CELL_SIZE} from "@/client/hud/UiScale.js";
import {GAME_FONT} from "@/client/constants.js";
import {SLOT_ICON_INSET, RULE_WIDTH, slotSprite} from "@/client/hud/slotFrame.js";

const CELL_GAP = 4;
const PADDING = 4;
const DEFAULT_COLUMNS = 6;
const DEFAULT_VISIBLE_ROWS = 4;
export const LABEL_SIZE = 10;
const LABEL_PADDING_X = 3;
// A picked cell is ruled in ink this wide.
const SELECTED_RULE_WIDTH = 2;
// A discovered cell carries a flag in its top-right corner.
const FOUND_FLAG_SIZE = 10;
const HOVER_SCALE = 1.1;

/**
 * One pickable icon.
 */
export class IconPickerEntry {

    /**
     * @param {number} id
     * @param {string} textureName
     * @param {object} [options]
     * @param {string} [options.label] short text in the cell's bottom-right corner, e.g. a count
     * @param {TooltipContent|null} [options.tooltipContent] what a HoverTooltip pointed at the cell shows
     * @param {boolean} [options.isDiscovered] tints the cell and flags its corner
     */
    constructor(id, textureName, {label = "", tooltipContent = null, isDiscovered = false} = {}) {
        this.id = id;
        this.textureName = textureName;
        this.label = label;
        this.tooltipContent = tooltipContent;
        this.isDiscovered = isDiscovered;
    }
}

/**
 * A scrollable grid of tappable icon slots on a shared tray; scales to hundreds of entries.
 * Generic: item choosers, marker-icon choosers, anything picked by sight.
 */
export class IconPicker extends Container {

    /**
     * @param {TextureCache} textureCache
     * @param {number} width
     * @param {IconPickerEntry[]} entries
     * @param {function(number): void} onPick - receives the picked entry's id
     * @param {object} [options]
     * @param {number} [options.columns]
     * @param {number} [options.visibleRows]
     * @param {number|null} [options.selectedId]
     * @param {number} [options.cellSize]
     * @param {function(number|null, Container): void|null} [options.onHover] - the hovered entry's
     *     id (null on leave) and its cell, which carries the entry's tooltipContent
     */
    constructor(
        textureCache,
        width,
        entries,
        onPick,
        {
            columns = DEFAULT_COLUMNS,
            visibleRows = DEFAULT_VISIBLE_ROWS,
            selectedId = null,
            cellSize = CELL_SIZE,
            onHover = null,
        } = {},
    ) {
        super();
        const rows = Math.ceil(entries.length / columns);
        const contentHeight = rows * (cellSize + CELL_GAP) - CELL_GAP + PADDING * 2;
        const viewportHeight = Math.min(
            contentHeight,
            visibleRows * (cellSize + CELL_GAP) - CELL_GAP + PADDING * 2,
        );
        this.pickerHeight = viewportHeight;

        this.addChild(slotSprite(width, viewportHeight, TRAY_TINT));

        const grid = new Container();
        for (const [index, entry] of entries.entries()) {
            const cell = this._buildCell(textureCache, entry, entry.id === selectedId, onPick, cellSize, onHover);
            cell.x = PADDING + (index % columns) * (cellSize + CELL_GAP);
            cell.y = PADDING + Math.floor(index / columns) * (cellSize + CELL_GAP);
            grid.addChild(cell);
        }

        if (contentHeight <= viewportHeight) {
            this.addChild(grid);
            return;
        }
        const scrollView = new ScrollView(textureCache, width, viewportHeight);
        scrollView.content.addChild(grid);
        scrollView.setContentHeight(contentHeight);
        this.addChild(scrollView);
    }

    /**
     * How many columns fit a picker of the given width.
     * @param {number} width
     * @param {number} [cellSize]
     * @returns {number}
     */
    static getColumnCount(width, cellSize = CELL_SIZE) {
        return Math.max(1, Math.floor((width - PADDING * 2 + CELL_GAP) / (cellSize + CELL_GAP)));
    }

    /**
     * The cell's label on a ruled paper tag in its bottom-right corner, so it reads over any icon.
     * @private
     * @param {string} text
     * @param {number} cellSize
     * @returns {Container}
     */
    _buildLabelTag(text, cellSize) {
        const tag = new Container();
        const label = new Text({
            text,
            style: {fontFamily: GAME_FONT, fontSize: LABEL_SIZE, fill: PANEL_TINT_TEXT, fontWeight: "600"},
        });
        const width = Math.ceil(label.width) + LABEL_PADDING_X * 2;
        const height = Math.ceil(label.height);
        tag.addChild(new Graphics()
            .roundRect(0, 0, width, height, 2)
            .fill(WELL_TINT)
            .stroke({color: MUTED_TEXT, width: RULE_WIDTH, alignment: 1}));
        label.x = LABEL_PADDING_X;
        tag.addChild(label);
        tag.position.set(cellSize - width, cellSize - height);
        return tag;
    }

    /**
     * @private
     * @param {TextureCache} textureCache
     * @param {IconPickerEntry} entry
     * @param {boolean} isSelected
     * @param {function(number): void} onPick
     * @param {number} cellSize
     * @param {function(number|null, Container): void|null} onHover
     * @returns {Container}
     */
    _buildCell(textureCache, entry, isSelected, onPick, cellSize, onHover) {
        const cell = new Container();
        cell.tooltipContent = entry.tooltipContent;
        if (entry.isDiscovered) {
            cell.addChild(slotSprite(cellSize, cellSize, ITEM_FOUND_TINT, ITEM_FOUND));
            cell.addChild(new Graphics()
                .poly([cellSize - FOUND_FLAG_SIZE, 0, cellSize, 0, cellSize, FOUND_FLAG_SIZE])
                .fill(ITEM_FOUND));
        } else {
            cell.addChild(slotSprite(cellSize, cellSize));
        }
        if (isSelected) {
            const half = SELECTED_RULE_WIDTH / 2;
            cell.addChild(new Graphics()
                .rect(half, half, cellSize - SELECTED_RULE_WIDTH, cellSize - SELECTED_RULE_WIDTH)
                .stroke({color: FRAME_LINE, width: SELECTED_RULE_WIDTH}));
        }

        const icon = new Sprite(textureCache.get(entry.textureName));
        fitIcon(icon, cellSize, SLOT_ICON_INSET);
        cell.addChild(icon);
        const restScale = icon.scale.x;
        if (entry.label !== "") {
            cell.addChild(this._buildLabelTag(entry.label, cellSize));
        }

        cell.eventMode = "static";
        cell.cursor = "pointer";
        cell.hitArea = new Rectangle(0, 0, cellSize, cellSize);
        cell.on("pointerover", () => {
            icon.scale.set(restScale * HOVER_SCALE);
            if (onHover !== null) {
                onHover(entry.id, cell);
            }
        });
        cell.on("pointerout", () => {
            icon.scale.set(restScale);
            if (onHover !== null) {
                onHover(null, cell);
            }
        });
        // Propagation left alone, so a scroll drag starting on a cell still scrolls the grid.
        trackTap(cell, () => onPick(entry.id), {stopPropagation: false});
        return cell;
    }
}
