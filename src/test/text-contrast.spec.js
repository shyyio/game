import {test} from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync, statSync} from "node:fs";
import {contrastRatio, requiredRatio, tinted, composited, LEVEL_AA, LEVEL_AAA} from "@/client/contrast.js";
import {centerPixel} from "@/test/png.js";
import * as Theme from "@/client/Theme.js";
import {THEME_DEFAULT, THEME_HIGH_CONTRAST, THEME_NAMES} from "@/common/ThemedColor.js";
import * as TextInput from "@/client/hud/TextInput.js";
import * as Schematic from "@/common/schematicPalette.js";
import {BURIED_CHEVRON} from "@/mods/logistics/client/beltArt.js";
import * as MetricsLineChart from "@/client/hud/MetricsLineChart.js";
import * as PanelButton from "@/client/hud/panelButton.js";
import * as IconPicker from "@/client/hud/IconPicker.js";
import * as PanelText from "@/client/hud/PanelText.js";
import * as HoverTooltip from "@/client/hud/HoverTooltip.js";
import * as Toolbar from "@/client/hud/ToolbarLayer.js";
import * as Notice from "@/client/hud/NoticeLayer.js";
import {HUD_GLYPH_STROKE} from "@/client/schematic/hudGlyphs.js";
import * as VersionWatermark from "@/client/hud/VersionWatermarkLayer.js";
import * as CounterList from "@/client/hud/CounterListLayer.js";
import {MAP_TRAIN, RAIL} from "@/mods/railway/common/railPalette.js";

const UI_SPRITES = "src/client/CoreTextures/sprites/ui/";
const PALETTE_SOURCE = "src/common/schematicPalette.js";

// The level each theme is held to: the high-contrast one exists to clear AAA. WCAG asks 3:1 of
// graphics at AA and sets no AAA, so the high-contrast theme takes the AA text ratio.
const THEME_LEVELS = [
    {themeId: THEME_DEFAULT, level: LEVEL_AA, graphicRatio: 3},
    {themeId: THEME_HIGH_CONTRAST, level: LEVEL_AAA, graphicRatio: 4.5},
];

/**
 * Every themed art color and the surface it is drawn on; letters drawn as strokes are held to the
 * text ratio of their size.
 * @returns {object[]}
 */
function themedArt() {
    const {PAPER, BODY_FILL, WHITE} = Schematic;
    return [
        {where: "object outline", color: Schematic.BODY_STROKE, background: PAPER},
        {where: "object label", color: Schematic.LABEL, background: BODY_FILL, fontSize: 12},
        {where: "belt wire", color: Schematic.WIRE, background: PAPER},
        {where: "pipe bus", color: Schematic.BUS, background: PAPER},
        {where: "item outline", color: Schematic.ITEM_STROKE, background: PAPER},
        {where: "item letter", color: Schematic.ITEM_TEXT, background: WHITE, fontSize: 12},
        {where: "worker figure", color: Schematic.WORKER, background: PAPER},
        {where: "road edge", color: Schematic.ROAD_EDGE, background: PAPER},
        {where: "buried belt via", color: Schematic.VIA, background: PAPER},
        {where: "buried belt chevron", color: BURIED_CHEVRON, background: PAPER},
        {where: "elevated belt wire", color: Schematic.ELEVATED_WIRE, background: PAPER},
        {where: "signal trace", color: Schematic.SIGNAL, background: PAPER},
        {where: "resource patch", color: Schematic.RESOURCE_PATCH, background: PAPER},
        {where: "rail", color: RAIL, background: PAPER},
        {where: "train on the map", color: MAP_TRAIN, background: PAPER},
    ];
}

// ThemedColor constructions per file, so a new one has to be classified before this suite passes.
// All are checked in themedArt but the surfaces (paper, body fill, item white), the ground grid
// dots, the road fill inside its checked edge, the buried wire faded on purpose (its via and
// chevron mark it), the item age frames, which are identity colors, and the hollow item, which sits
// on a HUD well and is checked with the HUD texts.
const ART_COLORS = {
    "src/client/schematic/hudGlyphs.js": 1,
    "src/client/schematic/itemGlyphs.js": 1,
    "src/common/schematicPalette.js": 17,
    "src/mods/logistics/client/beltArt.js": 2,
    "src/mods/logistics/client/objectArt.js": 1,
    "src/mods/railway/common/railPalette.js": 2,
};

