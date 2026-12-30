// Builds the full production chain, end to end, as a real placed factory
// (extractors, machines, belts, pipes, seed inlets a train station's belts reach, a coal-merging
// splitter, a gated air tank, a belt gate, an elevated span and a tunnel, and a Logic Terminal traced
// to the gates and tank)
// — not scripted item-shuttling. Every
// producer instance hands into exactly one consumer port (a tree, never a shared fan-out network), so
// placement uses a simple tree layout: each leaf gets its own horizontal lane, each internal node
// inherits its leftmost child's lane, and a node's children sit as far south as that node's own
// body and connectors need (root/Fill north, leaves south, matching this game's north-flowing port
// convention — see project_pipe_port_geometry).

import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {DIRECTIONS, Direction} from "@/common/constants.js";
import {LANE_LEVEL_SURFACE} from "@/sim/LaneIndex.js";
import {
    BeltType,
    getBeltTypeByKind,
    BeltRampUp1Type,
    BeltElevated1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
    SplitterType,
    GateType,
    LogicTerminalType,
    TraceType,
} from "@/mods/logistics/common/objectTypes.js";
import {MAX_UNDERGROUND_LENGTH, getBeltKindByTravel} from "@/mods/logistics/common/constants.js";
import {
    WaterResourceType,
    GraveyardResourceType,
    OxideDepositResourceType,
    CoalDepositResourceType,
    QuartzDepositResourceType,
} from "@/mods/base-game/common/resourceTypes.js";
import {addResourcePatchAt} from "@/test/resourcePatchFixture.js";
import {PipeType, TankType} from "@/mods/fluids/common/objectTypes.js";
import {
    ExtractorType,
    GreenhouseType,
    BlenderType,
    SpawningPoolType,
    TormentChamberType,
    BrewType,
    BakeType,
    BlastFurnaceType,
    FormingMachineType,
    DelicateAssemblyType,
    FillType,
    AirFilterType,
} from "@/mods/base-game/common/objectTypes.js";
import {ITEM_TYPE_CABBAGE_SEED, ITEM_TYPE_MUSHROOM_SPORE} from "@/mods/base-game/common/constants.js";

// Column spacing between sibling leaf lanes: the widest object is 3 tiles, and a connector climbs in
// the column of the port it leaves or enters, never beside it.
const LANE_WIDTH = 3;

// The player this factory is built for: pre-funded and pre-claimed, so its station's train is out
// buying seeds from tick one.
export const STIMPACK_FACTORY_PLAYER_REF = 1;

// The Logic Terminal's tile from the factory origin: north of the bridged belt, so its traces reach
// the tank beneath that belt's elevated span.
const TERMINAL_OFFSET_X = 7;
const TERMINAL_OFFSET_Y = 3;

/**
 * @param {string} name label only, for readability while debugging a layout
 * @param {ObjectType} type
 * @param {Array<{portIndex: number, child: object}>} children
 * @returns {object}
 */
function machineNode(name, type, children = []) {
    return {kind: "machine", name, type, children};
}

/**
 * @param {ResourceType} resourceType
 * @returns {object}
 */
function resourceLeaf(resourceType) {
    return {kind: "resource", name: resourceType.name, resourceType, children: []};
}

/**
 * A tank buffering the fluid its one child pipes in through a gate.
 * @param {object} child
 * @returns {object}
 */
function tankNode(child) {
    return {kind: "tank", name: "Tank", type: TankType, children: [{portIndex: 0, isGated: true, child}]};
}

/**
 * The tile a seed enters the factory at, for a belt from the factory's station to reach.
 * @param {number} itemTypeId
 * @returns {object}
 */
function inletLeaf(itemTypeId) {
    return {kind: "inlet", name: "Inlet", itemTypeId, children: []};
}

