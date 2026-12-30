import {collectDrawnTextures, collectWorldArt} from "@/client/schematic/SchematicArt.js";
import {installDrawnTextures, repaintDrawnTextures} from "@/client/schematic/drawnAtlas.js";
import {StampCache} from "@/client/stamps/StampCache.js";
import {PAPER} from "@/common/schematicPalette.js";
import {coreTextureAtlases} from "@/client/CoreTextures/assets.js";
import {TextureCache} from "@/client/layers/TextureCache.js";
import {DrawLayerRegistry} from "@/client/layers/DrawLayerRegistry.js";
import {EraserTool} from "@/client/input/EraserTool.js";
import {AbstractSelectionTool} from "@/client/input/AbstractSelectionTool.js";
import {CopyTool} from "@/client/input/CopyTool.js";
import {CutTool} from "@/client/input/CutTool.js";
import {UndoCache} from "@/client/state/UndoCache.js";
import {BlueprintHistoryCache} from "@/client/state/BlueprintHistoryCache.js";
import {BlueprintTool} from "@/client/input/BlueprintTool.js";
import {ToolPreviewCache} from "@/client/state/ToolPreviewCache.js";
import {SetInspectedObjectsMessage} from "@/common/CoreMessages.js";
import {SetPlayerSettingMessage, SetPlayerSettingsToolOrderMessage} from "@/common/PlayerMessages.js";
import {ChunkClaimsDrawLayer} from "@/client/layers/ChunkClaimsDrawLayer.js";
import {ChunkSubscription} from "@/client/ChunkSubscription.js";
import {EventQueue} from "@/client/EventQueue.js";
import {Camera} from "@/client/Camera.js";
import {CenterLockMode} from "@/client/CenterLockMode.js";
import {ViewModeController} from "@/client/ViewModeController.js";
import {SettingsMenu} from "@/client/SettingsMenu.js";
import {Hud} from "@/client/Hud.js";
import {ClientCache} from "@/client/state/ClientCache.js";
import {CHUNK_CLAIMS_SCHEMA, ChunkClaimsWriter, ChunkClaimsView} from "@/client/state/ChunkClaimsState.js";
import {PLACEMENT_LIMITS_SCHEMA, PlacementLimitsWriter, PlacementLimitsView} from "@/client/state/PlacementLimitsState.js";
import {PLAYERS_SCHEMA, PlayersWriter, PlayersView} from "@/client/state/PlayersState.js";
import {PLAYER_SETTINGS_SCHEMA, GAME_SETTINGS_SCHEMA, PlayerSettingsWriter, GameSettingsWriter, PlayerSettingsView, GameSettingsView} from "@/client/state/SettingsState.js";
import {WORKER_ASSIGNMENTS_SCHEMA, WorkerAssignmentsWriter, WorkerAssignmentsView} from "@/client/state/WorkerAssignmentsState.js";
import {METRICS_SCHEMA, MetricsWriter, MetricsView} from "@/client/state/MetricsState.js";
import {CLOCK_SCHEMA, ClockWriter, ClockView} from "@/client/state/ClockState.js";
import {OBJECTS_SCHEMA, ObjectsWriter} from "@/client/state/ObjectsState.js";
import {INSPECT_SCHEMA, InspectWriter, InspectView} from "@/client/state/InspectState.js";
import {PlacementBlockEntry} from "@/client/input/PlacementBlockEntry.js";
import {Direction, GameSettingsKey} from "@/common/constants.js";
import {chunkKeyAt} from "@/common/util.js";
import {OVERWORLD_SCHEMA, OverworldWriter, OverworldView} from "@/client/state/OverworldState.js";
import {OverworldDrawLayer} from "@/client/layers/OverworldDrawLayer.js";
import {OverworldGridDrawLayer} from "@/client/layers/OverworldGridDrawLayer.js";
import {GridDrawLayer} from "@/client/layers/GridDrawLayer.js";
import {ResourcePatchDrawLayer} from "@/client/layers/ResourcePatchDrawLayer.js";
import {ResourcePatchIndex} from "@/common/ResourcePatchIndex.js";
import {WorldNoise} from "@/common/WorldNoise.js";
import {DotGridLayer} from "@/client/layers/DotGridLayer.js";
import {LineHaloLayer} from "@/client/layers/LineHaloLayer.js";
import {LineDragArrowLayer} from "@/client/layers/LineDragArrowLayer.js";
import {PlacementFeedbackLayer} from "@/client/layers/PlacementFeedbackLayer.js";
import {MarqueeLayer} from "@/client/layers/MarqueeLayer.js";
import {BlueprintGhostLayer} from "@/client/layers/BlueprintGhostLayer.js";
import {InspectLayer} from "@/client/layers/InspectLayer.js";
import {ItemInspectLayer} from "@/client/layers/ItemInspectLayer.js";
import {ObjectsView} from "@/client/state/ObjectsState.js";
import {ObjectDrawLayer, isPointOnLine} from "@/client/layers/ObjectDrawLayer.js";
import Mouse from "@/client/input/Mouse.js";
import {ObjectGhostLayer} from "@/client/layers/ObjectGhostLayer.js";
import {ObjectTool} from "@/client/input/ObjectTool.js";
import {InspectHighlightSprite} from "@/client/layers/InspectHighlightSprite.js";
import {LaneItemDrawLayer} from "@/client/layers/LaneItemDrawLayer.js";
import {ItemDrawLayer} from "@/client/layers/ItemDrawLayer.js";
import {PortItemDrawLayer} from "@/client/layers/PortItemDrawLayer.js";
import {HitsplatLayer} from "@/client/layers/HitsplatLayer.js";
import {BLOCKED_TILE_COLOR, onThemeChange} from "@/client/Theme.js";
import {BLOCKED_REASON_CANNOT_BUILD_HERE, getLimitReachedReason} from "@/client/input/placementBlockedReasons.js";
import {ProductBadgeLayer} from "@/client/layers/ProductBadgeLayer.js";
import {WorkerDrawLayer} from "@/client/layers/WorkerDrawLayer.js";
import {WorkerDebugLayer} from "@/client/layers/WorkerDebugLayer.js";
import {WorkerBadgeLayer} from "@/client/layers/WorkerBadgeLayer.js";
import {ChunkSelectionLayer} from "@/client/layers/ChunkSelectionLayer.js";
import {ClaimFrontierDrawLayer} from "@/client/layers/ClaimFrontierDrawLayer.js";
import {ClaimSelectionMode} from "@/client/input/ClaimSelectionMode.js";
import {SettleMode} from "@/client/input/SettleMode.js";
import {ChunkCursor} from "@/client/input/ChunkCursor.js";
import {KeybindingCache} from "@/client/input/KeybindingCache.js";
import {advanceAnimationFrame} from "@/client/layers/animation.js";
import {
    SESSION_STATUS_CONNECTED, SESSION_STATUS_RECONNECTING, SESSION_STATUS_SERVER_SHUTDOWN, SESSION_STATUS_SUPERSEDED,
    SESSION_STATUS_REJECTED,
} from "@/client/RemoteSession.js";
import {ClaimResult, ClaimResultEvent} from "@/common/ClaimEvents.js";
import {UnclaimChunkMessage} from "@/common/ClaimMessages.js";

