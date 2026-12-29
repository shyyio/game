import {ObjectType, PortDefinition, PlacementRule, Direction} from "@spup/sdk";
import {StationBehavior} from "../sim/StationBehavior.js";
import {STATION_HEIGHT, STATION_PLACEMENT_LIMIT, STATION_SLOT_COUNT, STATION_WIDTH} from "./constants.js";

// The toolbar section this mod's tool sits in.
const TOOL_SECTION_LOGISTICS = "Logistics";

/**
 * Each slot's input port, entering its column from the side away from the track.
 * @returns {PortDefinition[]}
 */
function buildSlotInputPorts() {
    const ports = [];
    for (let slotIndex = 0; slotIndex < STATION_SLOT_COUNT; slotIndex++) {
        ports.push(new PortDefinition(`slot${slotIndex}InputPort`, {x: slotIndex, y: STATION_HEIGHT - 1, direction: Direction.UP}));
    }
    return ports;
}

/**
 * Each slot's output port, on the same edge as its input port.
 * @returns {PortDefinition[]}
 */
function buildSlotOutputPorts() {
    const ports = [];
    for (let slotIndex = 0; slotIndex < STATION_SLOT_COUNT; slotIndex++) {
        ports.push(new PortDefinition(`slot${slotIndex}OutputPort`, {x: slotIndex, y: STATION_HEIGHT, direction: Direction.DOWN}));
    }
    return ports;
}

export const StationType = new ObjectType({
    name: "TrainStation",
    toolId: 10,
    toolSection: TOOL_SECTION_LOGISTICS,
    inputPorts: buildSlotInputPorts(),
    outputPorts: buildSlotOutputPorts(),
    geometry: `${STATION_WIDTH}x${STATION_HEIGHT}`,
    label: "Train Station",
    placement: new PlacementRule({shouldAdvanceOnPlace: false, shouldSnapToSite: true}),
    initialPlacementLimit: STATION_PLACEMENT_LIMIT,
    // Opens the config panel; confirming it is what sends ConfigureStationSlotMessage.
    tapAction: (entry, session, client) => client.cache.writer("railway").openConfig(entry.id),
    behavior: new StationBehavior(),
});