/**
 * @param {string} css - a `#rrggbb` color
 * @returns {number}
 */
function cssColor(css) {
    return Number.parseInt(css.slice(1), 16);
}

/**
 * Every icon and line the HUD draws and the surface it sits on, in the palette currently applied.
 * @param {number} themeId - the applied theme, for the schematic colors
 * @returns {object[]}
 */
function themedGraphics(themeId) {
    const slot = Theme.SLOT_TINT;
    const well = Theme.WELL_TINT;
    const selectedTile = Theme.ACTIVE_ACCENT;
    const entries = [
        {where: "item ring on a slot", color: Schematic.ITEM_STROKE.getColorByThemeId(themeId), background: slot},
        {where: "item ring on a discovered cell", color: Schematic.ITEM_STROKE.getColorByThemeId(themeId), background: Theme.ITEM_FOUND_TINT},
        {where: "discovered cell border on the tray", color: Theme.ITEM_FOUND, background: Theme.TRAY_TINT},
        {where: "round button icon", color: Theme.FRAME_LINE, background: Theme.PANEL_TINT},
        {where: "round button icon (hover)", color: Theme.FRAME_LINE, background: Theme.FRAME_HIGHLIGHT},
        {where: "selected row bar", color: Theme.FRAME_LINE, background: slot},
        {where: "selected tool tile bar", color: Theme.FRAME_LINE, background: selectedTile},
        {where: "icon on the selected tool tile", color: Theme.ON_ACCENT, background: selectedTile},
        {where: "dragged tile border", color: Theme.ACCENT_EDGE, background: well},
        {where: "drawer chevron", color: Theme.FRAME_LINE, background: well},
        {where: "text input rule", color: Theme.MUTED_TEXT, background: TextInput.BOX_FILL},
        {where: "text input focus ring", color: Theme.ACCENT_EDGE, background: TextInput.BOX_FILL},
        {where: "drop marker edge", color: Theme.ACCENT_EDGE, background: well},
        {where: "snackbar marker", color: Theme.ACTIVE_ACCENT, background: Theme.FRAME_LINE},
        {where: "chart axis", color: cssColor(MetricsLineChart.CHART_AXIS_COLOR), background: Theme.CHART_TINT},
    ];
    // A selected tile inks its icon like its label, so only resting and hovered tiles show type colors.
    const icons = [
        ["machine icon", Schematic.BODY_STROKE],
        ["belt icon", Schematic.WIRE],
        ["pipe icon", Schematic.BUS],
        ["signal icon", Schematic.SIGNAL],
        ["edit tool icon", HUD_GLYPH_STROKE],
    ];
    for (const [where, color] of icons) {
        for (const [tile, background] of [["resting", slot], ["hovered", well]]) {
            entries.push({where: `${where} on a ${tile} tile`, color: color.getColorByThemeId(themeId), background});
        }
    }
    for (const [index, css] of MetricsLineChart.CHART_SERIES_COLORS.entries()) {
        entries.push({where: `chart series ${index}`, color: cssColor(css), background: Theme.CHART_TINT});
        entries.push({where: `legend line ${index}`, color: cssColor(css), background: slot});
    }
    return entries;
}

/**
 * @param {string} name - a sprite in {@link UI_SPRITES}
 * @param {number} tint
 * @returns {number} what the eye sees where that sprite stretches
 */
function surface(name, tint) {
    return tinted(centerPixel(`${UI_SPRITES}${name}.png`), tint);
}

/**
 * Every non-debug pixi Text in the client and what it sits on, in the palette currently applied.
 * Text over the world (map labels, debug overlays, cursors) is in UNCHECKED_TEXTS: its background
 * is whatever the player built there.
 * @returns {object[]}
 */