/**
 * The derived client surface of one object type: its draw layer, placement ghost, and tool. Built by
 * the client for every type with a behavior; each piece comes from the type's create* hook or the
 * derived default.
 */
class ObjectTypeClientBundle {

    /**
     * @param {ObjectType} type
     * @param {AbstractDrawLayer} drawLayer
     * @param {AbstractDrawLayer} ghostLayer
     * @param {AbstractTool} tool
     */
    constructor(type, drawLayer, ghostLayer, tool) {
        this.type = type;
        this.drawLayer = drawLayer;
        this.ghostLayer = ghostLayer;
        this.tool = tool;
    }
}

/**
 * Shared placement facing for orientable tools, held under the Client so it carries
 * over across tool switches.
 */
class ToolFacingCache {

    constructor() {
        this._direction = Direction.UP;
    }

    /**
     * @returns {Direction}
     */
    get direction() {
        return this._direction;
    }

    /**
     * @param {Direction} direction
     */
    set direction(direction) {
        this._direction = direction;
    }

    /**
     * Rotates the facing by `rotation` clockwise quarter-turns.
     * @param {number} rotation
     * @returns {void}
     */
    rotate(rotation) {
        this._direction = Direction.rotate(this._direction, rotation);
    }

    /**
     * Flips the facing 180°.
     * @returns {void}
     */
    invert() {
        this._direction = Direction.invert(this._direction);
    }
}

// Ground items draw over the surface belts (10) and under the objects (20); elevated items over
// the elevated belts (25).
const ITEM_LAYER_INDEX = 15;
const ELEVATED_ITEM_LAYER_INDEX = 26;
const LINE_HALO_LAYER_INDEX = 8;
const ELEVATED_LINE_HALO_LAYER_INDEX = 24;

// Rejection notices per ClaimResult; OK stays silent (the border appearing is the feedback).
const CLAIM_RESULT_NOTICES = {
    [ClaimResult.CLAIM_RESULT_OWNED]: "That chunk is already claimed",
    [ClaimResult.CLAIM_RESULT_LIMIT]: "Chunk limit reached",
    [ClaimResult.CLAIM_RESULT_NOT_ADJACENT]: "New chunks must touch one of your claimed chunks",
    [ClaimResult.CLAIM_RESULT_NOT_OWNER]: "Not your chunk",
    [ClaimResult.CLAIM_RESULT_WOULD_SPLIT]: "Unclaiming this would split your claimed chunks",
};

/**
 * Routes a rejected claim/unclaim to a toast notice, except a non-empty unclaim, which opens
 * the destructive confirm dialog instead.
 */
