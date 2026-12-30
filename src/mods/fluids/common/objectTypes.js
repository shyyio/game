import {
    JoinedLineObjectType,
    ObjectType,
    PortDefinition,
    PlacementRule,
    Direction,
    DIRECTIONS,
    CONVEYS_FLUID,
    CONVEYS_ITEM,
    LAYER_SURFACE,
    SignalPinDefinition,
    portAt,
    BUS,
} from "@spup/sdk";
import {DRAW_LAYER_PIPE, TANK_CAPACITY, fluidColor} from "./constants.js";
import {PipeBehavior} from "../sim/PipeBehavior.js";
import {TankBehavior} from "../sim/TankBehavior.js";

// The toolbar sections this mod's tools sit in.
const TOOL_SECTION_LOGISTICS = "Logistics";

// Joins the objects whose fluid ports meet it.
class PipeObjectType extends JoinedLineObjectType {

    getPortSidesAt(objects, tileX, tileY) {
        return DIRECTIONS.filter(side => objects
            .getObjectsAt(tileX + Direction.dx(side), tileY + Direction.dy(side), LAYER_SURFACE)
            .some(entry => entry.data.type.conveys !== CONVEYS_ITEM && hasPortOnEdge(entry, tileX, tileY, side)));
    }
}

/**
 * Whether one of a placed object's ports crosses the edge from (tileX, tileY) toward `side`, the
 * object standing on that side.
 * @param {CacheEntry} entry
 * @param {number} tileX
 * @param {number} tileY
 * @param {Direction} side
 * @returns {boolean}
 */
function hasPortOnEdge(entry, tileX, tileY, side) {
    const type = entry.data.type;
    const neighborX = tileX + Direction.dx(side);
    const neighborY = tileY + Direction.dy(side);
    for (const port of type.getSurfacePortsByKind("inputPorts")) {
        const placed = portAt(port, entry.tileX, entry.tileY, entry.data.direction);
        if (placed.x === neighborX && placed.y === neighborY && placed.direction === side) {
            return true;
        }
    }
    const towardPipe = Direction.invert(side);
    for (const port of type.getSurfacePortsByKind("outputPorts")) {
        const placed = portAt(port, entry.tileX, entry.tileY, entry.data.direction);
        if (placed.x === tileX && placed.y === tileY && placed.direction === towardPipe) {
            return true;
        }
    }
    return false;
}

// Portless: the network derives boundary ports from adjacency.
export const PipeType = new PipeObjectType({
    name: "Pipe",
    toolId: 7,
    toolSection: TOOL_SECTION_LOGISTICS,
    geometry: "1x1",
    drawLayerIndex: DRAW_LAYER_PIPE,
    mapColor: BUS,
    directional: false,
    label: "Pipe",
    behavior: new PipeBehavior(),
    placement: new PlacementRule({shouldReplaceSameKind: true}),
    conveys: CONVEYS_FLUID,
});

/**
 * Whether an ObjectType is the pipe.
 * @param {ObjectType} type
 * @returns {boolean}
 */
export function isPipeType(type) {
    return type.behavior instanceof PipeBehavior;
}

// Fills its body with the fluid it holds.
class TankObjectType extends ObjectType {

    getBodyFillOrNull(data) {
        if (data.amount === 0) {
            return null;
        }
        return {color: fluidColor(data.fluidType), fraction: data.amount / this.behavior.capacity};
    }
}

// Fed from below at its bottom-left tile, emitting above its top-right, both by fluid ports; the
// output port opts out of item rendering.
export const TankType = new TankObjectType({
    name: "Tank",
    toolId: 8,
    toolSection: TOOL_SECTION_LOGISTICS,
    inputPorts: [
        new PortDefinition("inputPort", {x: 0, y: 1, direction: Direction.UP}, true, true),
    ],
    outputPorts: [
        new PortDefinition("outputPort", {x: 1, y: -1, direction: Direction.UP}, false, true),
    ],
    geometry: "2x2",
    label: "Tank",
    behavior: new TankBehavior({capacity: TANK_CAPACITY}),
    signalPin: new SignalPinDefinition(-1, 0),
});