// The whole chain, root (Fill, makes Stimpack) down to leaves (raw resources / seed inlets).
// Every ObjectType here only ever receives one recipe's worth of inputs at its one placed
// instance, so MachineBehavior self-selects the right recipe — no explicit recipe index needed.
function buildTree() {
    return machineNode("Fill", FillType, [
        {portIndex: 0, child: machineNode("DelicateAssembly", DelicateAssemblyType, [
            {portIndex: 0, child: machineNode("FormingMachine", FormingMachineType, [
                {portIndex: 0, child: machineNode("BlastFurnace", BlastFurnaceType, [
                    {portIndex: 0, child: resourceLeaf(OxideDepositResourceType)},
                    {portIndex: 1, child: machineNode("Bake(Coke)", BakeType, [
                        {portIndex: 0, child: machineNode("Splitter(Coal)", SplitterType, [
                            {portIndex: 0, child: resourceLeaf(CoalDepositResourceType)},
                            {portIndex: 1, child: resourceLeaf(CoalDepositResourceType)},
                        ])},
                    ])},
                    {portIndex: 2, child: tankNode(machineNode("AirFilter", AirFilterType))},
                ])},
            ])},
            {portIndex: 1, isBridged: true, child: machineNode("Bake(Glass)", BakeType, [
                {portIndex: 0, child: resourceLeaf(QuartzDepositResourceType)},
            ])},
        ])},
        {portIndex: 1, child: machineNode("Brew(Overload)", BrewType, [
            {portIndex: 0, isGated: true, child: machineNode("TormentChamber", TormentChamberType, [
                {portIndex: 0, child: machineNode("SpawningPool", SpawningPoolType, [
                    {portIndex: 0, child: machineNode("Blender", BlenderType, [
                        {portIndex: 0, child: machineNode("Greenhouse(Food)", GreenhouseType, [
                            {portIndex: 0, child: inletLeaf(ITEM_TYPE_CABBAGE_SEED)},
                            {portIndex: 1, child: resourceLeaf(WaterResourceType)},
                        ])},
                    ])},
                    {portIndex: 1, child: resourceLeaf(GraveyardResourceType)},
                ])},
            ])},
            {portIndex: 1, child: machineNode("Brew(Base)", BrewType, [
                {portIndex: 0, child: machineNode("Greenhouse(Mushroom)", GreenhouseType, [
                    {portIndex: 0, child: inletLeaf(ITEM_TYPE_MUSHROOM_SPORE)},
                    {portIndex: 1, child: resourceLeaf(WaterResourceType)},
                ])},
                {portIndex: 1, child: resourceLeaf(WaterResourceType)},
            ])},
        ])},
    ]);
}

/**
 * Leaves get a unique lane (leftmost-first DFS order); an internal node inherits its leftmost
 * child's lane, keeping every node directly above (or beside, for non-leftmost children) its own
 * subtree — no two sibling subtrees ever share a lane.
 * @param {object} node
 * @param {{next: number}} counter
 * @returns {number}
 */
function assignLanes(node, counter) {
    if (node.children.length === 0) {
        node.lane = counter.next;
        counter.next += 1;
        return node.lane;
    }
    let lane = null;
    for (const edge of node.children) {
        const childLane = assignLanes(edge.child, counter);
        if (lane === null) {
            lane = childLane;
        }
    }
    node.lane = lane;
    return node.lane;
}

/**
 * The lane-relative column a node's output climbs in.
 * @param {object} node
 * @returns {number}
 */
function outputColumn(node) {
    if (node.kind === "inlet") {
        return node.lane * LANE_WIDTH;
    }
    return node.lane * LANE_WIDTH + placedType(node).outputPorts[0].x;
}

/**
 * The lane-relative column one of a node's input ports takes from.
 * @param {object} node
 * @param {number} portIndex
 * @returns {number}
 */
function inputColumn(node, portIndex) {
    return node.lane * LANE_WIDTH + placedType(node).inputPorts[portIndex].x;
}

/**
 * The rows between a node's own row and its children's: its body, the connector row beneath it, and
 * one row per child whose path jogs sideways, since two jogs crossing each other need separate rows.
 * @param {object} node
 * @returns {number}
 */
function tierHeight(node) {
    let jogs = 0;
    for (const edge of node.children) {
        if (outputColumn(edge.child) !== inputColumn(node, edge.portIndex)) {
            jogs += 1;
        }
    }
    if (jogs === 0) {
        jogs = 1;
    }
    return getExtent(node).y + 2 + jogs;
}

/**
 * @param {object} node
 * @param {number} row rows south of the root (Fill), which sits at 0
 * @returns {void}
 */
function assignRows(node, row) {
    node.row = row;
    const height = tierHeight(node);
    for (const edge of node.children) {
        assignRows(edge.child, row + height);
    }
}