class ClaimResultNotifier {

    /**
     * @param {Client} client
     */
    constructor(client) {
        this.client = client;
    }

    /**
     * @param {AbstractEvent} event
     * @returns {void}
     */
    onEvent(event) {
        if (!(event instanceof ClaimResultEvent)) {
            return;
        }
        if (event.result === ClaimResult.CLAIM_RESULT_NOT_EMPTY) {
            this.client.hud.confirmDialogLayer.open({
                title: "Unclaim chunk?",
                message: "This chunk still contains buildings. Unclaiming will permanently delete everything in it.",
                confirmLabel: "Delete and unclaim",
                onConfirm: () => this.client.sendMessage(new UnclaimChunkMessage(event.chunkKey, true)),
            });
            return;
        }
        const notice = CLAIM_RESULT_NOTICES[event.result];
        if (notice !== undefined) {
            this.client.hud.notify(notice);
        }
    }
}

export class Client {

    /**
     * @param {Application} app
     * @param {ClientViewport} viewport
     * @param {AbstractSession} session
     * @param {ModRegistry} modRegistry
     */
    constructor(app, viewport, session, modRegistry) {
        this.app = app;
        this.viewport = viewport;
        this.session = session;
        this.modRegistry = modRegistry;

        this.textureCache = new TextureCache();
        this.stampCache = new StampCache();
        this.drawLayerRegistry = new DrawLayerRegistry();
        this._buildStateCache();
        this.keybindings = new KeybindingCache(this);
        this._buildSharedWorldLayers();
        this._buildResourcePatches();
        this._buildTools();
        this.hud = new Hud(this);
        this.subscription = new ChunkSubscription(this.viewport, this.cache, this.session, this.hud.statusLayer);
        this.events = new EventQueue(this);
        this.camera = new Camera(this);
        this.centerLock = new CenterLockMode(this);
        this.viewMode = new ViewModeController(this);
        this.settingsMenu = new SettingsMenu(this);
        this._buildChunkLayers();
        this._buildModSurface();
        this._registerWorldLayers();
        this._buildInputModes();
    }

    /**
     * Registers every state namespace on the shared cache.
     * @private
     * @returns {void}
     */
    _buildStateCache() {
        // The shared plain-data state tree: every namespace registers schema + writer + view,
        // every event fans out to every writer, and readers subscribe by path or query the views.
        // The objects writer registers first so object state lands before any reader; mods
        // register their namespaces in init. The objects view doubles as the shared cross-mod
        // spatial index (`client.objects`), queried by tools/layers for tile lookups, placement
        // collision, and connection rendering.
        this.cache = new ClientCache();
        this.objects = new ObjectsView(this.modRegistry);
        this.cache.register("objects", OBJECTS_SCHEMA, new ObjectsWriter(this.modRegistry, this.cache), this.objects);
        this.cache.register("chunkClaims", CHUNK_CLAIMS_SCHEMA, new ChunkClaimsWriter(this.cache), new ChunkClaimsView());
        this.cache.register("players", PLAYERS_SCHEMA, new PlayersWriter(this.cache), new PlayersView());
        this.cache.register("gameSettings", GAME_SETTINGS_SCHEMA, new GameSettingsWriter(this.cache), new GameSettingsView());
        this.cache.register("playerSettings", PLAYER_SETTINGS_SCHEMA, new PlayerSettingsWriter(this.cache), new PlayerSettingsView());
        this.cache.register("workerAssignments", WORKER_ASSIGNMENTS_SCHEMA, new WorkerAssignmentsWriter(this.cache), new WorkerAssignmentsView());
        this.cache.register("overworld", OVERWORLD_SCHEMA, new OverworldWriter(this.cache), new OverworldView());
        this.cache.register("inspect", INSPECT_SCHEMA, new InspectWriter(this.cache), new InspectView());
        this.cache.register("metrics", METRICS_SCHEMA, new MetricsWriter(this.cache), new MetricsView());
        this.cache.register("clock", CLOCK_SCHEMA, new ClockWriter(this.cache), new ClockView());
        this.cache.register("placementLimits", PLACEMENT_LIMITS_SCHEMA, new PlacementLimitsWriter(this.modRegistry, this.cache), new PlacementLimitsView(this.modRegistry));
        // The open-menu set rides to the sim as the inspect subscription, whoever changes it.
        this.cache.subscribe("inspect.openObjects", () => this._sendSetInspectedObjects());
    }

    /**
     * Builds the resource patches over no seed, and rebuilds them on the one the game sends.
     * @private
     * @returns {void}
     */
    _buildResourcePatches() {
        /**
         * The resource patches under the world; patchless until the seed arrives.
         * @type {ResourcePatchIndex}
         */
        this.resourcePatches = new ResourcePatchIndex(new WorldNoise(0, []), []);
        this.resourcePatchLayer = new ResourcePatchDrawLayer(this.resourcePatches);
        this.cache.subscribe("gameSettings.values", (key, value) => {
            if (key === GameSettingsKey.SEED) {
                this.resourcePatches = new ResourcePatchIndex(new WorldNoise(value, this.modRegistry.noiseChannels), this.modRegistry.resourceTypes);
                this.resourcePatchLayer.setResourcePatches(this.resourcePatches);
            }
        });
    }

