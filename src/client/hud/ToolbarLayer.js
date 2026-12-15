import {Container, Graphics, Sprite, Text, Rectangle, FederatedPointerEvent} from "pixi.js";
import Haptics from "@/client/Haptics.js";
import {GAME_FONT} from "@/client/constants.js";
import {
    PANEL_TINT,
    PANEL_TINT_TEXT,
    WELL_TINT,
    MUTED_TEXT,
    SLOT_BORDER,
    WELL_BORDER,
    FRAME_LINE,
    ACTIVE_ACCENT,
    ACCENT_EDGE,
    ON_ACCENT,
} from "@/client/Theme.js";
import {Tween, easeOutBack, easeInCubic} from "@/client/layers/Tween.js";
import ReducedMotion from "@/client/ReducedMotion.js";
import Mobile from "@/client/Mobile.js";
import SafeArea from "@/client/SafeArea.js";
import {HudLayer} from "@/client/hud/HudLayer.js";
import {UIPanel} from "@/client/hud/UIPanel.js";
import {FRAME_BORDER_WIDTH, RAISE_HEIGHT, RULE_WIDTH, hardShadowSprite, slotSprite, drawFlatFace, drawRaisedEdge} from "@/client/hud/slotFrame.js";
import {fitIconScale, swallowClicks, trackTap, trackWindowDrag} from "@/client/layers/pixiUtils.js";
import {TOOL_TILE_WIDTH as TILE_WIDTH, TOOL_TILE_HEIGHT as TILE_HEIGHT} from "@/client/hud/UiScale.js";
import {ToolGrid} from "@/client/hud/ToolGrid.js";
import {INSPECT_GLYPH_TEXTURE_NAME} from "@/client/schematic/hudGlyphs.js";
import {ToolReorderMode} from "@/client/hud/ToolReorderMode.js";
import {TapRecognizer} from "@/client/input/TapRecognizer.js";
import {KEYBINDING_TOOL_SLOTS} from "@/common/KeybindingEntry.js";
import {applyToolOrder, moveWithin, INSPECT_TOOL_ID} from "@/client/input/ToolOrder.js";
import {TOOL_SECTION_TOOLS} from "@/client/input/AbstractTool.js";
import {ScrollView} from "@/client/hud/ScrollView.js";
import {buildKeycap, keyLabel, drawDashedRect} from "@/client/hud/panelButton.js";
import {formatCount} from "@/common/util.js";

// The icon sits in a box, the label under it; a stocked tile shrinks the box to keep a margin
// over its strip.
const ICON_BOX = 36;
const STOCKED_CONTENT_MARGIN = 3;
const LABEL_GAP = 2;
export const TOOL_LABEL_SIZE = 11;
const LABEL_LINE_HEIGHT = 12;
const LABEL_PADDING_X = 2;
// The stock strip across a tile's bottom.
const COUNT_STRIP_HEIGHT = 15;
export const TOOL_COUNT_SIZE = 10;
// The keycap overhangs the tile's top-right corner.
export const KEYCAP_SIZE = 10;
const KEYCAP_OVERHANG_TOP = 5;
const KEYCAP_OVERHANG_RIGHT = 3;
// The selected tile carries a dark bar inside its bottom edge.
const SELECTED_BAR_HEIGHT = 4;
// A hovered tile lifts.
const HOVER_LIFT = 2;
// A sprite tint that leaves the texture's colors as drawn.
const UNTINTED = 0xffffff;
// A tool with nothing left to place fades.
const OUT_OF_STOCK_ALPHA = 0.45;
// Toolbar slot bindings cover the first this-many mod tools.
export const TOOL_SHORTCUT_COUNT = KEYBINDING_TOOL_SLOTS.length;
const CELL_GAP = 5;
const ROW_GAP = 5;
// Tiles in the favorites row: fixed on mobile, growing with the screen on desktop.
const MIN_FAVORITES = 5;
const MAX_FAVORITES_DESKTOP = 9;
const FAVORITES_TITLE = "Favorites";
// Screen margin kept clear on each side when sizing the desktop bar.
const SIDE_MARGIN = 40;
// Clearance a toolbar too big for the screen keeps from its edges once shrunk.
export const TOOLBAR_SCREEN_MARGIN = 8;
// The frame's padding inside its outline.
const FRAME_PADDING = 6;
// The drawer handle on the frame's left.
const HANDLE_WIDTH = 30;
const HANDLE_GAP = 6;
const CHEVRON_SIZE = 10;
const CHEVRON_LINE_WIDTH = 2.5;
// The well holding the grid, and the grid's padding inside it.
const WELL_LEFT = FRAME_BORDER_WIDTH + FRAME_PADDING + HANDLE_WIDTH + HANDLE_GAP;
const WELL_PADDING = 6;
// Left edge of the cell grid.
const GRID_LEFT = WELL_LEFT + WELL_PADDING;
const GRID_TOP = FRAME_BORDER_WIDTH + FRAME_PADDING + WELL_PADDING;
// What shows of the panel below the top row's tiles.
const TOP_ROW_BOTTOM = WELL_PADDING + FRAME_PADDING + FRAME_BORDER_WIDTH;
// Duration of the drawer open/close slide tween.
const SLIDE_DURATION_MS = 230;
// Hold time before a press on a mod-tool cell picks it up for a reorder drag, instead of a tap.
const REORDER_HOLD_MS = 400;
// Movement past this many px before the hold timer fires cancels the pickup (and the tap).
const REORDER_MOVE_CANCEL_PX = 8;
// Open-slide overshoot as a fraction of the slide; panel bottom is bled by this much to cover it.
const OPEN_OVERSHOOT = 0.2;
const DRAWER_BOTTOM_PAD = 12;
// The drop marker in the gap before a dragged tile's place.
const DROP_BAR_WIDTH = 4;
// The bar centers in the gap before the place.
const DROP_BAR_OFFSET = (CELL_GAP + DROP_BAR_WIDTH) / 2;
// A dragged tile tilts.
const DRAG_TILT = -0.07;
const DRAG_BORDER_WIDTH = 2;
const DRAG_SHADOW_OFFSET = 7;
const DRAG_SHADOW_ALPHA = 0.3;
// The handle's grips sit above and below its chevron.
const HANDLE_GRIP_WIDTH = 14;
// A section's title strip, tall enough to clear the keycaps overhanging its first row.
const SECTION_HEADER_HEIGHT = 24;
export const SECTION_TITLE_SIZE = 14;
const SECTION_RULE_GAP = 6;
const SECTION_GAP = 14;
// The sections sit sunken in a slot, inset this far from its rule; the favorites row lines up with them.
const SECTIONS_INSET = 6;
// A tool picked up from a section dims in place while its copy is carried to the favorites row.
const PICKED_SOURCE_ALPHA = 0.4;
// How far a touch drags the toolbar, in screen pixels, mostly vertically, to open or close the drawer.
export const SWIPE_DISTANCE = 48;
const HANDLE_PART_GAP = 6;

/**
 * How a tool tile is drawn.
 * @enum {number}
 */