/**
 * The ObjectType a node actually places: a resource carries an Extractor, a machine its own type.
 * @param {object} node
 * @returns {ObjectType}
 */
function placedType(node) {
    if (node.kind === "resource") {
        return ExtractorType;
    }
    return node.type;
}

/**
 * The far corner of a node's footprint from its anchor; an inlet is its one tile.
 * @param {object} node
 * @returns {{x: number, y: number}}
 */
function getExtent(node) {
    if (node.kind === "inlet") {
        return {x: 0, y: 0};
    }
    return placedType(node).geometry.extent;
}

/**
 * The chain with every node's lane and row assigned, ready to place.
 * @returns {object} the root (Fill) node
 */
function layoutTree() {
    const tree = buildTree();
    assignLanes(tree, {next: 0});
    assignRows(tree, 0);
    return tree;
}

const LAYOUT = layoutTree();

// The tile box one factory occupies, anchored at the root (Fill) tile: lanes run east, children
// south. Connector paths stay inside it, since every path runs between a node and its own child
// within the lane span of their subtree.
export const FACTORY_WIDTH = maxOf(LAYOUT, node => node.lane * LANE_WIDTH + getExtent(node).x + 1);
export const FACTORY_HEIGHT = maxOf(LAYOUT, node => node.row + getExtent(node).y + 1);

/**
 * @param {number} x
 * @param {number} y
 * @returns {string}
 */
export function tileKeyAt(x, y) {
    return `${x},${y}`;
}

/**
 * Marks every tile of a footprint anchored at (x, y) as occupied, so connector paths (laid out
 * later) never route through a placed object's own body.
 * @param {Set<string>} occupied
 * @param {ObjectType} type
 * @param {number} x
 * @param {number} y
 * @returns {void}
 */
function markFootprint(occupied, type, x, y) {
    const extent = type.geometry.extent;
    for (let dy = 0; dy <= extent.y; dy += 1) {
        for (let dx = 0; dx <= extent.x; dx += 1) {
            occupied.add(tileKeyAt(x + dx, y + dy));
        }
    }
}

/**
 * Places one node's own object(s), records the absolute tile of the output port a parent edge
 * should connect to, and reserves its footprint so no connector ever routes through it.
 * @param {GameEngine} engine
 * @param {object} node
 * @param {number} originX
 * @param {number} originY
 * @param {Set<string>} occupied
 * @returns {void}
 */
function placeNode(engine, node, originX, originY, occupied) {
    node.x = originX + node.lane * LANE_WIDTH;
    node.y = originY + node.row;
    if (node.kind === "resource") {
        addResourcePatchAt(engine, node.resourceType, node.x, node.y);
        engine.applyMessage(new CreateObjectMessage(ExtractorType.objectTypeId, node.x, node.y, Direction.UP));
        markFootprint(occupied, ExtractorType, node.x, node.y);
    } else if (node.kind !== "inlet") {
        engine.applyMessage(new CreateObjectMessage(node.type.objectTypeId, node.x, node.y, Direction.UP));
        markFootprint(occupied, node.type, node.x, node.y);
    }
    for (const edge of node.children) {
        placeNode(engine, edge.child, originX, originY, occupied);
    }
}

/**
 * The waypoint tiles of a belt/pipe path from `from` (a producer's own output-landing tile) to
 * `to` (the tile immediately south of a consumer's input port), inclusive. Both ends must face UP,
 * matching the fixed travel direction every port in this game declares (see
 * project_pipe_port_geometry): a belt/pipe only receives from a neighbor whose port resolves to the
 * SAME tile+direction key, so the head tile can't immediately turn — it has to climb north
 * (still UP-facing, directly off the producer) before any horizontal jog. Interior corners don't
 * have this restriction (consecutive belts merge into one path regardless of each tile's own
 * facing), so the shape is simply: climb `climb` tiles, jog horizontally to the target column,
 * climb the rest of the way.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} climb tiles to climb (>=1) before any horizontal jog
 * @returns {{x: number, y: number}[]}
 */
function pathWaypoints(from, to, climb) {
    const waypoints = [];
    let x = from.x;
    let y = from.y;
    if (x !== to.x) {
        while (y > from.y - climb) {
            waypoints.push({x, y});
            y -= 1;
        }
        const dx = Math.sign(to.x - x);
        while (x !== to.x) {
            waypoints.push({x, y});
            x += dx;
        }
    }
    while (y !== to.y) {
        waypoints.push({x, y});
        y -= 1;
    }
    waypoints.push({x: to.x, y: to.y});
    return waypoints;
}

