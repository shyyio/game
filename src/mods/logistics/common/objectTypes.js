import {
    ObjectType,
    PortDefinition,
    PlacementRule,
    Direction,
    DIRECTIONS,
    RoadBehavior,
    HousingBehavior,
    CONVEYS_ITEM,
    LANE_LEVEL_SURFACE,
    rotate,
    SignalPinDefinition,
    SIGNAL,
    WIRE,
    ELEVATED_WIRE,
    VIA,
    ROAD_EDGE,
} from "@spup/sdk";
import {
    BELT_NORMAL,
    BELT_TUNNEL_DOWN,
    BELT_TUNNEL_UP,
    BELT_UNDERGROUND,
    getBeltTextureName,
    BELT_RAMP_UP_1,
    BELT_ELEVATED_1,
    BELT_RAMP_DOWN_1,
    getBeltKindEntryByKind,
    getBuildLevelByBeltKind,
    HOUSING_WORKER_SUPPLY,
    DRAW_LAYER_ROAD,
    DRAW_LAYER_TRACE,
    DRAW_LAYER_BELT,
} from "./constants.js";
import {inferBeltParent, inferElevatedBeltParent, getIncomingDirection} from "./geometry.js";
import {SplitterBehavior} from "../sim/SplitterBehavior.js";
import {BeltBehavior} from "../sim/BeltBehavior.js";
import {GateBehavior} from "../sim/GateBehavior.js";
import {TraceBehavior} from "../sim/TraceBehavior.js";
import {LogicTerminalBehavior} from "../sim/LogicTerminalBehavior.js";

// The toolbar sections this mod's tools sit in.
export const TOOL_SECTION_LOGISTICS = "Logistics";
const TOOL_SECTION_SIGNALS = "Signals";

// One ObjectType per belt kind (the objectTypeId carries the kind on the wire); `bespokeClient` opts
// out of the derived bundles since BeltDrawLayer/BeltTool stay bespoke.
class BeltObjectType extends ObjectType {

    /**
     * @param {object} config - ObjectType config plus `beltKind`
     */
    constructor(config) {
        const {beltKind, ...base} = config;
        super({
            ...base,
            geometry: "1x1",
            behavior: new BeltBehavior({beltKind}),
            bespokeClient: true,
            conveys: CONVEYS_ITEM,
            placement: new PlacementRule({isConveyor: beltKind === BELT_NORMAL, isCopyable: beltKind !== BELT_UNDERGROUND}),
            inputPorts: [
                new PortDefinition("virtualLeft", {x: 0, y: 0, direction: Direction.RIGHT}),
                new PortDefinition("virtualDown", {x: 0, y: 0, direction: Direction.UP}),
                new PortDefinition("virtualRight", {x: 0, y: 0, direction: Direction.LEFT}),
            ],
            outputPorts: [
                new PortDefinition("virtualUp", {x: 0, y: -1, direction: Direction.UP}, false),
            ],
        });
        this.beltKind = beltKind;
    }

    // Bent by the parent the lane rebuild would give it, facing UP since the ghost turns; a lone belt
    // is a whole line, so the ghost carries its chevron.
    getTextureNameAt(objects, tileX, tileY, direction, data) {
        let parent;
        if (getBuildLevelByBeltKind(this.beltKind) === LANE_LEVEL_SURFACE) {
            parent = inferBeltParent(objects, tileX, tileY, direction);
        } else {
            parent = inferElevatedBeltParent(objects, tileX, tileY, direction);
        }
        const incoming = Direction.toLocal(getIncomingDirection(direction, tileX, tileY, parent), direction);
        return getBeltTextureName(incoming, Direction.UP, this.beltKind, true);
    }

    // A non-merging kind takes only its straight-axis input (local UP); outputs are unchanged.
    getActivePortsByKind(portKind) {
        if (portKind === "inputPorts" && !getBeltKindEntryByKind(this.beltKind).isMerging) {
            return this.inputPorts.filter(port => port.direction === Direction.UP);
        }
        return this[portKind];
    }

