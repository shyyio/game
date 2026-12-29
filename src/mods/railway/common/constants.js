// A train's length along its route, in tiles.
export const TRAIN_TILES = 8;

// A station's footprint facing up, in tiles; its track runs past the side it faces.
export const STATION_WIDTH = 4;
export const STATION_HEIGHT = 2;

// The items one train carries, and one station slot buffers.
export const TRAIN_CAPACITY = 20;

// The item slots along a station, each with an input and an output port away from the track.
export const STATION_SLOT_COUNT = 4;

// How many stations, and so trains, one player may have.
export const STATION_PLACEMENT_LIMIT = 5;

/**
 * What a station slot trades.
 * @typedef {number} SlotMode
 */
export const SLOT_MODE_NONE = 0;
// Its train fetches the item from sellers and hands it out through the output port.
export const SLOT_MODE_BUY = 1;
// Takes the item in through the input port and holds it for buyers' trains.
export const SLOT_MODE_SELL = 2;

// Ticks between guide-price recomputes; stands in for "24 in-game hours".
export const GUIDE_PRICE_INTERVAL_TICKS = 86400;

// Per-interval cap on guide-price movement, as fraction of current value.
export const GUIDE_PRICE_MAX_STEP_FRACTION = 0.05;

// Trades in one interval at which the average trade price carries full weight.
export const GUIDE_PRICE_FULL_WEIGHT_TRADES = 50;

// Per-player currency balance (server-authoritative).
export const RAILWAY_SETTING_BALANCE = 10;

// Granted once, on a player's first connect.
export const RAILWAY_STARTING_BALANCE = 10000;

// How far a moving train runs in one tick, in tiles.
export const TRAIN_SPEED_TILES = 10;

/**
 * What a train is doing.
 * @typedef {number} TrainState
 */
export const TRAIN_STATE_PARKED = 0;
export const TRAIN_STATE_TO_SELLER = 1;
export const TRAIN_STATE_TO_HOME = 2;

// This mod's metrics entry type: one entry per trade side.
export const METRICS_ENTRY_TYPE_TRADE_EXECUTED = 3;

// TRADE_EXECUTED's `tag`: the side of the trade `playerRef` was on.
export const METRICS_TRADE_SIDE_SELL = 0;
export const METRICS_TRADE_SIDE_BUY = 1;