/**
 * The waypoints of a belt/pipe path from `from` to `to` (see pathWaypoints), at the smallest climb
 * depth (1, 2, 3, ...) that steps on no tile `occupied` already claims, reserved in `occupied`.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {Set<string>} occupied
 * @returns {{x: number, y: number}[]}
 */
function reservePath(from, to, occupied) {
    // A climb past the target row can never turn back south, so the gap itself bounds the search.
    const maxClimb = from.y - to.y;
    for (let climb = 1; climb <= maxClimb; climb += 1) {
        const waypoints = pathWaypoints(from, to, climb);
        if (waypoints.every(tile => !occupied.has(tileKeyAt(tile.x, tile.y)))) {
            for (const tile of waypoints) {
                occupied.add(tileKeyAt(tile.x, tile.y));
            }
            return waypoints;
        }
    }
    throw new Error(`No collision-free path found from (${from.x},${from.y}) to (${to.x},${to.y})`);
}

/**
 * The direction each waypoint faces: toward the next one, and UP for the last.
 * @param {{x: number, y: number}[]} waypoints
 * @returns {Direction[]}
 */
function pathDirections(waypoints) {
    return waypoints.map((cur, i) => {
        const next = waypoints[i + 1];
        if (next === undefined || next.x === cur.x) {
            return Direction.UP;
        }
        if (next.x > cur.x) {
            return Direction.RIGHT;
        }
        return Direction.LEFT;
    });
}

/**
 * The first and last index of the longest straight run in `directions`, entered and left straight:
 * its first tile follows one facing the same way, and its last precedes one.
 * @param {Direction[]} directions
 * @returns {{first: number, last: number}}
 */
function longestStraightRun(directions) {
    let best = {first: 0, last: -1};
    let start = 0;
    for (let i = 1; i <= directions.length; i += 1) {
        if (i < directions.length && directions[i] === directions[start]) {
            continue;
        }
        // The run's first tile is a corner entered sideways unless it heads the path, and its last
        // hands into the next run's corner.
        let first = start + 1;
        if (start === 0) {
            first = 0;
        }
        let last = i - 2;
        if (i === directions.length) {
            last = i - 1;
        }
        if (last - first > best.last - best.first) {
            best = {first, last};
        }
        start = i;
    }
    return best;
}

/**
 * Carries a path's longest straight run over an elevated span, a ramp at each end, then one ground
 * tile, then under a tunnel, a mouth at each end; placing the far mouth lays the buried tiles.
 * Frees the surface tiles above the buried ones and under the elevated ones.
 * @param {ObjectType[]} types
 * @param {Direction[]} directions
 * @param {{x: number, y: number}[]} waypoints
 * @param {Set<string>} occupied
 * @returns {void}
 */
function bridgeLongestRun(types, directions, waypoints, occupied) {
    const {first, last} = longestStraightRun(directions);
    const groundIndex = first + Math.floor((last - first + 1) / 2);
    const tunnelLast = Math.min(last, groundIndex + MAX_UNDERGROUND_LENGTH + 2);
    types[first] = BeltRampUp1Type;
    types[groundIndex - 1] = BeltRampDown1Type;
    types[groundIndex + 1] = BeltTunnelDownType;
    types[tunnelLast] = BeltTunnelUpType;
    for (let i = first + 1; i < groundIndex - 1; i += 1) {
        types[i] = BeltElevated1Type;
        occupied.delete(tileKeyAt(waypoints[i].x, waypoints[i].y));
    }
    for (let i = groundIndex + 2; i < tunnelLast; i += 1) {
        types[i] = null;
        occupied.delete(tileKeyAt(waypoints[i].x, waypoints[i].y));
    }
}

/**
 * Wires every parent-child edge: a belt (solid) or pipe (fluid) path from the child's own output
 * tile to the tile immediately south of the parent's specific input port, its last tile a gate when
 * the edge is gated, its longest run bridged when the edge is. A tank's input
 * takes a pipe; every other connector kind is read off the parent's own port declaration.
 * @param {GameEngine} engine
 * @param {object} node
 * @param {Set<string>} occupied
 * @returns {void}
 */