function themedTexts() {
    const face = Theme.PANEL_TINT;
    const well = Theme.WELL_TINT;
    const slot = Theme.SLOT_TINT;
    const dark = Theme.FRAME_LINE;
    const progressBar = surface("barfill", Theme.PROGRESS_BAR_TINT);
    const inputBox = composited(TextInput.BOX_FILL, TextInput.BOX_FILL_ALPHA, well);
    const body = PanelText.PANEL_TEXT_SIZE;
    const entries = [
        {where: "UIPanel title", fill: Theme.PANEL_TITLE_TEXT, background: face, fontSize: 16, isBold: true},
        {where: "UIPanel title (selected building)", fill: Theme.SELECTION_TEAL, background: face, fontSize: 16, isBold: true},
        {where: "ConfirmDialogLayer title", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: 16, isBold: true},
        {where: "ConfirmDialogLayer message", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: body, isBold: false},
        {where: "NoticeLayer text", fill: well, background: dark, fontSize: Notice.NOTICE_FONT_SIZE, isBold: false},
        {where: "StatusMessageLayer text", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: 15, isBold: false},
        {where: "AbstractEdgeBarLayer text", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: 20, isBold: false},
        {where: "PanelText subheader", fill: Theme.SUBHEADER_TEXT, background: well, fontSize: 11, isBold: false},
        // An unproduced item is drawn hollow: its ring and code straight on its slot.
        {where: "ProductionLogPanelLayer unproduced item letter", fill: Schematic.HOLLOW_ITEM.color, background: slot, fontSize: 12, isBold: false},
        {where: "ToolbarLayer label (selected)", fill: Theme.ON_ACCENT, background: Theme.ACTIVE_ACCENT, fontSize: Toolbar.TOOL_LABEL_SIZE, isBold: false},
        {where: "ToolbarLayer keycap", fill: Theme.PANEL_TINT_TEXT, background: well, fontSize: Toolbar.KEYCAP_SIZE, isBold: true},
        {where: "ToolbarLayer stock", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: Toolbar.TOOL_COUNT_SIZE, isBold: true},
        {where: "ToolbarLayer stock (selected)", fill: well, background: dark, fontSize: Toolbar.TOOL_COUNT_SIZE, isBold: true},
        {where: "ToolbarLayer section title", fill: Theme.PANEL_TINT_TEXT, background: well, fontSize: Toolbar.SECTION_TITLE_SIZE, isBold: true},
        {where: "IconPicker cell label", fill: Theme.PANEL_TINT_TEXT, background: well, fontSize: IconPicker.LABEL_SIZE, isBold: true},
        // The corner readouts float over bare ground.
        {where: "CounterListLayer text", fill: CounterList.COUNTER_TEXT_COLOR, background: Schematic.PAPER.color, fontSize: 15, isBold: false},
        {where: "VersionWatermarkLayer text", fill: VersionWatermark.WATERMARK_COLOR, alpha: VersionWatermark.WATERMARK_ALPHA, background: Schematic.PAPER.color, fontSize: 13, isBold: false},
        // The label is centered over the whole bar, so it sits on filled blocks or bare bar, by progress.
        {where: "InspectProgressBar label (filled)", fill: Theme.PROGRESS_TEXT_COLOR, background: progressBar, fontSize: 15, isBold: true},
        {where: "InspectProgressBar label (empty)", fill: Theme.PROGRESS_TEXT_COLOR, background: slot, fontSize: 15, isBold: true},
        {where: "TextInput value", fill: Theme.PANEL_TINT_TEXT, background: inputBox, fontSize: TextInput.FONT_SIZE, isBold: false},
        {where: "TextInput placeholder", fill: TextInput.PLACEHOLDER_COLOR, background: inputBox, fontSize: TextInput.FONT_SIZE, isBold: false},
        {where: "HoverTooltip title", fill: well, background: dark, fontSize: HoverTooltip.TOOLTIP_TITLE_SIZE, isBold: true},
        {where: "HoverTooltip row label", fill: Theme.MUTED_TEXT, background: well, fontSize: HoverTooltip.TOOLTIP_ROW_SIZE, isBold: false},
        {where: "HoverTooltip row value", fill: Theme.PANEL_TINT_TEXT, background: well, fontSize: HoverTooltip.TOOLTIP_ROW_SIZE, isBold: false},
        {where: "HoverTooltip hint", fill: Theme.DISABLED_TEXT, background: face, fontSize: HoverTooltip.TOOLTIP_HINT_SIZE, isBold: false},
        {where: "SlotTooltip name", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: body, isBold: false},
        {where: "InspectTooltipLayer text", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: body, isBold: false},
        {where: "NoteTooltipLayer text", fill: Theme.PANEL_TINT_TEXT, background: face, fontSize: body, isBold: false},
        {where: "NoteTooltipLayer author", fill: Theme.PANEL_BORDER, background: face, fontSize: body, isBold: false},
        {where: "panelButton add slot label", fill: Theme.MUTED_TEXT, background: well, fontSize: PanelButton.BUTTON_FONT_SIZE, isBold: true},
        {where: "panelButton label (disabled)", fill: Theme.DISABLED_TEXT, background: Theme.DISABLED_FILL, fontSize: PanelButton.BUTTON_FONT_SIZE, isBold: true},
    ];
    // Body text sits on every surface a panel nests: frame, well and slot.
    for (const [surfaceName, background] of [["frame", face], ["well", well], ["slot", slot]]) {
        entries.push({where: `PanelText body on a ${surfaceName}`, fill: Theme.PANEL_TINT_TEXT, background, fontSize: body, isBold: false});
        entries.push({where: `PanelText muted on a ${surfaceName}`, fill: Theme.MUTED_TEXT, background, fontSize: body, isBold: false});
        entries.push({where: `PanelText caption on a ${surfaceName}`, fill: Theme.MUTED_TEXT, background, fontSize: 12, isBold: false});
        entries.push({where: `InspectContent worker row (staffed) on a ${surfaceName}`, fill: Theme.WORKER_OK_TEXT, background, fontSize: 15, isBold: true});
        entries.push({where: `InspectContent worker row (missing) on a ${surfaceName}`, fill: Theme.WORKER_MISSING_TEXT, background, fontSize: 15, isBold: true});
    }
    for (const [tile, background] of [["resting", slot], ["hovered", well]]) {
        entries.push({where: `ToolbarLayer label (${tile})`, fill: Theme.PANEL_TINT_TEXT, background, fontSize: Toolbar.TOOL_LABEL_SIZE, isBold: false});
    }
    for (const style of Object.values(PanelButton.ButtonStyle)) {
        const colors = PanelButton.getButtonColorsByStyle(style);
        entries.push({where: `panelButton label (style ${style})`, fill: colors.text, background: colors.face, fontSize: PanelButton.BUTTON_FONT_SIZE, isBold: true});
        entries.push({where: `panelButton label (style ${style}, hovered)`, fill: colors.text, background: colors.hoverFace, fontSize: PanelButton.BUTTON_FONT_SIZE, isBold: true});
    }
    return entries;
}