const TileState = {
    REST: 0,
    HOVER: 1,
    SELECTED: 2,
    // The empty place a dragged tile drops into.
    GHOST: 3,
    // The copy of a dragged tile following the pointer.
    LIFTED: 4,
};

/**
 * A tool tile's face in `state`.
 * @param {TileState} state
 * @returns {Container}
 */
function buildTileFace(state) {
    if (state === TileState.REST) {
        return slotSprite(TILE_WIDTH, TILE_HEIGHT);
    }
    const graphics = new Graphics();
    if (state === TileState.SELECTED) {
        drawRaisedEdge(graphics, TILE_WIDTH, TILE_HEIGHT, ACCENT_EDGE);
        drawFlatFace(graphics, TILE_WIDTH, TILE_HEIGHT - RAISE_HEIGHT, ACTIVE_ACCENT, ACCENT_EDGE);
        graphics.rect(RULE_WIDTH, TILE_HEIGHT - RAISE_HEIGHT - RULE_WIDTH - SELECTED_BAR_HEIGHT, TILE_WIDTH - RULE_WIDTH * 2, SELECTED_BAR_HEIGHT)
            .fill(FRAME_LINE);
    } else if (state === TileState.GHOST) {
        drawDashedRect(graphics, TILE_WIDTH, TILE_HEIGHT);
        drawDropBar(graphics, -DROP_BAR_OFFSET);
    } else if (state === TileState.LIFTED) {
        graphics.rect(0, 0, TILE_WIDTH, TILE_HEIGHT)
            .fill(WELL_TINT)
            .stroke({color: ACCENT_EDGE, width: DRAG_BORDER_WIDTH, alignment: 1});
    } else {
        drawRaisedEdge(graphics, TILE_WIDTH, TILE_HEIGHT, WELL_BORDER);
        drawFlatFace(graphics, TILE_WIDTH, TILE_HEIGHT - RAISE_HEIGHT, WELL_TINT, MUTED_TEXT);
    }
    return graphics;
}

/**
 * How many tiles the favorites row holds at `screenWidth`: fixed on touch, else as many as fit,
 * within the desktop bounds.
 * @param {number} screenWidth
 * @param {boolean} isMobile
 * @returns {number}
 */
export function favoriteCapacity(screenWidth, isMobile) {
    if (isMobile) {
        return MIN_FAVORITES;
    }
    const maxWidth = screenWidth - SIDE_MARGIN * 2;
    const columns = Math.floor((maxWidth - GRID_LEFT - GRID_TOP + CELL_GAP) / (TILE_WIDTH + CELL_GAP));
    return Math.max(MIN_FAVORITES, Math.min(MAX_FAVORITES_DESKTOP, columns));
}

/**
 * The toolbar's Inspect tile, which selects no tool; it takes its place in the player's tool order
 * like any tool.
 */
class InspectToolbarEntry {

    /**
     * @returns {number}
     */
    get id() {
        return INSPECT_TOOL_ID;
    }

    /**
     * @returns {string}
     */
    get toolSection() {
        return TOOL_SECTION_TOOLS;
    }
}

export const INSPECT_ENTRY = new InspectToolbarEntry();

/**
 * Every toolbar tile in the player's order: Inspect, then the core tools, then the mod tools, until
 * a stored order moves them.
 * @param {AbstractTool[]} coreTools
 * @param {AbstractTool[]} modTools
 * @param {number[]} orderedIds
 * @returns {Array<AbstractTool|InspectToolbarEntry>}
 */
export function getToolbarEntries(coreTools, modTools, orderedIds) {
    return applyToolOrder([INSPECT_ENTRY, ...coreTools, ...modTools], orderedIds);
}

/**
 * A section's title with a rule running from it to `width`, {@link SECTION_HEADER_HEIGHT} tall.
 * @param {string} name
 * @param {number} width
 * @returns {Container}
 */
function createSectionHeader(name, width) {
    const header = new Container();
    const title = new Text({
        text: name,
        style: {fontFamily: GAME_FONT, fontSize: SECTION_TITLE_SIZE, fontWeight: "600", fill: PANEL_TINT_TEXT},
    });
    title.y = Math.round((SECTION_HEADER_HEIGHT - title.height) / 2);
    header.addChild(title);
    const ruleY = SECTION_HEADER_HEIGHT / 2;
    header.addChild(new Graphics()
        .moveTo(title.width + SECTION_RULE_GAP, ruleY)
        .lineTo(width, ruleY)
        .stroke({color: SLOT_BORDER, width: RULE_WIDTH}));
    return header;
}

/**
 * Draws the marker of where a dragged tile would land, a tile tall at `x`.
 * @param {Graphics} graphics
 * @param {number} x
 * @returns {Graphics}
 */
function drawDropBar(graphics, x) {
    return graphics.rect(x, 0, DROP_BAR_WIDTH, TILE_HEIGHT)
        .fill(ACTIVE_ACCENT)
        .stroke({color: ACCENT_EDGE, width: RULE_WIDTH});
}

/**
 * One titled group of the open drawer.
 */
export class ToolbarSectionEntry {

    /**
     * @param {string} name
     * @param {Array<AbstractTool|InspectToolbarEntry>} entries
     */
    constructor(name, entries) {
        this.name = name;
        this.entries = entries;
    }
}

/**
 * The drawer's sections: entries grouped by the section they name, each section where its first
 * entry stands.
 * @param {Array<AbstractTool|InspectToolbarEntry>} entries
 * @returns {ToolbarSectionEntry[]}
 */
export function getToolbarSections(entries) {
    const sections = [];
    for (const entry of entries) {
        let section = sections.find(candidate => candidate.name === entry.toolSection);
        if (section === undefined) {
            section = new ToolbarSectionEntry(entry.toolSection, []);
            sections.push(section);
        }
        section.entries.push(entry);
    }
    return sections;
}

/**
 * How far the toolbar scales so its height fits the screen and its width fits it on desktop, or
 * spans it on touch.
 * @param {number} screenWidth
 * @param {number} screenHeight
 * @param {number} panelWidth
 * @param {number} drawerHeight - the panel's height as tall as it is fitted to
 * @param {boolean} isMobile
 * @returns {number}
 */
export function getToolbarScale({
    screenWidth,
    screenHeight,
    panelWidth,
    drawerHeight,
    isMobile,
}) {
    const heightScale = (screenHeight - TOOLBAR_SCREEN_MARGIN * 2) / drawerHeight;
    if (isMobile) {
        return Math.min(screenWidth / panelWidth, heightScale);
    } else {
        const widthScale = (screenWidth - TOOLBAR_SCREEN_MARGIN * 2) / panelWidth;
        return Math.min(1, widthScale, heightScale);
    }
}

/**
 * @param {number} deltaX
 * @param {number} deltaY
 * @returns {boolean}
 */
export function isSwipeUp(deltaX, deltaY) {
    return -deltaY >= SWIPE_DISTANCE && -deltaY > Math.abs(deltaX);
}

/**
 * @param {number} deltaX
 * @param {number} deltaY
 * @returns {boolean}
 */