    /**
     * Builds the shared placement state tools read.
     * @private
     * @returns {void}
     */
    _buildTools() {
        // Built once: coreTools() must return the same instances every call so a toolbar rebuild
        // (reorder, resync) doesn't orphan an active core tool's identity.
        this.blueprints = new BlueprintHistoryCache(this.modRegistry, localStorage);
        this.undo = new UndoCache(this);
        this.toolPreview = new ToolPreviewCache();
        this.blueprintTool = new BlueprintTool(this);
        // Paste has no tile: copying or cutting switches to it.
        this.copyTool = new CopyTool(this);
        this.cutTool = new CutTool(this);
        this._coreTools = [new EraserTool(this), this.copyTool, this.cutTool];
        // Shared placement facing, so orientation persists across tool switches.
        this.toolRotation = new ToolFacingCache();
    }

    /**
     * Builds the world layers shared across mods (items, inspect, connections, workers).
     * @private
     * @returns {void}
     */
    _buildSharedWorldLayers() {
        // Items on and under the ground draw above the surface belts and under the objects and
        // their port pads; items riding elevated belts draw above those belts.
        this.itemLayer = new ItemDrawLayer(this.modRegistry.items, this.cache.view("clock"), ITEM_LAYER_INDEX);
        this.elevatedItemLayer = new ItemDrawLayer(this.modRegistry.items, this.cache.view("clock"), ELEVATED_ITEM_LAYER_INDEX);
        // Turns the core's lane feed into item sprites on the item layer of each item's level.
        this.laneItemLayer = new LaneItemDrawLayer(this.itemLayer, this.elevatedItemLayer);
        // The items resting in objects' output ports, from the port-item events.
        this.portItemLayer = new PortItemDrawLayer(this.itemLayer);
        // Shared hover-highlight layer, driven by mods' inspect hover.
        this.inspectLayer = new InspectLayer();
        // The hovered item's bracket, drawn between the items and the objects carrying them.
        this.itemInspectLayer = new ItemInspectLayer(this.itemLayer, this.elevatedItemLayer, this.inspectLayer);
        // Shared placement-feedback layer, driven by whichever tool is active.
        this.placementFeedbackLayer = new PlacementFeedbackLayer();
        // The band along the selected stretch of a line, one under the ground belts and one under the
        // elevated belts, and the arrow it drags by.
        this.lineHaloLayer = new LineHaloLayer(LINE_HALO_LAYER_INDEX);
        this.elevatedLineHaloLayer = new LineHaloLayer(ELEVATED_LINE_HALO_LAYER_INDEX);
        this.lineDragArrowLayer = new LineDragArrowLayer();
        // The copy tool's selection rectangle.
        this.marqueeLayer = new MarqueeLayer(this.placementFeedbackLayer);
        // The paste tool's ghost, one sprite per blueprint entry.
        this.blueprintGhostLayer = new BlueprintGhostLayer(this.modRegistry);
        // Commuting worker figures for manned machines, routed over the cached road tiles.
        this.workerLayer = new WorkerDrawLayer(this.cache);
        // Debug overlay: road components, attachments, and assignments; hidden outside debug mode.
        this.workerDebugLayer = new WorkerDebugLayer(this.cache);
        // Staffing dots over manned machines (one per consumed worker).
        this.workerBadgeLayer = new WorkerBadgeLayer(this.cache);
        // Floating text over the world
        this.hitsplatLayer = new HitsplatLayer();
        // The detailed overlay: the item each producer made last, centered over it; off by default.
        this.productBadgeLayer = new ProductBadgeLayer(this.modRegistry.items);
        // Chunk outlines always, tile lines with the detailed overlay.
        this.gridDrawLayer = new GridDrawLayer();
    }

    /**
     * Builds the chunk claim, selection and frontier layers.
     * @private
     * @returns {void}
     */
    _buildChunkLayers() {
        // Ownership borders for claimed chunks (map/overworld mode).
        this.chunkClaimsLayer = new ChunkClaimsDrawLayer(this.cache);
        this.drawLayerRegistry.add(this.chunkClaimsLayer);
        // Selected-chunk and hovered-chunk squares (map/overworld mode).
        this.chunkSelectionLayer = new ChunkSelectionLayer(this.cache.view("chunkClaims"));
        this.drawLayerRegistry.add(this.chunkSelectionLayer);
        // Dashed claim-frontier squares while claim selection mode is on.
        this.claimFrontierLayer = new ClaimFrontierDrawLayer(this.cache);
        this.drawLayerRegistry.add(this.claimFrontierLayer);
    }

