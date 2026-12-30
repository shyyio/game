import {AbstractClientMod, DIRECTIONS, JoinedLineGhostLayer, Mouse, PlacementBlockEntry} from "@spup/sdk/client";
import {PipeFluidDrawLayer} from "./client/PipeFluidDrawLayer.js";
import {NetworkDebugDrawLayer} from "./client/NetworkDebugDrawLayer.js";
import {PipeNetworkCache} from "./client/PipeNetworkCache.js";
import {PipeSelectionTool} from "./client/PipeSelectionTool.js";
import {BLOCKED_REASON_MIXES_FLUIDS, PipeTool} from "./client/PipeTool.js";
import {collectPipeArt, collectSymbolIcons} from "./client/art.js";
import {PipeType, isPipeType} from "./common/objectTypes.js";
import {PIPE_SEGMENT_CAPACITY, joinedFluidType} from "./common/constants.js";
import {PipeNetworkRecalculateEvent, PipeFluidSetEvent} from "./common/events.js";

export class FluidsClientMod extends AbstractClientMod {

    constructor() {
        super();
        this._networks = new PipeNetworkCache();
        this._fluidLayer = new PipeFluidDrawLayer(this._networks);
        // Debug overlay of network membership and fill.
        this._debugLayer = new NetworkDebugDrawLayer(this._networks.partsByNetworkId, this._networks.fluidByNetworkId, PIPE_SEGMENT_CAPACITY);
        this._ghostLayer = new JoinedLineGhostLayer(PipeType);
        // Built with the pipe's tool.
        this._selectionTool = null;
    }

    objectArt() {
        return collectPipeArt();
    }

    symbolIcons() {
        return collectSymbolIcons();
    }

    drawLayers(client) {
        return [this._fluidLayer, this._debugLayer, this._ghostLayer];
    }

    createObjectToolOrNull(type, client) {
        if (!isPipeType(type)) {
            return null;
        }
        const pipeTool = new PipeTool(client, this._ghostLayer, this._networks);
        this._selectionTool = new PipeSelectionTool(client, this._ghostLayer, pipeTool);
        return pipeTool;
    }

    /**
     * Tool-less tap: a loose end carries the pipe on, any other pipe selects its segment.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Client} client
     * @returns {boolean}
     */
    onObjectTap(tileX, tileY, client) {
        const point = Mouse.aimPoint();
        if (!this._selectionTool.hasLineAt(point)) {
            return false;
        }
        this._selectionTool.tapLineAt(point);
        return true;
    }

    init(client) {
        client.objects.onSet(entry => {
            if (isPipeType(entry.data.type)) {
                this._selectionTool.markSelectionStale();
            }
        });
        client.objects.onRemove(entry => {
            if (isPipeType(entry.data.type)) {
                this._networks.removePipe(entry.id);
                this._selectionTool.markSelectionStale();
            }
        });
    }

    /**
     * Single client-side hub for the pipe network/fluid events.
     * @param {AbstractEvent} event
     * @param {Client} client
     */
    onEvent(event, client) {
        if (event instanceof PipeNetworkRecalculateEvent) {
            this._networks.applyParts(event.networkId, event.parts);
            this._fluidLayer.markLevelsStale();
            this._debugLayer.markStale();
            return;
        }
        if (event instanceof PipeFluidSetEvent) {
            this._networks.applyFluid(event.networkId, event.fluidType, event.amount);
            this._fluidLayer.markLevelsStale();
            this._debugLayer.markStale();
        }
    }

    /**
     * Mirrors PipeNetworkIndex.canJoin: a pipe may not bridge different fluid types.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {Client} client
     * @returns {PlacementBlockEntry|null}
     */
    getPlacementBlockOrNull(type, tileX, tileY, direction, client) {
        if (!isPipeType(type)) {
            return null;
        }
        const joined = joinedFluidType(DIRECTIONS.flatMap(side => this._networks.getFluidTypesAcross(client, tileX, tileY, side)));
        if (joined === null) {
            return new PlacementBlockEntry(BLOCKED_REASON_MIXES_FLUIDS, null);
        }
        return null;
    }
}
