import {AbstractClientMod, CHUNK_SIZE, CounterEntry, GameSettingsKey, ObjectPlacement, PlacementBlockEntry, SymbolIconEntry, chunkOrigin, strokeCircle, strokePolyline} from "@spup/sdk/client";
import {getRailNetworkBySeed} from "./common/railNetwork.js";
import {StationType} from "./common/objectTypes.js";
import {
    PLACEMENT_OBSTRUCTION_CHUNK_BORDER, PLACEMENT_OBSTRUCTION_NO_TRACK, PLACEMENT_OBSTRUCTION_OCCUPIED, PLACEMENT_OBSTRUCTION_ON_RAILS,
    StationSite, getPlacementObstructionOrNull, getStationSiding, getStationSiteNearOrNull,
} from "./common/stationSite.js";
import {StationSidingCache} from "./common/StationSidingCache.js";
import {TradeSettledEvent} from "./common/events.js";
import {RAILWAY_SETTING_BALANCE} from "./common/constants.js";
import {RailDrawLayer} from "./client/RailDrawLayer.js";
import {SidingDrawLayer} from "./client/SidingDrawLayer.js";
import {TrainDrawLayer} from "./client/TrainDrawLayer.js";
import {RAILWAY_SCHEMA, RailwayWriter} from "./client/RailwayState.js";
import {StationConfigLayer} from "./client/StationConfigLayer.js";
import {COIN_COLOR, drawCoinIcon} from "./client/icons.js";
import {TRADE_SPLAT_JITTER, formatTradeAmount, getSplatColorByAmount} from "./client/splats.js";

const BLOCKED_REASON_BY_CAUSE = {
    [PLACEMENT_OBSTRUCTION_NO_TRACK]: "Needs straight track beside it",
    [PLACEMENT_OBSTRUCTION_OCCUPIED]: "No room for its track",
    [PLACEMENT_OBSTRUCTION_CHUNK_BORDER]: "Too close to a chunk border",
    [PLACEMENT_OBSTRUCTION_ON_RAILS]: "On the rails",
};

// How far from the cursor, in tiles, a station still snaps to a track.
const STATION_SNAP_TILES = 5;

// This mod's row in the core counter list.
const BALANCE_COUNTER = "railwayBalance";
const BALANCE_ENTRY = new CounterEntry(drawCoinIcon, COIN_COLOR, "Credits");

// The cargo wagon glyph's wheel radius, in units of the icon's half size.
const WHEEL_RADIUS = 0.15;

/**
 * The railway's client part: draws the seed's rail network and the trains on it, keeps placements
 * off the rails, and shows the credits, the trades and the station config panel.
 */
export class RailwayClientMod extends AbstractClientMod {

    constructor() {
        super();
        /**
         * Null until the game sends its seed.
         * @type {RailNetworkIndex|null}
         */
        this._rails = null;
        this._sidings = new StationSidingCache();
        this._railLayer = new RailDrawLayer();
        this._sidingLayer = new SidingDrawLayer(this._sidings);
        this._trainLayer = new TrainDrawLayer();
        this._configLayer = null;
    }