    /**
     * Builds the per-type client bundles, then lets every client mod set itself up.
     * @private
     * @returns {void}
     */
    _buildModSurface() {
        // The derived client surface (draw layer + ghost + tool) of every behavior-driven type;
        // bespokeClient types (belts) bring their own through their client mod.
        this.bundles = this._buildBundles();
        // The line-drawn object whose line hover draws bold, and the bundle whose layer draws it.
        this._boldBundle = null;
        this._boldEntry = null;
        for (const bundle of this.bundles) {
            this.drawLayerRegistry.add(bundle.drawLayer);
            this.drawLayerRegistry.add(bundle.ghostLayer);
        }
        for (const mod of this.modRegistry.clientMods) {
            mod.init(this);
        }
        // Built once, same as _coreTools: a toolbar rebuild (reorder, resync) must never orphan a
        // bespoke mod tool's identity by reallocating it.
        this._bespokeModTools = this.modRegistry.clientMods.flatMap(mod => mod.tools(this));
        for (const layer of this.modRegistry.clientMods.flatMap(mod => mod.drawLayers(this))) {
            this.drawLayerRegistry.add(layer);
        }
        // Screen-space HUD layers (unlike drawLayers, mounted straight onto app.stage in init()).
        this.hud.addModLayers(this.modRegistry.clientMods.flatMap(mod => mod.hudLayers(this)));
    }

    /**
     * Registers the remaining world layers, then binds every layer to the cache.
     * @private
     * @returns {void}
     */
    _registerWorldLayers() {
        // The overworld renderer, active below the overworld zoom threshold.
        this.overworldLayer = new OverworldDrawLayer(this.modRegistry, this.cache);
        this.drawLayerRegistry.add(this.overworldLayer);
        this.drawLayerRegistry.add(new OverworldGridDrawLayer());
        this.drawLayerRegistry.add(new DotGridLayer());
        this.drawLayerRegistry.add(this.gridDrawLayer);
        this.drawLayerRegistry.add(this.resourcePatchLayer);
        this.drawLayerRegistry.add(this.placementFeedbackLayer);
        this.drawLayerRegistry.add(this.lineHaloLayer);
        this.drawLayerRegistry.add(this.elevatedLineHaloLayer);
        this.drawLayerRegistry.add(this.lineDragArrowLayer);
        this.drawLayerRegistry.add(this.marqueeLayer);
        this.drawLayerRegistry.add(this.blueprintGhostLayer);
        this.drawLayerRegistry.add(this.inspectLayer);
        this.drawLayerRegistry.add(this.itemInspectLayer);
        this.drawLayerRegistry.add(this.itemLayer);
        this.drawLayerRegistry.add(this.elevatedItemLayer);
        this.drawLayerRegistry.add(this.laneItemLayer);
        this.drawLayerRegistry.add(this.portItemLayer);
        this.drawLayerRegistry.add(this.workerLayer);
        this.drawLayerRegistry.add(this.workerDebugLayer);
        this.drawLayerRegistry.add(this.workerBadgeLayer);
        this.drawLayerRegistry.add(this.hitsplatLayer);
        this.drawLayerRegistry.add(this.productBadgeLayer);

        // One bind per layer: sets the shared cache and registers whichever cache hooks the layer
        // overrides — before init, since cache writes can arrive while textures load.
        for (const layer of this.drawLayerRegistry.layers) {
            layer.bindCache(this.objects);
        }
    }

    /**
     * Builds the chunk-picking input modes and the claim feedback that listens with them.
     * @private
     * @returns {void}
     */
    _buildInputModes() {
        // The selected chunk, shared by the chunk-picking modes below.
        this.chunkCursor = new ChunkCursor(this);
        // Chunk administration input mode controller.
        this.claimSelection = new ClaimSelectionMode(this);
        this.events.onEvent(event => this.claimSelection.onEvent(event));
        // The first-claim flow, owning the state before the player holds any chunk.
        this.settleFlow = new SettleMode(this);
        this.events.onEvent(event => this.settleFlow.onEvent(event));
        // Toast/confirm-dialog feedback for claim/unclaim rejections.
        this.claimResultFeedback = new ClaimResultNotifier(this);
        this.events.onEvent(event => this.claimResultFeedback.onEvent(event));
        this.events.onEvent(event => this.hud.friendsPanelLayer.onEvent(event));
    }

    /**
     * Reacts to the remote session's connection status; local sessions never call this. Shows a
     * persistent status message while down, clears it and resyncs once reconnected.
     * @param {string} status
     * @returns {void}
     */
    onConnectionStatusChange(status) {
        if (status === SESSION_STATUS_RECONNECTING) {
            this.hud.statusLayer.setOverride("Reconnecting…");
        } else if (status === SESSION_STATUS_SERVER_SHUTDOWN) {
            this.hud.statusLayer.setOverride("Server is restarting…");
        } else if (status === SESSION_STATUS_SUPERSEDED) {
            this.hud.statusLayer.setOverride("Signed in on another device");
        } else if (status === SESSION_STATUS_REJECTED) {
            this.hud.statusLayer.setOverride("Could not reconnect. Refresh the page");
        } else if (status === SESSION_STATUS_CONNECTED) {
            this.hud.statusLayer.clearOverride();
            this._resync();
        }
    }