export function isSwipeDown(deltaX, deltaY) {
    return deltaY >= SWIPE_DISTANCE && deltaY > Math.abs(deltaX);
}

/**
 * How much of the panel's left side runs off the screen: on touch, its frame.
 * @returns {number}
 */
function getLeftBleed() {
    if (Mobile.isEnabled) {
        return FRAME_BORDER_WIDTH + FRAME_PADDING;
    } else {
        return 0;
    }
}

/**
 * How much of the panel's right side runs off the screen: on touch, its frame and the well's rule.
 * @returns {number}
 */
function getRightBleed() {
    if (Mobile.isEnabled) {
        return FRAME_BORDER_WIDTH + FRAME_PADDING + RULE_WIDTH;
    } else {
        return 0;
    }
}

/**
 * The part of a `panelWidth` wide panel left on screen.
 * @param {number} panelWidth
 * @returns {number}
 */
function getShownWidth(panelWidth) {
    return panelWidth - getLeftBleed() - getRightBleed();
}

/**
 * The slot binding for the mod tool at `index` among mod tools, or null past the
 * shortcut-eligible range (also null for a negative/not-found index).
 * @param {number} index
 * @returns {KeybindingEntry|null}
 */
export function getToolSlotKeybindingOrNull(index) {
    if (index < 0 || index >= TOOL_SHORTCUT_COUNT) {
        return null;
    }
    return KEYBINDING_TOOL_SLOTS[index];
}

/**
 * Static bottom-center tool toolbar: one panel grid, top row visible, overflow rows in a slide-out drawer.
 */
export class ToolbarLayer extends Container {

    /**
     * @param {Application} app - the canvas/stage this toolbar lives in (screen space)
     * @param {ClientViewport} viewport - the game area, whose screen width centers the toolbar
     * @param {KeybindingCache} keybindings
     */
    constructor(app, viewport, keybindings) {
        super();
        this.zIndex = HudLayer.EDGE_BAR;
        this._app = app;
        this._viewport = viewport;
        this._keybindings = keybindings;
        this.textureCache = null;
        this._entries = Object.freeze([]);
        this._sections = [];
        this._coreTools = Object.freeze([]);
        this._modTools = Object.freeze([]);
        this._activeTool = null;
        this._onChange = null;
        this._onReorder = null;
        // Set only while a favorites tile is picked up for a reorder drag.
        this._drag = null;
        // Set only while a section tile is carried to the favorites row, and the slot it would take.
        this._pinDrag = null;
        this._pinIndex = null;
        this._dropBar = null;
        // The favorites row's cells, parallel to its entries: the first _columns of _entries.
        this._favoriteCells = [];
        this._sectionCells = [];
        this._sectionScroll = null;
        this._sectionWell = null;
        this._favoritesHeader = null;
        // The drawer handle down the left side; tapping it toggles the drawer. Rebuilt in _drawPanel.
        this._drawerStrip = null;
        this._drawerOpen = false;
        // Window pointerdown listener that closes the drawer on a click off it; installed while
        // open.
        this._clickOffListener = null;
        this._columns = 0;
        // The favorites row's cell geometry; rebuilt with the cells.
        this._grid = null;
        // The screen height the drawer was fitted to; a change rebuilds it.
        this._screenHeight = 0;
        // How far down the screen's top edge stays clear of the open drawer.
        this._topClearance = 0;
        this._panelWidth = 0;
        this._drawerHeight = 0;
        // Recomputed from the screen width; a change rebuilds the drawer.
        this._favoriteCount = this._computeFavoriteCount();
        // Vertical slide: 0 rests with the top row at the bottom edge, _slideDistance reveals the
        // overflow rows.
        this._slideDistance = 0;
        this._slide = new Tween(0, SLIDE_DURATION_MS);

        // The single sliding rectangle: its background, the drawer strip, and every cell.
        this._panel = new Container();
        this.addChild(this._panel);
        this._panel.on("pointerdown", (e) => this._trackSwipe(e));
        // The tiles, pushed down under the Favorites title as the drawer opens.
        this._body = new Container();
        this._panel.addChild(this._body);
        // Panel background (UIPanel frame), rebuilt in _drawPanel once the size is known.
        this._panelBg = null;
        this._inset = null;

        this._panel.eventMode = "static";

        this._layout();
        this._app.ticker.add(() => this._layout());
    }

    /**
     * @returns {AbstractTool|null} the selected tool, or null when none is active
     */
    get activeTool() {
        return this._activeTool;
    }

    /**
     * @returns {AbstractTool[]} the core tools (letter hotkeys)
     */
    get coreTools() {
        return this._coreTools;
    }

    /**
     * @returns {AbstractTool[]} the mod tools (number-key hotkeys), in the player's order
     */
    get modTools() {
        return this._modTools;
    }

    /**
     * Registers the callback invoked whenever the active tool changes (click or programmatic).
     * @param {function(): void} callback
     * @returns {void}
     */
    onChange(callback) {
        this._onChange = callback;
    }

    /**
     * Registers the callback fired when a drag reorder completes, with every tile's entry in its
     * new order.
     * @param {function(Array<AbstractTool|InspectToolbarEntry>): void} callback
     * @returns {void}
     */
    onReorder(callback) {
        this._onReorder = callback;
    }

    /**
     * Rebuilds the panel grid for a new tool list, dropping the active selection if it's gone.
     * @param {AbstractTool[]} coreTools - leading tools with letter hotkeys
     * @param {AbstractTool[]} modTools - tools with number-key hotkeys, in their default order
     * @param {number[]} orderedIds - the player's stored order of every tile
     * @returns {void}
     */
    setTools(coreTools, modTools, orderedIds) {
        this._coreTools = Object.freeze(Array.from(coreTools));
        this._modTools = Object.freeze(applyToolOrder(modTools, orderedIds));
        this._entries = Object.freeze(getToolbarEntries(coreTools, modTools, orderedIds));
        this._sections = getToolbarSections([INSPECT_ENTRY, ...coreTools, ...modTools]);
        // Not closed here: a reorder commits by calling this same method, and should leave the
        // drawer exactly as the user left it mid-drag.
        this.rebuild();
        if (!this._entries.includes(this._activeTool)) {
            this.setActiveTool(null);
        }
        this._layout();
    }

    /**
     * Selects `tool` (or null to deselect), refreshing highlights, closing the drawer, and firing
     * the change callback.
     * @param {AbstractTool|null} tool
     * @returns {void}
     */
    setActiveTool(tool) {
        if (tool === this._activeTool) {
            return;
        }
        if (this._activeTool !== null) {
            this._activeTool.onDeactivate();
        }
        this._activeTool = tool;
        if (tool !== null) {
            tool.onActivate();
        }
        this._setDrawerOpen(false);
        this._resyncHighlights();
        if (this._onChange !== null) {
            this._onChange();
        }
    }

    /**
     * Opens or closes the drawer (keyboard shortcut entry point).
     * @returns {void}
     */
    toggleDrawer() {
        this._toggleDrawer();
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        this.rebuild();
    }

