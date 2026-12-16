import {Direction, LANE_LEVEL_SURFACE, LAYER_SURFACE, portAt, getPortOnEdgeOrNull, isPortConnecting} from "@spup/sdk";
import {isBeltType} from "./objectTypes.js";
import {
    BELT_TUNNEL_UP,
    BELT_TUNNEL_DOWN,
    BELT_UNDERGROUND,
    MAX_UNDERGROUND_LENGTH,
    tunnelStep,
} from "./constants.js";

/**
 * The level an object hands flow on at; anything but a lane cell hands it on at the surface.
 * @param {ObjectType} type
 * @returns {LaneLevel}
 */
function getOutLevelByType(type) {
    if (type.behavior.outLevel === undefined) {
        return LANE_LEVEL_SURFACE;
    }
    return type.behavior.outLevel;
}

/**
 * Every object whose output port hands flow into the belt's input port, at the level it takes in.
 * @param {ObjectsView|PlacementPreviewView} objects
 * @param {CacheEntry|ObjectPreviewEntry} belt
 * @param {PortDefinition} inputPort
 * @param {Vec} edge - where the input port sits
 * @returns {(CacheEntry|ObjectPreviewEntry)[]}
 */
function collectProducerEntries(objects, belt, inputPort, edge) {
    const type = belt.data.type;
    const sourceX = edge.x - Direction.dx(edge.direction);
    const sourceY = edge.y - Direction.dy(edge.direction);
    const candidates = new Set(objects.getAtTile(sourceX, sourceY));
    for (const entry of objects.getObjectsAt(sourceX, sourceY, LAYER_SURFACE)) {
        candidates.add(entry);
    }
    return Array.from(candidates).filter(entry => {
        const outputPort = getPortOnEdgeOrNull({
            ports: entry.data.type.getActivePortsByKind("outputPorts"),
            tileX: entry.tileX,
            tileY: entry.tileY,
            direction: entry.data.direction,
            edge,
        });
        return outputPort !== null
            && getOutLevelByType(entry.data.type) === type.behavior.inLevel
            && isPortConnecting(outputPort, entry.data.type, inputPort, type);
    });
}

/**
 * The way items will travel entering a belt: across the edge of the parent the lane rebuild would
 * choose, the newest, or along its own facing without one.
 * @param {ObjectsView|PlacementPreviewView} objects
 * @param {CacheEntry|ObjectPreviewEntry} belt
 * @returns {Direction}
 */
export function getBeltIncomingByEntry(objects, belt) {
    let parent = null;
    let incoming = belt.data.direction;
    for (const port of belt.data.type.getActivePortsByKind("inputPorts")) {
        const edge = portAt(port, belt.tileX, belt.tileY, belt.data.direction);
        for (const producer of collectProducerEntries(objects, belt, port, edge)) {
            if (parent === null || producer.id > parent.id) {
                parent = producer;
                incoming = edge.direction;
            }
        }
    }
    return incoming;
}

/**
 * The way items will travel entering each placed belt the previewed placement can rebend: those
 * across the output ports of the objects it places and replaces.
 * @param {PlacementPreviewView} preview
 * @returns {Map<number, Direction>} incoming by belt id
 */
export function collectPreviewIncomings(preview) {
    const incomings = new Map();
    const placed = new Set(preview.getPlacedEntries());
    for (const source of [...placed, ...preview.getReplacedEntries()]) {
        for (const port of source.data.type.getActivePortsByKind("outputPorts")) {
            const edge = portAt(port, source.tileX, source.tileY, source.data.direction);
            for (const entry of preview.getAtTile(edge.x, edge.y)) {
                if (isBeltType(entry.data.type) && !placed.has(entry)) {
                    incomings.set(entry.id, getBeltIncomingByEntry(preview, entry));
                }
            }
        }
    }
    return incomings;
}

/**
 * Walks `mouth`'s tunnel along its axis, returning the buried tiles and the paired opposite mouth (or null).
 * @param {ObjectsView} index
 * @param {CacheEntry} mouth
 * @returns {TunnelWalk}
 */
