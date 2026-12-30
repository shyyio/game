import {
    Direction,
    DIRECTIONS,
    KeybindingEntry,
    LANE_LEVEL_SURFACE,
    LANE_LEVEL_BURIED,
    LANE_LEVEL_ELEVATED_1,
} from "@spup/sdk";

// Shared numeric constants and enums for the Logistics mod.

export const KEYBINDING_BELT_RAISE = new KeybindingEntry(11, "Raise belt", "w");
export const KEYBINDING_BELT_LOWER = new KeybindingEntry(12, "Lower belt", "s");

// Maximum tiles an underground belt may span.
export const MAX_UNDERGROUND_LENGTH = 4;

export const BELT_NORMAL = 0;
export const BELT_TUNNEL_DOWN = 1;
export const BELT_TUNNEL_UP = 2;
export const BELT_UNDERGROUND = 3;
// A ramp's number is the elevated level it touches.
export const BELT_RAMP_UP_1 = 4;
export const BELT_ELEVATED_1 = 5;
export const BELT_RAMP_DOWN_1 = 6;
// A bend is named for the way its flow turns.
export const BELT_BEND_LEFT = 7;
export const BELT_BEND_RIGHT = 8;
export const BELT_ELEVATED_1_BEND_LEFT = 9;
export const BELT_ELEVATED_1_BEND_RIGHT = 10;

/**
 * One belt kind: the levels it takes flow at and hands it on at, and the way flow travels into
 * it. Every level, port and layer decision a belt makes is read off this.
 */
class BeltKindEntry {

    /**
     * @param {BeltType} kind
     * @param {LaneLevel} inLevel
     * @param {LaneLevel} outLevel
     * @param {Direction} inputDirection - in the belt's own frame: UP runs straight
     */
    constructor(kind, inLevel, outLevel, inputDirection) {
        this.kind = kind;
        this.inLevel = inLevel;
        this.outLevel = outLevel;
        this.inputDirection = inputDirection;
    }
}

export const BELT_KIND_ENTRIES = [
    new BeltKindEntry(BELT_NORMAL, LANE_LEVEL_SURFACE, LANE_LEVEL_SURFACE, Direction.UP),
    new BeltKindEntry(BELT_TUNNEL_DOWN, LANE_LEVEL_SURFACE, LANE_LEVEL_BURIED, Direction.UP),
    new BeltKindEntry(BELT_TUNNEL_UP, LANE_LEVEL_BURIED, LANE_LEVEL_SURFACE, Direction.UP),
    new BeltKindEntry(BELT_UNDERGROUND, LANE_LEVEL_BURIED, LANE_LEVEL_BURIED, Direction.UP),
    new BeltKindEntry(BELT_RAMP_UP_1, LANE_LEVEL_SURFACE, LANE_LEVEL_ELEVATED_1, Direction.UP),
    new BeltKindEntry(BELT_ELEVATED_1, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_1, Direction.UP),
    new BeltKindEntry(BELT_RAMP_DOWN_1, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_SURFACE, Direction.UP),
    new BeltKindEntry(BELT_BEND_LEFT, LANE_LEVEL_SURFACE, LANE_LEVEL_SURFACE, Direction.RIGHT),
    new BeltKindEntry(BELT_BEND_RIGHT, LANE_LEVEL_SURFACE, LANE_LEVEL_SURFACE, Direction.LEFT),
    new BeltKindEntry(BELT_ELEVATED_1_BEND_LEFT, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_1, Direction.RIGHT),
    new BeltKindEntry(BELT_ELEVATED_1_BEND_RIGHT, LANE_LEVEL_ELEVATED_1, LANE_LEVEL_ELEVATED_1, Direction.LEFT),
];

/**
 * @param {BeltType} kind
 * @returns {BeltKindEntry}
 */
export function getBeltKindEntryByKind(kind) {
    // Declared in kind order, so the ordinal indexes the table.
    const entry = BELT_KIND_ENTRIES[kind];
    if (entry === undefined) {
        throw new Error(`No belt kind ${kind}`);
    }
    return entry;
}

/**
 * The level a belt kind draws at: its own when it stays off the surface at both ends, and the
 * surface otherwise, where a ramp or tunnel mouth keeps one end.
 * @param {BeltType} kind
 * @returns {LaneLevel}
 */