    /**
     * Wipes the stale cache and re-requests the current viewport/overworld data after a
     * reconnect: the server has no memory of this connection's old subscriptions.
     * @private
     * @returns {void}
     */
    _resync() {
        this.cache.reset();
        this.hud.statusLayer.reset();
        this.subscription.resync();
        this.hud.notify("Reconnected");
    }

    /**
     * Mirrors the sim's placement gate for the chunk under a tile; tools route their
     * ghost/placement checks through here.
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    canBuildAt(tileX, tileY) {
        return this.cache.view("chunkClaims").canBuildIn(chunkKeyAt(tileX, tileY));
    }

    /**
     * Mirrors the sim's placement limit gate: whether the own player may place no more of the type.
     * @param {ObjectType} type
     * @returns {boolean}
     */
    isPlacementLimitReached(type) {
        return this.cache.view("placementLimits").isAtLimit(type.objectTypeId);
    }

    /**
     * Why a tile blocks any build or erase: it lies outside the player's buildable chunks. Null
     * when it may be built on.
     * @param {number} tileX
     * @param {number} tileY
     * @returns {string|null}
     */
    getBuildBlockedReasonOrNull(tileX, tileY) {
        if (this.canBuildAt(tileX, tileY)) {
            return null;
        }
        return BLOCKED_REASON_CANNOT_BUILD_HERE;
    }

    /**
     * What blocks the placement, mirroring the sim's gates in order: the chunk, the type's
     * limit, then the client mods. Null when nothing blocks it.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {PlacementBlockEntry|null}
     */
    getPlacementBlockOrNull(type, tileX, tileY, direction) {
        const buildBlockedReason = this.getBuildBlockedReasonOrNull(tileX, tileY);
        if (buildBlockedReason !== null) {
            return new PlacementBlockEntry(buildBlockedReason, null);
        }
        if (this.isPlacementLimitReached(type)) {
            return new PlacementBlockEntry(getLimitReachedReason(type), null);
        }
        return this.getModPlacementBlockOrNull(type, tileX, tileY, direction);
    }

    /**
     * What a client mod blocks the placement for, or null.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {PlacementBlockEntry|null}
     */
    getModPlacementBlockOrNull(type, tileX, tileY, direction) {
        for (const mod of this.modRegistry.clientMods) {
            const block = mod.getPlacementBlockOrNull(type, tileX, tileY, direction, this);
            if (block !== null) {
                return block;
            }
        }
        return null;
    }

    /**
     * Where the mod that sites the type puts it for a cursor there; null when none does.
     * @param {ObjectType} type
     * @param {number} x in tiles
     * @param {number} y in tiles
     * @returns {ObjectPlacement|null}
     */
    getSnappedPlacementOrNull(type, x, y) {
        for (const mod of this.modRegistry.clientMods) {
            const placement = mod.getSnappedPlacementOrNull(type, x, y);
            if (placement !== null) {
                return placement;
            }
        }
        return null;
    }

    /**
     * Floats a blocked placement's reason off the tile it was tried on.
     * @param {number} tileX
     * @param {number} tileY
     * @param {string} blockedReason
     * @returns {void}
     */
    drawPlacementBlockedReason(tileX, tileY, blockedReason) {
        this.hitsplatLayer.drawHitsplat({tileX, tileY, text: blockedReason, color: BLOCKED_TILE_COLOR});
    }

    /**
     * Every button the client mods offer on a player.
     * @param {number} playerRef
     * @returns {PlayerAction[]}
     */
    modPlayerActions(playerRef) {
        return this.modRegistry.clientMods.flatMap(mod => mod.playerActions(playerRef, this));
    }

    /**
     * Opens a machine's menu: subscribes to its per-tick inspect snapshots.
     * @param {number} objectRef
     * @returns {void}
     */
    inspectObject(objectRef) {
        this.cache.writer("inspect").open(objectRef);
    }

    /**
     * Closes a machine's menu: drops its subscription and its panel.
     * @param {number} objectRef
     * @returns {void}
     */
    unInspectObject(objectRef) {
        this.cache.writer("inspect").close(objectRef);
    }

    _sendSetInspectedObjects() {
        this.sendMessage(new SetInspectedObjectsMessage(this.cache.view("inspect").openIds()));
    }

    /**
     * @returns {AbstractTool[]}
     */
    coreTools() {
        return this._coreTools;
    }