    /**
     * Rebuilds the favorites row and the sections for the current tools and screen; leaves `_drawerOpen`
     * as-is so a resize doesn't close it.
     * @returns {void}
     */
    rebuild() {
        // An in-progress drag's tile is about to be destroyed below; abort it first.
        this._cancelDrag();
        for (const cell of [...this._favoriteCells, ...this._sectionCells]) {
            cell.destroy({children: true});
        }
        if (this._favoritesHeader !== null) {
            this._favoritesHeader.destroy({children: true});
        }
        let scrollY = 0;
        if (this._sectionScroll !== null) {
            scrollY = this._sectionScroll.scrollY;
            this._sectionScroll.destroy({children: true});
            this._sectionWell.destroy();
        }
        this._screenHeight = this._app.screen.height;
        this._columns = this._favoriteCount;
        this._grid = new ToolGrid({
            columns: this._columns,
            left: GRID_LEFT + SECTIONS_INSET,
            top: GRID_TOP,
            slotSize: TILE_WIDTH,
            cellHeight: TILE_HEIGHT,
            columnGap: CELL_GAP,
            rowGap: ROW_GAP,
        });
        this._favoriteCells = this._entries.slice(0, this._columns).map((entry, index) => {
            const cell = this._createCell(entry, (slot, e) => this._beginDrag(slot, entry, e));
            const position = this._grid.slotPosition(index);
            cell.position.set(position.x, position.y);
            this._body.addChild(cell);
            return cell;
        });

        const gridWidth = this._columns * TILE_WIDTH + (this._columns - 1) * CELL_GAP;
        const insets = SECTIONS_INSET * 2;
        const content = this._buildSectionContent(gridWidth);
        const sectionsTop = GRID_TOP + TILE_HEIGHT + SECTION_GAP;
        const safeArea = SafeArea.insets();
        const scale = this._getScale(GRID_LEFT + gridWidth + insets + GRID_TOP, safeArea);
        const maxViewHeight = (this._screenHeight - this._topClearance - safeArea.bottom) / scale - SECTION_HEADER_HEIGHT - sectionsTop - insets - TOP_ROW_BOTTOM;
        const viewHeight = Math.max(TILE_HEIGHT, Math.min(content.height, maxViewHeight));
        let viewWidth = gridWidth;
        if (content.height > viewHeight) {
            viewWidth = ScrollView.getViewWidth(gridWidth);
        }
        const wellWidth = viewWidth + insets;
        this._favoritesHeader = createSectionHeader(FAVORITES_TITLE, viewWidth);
        this._favoritesHeader.position.set(GRID_LEFT + SECTIONS_INSET, GRID_TOP);
        this._panel.addChild(this._favoritesHeader);
        this._sectionWell = slotSprite(wellWidth, viewHeight + insets, WELL_TINT);
        this._sectionWell.position.set(GRID_LEFT, sectionsTop);
        this._body.addChild(this._sectionWell);
        this._sectionScroll = new ScrollView(this.textureCache, viewWidth, viewHeight);
        this._sectionScroll.content.addChild(content);
        this._sectionScroll.setContentHeight(content.height);
        this._sectionScroll.scrollY = scrollY;
        this._sectionScroll.position.set(GRID_LEFT + SECTIONS_INSET, sectionsTop + SECTIONS_INSET);
        // After its own press handler: keep the press off the world and the click-off close.
        swallowClicks(this._sectionScroll, {native: true});
        this._body.addChild(this._sectionScroll);

        this._panelWidth = GRID_LEFT + wellWidth + GRID_TOP;
        this._drawerHeight = SECTION_HEADER_HEIGHT + sectionsTop + viewHeight + insets + TOP_ROW_BOTTOM;
        this._slideDistance = this._drawerHeight - this._getCollapsedHeight();
        // Snap to the resting position for the current open/closed state under the rebuilt geometry.
        this._slide.reset(this._drawerOpen ? this._slideDistance : 0);
        this._drawPanel(safeArea.bottom / scale);
        this._resyncHighlights();
    }

    /**
     * Keeps the open drawer `clearance` px below the screen's top edge, refitting it on a change.
     * @param {number} clearance
     * @returns {void}
     */
    setTopClearance(clearance) {
        if (clearance === this._topClearance) {
            return;
        }
        this._topClearance = clearance;
        if (this._favoriteCells.length > 0) {
            this.rebuild();
        }
    }

    /**
     * The panel's scale for a `panelWidth` wide panel inside the safe area.
     * @private
     * @param {number} panelWidth
     * @param {SafeAreaInsets} safeArea
     * @returns {number}
     */
    _getScale(panelWidth, safeArea) {
        return getToolbarScale({
            screenWidth: this._viewport.screenWidth - safeArea.left - safeArea.right,
            screenHeight: this._app.screen.height - safeArea.bottom,
            panelWidth: getShownWidth(panelWidth),
            drawerHeight: this._getCollapsedHeight(),
            isMobile: Mobile.isEnabled,
        });
    }

    /**
     * The panel's height with only the favorites row showing.
     * @private
     * @returns {number}
     */
    _getCollapsedHeight() {
        return GRID_TOP + TILE_HEIGHT + TOP_ROW_BOTTOM;
    }

    /**
     * Lays every section out under its title, `gridWidth` wide, and keeps its cells for highlights.
     * @private
     * @param {number} gridWidth
     * @returns {Container}
     */
    _buildSectionContent(gridWidth) {
        const content = new Container();
        this._sectionCells = [];
        let y = 0;
        for (const section of this._sections) {
            const header = createSectionHeader(section.name, gridWidth);
            header.y = y;
            content.addChild(header);
            y += SECTION_HEADER_HEIGHT;
            for (const [index, entry] of section.entries.entries()) {
                const cell = this._createCell(entry, (slot, e) => this._beginPinDrag(slot, entry, e));
                const column = index % this._columns;
                const row = Math.floor(index / this._columns);
                cell.position.set(column * (TILE_WIDTH + CELL_GAP), y + row * (TILE_HEIGHT + ROW_GAP));
                content.addChild(cell);
                this._sectionCells.push(cell);
            }
            const rows = Math.ceil(section.entries.length / this._columns);
            y += rows * (TILE_HEIGHT + ROW_GAP) - ROW_GAP + SECTION_GAP;
        }
        // The layout's extent, not the drawn bounds, which keycaps and text insets skew.
        content.boundsArea = new Rectangle(0, 0, gridWidth, y - SECTION_GAP);
        return content;
    }