export function getDrawLevelByBeltKind(kind) {
    const entry = getBeltKindEntryByKind(kind);
    if (entry.inLevel > LANE_LEVEL_SURFACE && entry.outLevel > LANE_LEVEL_SURFACE) {
        return Math.min(entry.inLevel, entry.outLevel);
    }
    if (entry.inLevel < LANE_LEVEL_SURFACE && entry.outLevel < LANE_LEVEL_SURFACE) {
        return Math.max(entry.inLevel, entry.outLevel);
    }
    return LANE_LEVEL_SURFACE;
}

/**
 * The straight kind taking flow at `inLevel` and handing it on at `outLevel`, or null when no belt makes
 * that step (climbing past the top level, descending below the surface).
 * @param {LaneLevel} inLevel
 * @param {LaneLevel} outLevel
 * @returns {BeltType|null}
 */
export function getBeltKindByLevelsOrNull(inLevel, outLevel) {
    const entry = BELT_KIND_ENTRIES.find(candidate => candidate.inLevel === inLevel && candidate.outLevel === outLevel);
    if (entry === undefined) {
        return null;
    }
    return entry.kind;
}

/**
 * The kind staying at `level` that items enter traveling `incoming` and leave traveling `direction`.
 * @param {Direction} incoming
 * @param {Direction} direction
 * @param {LaneLevel} level
 * @returns {BeltType}
 */
export function getBeltKindByTravel(incoming, direction, level) {
    const inputDirection = Direction.toLocal(incoming, direction);
    const entry = BELT_KIND_ENTRIES.find(candidate => candidate.inLevel === level
        && candidate.outLevel === level
        && candidate.inputDirection === inputDirection);
    if (entry === undefined) {
        throw new Error(`No belt kind enters traveling ${incoming} and leaves traveling ${direction} at level ${level}`);
    }
    return entry.kind;
}

/**
 * The kind a belt becomes when flow runs through it the other way.
 * @param {BeltType} kind
 * @returns {BeltType}
 */
export function getReversedBeltKind(kind) {
    const {inLevel, outLevel, inputDirection} = getBeltKindEntryByKind(kind);
    // The two bends mirror each other; straight is its own mirror.
    const reversedInputDirection = Direction.toLocal(Direction.UP, inputDirection);
    return BELT_KIND_ENTRIES.find(entry => entry.inLevel === outLevel
        && entry.outLevel === inLevel
        && entry.inputDirection === reversedInputDirection).kind;
}

/**
 * @typedef {Object} TileStep
 * @property {number} dx
 * @property {number} dy
 */

/**
 * A belt kind ordinal (one of the BELT_* constants).
 * @typedef {number} BeltType
 */

/**
 * Per-step (dx, dy) for walking a mouth's tunnel: TUNNEL_UP steps against its facing, TUNNEL_DOWN along it.
 * @param {number} mouthType BELT_TUNNEL_UP or BELT_TUNNEL_DOWN
 * @param {Direction} direction the mouth's facing
 * @returns {TileStep}
 */
export function tunnelStep(mouthType, direction) {
    const sign = mouthType === BELT_TUNNEL_UP ? -1 : 1;
    return {dx: sign * Direction.dx(direction), dy: sign * Direction.dy(direction)};
}

// Workers one Housing contributes to its road network.
export const HOUSING_WORKER_SUPPLY = 5;

// Roads draw below the worker figures (19) and the default object sprites (20).
export const DRAW_LAYER_ROAD = 18;
// Traces draw with the roads.
export const DRAW_LAYER_TRACE = 18;

// Buried belts draw under the surface ones, which draw under the objects (20); elevated ones over
// the objects they pass, under the items (26).
export const DRAW_LAYER_BELT_BURIED = 9;
export const DRAW_LAYER_BELT = 10;
export const DRAW_LAYER_BELT_ELEVATED_1 = 25;

// A terminal's starting tier.
export const LOGIC_TIER_BASE = 1;

// The gate's logic key (flat shared keyspace, see LOGIC_KEY_ENABLED in the engine).
export const LOGIC_KEY_OPEN = 2;

