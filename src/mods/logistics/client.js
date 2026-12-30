import {BeltDrawLayer} from "./client/BeltDrawLayer.js";
import {BeltCache} from "./client/BeltCache.js";
import {BeltGhostLayer} from "./client/BeltGhostLayer.js";
import {BeltTool} from "./client/BeltTool.js";
import {BeltSelectionTool} from "./client/BeltSelectionTool.js";
import {TraceTool} from "./client/TraceTool.js";
import {TraceSelectionTool} from "./client/TraceSelectionTool.js";
import {LOGISTICS_SCHEMA, LogisticsWriter} from "./client/LogisticsState.js";
import {LogicTerminalConfigLayer} from "./client/LogicTerminalConfigLayer.js";
import {collectBeltArt} from "./client/beltArt.js";
import {collectConveyorArt, collectSymbolIcons, collectToolIconTextures} from "./client/objectArt.js";
import {TraceType, isBeltType, isGateType, isTerminalType, isTraceType} from "./common/objectTypes.js";
import {
    DRAW_LAYER_BELT,
    DRAW_LAYER_BELT_BURIED,
    DRAW_LAYER_BELT_ELEVATED_1,
} from "./common/constants.js";
import {isPlacementBlockedByGate, gateConnections} from "./common/gateConnections.js";
import {
    AbstractClientMod,
    Direction,
    JoinedLineGhostLayer,
    LAYER_SURFACE,
    CONVEYS_ITEM,
    CONVEYS_FLUID,
    Mouse,
    HoverTooltip,
    TooltipSide,
    HudLayer,
    PlacementBlockEntry,
} from "@spup/sdk/client";
import {LANE_LEVEL_SURFACE, LANE_LEVEL_BURIED, LANE_LEVEL_ELEVATED_1} from "@spup/sdk";

export class LogisticsClientMod extends AbstractClientMod {

    constructor() {
        super();
        // Shared between drawLayers (renders it) and tools (drive it).
        this._ghostLayer = new BeltGhostLayer();
        // Fed by the object cache; items ride the core's lane item layer. One layer per level: an
        // elevated one draws over the objects its run passes, a buried one under the ground belts.
        this._belts = new BeltCache(() => this._onBeltLinesChange());
        /**
         * @type {BeltDrawLayer[]}
         */
        this._beltLayers = [];
        const layerIndexByLevel = new Map([
            [LANE_LEVEL_BURIED, DRAW_LAYER_BELT_BURIED],
            [LANE_LEVEL_SURFACE, DRAW_LAYER_BELT],
            [LANE_LEVEL_ELEVATED_1, DRAW_LAYER_BELT_ELEVATED_1],
        ]);
        for (const [level, layerIndex] of layerIndexByLevel) {
            const layer = new BeltDrawLayer(layerIndex, this._belts);
            this._belts.addLayer(level, layer);
            this._beltLayers.push(layer);
        }
        // Screen-space terminal panel, built in init.
        this._terminalConfigLayer = null;
        this._terminalTooltip = null;
        // Built with the tools.
        this._beltSelectionTool = null;
        this._traceGhostLayer = new JoinedLineGhostLayer(TraceType);
        // Built with the trace's tool.
        this._traceSelectionTool = null;
        /**
         * The belt whose line is bold, null once any line changed.
         * @type {BeltEntry|null}
         */
        this._boldBelt = null;
    }

    objectArt() {
        return collectBeltArt().concat(collectConveyorArt());
    }

    /**
     * @returns {DrawnTextureEntry[]}
     */
    drawnTextures() {
        return collectToolIconTextures();
    }

    symbolIcons() {
        return collectSymbolIcons();
    }

    drawLayers(client) {
        return this._beltLayers.concat([
            this._ghostLayer,
            this._traceGhostLayer,
        ]);
    }

    createObjectToolOrNull(type, client) {
        if (!isTraceType(type)) {
            return null;
        }
        const traceTool = new TraceTool(client, this._traceGhostLayer);
        this._traceSelectionTool = new TraceSelectionTool(client, this._traceGhostLayer, traceTool);
        return traceTool;
    }

    tools(client) {
        // TODO: Filter to the tools available for the player (playerSettings state).
        const beltTool = new BeltTool(client, this._ghostLayer, this._belts);
        this._beltSelectionTool = new BeltSelectionTool(client, this._ghostLayer, this._belts, beltTool);
        return [beltTool];
    }

    /**
     * Tool-less tap: a line's loose end carries the line on, a belt or trace selects its segment.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Client} client
     * @returns {boolean}
     */
    onObjectTap(tileX, tileY, client) {
        const point = Mouse.aimPoint();
        for (const selectionTool of [this._beltSelectionTool, this._traceSelectionTool]) {
            if (selectionTool.hasLineAt(point)) {
                selectionTool.tapLineAt(point);
                return true;
            }
        }
        return false;
    }

    /**
     * @private
     * @returns {void}
     */
    _onBeltLinesChange() {
        this._boldBelt = null;
        if (this._beltSelectionTool !== null) {
            this._beltSelectionTool.rebuildSelection();
        }
    }