    // Ports a surface neighbor can connect to: only the end this kind keeps on the surface.
    getSurfacePortsByKind(portKind) {
        const entry = getBeltKindEntryByKind(this.beltKind);
        if (portKind === "inputPorts") {
            if (entry.inLevel === LANE_LEVEL_SURFACE) {
                return this.getActivePortsByKind(portKind);
            }
            return [];
        }
        if (entry.outLevel === LANE_LEVEL_SURFACE) {
            return this.outputPorts;
        }
        return [];
    }
}

/**
 * Whether an ObjectType is one of the belt kinds.
 * @param {ObjectType} type
 * @returns {boolean}
 */
export function isBeltType(type) {
    return type instanceof BeltObjectType;
}

/**
 * The position layer a belt occupies: its level's when it stands off the surface at both ends, the
 * surface otherwise, ramps included.
 * @param {ObjectType} type
 * @param {Direction} direction
 * @returns {string}
 */
export function getLayerByBeltType(type, direction) {
    return type.behavior.getPositionLayersByDirection(direction)[0];
}

/**
 * @param {BeltType} kind
 * @returns {ObjectType} the belt type of that kind
 */
export function getBeltTypeByKind(kind) {
    // Declared in kind order, so the ordinal indexes the table.
    const type = BELT_TYPES[kind];
    if (type === undefined) {
        throw new Error(`No belt type of kind ${kind}`);
    }
    return type;
}

export const BeltType = new BeltObjectType({
    name: "Belt",
    beltKind: BELT_NORMAL,
    label: "Belt",
    mapColor: WIRE,
    initialPlacementLimit: 1000,
});

export const BeltTunnelDownType = new BeltObjectType({
    name: "BeltTunnelDown",
    beltKind: BELT_TUNNEL_DOWN,
    label: "Tunnel entrance",
    mapColor: VIA,
});

export const BeltTunnelUpType = new BeltObjectType({
    name: "BeltTunnelUp",
    beltKind: BELT_TUNNEL_UP,
    label: "Tunnel exit",
    mapColor: VIA,
});

export const BeltUndergroundType = new BeltObjectType({
    name: "BeltUnderground",
    beltKind: BELT_UNDERGROUND,
    label: "Underground belt",
    mapColor: VIA,
    overworldVisible: false,
});

export const BeltRampUp1Type = new BeltObjectType({
    name: "BeltRampUp1",
    beltKind: BELT_RAMP_UP_1,
    label: "Ramp to level 1",
    mapColor: ELEVATED_WIRE,
});

export const BeltElevated1Type = new BeltObjectType({
    name: "BeltElevated1",
    beltKind: BELT_ELEVATED_1,
    label: "Level 1 belt",
    mapColor: ELEVATED_WIRE,
});

export const BeltRampDown1Type = new BeltObjectType({
    name: "BeltRampDown1",
    beltKind: BELT_RAMP_DOWN_1,
    label: "Ramp to ground",
    mapColor: ELEVATED_WIRE,
});

const BELT_TYPES = [
    BeltType,
    BeltTunnelDownType,
    BeltTunnelUpType,
    BeltUndergroundType,
    BeltRampUp1Type,
    BeltElevated1Type,
    BeltRampDown1Type,
];

// The splitter's hourglass facing up, in tiles from its origin tile's center: an arm from each port
// to the node between the two lanes, in port order, inputs first.
const SPLITTER_ARMS = [
    [{x: 0, y: 0.5}, {x: 0.5, y: 0}],
    [{x: 1, y: 0.5}, {x: 0.5, y: 0}],
    [{x: 0.5, y: 0}, {x: 0, y: -0.5}],
    [{x: 0.5, y: 0}, {x: 1, y: -0.5}],
];

