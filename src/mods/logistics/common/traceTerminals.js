import {DIRECTIONS, Direction} from "@spup/sdk";
import {LogicTerminalType, TraceType, isPinAt} from "./objectTypes.js";

/**
 * Whether traces laid on these tiles would put two logic terminals on one network, which the sim
 * refuses.
 * @param {ObjectsView} objects
 * @param {Point[]} tiles
 * @returns {boolean}
 */
export function isJoiningTerminals(objects, tiles) {
    const joinedTiles = tiles.concat(collectJoinedTraces(objects, tiles).map(entry => ({x: entry.tileX, y: entry.tileY})));
    const terminals = new Set();
    for (const tile of joinedTiles) {
        for (const entry of collectNeighbors(objects, tile)) {
            if (entry.data.type === LogicTerminalType && isPinAt(entry, tile.x, tile.y)) {
                terminals.add(entry);
            }
        }
    }
    return terminals.size > 1;
}

/**
 * @param {ObjectsView} objects
 * @param {Point[]} tiles
 * @returns {CacheEntry[]} every trace of the lines beside the tiles
 */
function collectJoinedTraces(objects, tiles) {
    const traces = new Set();
    for (const neighbor of tiles.flatMap(tile => collectNeighbors(objects, tile))) {
        if (neighbor.data.type === TraceType && !traces.has(neighbor)) {
            for (const trace of TraceType.collectLineEntries(objects, neighbor)) {
                traces.add(trace);
            }
        }
    }
    return Array.from(traces);
}

/**
 * @param {ObjectsView} objects
 * @param {Point} tile
 * @returns {CacheEntry[]}
 */
function collectNeighbors(objects, tile) {
    return DIRECTIONS.flatMap(side => objects.getObjectsAt(tile.x + Direction.dx(side), tile.y + Direction.dy(side), TraceType.positionLayer));
}