    /**
     * Redraws the frame, its well and the drawer handle, bleeding below through the unsafe bottom
     * strip so the bottom edge never clears the screen.
     * @private
     * @param {number} unsafeBottom - the screen's unsafe bottom strip, in panel units
     */
    _drawPanel(unsafeBottom) {
        const bottomBleed = DRAWER_BOTTOM_PAD + this._slideDistance * OPEN_OVERSHOOT + unsafeBottom;
        const height = this._drawerHeight + bottomBleed;
        if (this._panelBg !== null) {
            this._panelBg.destroy({children: true});
            this._inset.destroy({children: true});
            this._drawerStrip.destroy({children: true});
        }
        this._panelBg = UIPanel.frameSprite(this._panelWidth, height);
        // Swallow presses on the bar background: no tile placement beneath, no click-off close.
        swallowClicks(this._panelBg, {pixi: false, native: true});
        this._panel.addChildAt(this._panelBg, 0);

        const insetTop = FRAME_BORDER_WIDTH + FRAME_PADDING;
        const insetWidth = this._panelWidth - WELL_LEFT - insetTop;
        this._inset = UIPanel.wellSprite(insetWidth, height - insetTop * 2);
        this._inset.position.set(WELL_LEFT, insetTop);
        this._panel.addChildAt(this._inset, 1);

        this._drawerStrip = this._createDrawerHandle(this._drawerHeight - insetTop * 2);
        // Centered between the frame's shown inner edge and the well.
        const stripSpaceLeft = Math.max(getLeftBleed(), FRAME_BORDER_WIDTH);
        this._drawerStrip.position.set((stripSpaceLeft + WELL_LEFT - HANDLE_WIDTH) / 2, insetTop);
        this._panel.addChildAt(this._drawerStrip, 2);
    }

    /**
     * Builds an interactive tile: its face, icon, label and keycap.
     * @private
     * @param {string} label
     * @param {string|null} shortcut - the keycap at the top-right, or null for none
     * @param {string} textureName
     * @returns {Container}
     */
    _createSlot(label, shortcut, textureName) {
        const slot = new Container();
        slot.cursor = "pointer";
        slot.eventMode = "static";
        slot.hitArea = new Rectangle(0, 0, TILE_WIDTH, TILE_HEIGHT);
        slot._state = TileState.REST;
        slot._isHovered = false;
        slot._isSelected = false;
        slot._isGhost = false;
        // Only a tool with a placement limit gets a stock strip.
        slot._countStrip = null;
        slot._face = buildTileFace(TileState.REST);
        slot.addChild(slot._face);
        slot._content = new Container();
        slot.addChild(slot._content);

        const icon = new Sprite(this.textureCache.get(textureName));
        icon.anchor = 0.5;
        slot._content.addChild(icon);
        slot._icon = icon;

        slot._label = new Text({
            text: label,
            style: {
                fontFamily: GAME_FONT,
                fontSize: TOOL_LABEL_SIZE,
                fontWeight: "500",
                fill: PANEL_TINT_TEXT,
                align: "center",
                lineHeight: LABEL_LINE_HEIGHT,
                wordWrap: true,
                wordWrapWidth: TILE_WIDTH - LABEL_PADDING_X * 2,
            },
        });
        slot._label.anchor.x = 0.5;
        slot._label.x = TILE_WIDTH / 2;
        slot._content.addChild(slot._label);
        this._layoutContent(slot, false);

        // No keycaps on touch: there is no keyboard.
        slot._keycapHost = new Container();
        slot._keycapHost.visible = !Mobile.isEnabled;
        slot.addChild(slot._keycapHost);
        this._setKeycap(slot, shortcut);

        slot.on("pointerenter", () => {
            slot._isHovered = true;
            this._repaintTile(slot);
        });
        slot.on("pointerleave", () => {
            slot._isHovered = false;
            this._repaintTile(slot);
        });
        return slot;
    }

    /**
     * Puts the keycap for `shortcut` on a tile, or none for null.
     * @private
     * @param {Container} slot
     * @param {string|null} shortcut
     * @returns {void}
     */
    _setKeycap(slot, shortcut) {
        for (const child of slot._keycapHost.removeChildren()) {
            child.destroy({children: true});
        }
        if (shortcut === null) {
            return;
        }
        const keycap = buildKeycap(shortcut, KEYCAP_SIZE);
        keycap.position.set(TILE_WIDTH + KEYCAP_OVERHANG_RIGHT - keycap.width, -KEYCAP_OVERHANG_TOP);
        slot._keycapHost.addChild(keycap);
    }

    /**
     * Redraws a tile's face for its ghost, selected and hovered flags.
     * @private
     * @param {Container} slot
     * @returns {void}
     */
    _repaintTile(slot) {
        let state = TileState.REST;
        if (slot._isGhost) {
            state = TileState.GHOST;
        } else if (slot._isSelected) {
            state = TileState.SELECTED;
        } else if (slot._isHovered) {
            state = TileState.HOVER;
        }
        if (state === slot._state) {
            return;
        }
        slot._state = state;
        slot._face.destroy({children: true});
        slot._face = buildTileFace(state);
        slot.addChildAt(slot._face, 0);
        // On the accent the icon turns to ink, like the label: its type color would not read there.
        if (state === TileState.SELECTED) {
            slot._label.style.fill = ON_ACCENT;
            slot._icon.tint = ON_ACCENT;
        } else {
            slot._label.style.fill = PANEL_TINT_TEXT;
            slot._icon.tint = UNTINTED;
        }
        this._drawCountStrip(slot, state === TileState.SELECTED);
        slot._content.visible = state !== TileState.GHOST;
        slot._keycapHost.renderable = state !== TileState.GHOST;
    }

    /**
     * Builds one tile: Inspect selects no tool, a tool toggles itself. A tap selects; a long press
     * hands the tile to `onHold`.
     * @private
     * @param {AbstractTool|InspectToolbarEntry} entry
     * @param {function(Container, FederatedPointerEvent): void} onHold
     * @returns {Container}
     */
    _createCell(entry, onHold) {
        if (entry === INSPECT_ENTRY) {
            const slot = this._createSlot("Inspect", "Q", INSPECT_GLYPH_TEXTURE_NAME);
            slot._entry = entry;
            this._wireDraggableCell(slot, () => this.setActiveTool(null), onHold);
            return slot;
        }
        const slot = this._createSlot(entry.label, this._getShortcutByTool(entry), entry.textureName);
        slot._entry = entry;
        this._createLimitText(slot);
        this._resyncLimitText(slot, entry);
        this._wireDraggableCell(slot, () => {
            if (entry === this._activeTool) {
                this.setActiveTool(null);
            } else {
                this.setActiveTool(entry);
            }
        }, onHold);
        return slot;
    }

    /**
     * The stock strip across the tile's bottom, hidden until a tool has a placement limit.
     * @private
     * @param {Container} slot
     * @returns {void}
     */
    _createLimitText(slot) {
        const strip = new Container();
        strip.y = TILE_HEIGHT - RAISE_HEIGHT - COUNT_STRIP_HEIGHT;
        slot._countStrip = new Graphics();
        strip.addChild(slot._countStrip);
        const text = new Text({
            text: "",
            style: {fontFamily: GAME_FONT, fontSize: TOOL_COUNT_SIZE, fontWeight: "600", fill: PANEL_TINT_TEXT},
        });
        text.anchor.set(0.5, 0.5);
        text.position.set(TILE_WIDTH / 2, COUNT_STRIP_HEIGHT / 2);
        strip.addChild(text);
        strip.visible = false;
        slot._content.addChild(strip);
        slot._limitText = text;
        this._drawCountStrip(slot, false);
    }