// pixi Text constructions per file, so a new one has to be classified before this suite passes:
// checked here, or listed as drawn over the world.
const CHECKED_TEXTS = {
    "src/client/hud/AbstractEdgeBarLayer.js": 1,
    "src/client/hud/ConfirmDialogLayer.js": 2,
    "src/client/hud/CounterListLayer.js": 1,
    "src/client/hud/HoverTooltip.js": 1,
    "src/client/hud/IconPicker.js": 1,
    "src/client/hud/InspectContent.js": 1,
    "src/client/hud/InspectProgressBar.js": 1,
    "src/client/hud/NoticeLayer.js": 1,
    "src/client/hud/PanelText.js": 2,
    "src/client/hud/StatusMessageLayer.js": 1,
    "src/client/hud/TextInput.js": 2,
    "src/client/hud/ToolbarLayer.js": 4,
    "src/client/hud/UIPanel.js": 1,
    "src/client/hud/VersionWatermarkLayer.js": 1,
    "src/client/hud/panelButton.js": 2,
    "src/mods/notes/client/NoteTooltipLayer.js": 2,
};
const UNCHECKED_TEXTS = {
    "src/client/layers/ChunkClaimsDrawLayer.js": 1,
    // A splat floats over whatever the player built under it, and carries its own black outline.
    "src/client/layers/HitsplatLayer.js": 1,
    "src/client/layers/WorkerDebugLayer.js": 1,
    "src/mods/cursor-sync/client/RemoteCursorsDrawLayer.js": 1,
    "src/mods/fluids/client/NetworkDebugDrawLayer.js": 1,
};

/**
 * The ratio a reader gets: a translucent glyph fades into its background. A text stroke earns no
 * credit - a 1px outline is a halo around the glyph, not a background the glyph is read against.
 * @param {object} entry
 * @returns {number}
 */