export const LOGIC_COMPARATOR_AT_LEAST = 0;
export const LOGIC_COMPARATOR_AT_MOST = 1;
export const LOGIC_COMPARATOR_EXACTLY = 2;
export const LOGIC_COMPARATOR_NOT = 3;
/** @typedef {number} LogicComparator */

/**
 * Whether a rule condition holds.
 * @param {LogicComparator} comparator
 * @param {number} value - the device's read value
 * @param {number} target - the rule's threshold
 * @returns {boolean}
 */
export function isLogicComparatorMatching(comparator, value, target) {
    if (comparator === LOGIC_COMPARATOR_AT_LEAST) {
        return value >= target;
    }
    if (comparator === LOGIC_COMPARATOR_AT_MOST) {
        return value <= target;
    }
    if (comparator === LOGIC_COMPARATOR_EXACTLY) {
        return value === target;
    }
    if (comparator === LOGIC_COMPARATOR_NOT) {
        return value !== target;
    }
    throw new Error(`Unknown logic comparator ${comparator}`);
}

// Rules one terminal may hold, and conditions one rule may AND together.
export const LOGIC_RULE_CAP = 16;
export const LOGIC_CONDITION_CAP = 4;

// DEVICE reads one device's key; STORED sums logicStored across the network for an item type.
export const LOGIC_CONDITION_KIND_DEVICE = 0;
export const LOGIC_CONDITION_KIND_STORED = 1;
/** @typedef {number} LogicConditionKind */

// Save tables of terminal rules and their conditions.
export const LOGIC_RULE_TABLE = "LogicRule";
export const LOGIC_CONDITION_TABLE = "LogicRuleCondition";

const BELT_CHEVRON_SUFFIX = "-chevron";
// Shape name tokens, indexed by Direction.
const DIRECTION_TOKENS = ["up", "right", "down", "left"];
// Shape name tokens, indexed by LaneLevel from the buried one up.
const LEVEL_TOKENS = ["buried", "surface", "elevated"];

/**
 * One belt shape: a travel through a cell and the levels it enters and leaves at.
 */
export class BeltShapeEntry {

    /**
     * @param {Direction} direction - the belt's facing, the way items leave it
     * @param {BeltKindEntry} kindEntry
     */
    constructor(direction, kindEntry) {
        // The way items travel as they enter the belt.
        this.incoming = Direction.toWorld(kindEntry.inputDirection, direction);
        this.direction = direction;
        this.kind = kindEntry.kind;
        this.inLevel = kindEntry.inLevel;
        this.outLevel = kindEntry.outLevel;
        this.name = [
            "belt",
            DIRECTION_TOKENS[this.incoming],
            DIRECTION_TOKENS[direction],
            LEVEL_TOKENS[kindEntry.inLevel - LANE_LEVEL_BURIED],
            LEVEL_TOKENS[kindEntry.outLevel - LANE_LEVEL_BURIED],
        ].join("-");
    }
}

/**
 * @param {Direction} direction - the belt's facing, the way items leave it
 * @param {BeltType} kind
 * @returns {BeltShapeEntry} the shape a belt draws
 */
export function getBeltShape(direction, kind) {
    return new BeltShapeEntry(direction, getBeltKindEntryByKind(kind));
}

/**
 * The texture a belt draws: its shape, marked with a chevron along its line.
 * @param {Direction} direction - the belt's facing, the way items leave it
 * @param {BeltType} kind
 * @param {boolean} hasChevron
 * @returns {string}
 */
export function getBeltTextureName(direction, kind, hasChevron) {
    const shapeName = getBeltShape(direction, kind).name;
    if (hasChevron) {
        return `${shapeName}${BELT_CHEVRON_SUFFIX}`;
    }
    return shapeName;
}

/**
 * The circle a loose belt end draws.
 * @param {LaneLevel} level
 * @returns {string}
 */
export function getBeltEndTextureName(level) {
    return `belt-end-${LEVEL_TOKENS[level - LANE_LEVEL_BURIED]}`;
}

/**
 * Every belt shape: each kind in each facing.
 * @returns {BeltShapeEntry[]}
 */
export function getBeltShapes() {
    const shapes = [];
    for (const kindEntry of BELT_KIND_ENTRIES) {
        for (const direction of DIRECTIONS) {
            shapes.push(new BeltShapeEntry(direction, kindEntry));
        }
    }
    return shapes;
}