// Draws as an hourglass, narrowed to a fork on a side with one port connected.
class SplitterObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        return `${this.textureName}/${this.getArmMaskAt(objects, tileX, tileY, direction)}`;
    }

    getLinePathsAt(objects, tileX, tileY, direction, data) {
        return this.getArmPaths(this.getArmMaskAt(objects, tileX, tileY, direction), direction);
    }

    /**
     * The arms drawn, one bit per port in port order, inputs first: on each side, with exactly one
     * port connected, that port's arm alone; otherwise both.
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {number}
     */
    getArmMaskAt(objects, tileX, tileY, direction) {
        const connections = objects.connectedPorts({tileX, tileY, data: {type: this, direction}});
        const connectedNames = new Set(connections.map(connection => connection.key));
        const inputMask = getArmMaskByPorts(this.inputPorts, connectedNames);
        const outputMask = getArmMaskByPorts(this.outputPorts, connectedNames);
        return inputMask | (outputMask << this.inputPorts.length);
    }

    /**
     * The arms a mask names, turned to face `direction`.
     * @param {number} mask
     * @param {Direction} direction
     * @returns {Point[][]}
     */
    getArmPaths(mask, direction) {
        return SPLITTER_ARMS.filter((arm, index) => (mask & (1 << index)) !== 0).map(arm => arm.map(point => {
            const turned = rotate({x: point.x, y: point.y, direction: Direction.UP}, direction);
            return {x: turned.x, y: turned.y};
        }));
    }
}

/**
 * One bit per port on one side of the splitter: the connected port alone when exactly one is, else
 * every port.
 * @param {PortDefinition[]} ports
 * @param {Set<string>} connectedNames
 * @returns {number}
 */
function getArmMaskByPorts(ports, connectedNames) {
    const connectedPorts = ports.filter(port => connectedNames.has(port.name));
    if (connectedPorts.length === 1) {
        return 1 << ports.indexOf(connectedPorts[0]);
    }
    return (1 << ports.length) - 1;
}

// A 1x2 router; each item flows in_X -> int_X -> out_Y, resting a tick in int_X and a visible
// tick in out_Y.
export const SplitterType = new SplitterObjectType({
    name: "Splitter",
    toolId: 4,
    toolSection: TOOL_SECTION_LOGISTICS,
    inputPorts: [
        new PortDefinition("inputPortA", {x: 0, y: 0, direction: Direction.UP}),
        new PortDefinition("inputPortB", {x: 1, y: 0, direction: Direction.UP}),
    ],
    outputPorts: [
        new PortDefinition("outputPortA", {x: 0, y: -1, direction: Direction.UP}),
        new PortDefinition("outputPortB", {x: 1, y: -1, direction: Direction.UP}),
    ],
    internalPorts: [
        new PortDefinition("internalPortA"),
        new PortDefinition("internalPortB"),
    ],
    geometry: "1x2",
    label: "Splitter",
    mapColor: WIRE,
    behavior: new SplitterBehavior(),
    conveys: CONVEYS_ITEM,
    shouldRouteItemsThroughCenter: true,
    drawLayerIndex: DRAW_LAYER_BELT,
});

// Draws an arm toward each road beside it: one bit per direction in its texture name.
class RoadObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        let mask = 0;
        for (const side of DIRECTIONS) {
            const neighbors = objects.getObjectsAt(tileX + Direction.dx(side), tileY + Direction.dy(side), this.positionLayer);
            if (neighbors.some(entry => entry.data.type === this)) {
                mask |= 1 << side;
            }
        }
        return `${this.textureName}/${mask}`;
    }
}

// A road cell of the worker network; workers walk it from Housing to machines.
export const RoadType = new RoadObjectType({
    name: "Road",
    toolId: 5,
    toolSection: TOOL_SECTION_LOGISTICS,
    geometry: "1x1",
    mapColor: ROAD_EDGE,
    drawLayerIndex: DRAW_LAYER_ROAD,
    directional: false,
    label: "Road",
    behavior: new RoadBehavior(),
    placement: new PlacementRule({shouldReplaceSameKind: true, shouldDragToPlace: true}),
});

/**
 * Whether an ObjectType is the gate.
 * @param {ObjectType} type
 * @returns {boolean}
 */
export function isGateType(type) {
    return type.behavior instanceof GateBehavior;
}

const toggleGate = (entry, session, client) => client.cache.writer("logistics").toggleGate(entry.id);

// The synced `data.open`/`data.fluid` pick among four textures; a ghost is an open item gate.
class GateObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        if (data === null) {
            return this.textureName;
        }
        let name = this.textureName;
        if (data.fluid === 1) {
            name += "/fluid";
            if (data.open === 0) {
                name += "-closed";
            }
        } else if (data.open === 0) {
            name += "/closed";
        }
        return name;
    }
}

