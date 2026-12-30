// Mod SDK — client-only surface.
//
// Re-exports `@/sdk/common.js` plus the browser-only pieces a client mod needs; sim-side mod
// files import from common.js, rendering/input files import from here.
//
// A declaration-only mod needs nothing from this file: the client derives a draw layer, ghost,
// and tool per ObjectType automatically. AbstractClientMod is only for bespoke rendering/input.

// Everything from the engine-agnostic SDK is available here too.
export * from "@/sdk/common.js";

// The optional client part of a ModPackage: draw layers, tools, and input hooks.
export {AbstractClientMod} from "@/client/AbstractClientMod.js";

// The schematic art a client mod draws: its textures, its symbol icons, and the shared look.
export {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
export {SymbolIconEntry} from "@/client/schematic/SymbolIconEntry.js";
export {ResourceIconEntry} from "@/client/schematic/ResourceIconEntry.js";
export {strokeSignalPin, SIGNAL_PIN_DOT_RADIUS, getIconTextureNameByType, getToolIconTextureName} from "@/client/schematic/objectSymbols.js";
export {strokePolyline, strokeCircle, strokeZigzag} from "@/client/schematic/iconStrokes.js";
export {createButtonGlyphTextureEntry} from "@/client/schematic/hudGlyphs.js";
export {strokeText, measureStrokeText, TextAlign} from "@/client/schematic/strokeFont.js";
export {getHollowTextureNameByTextureName} from "@/client/schematic/itemGlyphs.js";
export * from "@/client/schematic/schematicStyle.js";
export {getLaneOffsetBySide, LANE_LIFT} from "@/client/layers/LanePath.js";

// Base class for a Pixi layer that reacts to game events.
export {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
// `AbstractChunkedDrawLayer` adds per-chunk grouping: ChunkNode roots mounted by viewport,
// one-pass stale-chunk rebuilds, and the map-mode sprite/geometry swap.
export {AbstractChunkedDrawLayer} from "@/client/layers/AbstractChunkedDrawLayer.js";

// Debug overlays: visible only in debug mode, repainted lazily via markStale.
export {AbstractDebugDrawLayer} from "@/client/layers/AbstractDebugDrawLayer.js";
// Derived-default renderer for a placed object type, driven by the shared cache.
export {
    ObjectDrawLayer,
    LINE_HOVER_REACH,
    traceMapLine,
    getBoldTextureName,
    getContinuedTextureName,
    getWashedColor,
    getDistanceToSegment,
    isPointOnLine,
} from "@/client/layers/ObjectDrawLayer.js";
// The `data` payload of a derived-type cache entry ({type, direction}).
export {ObjectClientEntry} from "@/client/state/ObjectsState.js";
// Placed art as one mesh: collect arts from `layer.stampCache` into a batch, then draw it.
export {StampBatch, StampMesh} from "@/client/stamps/StampMesh.js";
// One art on its own, for a ghost or an icon.
export {StampSprite} from "@/client/stamps/StampSprite.js";
// The single shared item layer; mods that compute item positions (belts) drive it via
// `client.itemLayer`. PORT_SPRITE_KEY namespaces resting output port item sprites.
export {ItemDrawLayer} from "@/client/layers/ItemDrawLayer.js";
export {PORT_SPRITE_KEY} from "@/client/layers/PortItemDrawLayer.js";
export {PlacementBlockEntry} from "@/client/input/PlacementBlockEntry.js";
// The derived-default placement-preview ghost (single sprite + center-lock); paired with ObjectTool.
export {ObjectGhostLayer, ObjectPlacement} from "@/client/layers/ObjectGhostLayer.js";
// What the active tool previews (`client.toolPreview`), for a mod mirroring it.
export {ToolPreviewCache, SelectionPreviewEntry} from "@/client/state/ToolPreviewCache.js";

// Same framed-panel toolkit the core Friends/Inspect panels use, for a mod-contributed HUD panel.
export {UIPanel, ManagedPanel, PANEL_SCREEN_MARGIN} from "@/client/hud/UIPanel.js";
export {buildPanelButton, buildIconButton, buildToggleRow, buildDeleteButton, buildAddSlotButton, ButtonStyle} from "@/client/hud/panelButton.js";
export {BUTTON_HEIGHT} from "@/client/hud/UiScale.js";
export {PANEL_TINT, PANEL_TITLE_TEXT, PANEL_TEXT, ACTIVE_ACCENT, PANEL_TINT_TEXT, PANEL_BORDER, SUCCESS_TEXT, scaleColor} from "@/client/Theme.js";
// The stroke width of the core HUD glyphs, for a mod's own button icon.
// An always-visible top-right circular button; a subclass paints its glyph and picks its slot.
export {CircleButtonLayer} from "@/client/hud/CircleButtonLayer.js";
// A curved line from a HUD panel to the tile it targets (used by the core Inspect panel).
export {rectEdgePoint, drawPanelConnector, CONNECTOR_PANEL_INSET} from "@/client/hud/PanelConnector.js";
// Declarative panel-body builder (header/text/row/scrollSection) for use with UIPanel.managed.
export {PanelStack, PanelRowDescriptor, SWATCH_SIZE} from "@/client/hud/PanelStack.js";
export {PanelRow, ROW_HEIGHT, ROW_GAP, ROW_INDENT} from "@/client/hud/PanelRow.js";
export {HudLayer} from "@/client/hud/HudLayer.js";
// A scrollable grid of tappable icons (items, marker glyphs); scales to hundreds of entries.
export {IconPicker, IconPickerEntry} from "@/client/hud/IconPicker.js";
export {panelText, TextRole, PANEL_TEXT_SIZE} from "@/client/hud/PanelText.js";

// One button a client mod offers on another player (playerActions hook), e.g. on a selected chunk's owner.
export {PlayerAction} from "@/client/hud/PlayerAction.js";
// One counter's look in the core top-left counter list (client.hud.counterListLayer).
export {CounterEntry} from "@/client/hud/CounterListLayer.js";
// A hovered target's `tooltipContent` beside it after a dwell (the core counter list's tooltip).
export {HoverTooltip, TooltipSide, TooltipContent, TooltipRowEntry} from "@/client/hud/HoverTooltip.js";
// Base for a tooltip box anchored beside a world point, with its shared metrics.
export {
    AbstractTooltipLayer,
    TOOLTIP_HOVER_DELAY_MS,
    TOOLTIP_PADDING,
    TOOLTIP_SCREEN_MARGIN,
} from "@/client/hud/AbstractTooltipLayer.js";
// Single-line text field: a DOM input overlaid on a themed pixi box, swallowing game hotkeys while focused.
export {TextInput} from "@/client/hud/TextInput.js";
export {ConnectedPanelLayer} from "@/client/hud/ConnectedPanelLayer.js";
// Masked, scrollable viewport with a draggable thumb, for a scroll region outside PanelStack.scrollSection.
export {ScrollView} from "@/client/hud/ScrollView.js";

// Declarative settings-menu controls, returned from a client mod's settingsCategories hook.
export {AbstractSettingControl} from "@/client/hud/AbstractSettingControl.js";
export {AbstractPlayerSettingControl} from "@/client/hud/AbstractPlayerSettingControl.js";
export {SettingCategory} from "@/client/hud/SettingCategory.js";
export {PlayerSettingToggle} from "@/client/hud/PlayerSettingToggle.js";
export {PlayerSettingChoice} from "@/client/hud/PlayerSettingChoice.js";
export {DeviceSettingToggle} from "@/client/hud/DeviceSettingToggle.js";
export {DeviceSettingSlider} from "@/client/hud/DeviceSettingSlider.js";
export {default as DeviceSettings} from "@/client/state/DeviceSettings.js";

// Base class for a placement/interaction tool shown in the toolbar.
export {AbstractTool, ToolActionEntry} from "@/client/input/AbstractTool.js";
// The blocked reasons a bespoke tool returns from its own placement rules, phrased like the core tools'.
export {
    BLOCKED_REASON_CANNOT_BUILD_HERE,
    BLOCKED_REASON_OCCUPIED,
    BLOCKED_REASON_CROSSES_CHUNK,
    BLOCKED_REASON_NO_ROOM,
} from "@/client/input/placementBlockedReasons.js";
// A line drawn between two clicks: the ways it may run, its placement as one action, and the base
// tools drawing it and selecting its segments.
export {collectLineRoutes, getCrossAxis, getPointAlong, getStepDirection, getTilesBetween} from "@/client/input/lineRoutes.js";
export {buildLinePlacement, showLinePlacement} from "@/client/input/linePlacement.js";
export {AbstractLineTool, LOOSE_END_REACH, getNearestSide} from "@/client/input/AbstractLineTool.js";
export {AbstractLineSelectionTool, LineAnchorEntry, getAxisByPoint} from "@/client/input/AbstractLineSelectionTool.js";
export {AbstractLineGhostLayer} from "@/client/layers/AbstractLineGhostLayer.js";
// The same for a JoinedLineObjectType, whole but for its selection tool's id.
export {JoinedLineTool} from "@/client/input/JoinedLineTool.js";
export {JoinedLineSelectionTool} from "@/client/input/JoinedLineSelectionTool.js";
export {JoinedLineGhostLayer} from "@/client/layers/JoinedLineGhostLayer.js";
// The derived-default tap-to-place tool (with center-lock); knobs come from the type's PlacementRule.
export {ObjectTool} from "@/client/input/ObjectTool.js";
// The shared pointer singleton; ghost layers read `currentX`/`currentY` (world coordinates) to float on the cursor.
export {default as Mouse} from "@/client/input/Mouse.js";

// A page-lifetime repeating timer, so a mod's heartbeat never names a page global.
export {startHeartbeat, startDelay} from "@/client/timers.js";

// Singleton tracking window focus + tab visibility as one `focused` boolean.
export {default as WindowFocus} from "@/client/WindowFocus.js";

// Haptic (rumble) feedback for touch devices; a no-op where unavailable.
export {default as Haptics} from "@/client/Haptics.js";

// One inspect-hover highlight (an object outlined at a tile), returned in arrays from a mod's onInspect.
export {InspectHighlightSprite} from "@/client/layers/InspectHighlightSprite.js";

// The shared plain-data state tree (`client.cache`); namespaces register schema/writer/view via
// `client.cache.register(name, schema, writer, view)`, reached via cache.writer(name)/cache.view(name).
export {ClientCache, AbstractCacheWriter, AbstractCacheView, schemaScalar, schemaMap, schemaSet} from "@/client/state/ClientCache.js";
// The core namespaces' views, for typing and the static helpers.
export {ChunkClaimsView} from "@/client/state/ChunkClaimsState.js";
export {PlayerSettingsView, GameSettingsView} from "@/client/state/SettingsState.js";
// The core namespaces' writers + schemas, for composing a standalone cache in a mod spec.
export {ChunkClaimsWriter, CHUNK_CLAIMS_SCHEMA} from "@/client/state/ChunkClaimsState.js";
export {PlayerSettingsWriter, PLAYER_SETTINGS_SCHEMA} from "@/client/state/SettingsState.js";
export {WorkerAssignmentsView} from "@/client/state/WorkerAssignmentsState.js";
// The sim clock as the server last reported it: `client.cache.view("clock").tick()`, updated by the
// per-tick heartbeat, or subscribe to "clock.tick".
export {ClockView, ClockWriter, CLOCK_SCHEMA} from "@/client/state/ClockState.js";
export {OverworldView} from "@/client/state/OverworldState.js";

// The objects namespace's view doubles as the shared cross-mod spatial index; reached via
// `client.objects` and injected into draw layers as `this.cache`.
export {ObjectsView, CacheEntry, ObjectPreviewEntry, PlacementPreviewView} from "@/client/state/ObjectsState.js";


// `TILE_SIZE` is a tile's size in pixels; the snap helpers round pixel coordinates to tile/chunk boundaries.
export {TILE_SIZE, snapToTile, snapToChunk} from "@/client/constants.js";
// Whether the client is in mobile (touch) mode, for a mod branching on the gesture vocabulary.
export {default as Mobile} from "@/client/Mobile.js";

// The zoom-driven view mode (world sprites / map geometry / baked overworld).
export {ViewMode} from "@/client/constants.js";

// The shared UI font, for debug/overlay labels.
export {GAME_FONT} from "@/client/constants.js";

// Compares a layer's mounted chunks against the visible set handed to `tick`.
export {isSameChunkSet} from "@/client/constants.js";

// Groups a chunk's sprites and pooled map geometry under one mountable root.
export {ChunkNode} from "@/client/layers/ChunkNode.js";

// Convenience wrappers for drawing onto a Pixi Graphics object.
export {drawLine, drawRect, drawCircle} from "@/client/layers/pixiUtils.js";

// `DEBUG_COLOR(n)` maps a numeric id to a stable color from a fixed debug palette.
export {DEBUG_COLOR} from "@/client/Theme.js";

// Stable per-player accent color (also used for claim borders).
export {claimColor} from "@/client/Theme.js";

// Shared placement-ghost palette + center-lock target-tile marker, for tool ghost layers.
export {
    GHOST_TINT,
    GHOST_ALPHA,
    GHOST_BLOCKED_TINT,
    GHOST_BLOCKED_ALPHA,
    OVERWRITE_TILE_COLOR,
    TARGET_TILE_COLOR,
    TARGET_TILE_FILL_ALPHA,
    TARGET_TILE_BORDER_WIDTH,
} from "@/client/Theme.js";

// Shared animation clock: frames named "<base>/0" up, indexed modulo the sequence's own length
// (8 or 16); currentAnimationFrame() keeps all mods in lockstep.
export {currentAnimationFrame} from "@/client/layers/animation.js";

// Scalar tween + easing curves, and display-object pooling for layers that churn sprites.
export {Tween, linear, easeOutBack, easeInCubic} from "@/client/layers/Tween.js";
export {DisplayPool} from "@/client/layers/DisplayPool.js";
export {KeyedDisplayPool} from "@/client/layers/KeyedDisplayPool.js";

// Passed through so mods share the engine's single Pixi instance (multiple copies break rendering).
export {Graphics, Rectangle, Sprite, Text, Texture, Container} from "pixi.js";