    symbolIcons() {
        // A cargo wagon carrying three crates.
        return [new SymbolIconEntry(StationType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [-0.95, 0.75, 0.95, 0.75], half);
            strokePolyline(context, [-0.9, 0.2, -0.9, 0.42, 0.9, 0.42, 0.9, 0.2], half);
            strokePolyline(context, [-0.72, 0.2, -0.72, -0.18, -0.08, -0.18, -0.08, 0.2], half, true);
            strokePolyline(context, [0.08, 0.2, 0.08, -0.18, 0.72, -0.18, 0.72, 0.2], half, true);
            strokePolyline(context, [-0.32, -0.34, -0.32, -0.72, 0.32, -0.72, 0.32, -0.34], half, true);
            strokeCircle(context, -0.55 * half, 0.58 * half, WHEEL_RADIUS * half);
            strokeCircle(context, 0.55 * half, 0.58 * half, WHEEL_RADIUS * half);
        })];
    }

    /**
     * @param {Client} client
     * @returns {void}
     */
    init(client) {
        client.cache.register("railway", RAILWAY_SCHEMA, new RailwayWriter(client.cache, client.session));
        this._configLayer = new StationConfigLayer(client.app, client.cache, client.session, client.modRegistry.items);
        client.toolPreview.onBlockedPlacementChange(blocked => this._sidingLayer.setBlockedPlacement(blocked));
        client.objects.onSet(entry => this._addSiding(entry));
        client.objects.onRemove(entry => this._sidings.remove(entry.id));
        client.cache.subscribe("overworld.byChunk", (chunkKey, chunk) => {
            this._sidingLayer.setOverworldStationTiles(chunkKey, collectStationTiles(chunkKey, chunk));
        });
        this._setSeed(client, client.cache.view("gameSettings").getValueByKey(GameSettingsKey.SEED));
        client.cache.subscribe("gameSettings.values", (key, value) => {
            if (key === GameSettingsKey.SEED) {
                this._setSeed(client, value);
            }
        });
        client.cache.subscribe("playerSettings.values", (key, value) => {
            if (key === RAILWAY_SETTING_BALANCE) {
                this._showBalance(client, value);
            }
        });
        this._showBalance(client, client.cache.view("playerSettings").getValueByKey(RAILWAY_SETTING_BALANCE));
    }

    /**
     * @private
     * @param {Client} client
     * @param {number|undefined} balance
     * @returns {void}
     */
    _showBalance(client, balance) {
        if (balance === undefined) {
            client.hud.counterListLayer.removeCounter(BALANCE_COUNTER);
            return;
        }
        client.hud.counterListLayer.setCounter(BALANCE_COUNTER, BALANCE_ENTRY, balance);
    }

    /**
     * @private
     * @param {Client} client
     * @param {number|undefined} seed undefined until synced, and again when a reconnect wipes the cache
     * @returns {void}
     */
    _setSeed(client, seed) {
        if (seed === undefined) {
            this._rails = null;
        } else {
            this._rails = getRailNetworkBySeed(seed);
        }
        this._railLayer.setRails(this._rails);
        this._sidingLayer.setRails(this._rails);
        this._trainLayer.setRails(this._rails);
        this._sidings.reset();
        for (const entry of client.objects.values()) {
            this._addSiding(entry);
        }
    }

    /**
     * Keeps a placed station's siding, once the rails are known.
     * @private
     * @param {CacheEntry} entry
     * @returns {void}
     */
    _addSiding(entry) {
        if (this._rails === null || entry.data.type !== StationType) {
            return;
        }
        const site = new StationSite(entry.tileX, entry.tileY, entry.data.direction);
        this._sidings.add(entry.id, getStationSiding(this._rails, site));
    }

    /**
     * @param {Client} client
     * @returns {AbstractDrawLayer[]}
     */
    drawLayers(client) {
        return [this._railLayer, this._sidingLayer, this._trainLayer];
    }

    /**
     * @param {Client} client
     * @returns {Container[]}
     */
    hudLayers(client) {
        return [this._configLayer];
    }

    /**
     * Floats a settled trade's credits over the station that traded.
     * @param {AbstractEvent} event
     * @param {Client} client
     * @returns {void}
     */
    onEvent(event, client) {
        if (!(event instanceof TradeSettledEvent)) {
            return;
        }
        const entry = client.objects.get(event.objectRef);
        if (entry === null) {
            return;
        }
        client.hitsplatLayer.drawHitsplat({
            tileX: entry.tileX,
            tileY: entry.tileY,
            text: formatTradeAmount(event.amount),
            color: getSplatColorByAmount(event.amount),
            jitter: TRADE_SPLAT_JITTER,
            drawIcon: drawCoinIcon,
            iconColor: COIN_COLOR,
        });
    }

    /**
     * Mirrors RailPlacementSystem.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {Client} client
     * @returns {PlacementBlockEntry|null}
     */
    getPlacementBlockOrNull(type, tileX, tileY, direction, client) {
        const rails = this._rails;
        if (rails === null) {
            return null;
        }
        const obstruction = getPlacementObstructionOrNull({
            rails,
            sidings: this._sidings,
            type,
            tileX,
            tileY,
            direction,
            isTileFree: (x, y) => client.objects.isTileFree(x, y),
        });
        if (obstruction === null) {
            return null;
        }
        return new PlacementBlockEntry(BLOCKED_REASON_BY_CAUSE[obstruction.cause], obstruction.tiles);
    }

    /**
     * Snaps a station to the straight track nearest the cursor, facing it.
     * @param {ObjectType} type
     * @param {number} x in tiles
     * @param {number} y in tiles
     * @returns {ObjectPlacement|null}
     */
    getSnappedPlacementOrNull(type, x, y) {
        if (type !== StationType || this._rails === null) {
            return null;
        }
        const site = getStationSiteNearOrNull(this._rails, x, y, STATION_SNAP_TILES);
        if (site === null) {
            return null;
        }
        return new ObjectPlacement(site.tileX, site.tileY, site.direction);
    }
}

/**
 * @param {number} chunkKey
 * @param {OverworldChunkState|undefined} chunk undefined once it is dropped
 * @returns {RailTile[]} the tiles stations cover in the chunk
 */
function collectStationTiles(chunkKey, chunk) {
    const tiles = [];
    if (chunk === undefined) {
        return tiles;
    }
    const origin = chunkOrigin(chunkKey);
    for (const [run, start] of chunk.runStarts.entries()) {
        if (chunk.runTypeIds[run] !== StationType.objectTypeId) {
            continue;
        }
        for (let tile = start; tile < start + chunk.runLengths[run]; tile++) {
            tiles.push({x: origin.x + tile % CHUNK_SIZE, y: origin.y + Math.floor(tile / CHUNK_SIZE)});
        }
    }
    return tiles;
}