    /**
     * Paints the stock strip: light on a resting tile, dark under the accent.
     * @private
     * @param {Container} slot
     * @param {boolean} isSelected
     * @returns {void}
     */
    _drawCountStrip(slot, isSelected) {
        if (slot._countStrip === null) {
            return;
        }
        let fill = PANEL_TINT;
        let rule = SLOT_BORDER;
        let textFill = PANEL_TINT_TEXT;
        if (isSelected) {
            fill = FRAME_LINE;
            rule = FRAME_LINE;
            textFill = WELL_TINT;
        }
        slot._countStrip.clear()
            .rect(RULE_WIDTH, 0, TILE_WIDTH - RULE_WIDTH * 2, COUNT_STRIP_HEIGHT)
            .fill(fill)
            .rect(RULE_WIDTH, 0, TILE_WIDTH - RULE_WIDTH * 2, RULE_WIDTH)
            .fill(rule);
        slot._limitText.style.fill = textFill;
    }

    /**
     * @private
     * @param {Container} slot
     * @param {AbstractTool} tool
     * @returns {void}
     */
    _resyncLimitText(slot, tool) {
        const remaining = tool.remainingPlacements;
        slot._limitText.parent.visible = remaining !== null;
        this._layoutContent(slot, remaining !== null);
        if (remaining === null) {
            slot.alpha = 1;
            return;
        }
        slot._limitText.text = formatCount(remaining);
        if (remaining === 0) {
            slot.alpha = OUT_OF_STOCK_ALPHA;
        } else {
            slot.alpha = 1;
        }
    }

    /**
     * Centers the icon and label on the face above the stock strip; without one, an icon with a
     * single label line centers on the whole face, so icons line up across a row.
     * @private
     * @param {Container} slot
     * @param {boolean} hasCountStrip
     * @returns {void}
     */
    _layoutContent(slot, hasCountStrip) {
        const faceHeight = TILE_HEIGHT - RAISE_HEIGHT;
        let iconBox = ICON_BOX;
        if (hasCountStrip) {
            const freeHeight = faceHeight - COUNT_STRIP_HEIGHT;
            const labelHeight = LABEL_GAP + slot._label.height;
            iconBox = Math.min(ICON_BOX, freeHeight - labelHeight - STOCKED_CONTENT_MARGIN * 2);
            slot._content.y = Math.round((freeHeight - iconBox - labelHeight) / 2);
        } else {
            slot._content.y = Math.round((faceHeight - ICON_BOX - LABEL_GAP - LABEL_LINE_HEIGHT) / 2);
        }
        slot._icon.scale = fitIconScale(slot._icon.texture, iconBox);
        slot._icon.position.set(TILE_WIDTH / 2, iconBox / 2);
        slot._label.y = iconBox + LABEL_GAP;
    }

    /**
     * Redraws every tool's stock strip after the own counts or limits change.
     * @returns {void}
     */
    resyncLimitTexts() {
        for (const cell of [...this._favoriteCells, ...this._sectionCells]) {
            if (cell._entry !== INSPECT_ENTRY) {
                this._resyncLimitText(cell, cell._entry);
            }
        }
    }

    /**
     * Shortcut badge for a tool: the key its own binding holds for a core tool, or the key of its
     * slot binding among mod tools. Null when unbound or past the slot range.
     * @private
     * @param {AbstractTool} tool
     * @returns {string|null}
     */
    _getShortcutByTool(tool) {
        if (tool.keybinding !== null) {
            return this._getBadgeByKeybinding(tool.keybinding);
        }
        return this._getBadgeByKeybinding(getToolSlotKeybindingOrNull(this._modTools.indexOf(tool)));
    }

    /**
     * @private
     * @param {KeybindingEntry|null} keybinding
     * @returns {string|null} null while unbound or past the slot range
     */
    _getBadgeByKeybinding(keybinding) {
        if (keybinding === null) {
            return null;
        }
        const key = this._keybindings.getKeyByEntry(keybinding);
        if (key === "") {
            return null;
        }
        return keyLabel(key);
    }

    /**
     * Wires a tile's combined gesture: a plain tap fires `onPress`; holding past
     * {@link REORDER_HOLD_MS} without drifting past {@link REORDER_MOVE_CANCEL_PX} hands the tile
     * to `onHold` instead, while the drawer is open.
     * @private
     * @param {Container} slot
     * @param {function(): void} onPress
     * @param {function(Container, FederatedPointerEvent): void} onHold
     */
    _wireDraggableCell(slot, onPress, onHold) {
        // Travel past the reorder threshold ends the press, so the same recognizer decides both
        // whether the hold may fire and whether the release is still a tap.
        const recognizer = new TapRecognizer(REORDER_MOVE_CANCEL_PX);
        let holdTimer = null;

        const cancelHold = () => {
            if (holdTimer !== null) {
                window.clearTimeout(holdTimer);
                holdTimer = null;
            }
        };

        // The press bubbles on to a scrolling section, which pans on travel past the threshold.
        slot.on("pointerdown", (e) => {
            e.nativeEvent.stopPropagation();
            if (!recognizer.press(e.pointerId, e.button, e.global.x, e.global.y)) {
                return;
            }
            holdTimer = window.setTimeout(() => {
                holdTimer = null;
                if (!this._drawerOpen) {
                    return;
                }
                // Window-level tracking (trackWindowDrag) takes the gesture over from here.
                recognizer.cancel(e.pointerId);
                this._sectionScroll.stopContentDrag(e.pointerId);
                onHold(slot, e);
            }, REORDER_HOLD_MS);
        });

        slot.on("globalpointermove", (e) => {
            recognizer.move(e.pointerId, e.global.x, e.global.y);
            if (recognizer.dragging) {
                cancelHold();
            }
        });

        const endPress = (e) => {
            if (!recognizer.release(e.pointerId)) {
                return;
            }
            cancelHold();
            Haptics.tap();
            onPress();
        };
        slot.on("pointerup", endPress);
        slot.on("pointerupoutside", endPress);
    }

    /**
     * A tilted copy of `slot` to carry under the pointer, centered on (`x`, `y`) in the panel.
     * @private
     * @param {Container} slot
     * @param {number} x
     * @param {number} y
     * @returns {Container}
     */
    _createLiftedTile(slot, x, y) {
        const tile = new Container();
        tile.addChild(hardShadowSprite(TILE_WIDTH, TILE_HEIGHT, DRAG_SHADOW_OFFSET, DRAG_SHADOW_ALPHA));
        tile.addChild(buildTileFace(TileState.LIFTED));
        const icon = new Sprite(slot._icon.texture);
        icon.scale.copyFrom(slot._icon.scale);
        icon.anchor.copyFrom(slot._icon.anchor);
        icon.position.set(slot._icon.x, slot._content.y + slot._icon.y);
        tile.addChild(icon);
        const label = new Text({text: slot._label.text, style: slot._label.style.clone()});
        label.anchor.x = 0.5;
        label.position.set(slot._label.x, slot._content.y + slot._label.y);
        tile.addChild(label);
        tile.pivot.set(TILE_WIDTH / 2, TILE_HEIGHT / 2);
        tile.rotation = DRAG_TILT;
        tile.position.set(x, y);
        this._body.addChild(tile);
        return tile;
    }