export function walkTunnel(index, mouth) {
    const {dx, dy} = tunnelStep(mouth.data.type.beltKind, mouth.data.direction);
    const pairType = mouth.data.type.beltKind === BELT_TUNNEL_UP ? BELT_TUNNEL_DOWN : BELT_TUNNEL_UP;

    let x = mouth.tileX;
    let y = mouth.tileY;
    const tiles = [];
    for (let i = 0; i < MAX_UNDERGROUND_LENGTH + 1; i += 1) {
        x += dx;
        y += dy;
        const entries = index.getAtTile(x, y);
        // A tunnel's undergrounds face its mouths' direction, so skip a crossing tunnel's.
        const underground = entries.find(entry =>
            entry.data.type.beltKind === BELT_UNDERGROUND && entry.data.direction === mouth.data.direction
        );
        if (underground !== undefined) {
            tiles.push({x, y});
            continue;
        }
        const pair = entries.find(entry =>
            entry.data.type.beltKind === pairType && entry.data.direction === mouth.data.direction
        );
        if (pair === undefined) {
            return {tiles, pair: null};
        }
        return {tiles, pair};
    }
    return {tiles, pair: null};
}

/**
 * Whether a belt type is a tunnel entrance or exit.
 * @param {number} type
 * @returns {boolean}
 */
export function isTunnelMouth(type) {
    return type === BELT_TUNNEL_UP || type === BELT_TUNNEL_DOWN;
}

/**
 * Scans from (x, y) along a `kind` mouth's tunnel axis for its partner mouth; a same-kind mouth in
 * between blocks the pairing. Shared by the sim (`BeltBehavior`) and the client tool
 * (`BeltTool`), each supplying its own belt lookup.
 * @param {number} x
 * @param {number} y
 * @param {Direction} direction
 * @param {BeltType} kind - BELT_TUNNEL_DOWN or BELT_TUNNEL_UP
 * @param {function(number, number): {type: BeltType, direction: Direction}[]} beltsAt - candidates on a tile
 * @returns {object|null} the matched partner-kind belt (whatever shape `beltsAt` returns), or null
 */
export function getTunnelPartnerOrNull(x, y, direction, kind, beltsAt) {
    const {dx, dy} = tunnelStep(kind, direction);
    const partnerKind = kind === BELT_TUNNEL_UP ? BELT_TUNNEL_DOWN : BELT_TUNNEL_UP;
    let cx = x;
    let cy = y;
    for (let i = 1; i < MAX_UNDERGROUND_LENGTH + 2; i += 1) {
        cx += dx;
        cy += dy;
        for (const belt of beltsAt(cx, cy)) {
            if (belt.type === kind) {
                return null;
            }
            if (belt.type === partnerKind && belt.direction === direction) {
                return belt;
            }
        }
    }
    return null;
}

/**
 * @param {{x: number, y: number, type: number, direction: Direction} tunnelParent}
 * @param {{x: number, y: number, type: number, direction: Direction} options}
 * @returns {Point[]}
 */
export function getUndergroundBeltsToCreate(tunnelParent, options) {
    if (tunnelParent === null || tunnelParent.direction !== options.direction
        || !isTunnelMouth(tunnelParent.type)
        || (tunnelParent.x !== options.x && tunnelParent.y !== options.y)) {
        throw new Error("Invalid tunnel parent for underground belt creation");
    }

    const x1 = tunnelParent.type === BELT_TUNNEL_UP ? options.x : tunnelParent.x;
    const y1 = tunnelParent.type === BELT_TUNNEL_UP ? options.y : tunnelParent.y;
    let x2 = tunnelParent.type === BELT_TUNNEL_UP ? tunnelParent.x : options.x;
    let y2 = tunnelParent.type === BELT_TUNNEL_UP ? tunnelParent.y : options.y;

    let dx = 0;
    if (x2 !== x1) {
        if (x2 < x1) {
            dx = -1;
        } else {
            dx = 1;
        }
    }
    let dy = 0;
    if (y2 !== y1) {
        if (y2 < y1) {
            dy = -1;
        } else {
            dy = 1;
        }
    }

    x2 -= dx;
    y2 -= dy;

    let x = x1;
    let y = y1;

    const undergrounds = [];
    while (x !== x2 || y !== y2) {
        x += dx;
        y += dy;
        undergrounds.push({x, y});
    }

    if (undergrounds.length > MAX_UNDERGROUND_LENGTH) {
        return [];
    }

    return undergrounds;
}
