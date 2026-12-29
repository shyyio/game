import {AbstractClientMod, CounterEntry, GameSettingsKey, SymbolIconEntry, strokeCircle, strokePolyline} from "@spup/sdk/client";
import {getRailNetworkBySeed} from "./common/railNetwork.js";
import {StationType} from "./common/objectTypes.js";
import {getStationStopOrNull} from "./common/stationSite.js";
import {TradeSettledEvent} from "./common/events.js";
import {RAILWAY_SETTING_BALANCE} from "./common/constants.js";
import {RailDrawLayer} from "./client/RailDrawLayer.js";
import {TrainDrawLayer} from "./client/TrainDrawLayer.js";
import {RAILWAY_SCHEMA, RailwayWriter} from "./client/RailwayState.js";
import {StationConfigLayer} from "./client/StationConfigLayer.js";
import {COIN_COLOR, drawCoinIcon} from "./client/icons.js";
import {TRADE_SPLAT_JITTER, formatTradeAmount, getSplatColorByAmount} from "./client/splats.js";

const BLOCKED_REASON_ON_RAILS = "On the rails";
const BLOCKED_REASON_OFF_TRACK = "Needs a track beside it";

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
        this._railLayer = new RailDrawLayer();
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
        this._setSeed(client.cache.view("gameSettings").getValueByKey(GameSettingsKey.SEED));
        client.cache.subscribe("gameSettings.values", (key, value) => {
            if (key === GameSettingsKey.SEED) {
                this._setSeed(value);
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
     * @param {number|undefined} seed undefined until synced, and again when a reconnect wipes the cache
     * @returns {void}
     */
    _setSeed(seed) {
        if (seed === undefined) {
            this._rails = null;
        } else {
            this._rails = getRailNetworkBySeed(seed);
        }
        this._railLayer.setRails(this._rails);
        this._trainLayer.setRails(this._rails);
    }

    /**
     * @param {Client} client
     * @returns {AbstractDrawLayer[]}
     */
    drawLayers(client) {
        return [this._railLayer, this._trainLayer];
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
     * Mirrors RailPlacementSystem and StationBehavior.canSpawn: nothing stands on a rail tile, and a
     * station stands beside a track.
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {Client} client
     * @returns {string|null}
     */
    getPlacementBlockedReasonOrNull(type, tileX, tileY, direction, client) {
        if (this._rails === null) {
            return null;
        }
        if (this._rails.isFootprintOnRails(type, tileX, tileY, direction)) {
            return BLOCKED_REASON_ON_RAILS;
        }
        if (type === StationType && getStationStopOrNull(this._rails, tileX, tileY) === null) {
            return BLOCKED_REASON_OFF_TRACK;
        }
        return null;
    }
}