function effectiveRatio(entry) {
    let fill = entry.fill;
    if (entry.alpha !== undefined) {
        fill = composited(fill, entry.alpha, entry.background);
    }
    return contrastRatio(fill, entry.background);
}

for (const {themeId, level} of THEME_LEVELS) {
    test(`every HUD text meets WCAG ${level} in the ${THEME_NAMES[themeId]} theme`, () => {
        Theme.applyTheme(themeId);
        const failures = [];
        for (const entry of themedTexts()) {
            const ratio = effectiveRatio(entry);
            const required = requiredRatio(entry.fontSize, entry.isBold, level);
            if (ratio < required) {
                failures.push(
                    `${entry.where}: #${entry.fill.toString(16).padStart(6, "0")} on `
                    + `#${entry.background.toString(16).padStart(6, "0")} is ${ratio.toFixed(2)}:1, needs ${required}:1`
                );
            }
        }
        Theme.applyTheme(THEME_DEFAULT);
        assert.deepEqual(failures, [], `\n${failures.join("\n")}\n`);
    });
}

for (const {themeId, level, graphicRatio} of THEME_LEVELS) {
    test(`every art color meets its contrast in the ${THEME_NAMES[themeId]} theme`, () => {
        const failures = [];
        for (const entry of themedArt()) {
            const color = entry.color.getColorByThemeId(themeId);
            const background = entry.background.getColorByThemeId(themeId);
            const ratio = contrastRatio(color, background);
            let required = graphicRatio;
            if (entry.fontSize !== undefined) {
                required = requiredRatio(entry.fontSize, false, level);
            }
            if (ratio < required) {
                failures.push(`${entry.where}: is ${ratio.toFixed(2)}:1, needs ${required}:1`);
            }
        }
        assert.deepEqual(failures, [], `\n${failures.join("\n")}\n`);
    });
}

for (const {themeId, graphicRatio} of THEME_LEVELS) {
    test(`every HUD icon and line meets ${graphicRatio}:1 in the ${THEME_NAMES[themeId]} theme`, () => {
        Theme.applyTheme(themeId);
        const failures = [];
        for (const entry of themedGraphics(themeId)) {
            const ratio = contrastRatio(entry.color, entry.background);
            if (ratio < graphicRatio) {
                failures.push(`${entry.where}: is ${ratio.toFixed(2)}:1, needs ${graphicRatio}:1`);
            }
        }
        Theme.applyTheme(THEME_DEFAULT);
        assert.deepEqual(failures, [], `\n${failures.join("\n")}\n`);
    });
}

test("every themed art color in the client is classified for contrast", () => {
    const found = {};
    const paths = [sourceFiles("src/client"), sourceFiles("src/mods"), [PALETTE_SOURCE]].flat();
    for (const path of paths) {
        const count = readFileSync(path, "utf8").split("new ThemedColor(").length - 1;
        if (count > 0) {
            found[path] = count;
        }
    }
    assert.deepEqual(found, ART_COLORS);
});

test("every theme defines every themed color", () => {
    const names = Array.from(Theme.themedColorNames()).sort();
    for (const {themeId} of THEME_LEVELS) {
        assert.deepEqual(Object.keys(Theme.palette(themeId)).sort(), names, THEME_NAMES[themeId]);
    }
    assert.equal(THEME_LEVELS.length, THEME_NAMES.length, "a theme was added without a contrast level");
});

test("every pixi Text in the client is either contrast-checked or drawn over the world", () => {
    const found = {};
    for (const path of sourceFiles("src/client").concat(sourceFiles("src/mods"))) {
        const count = readFileSync(path, "utf8").split("new Text(").length - 1;
        if (count > 0) {
            found[path] = count;
        }
    }
    assert.deepEqual(found, {...CHECKED_TEXTS, ...UNCHECKED_TEXTS});
});

/**
 * @param {string} directory
 * @returns {string[]} every .js file under it, recursively
 */
function sourceFiles(directory) {
    const paths = [];
    for (const entry of readdirSync(directory)) {
        const path = `${directory}/${entry}`;
        if (statSync(path).isDirectory()) {
            for (const file of sourceFiles(path)) {
                paths.push(file);
            }
        }
        else if (entry.endsWith(".js")) {
            paths.push(path);
        }
    }
    return paths;
}