    /**
     * A remote selection's tool; null when the id names no selection tool.
     * @param {number} toolId
     * @returns {AbstractSelectionTool|null}
     */
    getSelectionToolByIdOrNull(toolId) {
        for (const tool of this._coreTools) {
            if (tool instanceof AbstractSelectionTool && tool.id === toolId) {
                return tool;
            }
        }
        return null;
    }

    /**
     * Stops following theme changes, which outlive this client; the HUD's included.
     * @returns {void}
     */
    shutdown() {
        this._stopThemeListener();
        this.hud.shutdown();
    }

    /**
     * @returns {Promise<void>}
     */
    async init() {
        await this.textureCache.load(coreTextureAtlases.concat(this.modRegistry.textureAtlases));
        const worldArt = collectWorldArt(this.modRegistry);
        this.stampCache.rebuild(worldArt, this.app.renderer.limits.maxTextures);
        const atlasPages = installDrawnTextures(this.textureCache, collectDrawnTextures(this.modRegistry, worldArt));
        this._stopThemeListener = onThemeChange(() => this._restyleWorld(worldArt, atlasPages));

        for (const layer of this.drawLayerRegistry.layers) {
            layer.textureCache = this.textureCache;
            layer.stampCache = this.stampCache;
            layer.viewport = this.viewport;
            this.viewport.addChild(layer);
        }

        this.hud.mount();

        this.viewport.on("moved", () => this.viewportMoved());
        // "zoomed" fires mid-wheel with the over-zoomed scale, before clampZoom restores it;
        // reading the viewport here would briefly see an expanded area and subscribe chunks
        // that aren't really on screen. The chunk resync rides "moved", which fires after the
        // clamp with the settled scale, so only the view mode (thresholds well inside the zoom
        // limits, never mid-clamp) keys off "zoomed".
        this.viewport.on("zoomed", () => this.viewMode.resync());
        // Scale-only glides emit "zoomed" but never "moved"; the settled zoom (post-clamp)
        // catches the data feed up here.
        this.viewport.on("zoomed-end", () => this.viewportMoved());
        // While a pan is in progress, drop the rotate buttons out of hit-testing so
        // a finger that crosses one keeps panning instead of being captured by it.
        this.viewport.on("drag-start", () => this.hud.rotateButtonsLayer.setInteractive(false));
        this.viewport.on("drag-end", () => this.hud.rotateButtonsLayer.setInteractive(true));
        this.app.ticker.add(() => this._tickAnimations());
        this.subscription.viewportMoved();
        this.viewMode.resync();
        for (const mod of this.modRegistry.clientMods) {
            mod.onReady(this);
        }
    }

    /**
     * Repaints the world in the theme now in force: the paper, the drawn art, and each world layer's
     * own drawing.
     * @private
     * @param {DrawnTextureEntry[]} worldArt
     * @param {AtlasPageEntry[]} atlasPages
     * @returns {void}
     */
    _restyleWorld(worldArt, atlasPages) {
        this.app.renderer.background.color = PAPER.color;
        this.stampCache.rebuild(worldArt, this.app.renderer.limits.maxTextures);
        repaintDrawnTextures(atlasPages);
        for (const layer of this.drawLayerRegistry.layers) {
            layer.restyle();
        }
    }

    /**
     * Drives sprite animation off the render loop, passing the frame's elapsed time.
     * @private
     */
    _tickAnimations() {
        const deltaMS = this.app.ticker.deltaMS;
        this.events.drain();
        this.drawLayerRegistry.tick(
            advanceAnimationFrame(deltaMS),
            deltaMS,
            this.subscription.visibleChunks(),
        );
    }

    /**
     * Routes viewport movement to the mode's data feed: chunk subscriptions, or overworld
     * snapshot refreshes when zoomed past the map band.
     * @returns {void}
     */
    viewportMoved() {
        this.subscription.viewportMoved();
        this.hud.viewportMoved();
    }

    /**
     * The chunk-picking mode holding the map: the settle flow until the player owns a chunk,
     * chunk administration after (itself inert while off).
     * @returns {SettleMode|ClaimSelectionMode}
     */
    get chunkMode() {
        if (this.settleFlow.active) {
            return this.settleFlow;
        }
        return this.claimSelection;
    }

    /**
     * @param {AbstractMessage} message
     */
    sendMessage(message) {
        this.session.sendMessage(message);
    }

    /**
     * Writes a player setting: optimistic local resync plus the server write, so the echoed
     * resync is a no-op. Skips when the value is already current.
     * @param {number} key
     * @param {number} value
     * @returns {void}
     */
    setPlayerSetting(key, value) {
        if (this.cache.view("playerSettings").getValueByKey(key) === value) {
            return;
        }
        this.cache.writer("playerSettings").set(key, value);
        this.sendMessage(new SetPlayerSettingMessage(key, value));
    }

    /**
     * Writes the player's toolbar order (drag reorder): optimistic local resync plus the server
     * write, so the echoed resync is a no-op.
     * @param {Array<AbstractTool|InspectToolbarEntry>} entries - every toolbar tile in its new order
     * @returns {void}
     */
    setToolOrder(entries) {
        const toolIds = entries.map(entry => entry.id);
        this.cache.writer("playerSettings").setToolOrder(toolIds);
        this.sendMessage(new SetPlayerSettingsToolOrderMessage(toolIds));
    }