    /**
     * Picks a favorites tile up for a reorder drag: its copy follows the pointer while its place
     * shows as a ghost with the drop marker and reflows with the order.
     * @private
     * @param {Container} slot
     * @param {AbstractTool|InspectToolbarEntry} tool
     * @param {FederatedPointerEvent} e
     */
    _beginDrag(slot, tool, e) {
        Haptics.tap();
        const originX = slot.x + TILE_WIDTH / 2;
        const originY = slot.y + TILE_HEIGHT / 2;
        const tile = this._createLiftedTile(slot, originX, originY);
        slot._isGhost = true;
        this._repaintTile(slot);
        // The pointer moves in screen pixels; the tile in the panel's, which may be shrunk.
        const detachDrag = trackWindowDrag(e.nativeEvent, (deltaX, deltaY) => {
            this._moveDrag(originX + deltaX / this._panel.scale.x, originY + deltaY / this._panel.scale.y);
        }, () => this._endDrag());
        this._drag = new ToolReorderMode(tool, tile, this._getFavoriteEntries(), detachDrag);
    }

    /**
     * @private
     * @returns {Array<AbstractTool|InspectToolbarEntry>}
     */
    _getFavoriteEntries() {
        return this._entries.slice(0, this._columns);
    }

    /**
     * Follows the pointer with the dragged tile and live-reorders the favorites row when it crosses into
     * a neighboring slot.
     * @private
     * @param {number} x
     * @param {number} y
     */
    _moveDrag(x, y) {
        const drag = this._drag;
        drag.tile.x = x;
        drag.tile.y = y;
        if (drag.moveTo(this._grid.nearestSlot(x, y, 0, this._favoriteCells.length))) {
            this._layoutDragOrder(drag);
            this._resyncDragBadges(drag);
        }
    }

    /**
     * The favorites row cell of an entry, wherever the working order has moved it to.
     * @private
     * @param {AbstractTool|InspectToolbarEntry} entry
     * @returns {Container}
     */
    _getFavoriteCellByEntry(entry) {
        return this._favoriteCells[this._getFavoriteEntries().indexOf(entry)];
    }

    /**
     * Snaps every favorites cell, the ghost included, to its rest position under the working order.
     * @private
     * @param {ToolReorderMode} drag
     */
    _layoutDragOrder(drag) {
        for (const [i, entry] of drag.order.entries()) {
            const position = this._grid.slotPosition(i);
            this._getFavoriteCellByEntry(entry).position.set(position.x, position.y);
        }
    }

    /**
     * Live-updates the favorites row's mod-tool keycaps to the slot bindings the working order gives them.
     * @private
     * @param {ToolReorderMode} drag
     */
    _resyncDragBadges(drag) {
        const order = drag.order.concat(this._entries.slice(this._columns));
        const modTools = order.filter(entry => this._modTools.includes(entry));
        for (const [i, tool] of modTools.entries()) {
            if (drag.order.includes(tool)) {
                this._setKeycap(this._getFavoriteCellByEntry(tool), this._getBadgeByKeybinding(getToolSlotKeybindingOrNull(i)));
            }
        }
    }

    /**
     * Drops the dragged tile into its ghost's place and, if the order changed, commits it via
     * {@link onReorder}.
     * @private
     */
    _endDrag() {
        const drag = this._drag;
        this._drag = null;
        drag.cancel();
        const cell = this._getFavoriteCellByEntry(drag.tool);
        cell._isGhost = false;
        this._repaintTile(cell);
        if (drag.reordered && this._onReorder !== null) {
            this._onReorder(drag.order.concat(this._entries.slice(this._columns)));
        }
    }

    /**
     * Picks a section tile up to carry to the favorites row: its copy follows the pointer and a drop
     * marker shows where on the favorites row it would land.
     * @private
     * @param {Container} slot
     * @param {AbstractTool|InspectToolbarEntry} tool
     * @param {FederatedPointerEvent} e
     */
    _beginPinDrag(slot, tool, e) {
        Haptics.tap();
        const origin = this._body.toLocal(slot.getGlobalPosition());
        const originX = origin.x + TILE_WIDTH / 2;
        const originY = origin.y + TILE_HEIGHT / 2;
        const tile = this._createLiftedTile(slot, originX, originY);
        slot.alpha = PICKED_SOURCE_ALPHA;
        this._dropBar = drawDropBar(new Graphics(), 0);
        this._dropBar.visible = false;
        this._body.addChild(this._dropBar);
        this._pinIndex = null;
        const detachDrag = trackWindowDrag(e.nativeEvent, (deltaX, deltaY) => {
            this._movePinDrag(originX + deltaX / this._panel.scale.x, originY + deltaY / this._panel.scale.y);
        }, () => this._endPinDrag(slot));
        this._pinDrag = new ToolReorderMode(tool, tile, [], detachDrag);
    }

    /**
     * Follows the pointer and, over the favorites row, marks the slot the tool would take.
     * @private
     * @param {number} x
     * @param {number} y
     */
    _movePinDrag(x, y) {
        this._pinDrag.tile.position.set(x, y);
        const isOverFavorites = y < GRID_TOP + TILE_HEIGHT + SECTION_GAP;
        if (!isOverFavorites) {
            this._pinIndex = null;
            this._dropBar.visible = false;
            return;
        }
        const slotPitch = TILE_WIDTH + CELL_GAP;
        const index = Math.round((x - GRID_LEFT - SECTIONS_INSET - TILE_WIDTH / 2) / slotPitch);
        this._pinIndex = Math.min(Math.max(index, 0), this._columns - 1);
        const position = this._grid.slotPosition(this._pinIndex);
        this._dropBar.position.set(position.x - DROP_BAR_OFFSET, position.y);
        this._dropBar.visible = true;
    }

    /**
     * Drops the carried tool into the marked favorites slot, pushing the last one out, and commits
     * the order via {@link onReorder}; dropped anywhere else, nothing changes.
     * @private
     * @param {Container} slot
     */
    _endPinDrag(slot) {
        const drag = this._pinDrag;
        const pinIndex = this._pinIndex;
        this._cancelPinDrag();
        slot.alpha = 1;
        if (pinIndex === null || this._entries[pinIndex] === drag.tool || this._onReorder === null) {
            return;
        }
        const order = Array.from(this._entries);
        moveWithin(order, drag.tool, pinIndex);
        this._onReorder(order);
    }

    /**
     * Aborts both kinds of drag without committing, detaching their window-level tracking and
     * destroying their carried tiles; used when the cells are about to be rebuilt.
     * @private
     */
    _cancelDrag() {
        if (this._drag !== null) {
            this._drag.cancel();
            this._drag = null;
        }
        if (this._pinDrag !== null) {
            this._cancelPinDrag();
        }
    }