function connectEdges(engine, node, occupied) {
    const parentType = placedType(node);
    for (const edge of node.children) {
        const child = edge.child;
        const inputPort = parentType.inputPorts[edge.portIndex];
        const inTile = {x: node.x + inputPort.x, y: node.y + inputPort.y};
        const connectorTile = {x: inTile.x, y: inTile.y + 1};
        let outTile = {x: child.x, y: child.y};
        if (child.kind !== "inlet") {
            const outputPort = placedType(child).outputPorts[0];
            outTile = {x: child.x + outputPort.x, y: child.y + outputPort.y};
        }
        const waypoints = reservePath(outTile, connectorTile, occupied);
        const directions = pathDirections(waypoints);
        let objectType = BeltType;
        if (inputPort.fluid || node.kind === "tank") {
            objectType = PipeType;
        }
        const types = waypoints.map(() => objectType);
        if (objectType === BeltType) {
            // Every output in the tree hands on going up.
            let incoming = Direction.UP;
            for (const [i, direction] of directions.entries()) {
                types[i] = getBeltTypeByKind(getBeltKindByTravel(incoming, direction, LANE_LEVEL_SURFACE));
                incoming = direction;
            }
        }
        if (edge.isBridged) {
            bridgeLongestRun(types, directions, waypoints, occupied);
        }
        if (edge.isGated) {
            types[types.length - 1] = GateType;
            edge.gateTile = connectorTile;
        }
        for (let i = 0; i < waypoints.length; i += 1) {
            if (types[i] !== null) {
                engine.applyMessage(new CreateObjectMessage(types[i].objectTypeId, waypoints[i].x, waypoints[i].y, directions[i]));
            }
        }
        connectEdges(engine, child, occupied);
    }
}

/**
 * The objects a node's edges gate and the tanks below it, as signal devices: the type and anchor
 * tile of each.
 * @param {object} node
 * @returns {{type: ObjectType, x: number, y: number}[]}
 */
function collectSignalDevices(node) {
    const devices = [];
    if (node.kind === "tank") {
        devices.push({type: TankType, x: node.x, y: node.y});
    }
    for (const edge of node.children) {
        if (edge.isGated) {
            devices.push({type: GateType, x: edge.gateTile.x, y: edge.gateTile.y});
        }
        for (const device of collectSignalDevices(edge.child)) {
            devices.push(device);
        }
    }
    return devices;
}

/**
 * The pin tiles of every other pinned object in the tree, which a trace must not step on lest it
 * join them.
 * @param {object} node
 * @returns {Set<string>}
 */
function collectForeignPinKeys(node) {
    const pinKeys = new Set();
    if (node.kind === "inlet") {
        return pinKeys;
    }
    const pin = placedType(node).getSignalPinAt(node.x, node.y, Direction.UP);
    if (pin !== null && node.kind !== "tank") {
        pinKeys.add(tileKeyAt(pin.x, pin.y));
    }
    for (const edge of node.children) {
        for (const pinKey of collectForeignPinKeys(edge.child)) {
            pinKeys.add(pinKey);
        }
    }
    return pinKeys;
}

/**
 * The shortest way over open tiles from `start` to the first tile that is a goal, both included;
 * null when there is none.
 * @param {{x: number, y: number}} start
 * @param {function(number, number): boolean} isGoal
 * @param {function(number, number): boolean} isOpen
 * @returns {{x: number, y: number}[]|null}
 */
export function findTilePathOrNull(start, isGoal, isOpen) {
    const previousByKey = new Map([[tileKeyAt(start.x, start.y), null]]);
    const queue = [start];
    for (let head = 0; head < queue.length; head += 1) {
        const tile = queue[head];
        if (isGoal(tile.x, tile.y)) {
            const path = [];
            for (let at = tile; at !== null; at = previousByKey.get(tileKeyAt(at.x, at.y))) {
                path.push(at);
            }
            return path.reverse();
        }
        for (const side of DIRECTIONS) {
            const next = {x: tile.x + Direction.dx(side), y: tile.y + Direction.dy(side)};
            const nextKey = tileKeyAt(next.x, next.y);
            if (!previousByKey.has(nextKey) && isOpen(next.x, next.y)) {
                previousByKey.set(nextKey, tile);
                queue.push(next);
            }
        }
    }
    return null;
}