    /**
     * Builds the derived client bundle of every behavior-driven object type; each piece comes from
     * the type's create* hook or the derived default.
     * @private
     * @returns {ObjectTypeClientBundle[]}
     */
    _buildBundles() {
        return this.modRegistry.objectTypes
            .filter(type => !type.bespokeClient)
            .map(type => {
                let drawLayer = type.createDrawLayer(this);
                if (drawLayer === null) {
                    drawLayer = new ObjectDrawLayer(type);
                }
                let ghostLayer = type.createGhostLayer(this);
                if (ghostLayer === null) {
                    ghostLayer = new ObjectGhostLayer(type);
                }
                let tool = null;
                for (const mod of this.modRegistry.clientMods) {
                    if (tool === null) {
                        tool = mod.createObjectToolOrNull(type, this);
                    }
                }
                if (tool === null) {
                    tool = new ObjectTool(this, type, ghostLayer);
                }
                return new ObjectTypeClientBundle(type, drawLayer, ghostLayer, tool);
            });
    }

    /**
     * Handles a context gesture (long press, or right-click on desktop) on the tile while
     * tool-less: offers it to the client mods' bespoke content. World mode only.
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    onObjectHold(tileX, tileY) {
        for (const mod of this.modRegistry.clientMods) {
            if (mod.onObjectHold(tileX, tileY, this)) {
                return;
            }
        }
    }

    /**
     * Handles a left-click (tool-less) tap on the tile: offers it to the client mods' bespoke
     * content first, that content being hit-tested finer than a tile, then the first placed
     * object's tapAction, then the item under the pointer. World mode only.
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    onObjectTap(tileX, tileY) {
        for (const mod of this.modRegistry.clientMods) {
            if (mod.onObjectTap(tileX, tileY, this)) {
                return;
            }
        }
        for (const bundle of this.bundles) {
            const entry = this.objects.getObjectByTypeAtOrNull(tileX, tileY, bundle.type);
            if (entry === null || bundle.type.tapAction === null) {
                continue;
            }
            bundle.type.tapAction(entry, this.session, this);
            return;
        }
        // Touch has no hover, so a tap on nothing tappable names the item under it.
        this.itemInspectLayer.tapAt();
    }

    /**
     * Routes an inspect hover to every client mod and drives the inspect-highlight layer with the
     * highlights they return (empty clears it); an item under the cursor outranks them. A
     * line-drawn object's whole line draws bold while the pointer is on it.
     * @param {number|null} tileX
     * @param {number|null} tileY
     * @returns {void}
     */
    onInspect(tileX, tileY) {
        const derived = [];
        let boldBundle = null;
        let boldEntry = null;
        if (tileX !== null) {
            for (const bundle of this.bundles) {
                const entry = this.objects.getObjectByTypeAtOrNull(tileX, tileY, bundle.type);
                if (entry === null) {
                    continue;
                }
                const paths = bundle.type.getLinePathsAt(this.objects, entry.tileX, entry.tileY, entry.data.direction, entry.data);
                if (paths === null) {
                    derived.push(new InspectHighlightSprite({
                        tileX: entry.tileX,
                        tileY: entry.tileY,
                        direction: entry.data.direction,
                        type: bundle.type,
                    }));
                } else if (isPointOnLine(Mouse.aimPoint(), entry.tileX, entry.tileY, paths)) {
                    boldBundle = bundle;
                    boldEntry = entry;
                }
            }
        }
        this._showBoldLine(boldBundle, boldEntry);
        const bespoke = this.modRegistry.clientMods
            .flatMap(mod => mod.onInspect(tileX, tileY, this));
        this.itemInspectLayer.setInspecting(tileX !== null);
        this.inspectLayer.show(derived.concat(bespoke));
    }

    /**
     * Draws the line through a line-drawn object bold, and the one drawn bold before plain.
     * @private
     * @param {ObjectTypeClientBundle|null} bundle
     * @param {CacheEntry|null} entry
     * @returns {void}
     */
    _showBoldLine(bundle, entry) {
        if (bundle === this._boldBundle && entry === this._boldEntry) {
            return;
        }
        if (this._boldBundle !== null) {
            this._boldBundle.drawLayer.showBold([]);
        }
        this._boldBundle = bundle;
        this._boldEntry = entry;
        if (bundle !== null) {
            bundle.drawLayer.showBold(bundle.type.collectLineEntries(this.objects, entry).map(each => each.id));
        }
    }

    /**
     * Gathers the tools every client mod makes available, in loadout order.
     * @returns {AbstractTool[]}
     */
    modTools() {
        return this._bespokeModTools.concat(this.bundles.map(bundle => bundle.tool));
    }
}