    /**
     * @private
     */
    _cancelPinDrag() {
        this._pinDrag.cancel();
        this._pinDrag = null;
        this._pinIndex = null;
        this._dropBar.destroy();
        this._dropBar = null;
    }

    /**
     * Builds the drawer handle: a chevron pointing where the drawer goes, with grips running the
     * handle's full height above and below it, bare on the frame, toggling the drawer on tap.
     * @private
     * @param {number} height
     * @returns {Container}
     */
    _createDrawerHandle(height) {
        const handle = new Container();
        handle.hitArea = new Rectangle(0, 0, HANDLE_WIDTH, height);
        // The chevron centers on the top row, the one always on screen.
        const centerY = WELL_PADDING + TILE_HEIGHT / 2;
        const gripX = (HANDLE_WIDTH - HANDLE_GRIP_WIDTH) / 2;
        const topGripBottom = centerY - CHEVRON_SIZE / 2 - HANDLE_PART_GAP;
        const topGrip = UIPanel.gripSprite(HANDLE_GRIP_WIDTH, topGripBottom);
        topGrip.x = gripX;
        handle.addChild(topGrip);
        const bottomGripTop = centerY + CHEVRON_SIZE / 2 + HANDLE_PART_GAP;
        const bottomGrip = UIPanel.gripSprite(HANDLE_GRIP_WIDTH, height - bottomGripTop);
        bottomGrip.position.set(gripX, bottomGripTop);
        handle.addChild(bottomGrip);
        handle._chevron = new Graphics();
        handle._chevron.position.set(HANDLE_WIDTH / 2, centerY);
        handle.addChild(handle._chevron);
        this._drawChevron(handle._chevron);
        handle.cursor = "pointer";
        trackTap(handle, () => {
            Haptics.tap();
            this._toggleDrawer();
        }, {stopNativePropagation: true});
        return handle;
    }

    /**
     * Points the handle's chevron up while closed (the drawer opens upward), down while open.
     * @private
     * @param {Graphics} chevron
     * @returns {void}
     */
    _drawChevron(chevron) {
        const half = CHEVRON_SIZE / 2;
        let tipY = -half / 2;
        if (this._drawerOpen) {
            tipY = half / 2;
        }
        chevron.clear()
            .moveTo(-half, -tipY)
            .lineTo(0, tipY)
            .lineTo(half, -tipY)
            .stroke({color: FRAME_LINE, width: CHEVRON_LINE_WIDTH, cap: "round", join: "round"});
    }

    /**
     * Follows a touch on the toolbar: a swipe up opens the drawer, a swipe down closes it.
     * @private
     * @param {FederatedPointerEvent} e
     */
    _trackSwipe(e) {
        if (e.pointerType !== "touch") {
            return;
        }
        const detach = trackWindowDrag(e.nativeEvent, (deltaX, deltaY) => {
            if (isSwipeUp(deltaX, deltaY)) {
                detach();
                this._swipeDrawerOpen(true);
            } else if (isSwipeDown(deltaX, deltaY)) {
                detach();
                this._swipeDrawerOpen(false);
            }
        });
    }

    /**
     * @private
     * @param {boolean} open
     */
    _swipeDrawerOpen(open) {
        if (open !== this._drawerOpen) {
            this._setDrawerOpen(open);
        }
    }

    /**
     * @private
     */
    _toggleDrawer() {
        this._setDrawerOpen(!this._drawerOpen);
    }

    /**
     * Opens or closes the drawer: tweens the slide and installs/removes the click-off listener.
     * @private
     * @param {boolean} open
     */
    _setDrawerOpen(open) {
        this._drawerOpen = open;
        if (this._drawerStrip !== null) {
            this._drawChevron(this._drawerStrip._chevron);
        }
        let slideTarget;
        let slideEase;
        if (open) {
            slideTarget = this._slideDistance;
            slideEase = easeOutBack;
        } else {
            slideTarget = 0;
            slideEase = easeInCubic;
        }
        if (ReducedMotion.isEnabled) {
            this._slide.reset(slideTarget);
        } else {
            this._slide.to(slideTarget, slideEase);
        }
        if (open && this._clickOffListener === null) {
            this._clickOffListener = () => this._setDrawerOpen(false);
            window.addEventListener("pointerdown", this._clickOffListener);
        } else if (!open && this._clickOffListener !== null) {
            window.removeEventListener("pointerdown", this._clickOffListener);
            this._clickOffListener = null;
        }
    }

    /**
     * Repaints every tile to match the active selection; Inspect is selected while no tool is.
     * @private
     */
    _resyncHighlights() {
        const selectedEntry = this._activeTool === null ? INSPECT_ENTRY : this._activeTool;
        for (const cell of [...this._favoriteCells, ...this._sectionCells]) {
            cell._isSelected = cell._entry === selectedEntry;
            this._repaintTile(cell);
        }
    }

    /**
     * @private
     * @returns {number}
     */
    _computeFavoriteCount() {
        return favoriteCapacity(this._viewport.screenWidth, Mobile.isEnabled);
    }

    /**
     * Centers the panel horizontally and advances the slide tween so the rows glide into/out of view.
     * @private
     */
    _layout() {
        // Nothing is laid out until the first setTools builds the cells.
        this._panel.visible = this._favoriteCells.length > 0;
        if (this._favoriteCells.length === 0) {
            return;
        }
        // A screen that fits more or fewer tools, or another drawer height: rebuild for it.
        const favoriteCount = this._computeFavoriteCount();
        if (favoriteCount !== this._favoriteCount || this._app.screen.height !== this._screenHeight) {
            this._favoriteCount = favoriteCount;
            this.rebuild();
        }
        // Grows the picked-up tile into its lifted scale while a drag is in progress.
        for (const drag of [this._drag, this._pinDrag]) {
            if (drag !== null) {
                drag.advanceLift(this._app.ticker.deltaMS);
            }
        }
        const safeArea = SafeArea.insets();
        const scale = this._getScale(this._panelWidth, safeArea);
        this._panel.scale.set(scale);
        // Collapsed panel top: the favorites row sits above the bottom edge, the sections spill off-screen.
        const collapsedTop = this._app.screen.height - safeArea.bottom - this._getCollapsedHeight() * scale;
        const offset = this._slide.advance(this._app.ticker.deltaMS);
        // The sections sit just under the screen edge; shown only while the drawer is out.
        this._sectionScroll.visible = this._drawerOpen || offset > 0;
        this._sectionWell.visible = this._sectionScroll.visible;
        // The Favorites title fades in as the drawer opens, pushing the tiles down to make room.
        const openFraction = Math.min(Math.max(offset / this._slideDistance, 0), 1);
        this._favoritesHeader.alpha = openFraction;
        this._favoritesHeader.visible = openFraction > 0;
        this._body.y = SECTION_HEADER_HEIGHT * openFraction;

        const safeWidth = this._viewport.screenWidth - safeArea.left - safeArea.right;
        const panelX = safeArea.left + (safeWidth - getShownWidth(this._panelWidth) * scale) / 2 - getLeftBleed() * scale;
        this._panel.position.set(panelX, collapsedTop - offset * scale);
    }
}