/**
 * The shortest run of free tiles inside the factory box from `pin` to a tile beside one already
 * traced, `pin` first.
 * @param {{x: number, y: number}} pin
 * @param {Set<string>} tracedKeys
 * @param {Set<string>} blockedKeys
 * @param {number} originX
 * @param {number} originY
 * @returns {{x: number, y: number}[]}
 */
function findTracePath(pin, tracedKeys, blockedKeys, originX, originY) {
    const isBesideTrace = (x, y) => DIRECTIONS.some(side => tracedKeys.has(tileKeyAt(x + Direction.dx(side), y + Direction.dy(side))));
    const isOpen = (x, y) => x >= originX && x < originX + FACTORY_WIDTH
        && y >= originY - 1 && y < originY + FACTORY_HEIGHT && !blockedKeys.has(tileKeyAt(x, y));
    const path = findTilePathOrNull(pin, isBesideTrace, isOpen);
    if (path === null) {
        throw new Error(`No trace path from the pin at (${pin.x},${pin.y})`);
    }
    return path;
}

/**
 * Places the Logic Terminal and joins it by traces to every gate and tank in the tree.
 * @param {GameEngine} engine
 * @param {object} tree
 * @param {number} originX
 * @param {number} originY
 * @param {Set<string>} occupied
 * @returns {void}
 */
function layLogicNetwork(engine, tree, originX, originY, occupied) {
    const terminalX = originX + TERMINAL_OFFSET_X;
    const terminalY = originY + TERMINAL_OFFSET_Y;
    engine.applyMessage(new CreateObjectMessage(LogicTerminalType.objectTypeId, terminalX, terminalY, Direction.UP));
    markFootprint(occupied, LogicTerminalType, terminalX, terminalY);
    const blockedKeys = new Set([occupied, collectForeignPinKeys(tree)].flatMap(keys => Array.from(keys)));
    const tracedKeys = new Set();
    const terminalPin = LogicTerminalType.getSignalPinAt(terminalX, terminalY, Direction.UP);
    const pins = [terminalPin];
    for (const device of collectSignalDevices(tree)) {
        pins.push(device.type.getSignalPinAt(device.x, device.y, Direction.UP));
    }
    engine.applyMessage(new CreateObjectMessage(TraceType.objectTypeId, terminalPin.x, terminalPin.y, Direction.UP));
    tracedKeys.add(tileKeyAt(terminalPin.x, terminalPin.y));
    for (const pin of pins.slice(1)) {
        for (const tile of findTracePath(pin, tracedKeys, blockedKeys, originX, originY)) {
            engine.applyMessage(new CreateObjectMessage(TraceType.objectTypeId, tile.x, tile.y, Direction.UP));
            tracedKeys.add(tileKeyAt(tile.x, tile.y));
        }
    }
    for (const tracedKey of tracedKeys) {
        occupied.add(tracedKey);
    }
}

/**
 * Places one factory with its root (Fill) at the origin, its tiles reserved in `occupied`.
 * @param {GameEngine} engine
 * @param {number} originX
 * @param {number} originY
 * @param {Set<string>} occupied
 * @returns {void}
 */
export function buildStimpackFactory(engine, originX, originY, occupied) {
    const tree = layoutTree();
    placeNode(engine, tree, originX, originY, occupied);
    connectEdges(engine, tree, occupied);
    layLogicNetwork(engine, tree, originX, originY, occupied);
}

/**
 * Where each seed enters a factory rooted at the origin, leftmost first.
 * @param {number} originX
 * @param {number} originY
 * @returns {{itemTypeId: number, x: number, y: number}[]}
 */
export function getInletTilesAt(originX, originY) {
    return collectInlets(LAYOUT).map(inlet => ({
        itemTypeId: inlet.itemTypeId,
        x: originX + inlet.lane * LANE_WIDTH,
        y: originY + inlet.row,
    }));
}

/**
 * @param {object} node
 * @returns {object[]} the node's seed inlets, leftmost first
 */
function collectInlets(node) {
    if (node.kind === "inlet") {
        return [node];
    }
    return node.children.flatMap(edge => collectInlets(edge.child));
}

/**
 * @param {object} node
 * @param {Function} select
 * @returns {number}
 */
function maxOf(node, select) {
    let best = select(node);
    for (const edge of node.children) {
        best = Math.max(best, maxOf(edge.child, select));
    }
    return best;
}