    /**
     * Registers cache listeners keeping belt rendering in lockstep with every belt entry.
     * @param {Client} client
     * @returns {void}
     */
    init(client) {
        client.cache.register("logistics", LOGISTICS_SCHEMA, new LogisticsWriter(client.cache, client.session));
        // Over the panel the hovered button sits in.
        this._terminalTooltip = new HoverTooltip(client.app, TooltipSide.BELOW, HudLayer.POPOVER);
        this._terminalConfigLayer = new LogicTerminalConfigLayer(client.app, client.cache, client.modRegistry, this._terminalTooltip);
        this._belts.init(client.objects);
        client.objects.onSet(entry => {
            if (isBeltType(entry.data.type)) {
                this._onBeltSet(entry);
            } else {
                this._belts.markAtPorts(entry);
            }
            if (isTraceType(entry.data.type)) {
                this._traceSelectionTool.markSelectionStale();
            }
            if (isGateType(entry.data.type)) {
                this._predictGateMode(client, entry);
            }
            if (entry.data.type.conveys !== null) {
                this._predictNeighborGateModes(client, entry);
            }
        });
        client.objects.onPreviewChange((previous, preview) => this._belts.setPreview(preview));
        client.objects.onRemove(entry => {
            if (isBeltType(entry.data.type)) {
                this._onBeltRemoved(entry);
            } else {
                this._belts.markAtPorts(entry);
            }
            if (isTraceType(entry.data.type)) {
                this._traceSelectionTool.markSelectionStale();
            }
            if (isTerminalType(entry.data.type) && client.cache.get("logistics.configTarget") === entry.id) {
                client.cache.writer("logistics").closeTerminalConfig();
            }
        });
    }

    /**
     * @param {Client} client
     * @returns {Container[]}
     */
    hudLayers(client) {
        return [this._terminalConfigLayer, this._terminalTooltip];
    }

    /**
     * Mirrors the sim's gate placement guard.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {Client} client
     * @returns {PlacementBlockEntry|null}
     */
    getPlacementBlockOrNull(type, tileX, tileY, direction, client) {
        const isBlocked = isPlacementBlockedByGate(
            this._createOccupantLookup(client),
            occupant => isGateType(occupant.type),
            type, tileX, tileY, direction,
        );
        if (isBlocked) {
            return new PlacementBlockEntry("Blocked by a gate", null);
        }
        return null;
    }

    /**
     * The SURFACE occupant resolver the shared connection rules use.
     * @private
     * @param {Client} client
     * @returns {function(number, number): (Occupant|null)}
     */
    _createOccupantLookup(client) {
        return (x, y) => getOccupantAtOrNull(client, x, y);
    }

    /**
     * Predicts a gate's mode from its coupled transports, a tick ahead of the sim's review.
     * @private
     * @param {Client} client
     * @param {CacheEntry} entry - the gate's entry
     * @returns {void}
     */
    _predictGateMode(client, entry) {
        const kinds = gateConnections(this._createOccupantLookup(client), entry.tileX, entry.tileY, entry.data.direction);
        const hasItem = kinds.behind === CONVEYS_ITEM || kinds.front === CONVEYS_ITEM;
        const hasFluid = kinds.behind === CONVEYS_FLUID || kinds.front === CONVEYS_FLUID;
        if (hasFluid && !hasItem) {
            client.objects.apply(entry.id, {fluid: 1});
        } else if (hasItem && !hasFluid) {
            client.objects.apply(entry.id, {fluid: 0});
        }
    }

    /**
     * Re-predicts the mode of every gate a set transport entry touches.
     * @private
     * @param {Client} client
     * @param {CacheEntry} entry - the transport's entry
     * @returns {void}
     */
    _predictNeighborGateModes(client, entry) {
        for (const cell of entry.cells) {
            if (cell.layer !== LAYER_SURFACE) {
                continue;
            }
            for (let direction = 0; direction < 4; direction += 1) {
                const neighbor = client.objects.getObjectAtOrNull(
                    cell.x + Direction.dx(direction),
                    cell.y + Direction.dy(direction),
                    LAYER_SURFACE,
                );
                if (neighbor !== null && isGateType(neighbor.data.type)) {
                    this._predictGateMode(client, neighbor);
                }
            }
        }
    }

    /**
     * Adds a cached belt entry to the belt cache.
     * @param {CacheEntry} entry
     * @private
     */
    _onBeltSet(entry) {
        this._belts.add(entry.id, entry.tileX, entry.tileY, entry.data.direction, entry.data.type.beltKind);
    }

    /**
     * Removes a belt entry from the belt cache.
     * @param {CacheEntry} entry
     * @private
     */
    _onBeltRemoved(entry) {
        this._belts.remove(entry.id);
    }

    /**
     * Tool-less hover: draws the whole line under the pointer bold.
     * @param {number|null} tileX
     * @param {number|null} tileY
     * @param {Client} client
     * @returns {InspectHighlightSprite[]}
     */
    onInspect(tileX, tileY, client) {
        let belt = null;
        if (tileX !== null) {
            belt = this._belts.getBeltAtOrNull(Mouse.aimPoint());
        }
        if (belt === null) {
            this._belts.showBold([]);
        } else if (belt !== this._boldBelt) {
            this._belts.showBold(this._belts.getLineByBelt(belt).belts);
        }
        this._boldBelt = belt;
        return [];
    }
}

/**
 * The SURFACE occupant at (x, y) as the connection rules see it, or null.
 * @param {Client} client
 * @param {number} x
 * @param {number} y
 * @returns {Occupant|null}
 */
function getOccupantAtOrNull(client, x, y) {
    const entry = client.objects.getObjectAtOrNull(x, y, LAYER_SURFACE);
    if (entry === null) {
        return null;
    }
    return {type: entry.data.type, direction: entry.data.direction};
}