// A click-to-toggle flow stop facing the flow direction; adopts the kind of the first transport
// coupled to it.
export const GateType = new GateObjectType({
    name: "Gate",
    toolId: 28,
    toolSection: TOOL_SECTION_SIGNALS,
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP})],
    internalPorts: [new PortDefinition("internalPort")],
    geometry: "1x1",
    label: "Gate",
    behavior: new GateBehavior(),
    tapAction: toggleGate,
    signalPin: new SignalPinDefinition(-1, 0),
    shouldRouteItemsThroughCenter: true,
    drawLayerIndex: DRAW_LAYER_BELT,
});

/**
 * A trace's sides that lead somewhere: to a trace beside it, or to a device whose pin it is.
 * @param {ObjectsView} objects
 * @param {ObjectType} traceType
 * @param {number} tileX
 * @param {number} tileY
 * @returns {Direction[]}
 */
function getTraceSidesAt(objects, traceType, tileX, tileY) {
    const sides = [];
    for (const side of DIRECTIONS) {
        const neighbors = objects.getObjectsAt(tileX + Direction.dx(side), tileY + Direction.dy(side), traceType.positionLayer);
        if (neighbors.some(entry => entry.data.type === traceType || isPinAt(entry, tileX, tileY))) {
            sides.push(side);
        }
    }
    return sides;
}

/**
 * Whether the placed object's signal pin is the tile (tileX, tileY).
 * @param {CacheEntry} entry
 * @param {number} tileX
 * @param {number} tileY
 * @returns {boolean}
 */
function isPinAt(entry, tileX, tileY) {
    const pin = entry.data.type.getSignalPinAt(entry.tileX, entry.tileY, entry.data.direction);
    return pin !== null && pin.x === tileX && pin.y === tileY;
}

// Textures by side mask: one bit per side a trace leads to.
class TraceObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        let mask = 0;
        for (const side of getTraceSidesAt(objects, this, tileX, tileY)) {
            mask |= 1 << side;
        }
        return `${this.textureName}/${mask}`;
    }

    getLineSidesAt(objects, tileX, tileY, direction, data) {
        return getTraceSidesAt(objects, this, tileX, tileY);
    }
}

// A signal trace tile; adjacent traces join, and a trace on a device's pin joins the device.
export const TraceType = new TraceObjectType({
    name: "Trace",
    toolId: 30,
    toolSection: TOOL_SECTION_SIGNALS,
    geometry: "1x1",
    mapColor: SIGNAL,
    drawLayerIndex: DRAW_LAYER_TRACE,
    directional: false,
    label: "Trace",
    behavior: new TraceBehavior(),
    placement: new PlacementRule({shouldReplaceSameKind: true, shouldDragToPlace: true}),
});

/**
 * Whether an ObjectType is the signal trace.
 * @param {ObjectType} type
 * @returns {boolean}
 */
export function isTraceType(type) {
    return type.behavior instanceof TraceBehavior;
}

/**
 * Whether an ObjectType is the logic terminal.
 * @param {ObjectType} type
 * @returns {boolean}
 */
export function isTerminalType(type) {
    return type.behavior instanceof LogicTerminalBehavior;
}

const openTerminalConfig = (entry, session, client) => client.cache.writer("logistics").openTerminalConfig(entry.id);

// The config surface of a logic network; portless, joined to it by a trace on its pin.
export const LogicTerminalType = new ObjectType({
    name: "LogicTerminal",
    toolId: 29,
    toolSection: TOOL_SECTION_SIGNALS,
    geometry: "1x1",
    directional: false,
    label: "Logic Terminal",
    behavior: new LogicTerminalBehavior(),
    tapAction: openTerminalConfig,
    signalPin: new SignalPinDefinition(-1, 0),
});

export const HousingType = new ObjectType({
    name: "Housing",
    toolId: 6,
    toolSection: TOOL_SECTION_LOGISTICS,
    geometry: "2x2",
    directional: false,
    label: "Housing",
    behavior: new HousingBehavior({workerSupply: HOUSING_WORKER_SUPPLY}),
    placement: new PlacementRule({shouldAdvanceOnPlace: false}),
});
