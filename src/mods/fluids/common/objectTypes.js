import {
    ObjectType,
    PortDefinition,
    PlacementRule,
    Direction,
    DIRECTIONS,
    CONVEYS_FLUID,
    CONVEYS_ITEM,
    LAYER_SURFACE,
} from "@spup/sdk";
import {DRAW_LAYER_PIPE, MAP_COLOR_PIPE, TANK_CAPACITY} from "./constants.js";
import {PipeBehavior} from "../sim/PipeBehavior.js";
import {TankBehavior} from "../sim/TankBehavior.js";

// Draws an arm toward each neighbor it joins, on the map too: one bit per direction in its texture name.
class PipeObjectType extends ObjectType {

    getTextureNameAt(objects, tileX, tileY, direction, data) {
        let mask = 0;
        for (const side of this.getMapSidesAt(objects, tileX, tileY, direction, data)) {
            mask |= 1 << side;
        }
        return `${this.textureName}/${mask}`;
    }

    getMapSidesAt(objects, tileX, tileY, direction, data) {
        return DIRECTIONS.filter(side => this._isJoinedAt(objects, tileX + Direction.dx(side), tileY + Direction.dy(side)));
    }

    /**
     * Whether a pipe, or an object a pipe can feed or drain, stands at the tile.
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     * @private
     */
    _isJoinedAt(objects, tileX, tileY) {
        for (const entry of objects.getObjectsAt(tileX, tileY, LAYER_SURFACE)) {
            const type = entry.data.type;
            const hasPorts = type.inputPorts.length + type.outputPorts.length > 0;
            if (type === this || (type.conveys !== CONVEYS_ITEM && hasPorts)) {
                return true;
            }
        }
        return false;
    }
}

// Portless: the network derives boundary ports from adjacency.
export const PipeType = new PipeObjectType({
    name: "Pipe",
    toolId: 7,
    geometry: "1x1",
    drawLayerIndex: DRAW_LAYER_PIPE,
    mapColor: MAP_COLOR_PIPE,
    directional: false,
    label: "Pipe",
    behavior: new PipeBehavior(),
    placement: new PlacementRule({shouldDragToPlace: true, shouldReplaceSameKind: true}),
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

// Fed from below at its bottom-left tile, emitting above its top-right; the fluid output port opts
// out of item rendering.
export const TankType = new ObjectType({
    name: "Tank",
    toolId: 8,
    inputPorts: [
        new PortDefinition("inputPort", {x: 0, y: 1, direction: Direction.UP}),
    ],
    outputPorts: [
        new PortDefinition("outputPort", {x: 1, y: -1, direction: Direction.UP}, false),
    ],
    geometry: "2x2",
    label: "Tank",
    behavior: new TankBehavior({capacity: TANK_CAPACITY}),
    wireAnchor: {x: 0.5, y: 0.2},
});
