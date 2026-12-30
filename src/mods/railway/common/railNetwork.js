import {CHUNK_SIZE, TILE_HALF, chunkKeyAt, chunkOrigin, clamp, getOrAdd, tileHash} from "@spup/sdk";

// One junction per cell of this many tiles.
const CELL_TILES = 256;
// The share of a cell a junction may wander over.
const JUNCTION_WOBBLE = 0.6;
// The chance an edge that is the weakest at both its ends is dropped, merging two loops.
const PRUNE_CHANCE = 0.6;
// The share of four-way junctions that become bridges.
const BRIDGE_SHARE = 0.15;
const SALT_JUNCTION_X = 0x52a11001;
const SALT_JUNCTION_Y = 0x52a11002;
const SALT_EDGE = 0x52a11003;
const SALT_BEND = 0x52a11004;
const SALT_TRIP = 0x52a11005;
const SALT_BRIDGE = 0x52a11006;
// Seeded trip origins that measure how often routes turn at each junction.
const TRIP_ORIGINS = 64;
const HASH_RANGE = 0x100000000;
// Keeps a Z-leg off the junction boxes either side of its band.
const LEG_CLEARANCE = 14;
// How far each directed track runs right of its edge's centerline.
export const TRACK_OFFSET = 1;
// Tracks stop this far from a junction's center, where its moves take over.
const JUNCTION_RADIUS = 6;
const CURVE_SAMPLES = 8;
// Rail tiles are found by sampling every track and move this often.
const RASTER_STEP_TILES = 0.25;
// Rail points sit on tile centers.
export const TILE_CENTER = 0.5;
const ARM_COUNT = 4;

// Headings with y down; a right turn is the next index.
const HEADINGS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const HEADING_EAST = 0;
const HEADING_SOUTH = 1;
const HEADING_WEST = 2;
const EDGE_EAST = 0;

/**
 * A point in tiles.
 * @typedef {number[]} RailPoint
 */

/**
 * A place along one track, or on a siding of it.
 * @typedef {Object} RailStop
 * @property {number} trackId
 * @property {number} distance
 * @property {RailSidingEntry|null} siding null on the track itself
 */

/**
 * @param {number} moveIndex fromArm * 4 + toArm
 * @returns {number}
 */
function getFromArm(moveIndex) {
    return moveIndex >> 2;
}

/**
 * @param {number} moveIndex fromArm * 4 + toArm
 * @returns {number}
 */
function getToArm(moveIndex) {
    return moveIndex & 3;
}

/**
 * Whether a junction move (fromArm * 4 + toArm) goes straight across.
 * @param {number} moveIndex
 * @returns {boolean}
 */
export function isStraightMove(moveIndex) {
    return getToArm(moveIndex) === (getFromArm(moveIndex) + 2) % ARM_COUNT;
}

/**
 * @param {RailPoint[]} points
 * @returns {number[]} the distance along the polyline at each point
 */
export function measureCumulative(points) {
    const cumulative = [0];
    for (let k = 1; k < points.length; k += 1) {
        cumulative.push(cumulative[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
    }
    return cumulative;
}

/**
 * @param {number[]} cumulative ascending, two at least
 * @param {number} along
 * @returns {number} the segment `along` falls in, the first or last one past the ends
 */
export function getSegmentIndexAt(cumulative, along) {
    let low = 0;
    let high = cumulative.length - 1;
    while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (cumulative[middle] < along) {
            low = middle;
        } else {
            high = middle;
        }
    }
    return low;
}

/**
 * @param {RailPoint[]} points
 * @param {number[]} cumulative the distance along the polyline at each point
 * @param {number} along clamped to the polyline's ends
 * @returns {RailPoint}
 */
export function getPolylinePointAt(points, cumulative, along) {
    const k = getSegmentIndexAt(cumulative, along);
    const [ax, ay] = points[k];
    const [bx, by] = points[k + 1];
    const length = cumulative[k + 1] - cumulative[k];
    let fraction = 0;
    if (length > 0) {
        fraction = clamp((along - cumulative[k]) / length, 0, 1);
    }
    return [ax + (bx - ax) * fraction, ay + (by - ay) * fraction];
}

export class RailJunctionEntry {

    /**
     * @param {number} junctionId
     * @param {number} x
     * @param {number} y
     */
    constructor(junctionId, x, y) {
        this.junctionId = junctionId;
        this.x = x;
        this.y = y;
        this.isBridge = false;
        // Which road a bridge carries over the other.
        this.isOverHorizontal = false;
    }
}

/**
 * One direction of travel along an edge between two junctions.
 */
export class RailTrackEntry {

    /**
     * @param {number} trackId
     * @param {number} fromJunctionId
     * @param {number} toJunctionId
     * @param {RailPoint[]} points in travel order
     */
    constructor(trackId, fromJunctionId, toJunctionId, points) {
        this.trackId = trackId;
        this.fromJunctionId = fromJunctionId;
        this.toJunctionId = toJunctionId;
        this.points = points;
        this.cumulative = measureCumulative(points);
        this.length = this.cumulative.at(-1);
    }
}

/**
 * A curve through a junction from one track's end to another's start.
 */
export class RailMoveEntry {

    /**
     * @param {number} fromTrackId
     * @param {number} toTrackId
     * @param {number} junctionId
     * @param {number} moveIndex fromArm * 4 + toArm
     * @param {RailPoint[]} points
     */
    constructor(fromTrackId, toTrackId, junctionId, moveIndex, points) {
        this.fromTrackId = fromTrackId;
        this.toTrackId = toTrackId;
        this.junctionId = junctionId;
        this.moveIndex = moveIndex;
        this.points = points;
        this.cumulative = measureCumulative(points);
        this.length = this.cumulative.at(-1);
        // Runs beneath the other road at a bridge.
        this.isUnderBridge = false;
    }
}

// The fields one bucketed segment holds: ax, ay, bx, by, trackId.
const SEGMENT_FIELDS = 5;
const NO_TRACK = -1;

/**
 * One chunk's rail tiles, and the track through each.
 */
class RailChunkEntry {

    constructor() {
        this.isRail = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
        this.trackIds = new Int32Array(CHUNK_SIZE * CHUNK_SIZE).fill(NO_TRACK);
    }
}

/**
 * The world's rail network, derived from the seed alone: junctions, directed tracks, the moves
 * between them, and the tiles they cover, rasterized a chunk at a time on first lookup.
 */
export class RailNetworkIndex {

    /**
     * @param {RailJunctionEntry[]} junctions
     * @param {RailTrackEntry[]} tracks
     * @param {RailMoveEntry[][]} movesByTrackId
     * @param {RailPoint[][]} edgePaths each edge's corners, from junction center to junction center
     */
    constructor(junctions, tracks, movesByTrackId, edgePaths) {
        this.junctions = junctions;
        this.tracks = tracks;
        this._movesByTrackId = movesByTrackId;
        this._edgePaths = edgePaths;
        /**
         * @type {Map<number, number[]>}
         */
        this._segmentsByChunkKey = new Map();
        /**
         * @type {Map<number, RailJunctionEntry[]>}
         */
        this._junctionsByChunkKey = new Map();
        /**
         * @type {Map<number, Set<RailTrackEntry|RailMoveEntry>>}
         */
        this._railsByChunkKey = new Map();
        /**
         * @type {Map<number, RailChunkEntry>}
         */
        this._chunks = new Map();
        this._bucketSegments();
    }

    /**
     * @param {number} trackId
     * @returns {RailTrackEntry}
     */
    getTrackById(trackId) {
        const track = this.tracks[trackId];
        if (track === undefined) {
            throw new Error(`No track ${trackId}`);
        }
        return track;
    }

    /**
     * @param {number} trackId
     * @returns {RailMoveEntry[]}
     */
    getMovesByTrackId(trackId) {
        return this._movesByTrackId[trackId];
    }

    /**
     * @param {number} fromTrackId
     * @param {number} toTrackId
     * @returns {RailMoveEntry}
     */
    getMoveByTrackIds(fromTrackId, toTrackId) {
        const move = this._movesByTrackId[fromTrackId].find(each => each.toTrackId === toTrackId);
        if (move === undefined) {
            throw new Error(`No move from track ${fromTrackId} to ${toTrackId}`);
        }
        return move;
    }

    /**
     * One line midway between each pair of tracks, and one between each pair of opposite moves.
     * @returns {RailPoint[][]}
     */
    buildCenterlines() {
        const trackLines = this._edgePaths.map(points => roundCorners(clipEnds(points, JUNCTION_RADIUS), JUNCTION_RADIUS));
        const moveLines = this._movesByTrackId.flat()
            .filter(move => getFromArm(move.moveIndex) < getToArm(move.moveIndex))
            .map(move => buildMoveCenterline(this.junctions[move.junctionId], move.moveIndex));
        return [...trackLines, ...moveLines];
    }

    /**
     * One line per pair of tracks, joining their junctions' centers with only right-angle turns.
     * @returns {RailPoint[][]}
     */
    buildSquareCenterlines() {
        return this._edgePaths.map(points => points.slice());
    }

    /**
     * The tracks and moves that cross a chunk.
     * @param {number} chunkKey
     * @returns {Array<RailTrackEntry|RailMoveEntry>}
     */
    getRailsByChunkKey(chunkKey) {
        const rails = this._railsByChunkKey.get(chunkKey);
        if (rails === undefined) {
            return [];
        }
        return Array.from(rails);
    }

    /**
     * The junctions whose box reaches into a chunk.
     * @param {number} chunkKey
     * @returns {RailJunctionEntry[]}
     */
    getJunctionsByChunkKey(chunkKey) {
        const junctions = this._junctionsByChunkKey.get(chunkKey);
        if (junctions === undefined) {
            return [];
        }
        return junctions.slice();
    }

    /**
     * @param {number} tileX
     * @param {number} tileY
     * @returns {boolean}
     */
    isRailTileAt(tileX, tileY) {
        return this._getOrAddChunkAt(tileX, tileY).isRail[getCellIndex(tileX, tileY)] === 1;
    }

    /**
     * The track running through a tile; null for any other tile.
     * @param {number} tileX
     * @param {number} tileY
     * @returns {number|null}
     */
    getTrackIdAtOrNull(tileX, tileY) {
        const trackId = this._getOrAddChunkAt(tileX, tileY).trackIds[getCellIndex(tileX, tileY)];
        if (trackId === NO_TRACK) {
            return null;
        }
        return trackId;
    }

    /**
     * Files every track and move segment, and every junction, under the chunks it may cover.
     * @private
     * @returns {void}
     */
    _bucketSegments() {
        const connectedIds = new Set(this.tracks.map(track => track.toJunctionId));
        for (const junction of this.junctions) {
            if (connectedIds.has(junction.junctionId)) {
                for (const chunkKey of getChunkKeysAround(junction.x, junction.y, junction.x, junction.y, JUNCTION_RADIUS + 1)) {
                    getOrAdd(this._junctionsByChunkKey, chunkKey, () => []).push(junction);
                }
            }
        }
        for (const track of this.tracks) {
            this._bucketPolyline(track, track.trackId);
            for (const move of this._movesByTrackId[track.trackId]) {
                this._bucketPolyline(move, NO_TRACK);
            }
        }
    }

    /**
     * @private
     * @param {RailTrackEntry|RailMoveEntry} rail
     * @param {number} trackId NO_TRACK for a move
     * @returns {void}
     */
    _bucketPolyline(rail, trackId) {
        const points = rail.points;
        for (let k = 0; k < points.length - 1; k += 1) {
            const [ax, ay] = points[k];
            const [bx, by] = points[k + 1];
            for (const chunkKey of getChunkKeysAround(ax, ay, bx, by, TRACK_OFFSET + 1)) {
                const segments = getOrAdd(this._segmentsByChunkKey, chunkKey, () => []);
                segments.push(ax, ay, bx, by, trackId);
                getOrAdd(this._railsByChunkKey, chunkKey, () => new Set()).add(rail);
            }
        }
    }

    /**
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {RailChunkEntry}
     */
    _getOrAddChunkAt(tileX, tileY) {
        const chunkKey = chunkKeyAt(tileX, tileY);
        let chunk = this._chunks.get(chunkKey);
        if (chunk === undefined) {
            chunk = this._rasterizeChunk(chunkKey, chunkOrigin(chunkKey));
            this._chunks.set(chunkKey, chunk);
        }
        return chunk;
    }

    /**
     * @private
     * @param {number} chunkKey
     * @param {{x: number, y: number}} origin
     * @returns {RailChunkEntry}
     */
    _rasterizeChunk(chunkKey, origin) {
        const chunk = new RailChunkEntry();
        const mark = (x, y) => {
            const localX = Math.floor(x) - origin.x;
            const localY = Math.floor(y) - origin.y;
            if (localX < 0 || localY < 0 || localX >= CHUNK_SIZE || localY >= CHUNK_SIZE) {
                return -1;
            }
            const cell = localY * CHUNK_SIZE + localX;
            chunk.isRail[cell] = 1;
            return cell;
        };
        for (const junction of this._junctionsByChunkKey.get(chunkKey) || []) {
            for (let dy = -JUNCTION_RADIUS; dy <= JUNCTION_RADIUS; dy += 1) {
                for (let dx = -JUNCTION_RADIUS; dx <= JUNCTION_RADIUS; dx += 1) {
                    mark(junction.x + dx, junction.y + dy);
                }
            }
        }
        const segments = this._segmentsByChunkKey.get(chunkKey) || [];
        for (let s = 0; s < segments.length; s += SEGMENT_FIELDS) {
            const ax = segments[s];
            const ay = segments[s + 1];
            const bx = segments[s + 2];
            const by = segments[s + 3];
            const trackId = segments[s + 4];
            const span = Math.hypot(bx - ax, by - ay);
            const leftX = (by - ay) / span * TRACK_OFFSET;
            const leftY = -(bx - ax) / span * TRACK_OFFSET;
            for (let along = 0; along <= span; along += RASTER_STEP_TILES) {
                const x = ax + (bx - ax) * along / span;
                const y = ay + (by - ay) * along / span;
                const cell = mark(x, y);
                if (trackId === NO_TRACK) {
                    continue;
                }
                mark(x + leftX, y + leftY);
                if (cell !== -1 && chunk.trackIds[cell] === NO_TRACK) {
                    chunk.trackIds[cell] = trackId;
                }
            }
        }
        return chunk;
    }
}

/**
 * @param {number} tileX
 * @param {number} tileY
 * @returns {number} the tile's index within its chunk
 */
function getCellIndex(tileX, tileY) {
    const localX = tileX - Math.floor(tileX / CHUNK_SIZE) * CHUNK_SIZE;
    const localY = tileY - Math.floor(tileY / CHUNK_SIZE) * CHUNK_SIZE;
    return localY * CHUNK_SIZE + localX;
}

/**
 * The keys of the chunks within `margin` tiles of the box between two points.
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @param {number} margin
 * @returns {number[]}
 */
function getChunkKeysAround(ax, ay, bx, by, margin) {
    const fromX = Math.max(-TILE_HALF, Math.floor(Math.min(ax, bx) - margin));
    const toX = Math.min(TILE_HALF - 1, Math.floor(Math.max(ax, bx) + margin));
    const fromY = Math.max(-TILE_HALF, Math.floor(Math.min(ay, by) - margin));
    const toY = Math.min(TILE_HALF - 1, Math.floor(Math.max(ay, by) + margin));
    const chunkKeys = [];
    for (let y = Math.floor(fromY / CHUNK_SIZE) * CHUNK_SIZE; y <= toY; y += CHUNK_SIZE) {
        for (let x = Math.floor(fromX / CHUNK_SIZE) * CHUNK_SIZE; x <= toX; x += CHUNK_SIZE) {
            chunkKeys.push(chunkKeyAt(x, y));
        }
    }
    return chunkKeys;
}

// The last network built, reused while the seed holds.
let lastNetwork = null;
let lastSeed = null;

/**
 * The seed's rail network, built once per seed in a row.
 * @param {number} seed
 * @returns {RailNetworkIndex}
 */
export function getRailNetworkBySeed(seed) {
    if (seed !== lastSeed) {
        lastNetwork = buildRailNetwork(seed);
        lastSeed = seed;
    }
    return lastNetwork;
}

/**
 * Builds the seed's rail network: a jittered junction lattice joined by Z-shaped double-track
 * edges, pruned into merged loops, with bridges where routes rarely turn.
 * @param {number} seed
 * @returns {RailNetworkIndex}
 */
export function buildRailNetwork(seed) {
    const lattice = buildLattice(seed);
    const edges = buildEdges(seed, lattice);
    const tracksByKey = new Map();
    const getTrackByStep = (step) => {
        const track = getOrAdd(tracksByKey, step.key, () => ({
            fromJunctionId: step.from,
            toJunctionId: step.target,
            points: offsetPolyline(roundCorners(clipEnds(step.points, JUNCTION_RADIUS), JUNCTION_RADIUS), TRACK_OFFSET),
        }));
        return track.points;
    };
    const getStepOrNull = (junctionId, heading) => getOutgoingStepOrNull(lattice, edges, junctionId, heading);
    const movesByKey = buildMoves(lattice, getStepOrNull, getTrackByStep);
    const outerIds = findOuterJunctionIds(lattice, getStepOrNull);
    const turnCounts = measureTurns(seed, tracksByKey, movesByKey, lattice.junctions.length);
    const bridgeIds = pickBridges({seed, lattice, getStepOrNull, outerIds, turnCounts});
    return assembleNetwork({lattice, edges, tracksByKey, movesByKey, bridgeIds, seed});
}

/**
 * @param {number} seed
 * @returns {{cells: number, junctions: {i: number, j: number, x: number, y: number}[]}}
 */
function buildLattice(seed) {
    const cells = 2 * TILE_HALF / CELL_TILES;
    const boxTiles = Math.min(Math.floor(CELL_TILES * JUNCTION_WOBBLE), CELL_TILES - 2 * (LEG_CLEARANCE + 1));
    const margin = Math.floor((CELL_TILES - boxTiles) / 2);
    const junctions = [];
    for (let j = 0; j < cells; j += 1) {
        for (let i = 0; i < cells; i += 1) {
            const originX = -TILE_HALF + i * CELL_TILES;
            const originY = -TILE_HALF + j * CELL_TILES;
            junctions.push({
                i,
                j,
                x: originX + margin + tileHash(seed ^ SALT_JUNCTION_X, i, j) % (boxTiles + 1),
                y: originY + margin + tileHash(seed ^ SALT_JUNCTION_Y, i, j) % (boxTiles + 1),
            });
        }
    }
    return {cells, margin, junctions};
}

/**
 * The lattice's edges after pruning and stray removal, keyed "i,j,dir" (dir 0 east, 1 south).
 * @param {number} seed
 * @param {Object} lattice
 * @returns {Map<string, Object>}
 */
function buildEdges(seed, lattice) {
    const {cells, margin, junctions} = lattice;
    const candidates = new Map();
    for (let j = 0; j < cells; j += 1) {
        for (let i = 0; i < cells; i += 1) {
            for (const dir of [0, 1]) {
                const isEast = dir === EDGE_EAST;
                if ((isEast && i + 1 >= cells) || (!isEast && j + 1 >= cells)) {
                    continue;
                }
                const from = junctions[j * cells + i];
                let to = junctions[(j + 1) * cells + i];
                if (isEast) {
                    to = junctions[j * cells + i + 1];
                }
                const bend = tileHash(seed ^ SALT_BEND, 2 * i + dir, j);
                let points;
                if (isEast) {
                    const legX = -TILE_HALF + (i + 1) * CELL_TILES - margin + LEG_CLEARANCE + bend % (2 * (margin - LEG_CLEARANCE) + 1);
                    points = [[from.x, from.y], [legX, from.y], [legX, to.y], [to.x, to.y]];
                } else {
                    const legY = -TILE_HALF + (j + 1) * CELL_TILES - margin + LEG_CLEARANCE + bend % (2 * (margin - LEG_CLEARANCE) + 1);
                    points = [[from.x, from.y], [from.x, legY], [to.x, legY], [to.x, to.y]];
                }
                candidates.set(`${i},${j},${dir}`, {
                    i,
                    j,
                    dir,
                    from: from.j * cells + from.i,
                    to: to.j * cells + to.i,
                    points: dedupe(points),
                    hash: tileHash(seed ^ SALT_EDGE, 2 * i + dir, j),
                });
            }
        }
    }
    const incident = junctions.map(() => []);
    for (const edge of candidates.values()) {
        incident[edge.from].push(edge);
        incident[edge.to].push(edge);
    }
    const isLowestAt = (edge, junctionId) => incident[junctionId].length >= 3 && incident[junctionId].every(other => other.hash >= edge.hash);
    const threshold = PRUNE_CHANCE * HASH_RANGE;
    const edges = new Map();
    for (const [key, edge] of candidates) {
        const isPruned = !isPerimeterEdge(edge, cells) && edge.hash < threshold && isLowestAt(edge, edge.from) && isLowestAt(edge, edge.to);
        if (!isPruned) {
            edges.set(key, edge);
        }
    }
    removeStrays(edges, junctions.length);
    return edges;
}

/**
 * @param {Object} edge
 * @param {number} cells
 * @returns {boolean}
 */
function isPerimeterEdge(edge, cells) {
    if (edge.dir === EDGE_EAST) {
        return edge.j === 0 || edge.j === cells - 1;
    }
    return edge.i === 0 || edge.i === cells - 1;
}

/**
 * The directed edge leaving a junction on a heading, its points in travel order; null where none.
 * @param {Object} lattice
 * @param {Map<string, Object>} edges
 * @param {number} junctionId
 * @param {number} heading
 * @returns {Object|null}
 */
function getOutgoingStepOrNull(lattice, edges, junctionId, heading) {
    const {i, j} = lattice.junctions[junctionId];
    let edge;
    let isForward = true;
    if (heading === HEADING_EAST) {
        edge = edges.get(`${i},${j},0`);
    } else if (heading === HEADING_SOUTH) {
        edge = edges.get(`${i},${j},1`);
    } else if (heading === HEADING_WEST) {
        edge = edges.get(`${i - 1},${j},0`);
        isForward = false;
    } else {
        edge = edges.get(`${i},${j - 1},1`);
        isForward = false;
    }
    if (edge === undefined) {
        return null;
    }
    if (isForward) {
        return {key: `${edge.i},${edge.j},${edge.dir},1`, from: edge.from, target: edge.to, heading, points: edge.points};
    }
    return {key: `${edge.i},${edge.j},${edge.dir},0`, from: edge.to, target: edge.from, heading, points: edge.points.slice().reverse()};
}

/**
 * Every move each junction offers, keyed by inbound track: from each arm to each other arm.
 * @param {Object} lattice
 * @param {function(number, number): Object|null} getStepOrNull
 * @param {function(Object): RailPoint[]} getTrackByStep
 * @returns {Map<string, Object[]>}
 */
function buildMoves(lattice, getStepOrNull, getTrackByStep) {
    const movesByKey = new Map();
    for (let junctionId = 0; junctionId < lattice.junctions.length; junctionId += 1) {
        for (let fromArm = 0; fromArm < ARM_COUNT; fromArm += 1) {
            const away = getStepOrNull(junctionId, fromArm);
            if (away === null) {
                continue;
            }
            const inbound = getStepOrNull(away.target, (fromArm + 2) % ARM_COUNT);
            const inboundTrack = getTrackByStep(inbound);
            for (let toArm = 0; toArm < ARM_COUNT; toArm += 1) {
                if (toArm === fromArm) {
                    continue;
                }
                const outbound = getStepOrNull(junctionId, toArm);
                if (outbound === null) {
                    continue;
                }
                const points = buildCurve(inboundTrack.at(-1), inbound.heading, getTrackByStep(outbound)[0], toArm);
                getOrAdd(movesByKey, inbound.key, () => []).push({toKey: outbound.key, points, junctionId, moveIndex: fromArm * ARM_COUNT + toArm});
            }
        }
    }
    return movesByKey;
}

/**
 * The junctions on the network's outer face, traced by right-most turns.
 * @param {Object} lattice
 * @param {function(number, number): Object|null} getStepOrNull
 * @returns {Set<number>}
 */
function findOuterJunctionIds(lattice, getStepOrNull) {
    const visited = new Set();
    for (let junctionId = 0; junctionId < lattice.junctions.length; junctionId += 1) {
        for (let heading = 0; heading < ARM_COUNT; heading += 1) {
            const start = getStepOrNull(junctionId, heading);
            if (start === null || visited.has(start.key)) {
                continue;
            }
            const steps = [];
            let step = start;
            while (!visited.has(step.key)) {
                visited.add(step.key);
                steps.push(step);
                step = getRightmostStep(step, getStepOrNull);
            }
            if (measureFaceArea(steps) < 0) {
                return new Set(steps.map(each => each.target));
            }
        }
    }
    return new Set();
}

/**
 * @param {Object} step
 * @param {function(number, number): Object|null} getStepOrNull
 * @returns {Object}
 */
function getRightmostStep(step, getStepOrNull) {
    for (const turn of [1, 0, 3, 2]) {
        const next = getStepOrNull(step.target, (step.heading + turn) % ARM_COUNT);
        if (next !== null) {
            return next;
        }
    }
    throw new Error(`Junction ${step.target} has no way out`);
}

/**
 * @param {Object[]} steps
 * @returns {number} the signed area the steps enclose; negative for the outer face
 */
function measureFaceArea(steps) {
    const outline = [];
    for (const step of steps) {
        for (let k = 0; k < step.points.length - 1; k += 1) {
            outline.push(step.points[k]);
        }
    }
    let area = 0;
    for (let k = 0; k < outline.length; k += 1) {
        const [ax, ay] = outline[k];
        const [bx, by] = outline[(k + 1) % outline.length];
        area += ax * by - bx * ay;
    }
    return area / 2;
}

/**
 * Shortest-path trees from seeded origins to every track: per junction, how many routes turn
 * there and how many go straight.
 * @param {number} seed
 * @param {Map<string, Object>} tracksByKey
 * @param {Map<string, Object[]>} movesByKey
 * @param {number} junctionCount
 * @returns {{turns: Float64Array, straights: Float64Array}}
 */
function measureTurns(seed, tracksByKey, movesByKey, junctionCount) {
    const keys = Array.from(tracksByKey.keys());
    const indexByKey = new Map(keys.map((key, k) => [key, k]));
    const lengths = keys.map(key => measureCumulative(tracksByKey.get(key).points).at(-1));
    const links = keys.map(key => (movesByKey.get(key) || []).map(move => ({
        to: indexByKey.get(move.toKey),
        cost: measureCumulative(move.points).at(-1),
        junctionId: move.junctionId,
        isStraight: isStraightMove(move.moveIndex),
    })));
    const turns = new Float64Array(junctionCount);
    const straights = new Float64Array(junctionCount);
    const best = new Float64Array(keys.length);
    const parentLink = new Array(keys.length);
    const parentIndex = new Int32Array(keys.length);
    const routes = new Float64Array(keys.length);
    for (let origin = 0; origin < TRIP_ORIGINS && keys.length > 0; origin += 1) {
        const start = tileHash(seed ^ SALT_TRIP, origin, 0) % keys.length;
        best.fill(Infinity);
        routes.fill(0);
        const settled = [];
        const heap = new CostHeap();
        best[start] = 0;
        heap.push(0, start);
        while (heap.size > 0) {
            const cost = heap.peekCost();
            const at = heap.pop();
            if (cost > best[at]) {
                continue;
            }
            settled.push(at);
            const leave = cost + lengths[at];
            for (const link of links[at]) {
                const next = leave + link.cost;
                if (next < best[link.to]) {
                    best[link.to] = next;
                    parentLink[link.to] = link;
                    parentIndex[link.to] = at;
                    heap.push(next, link.to);
                }
            }
        }
        for (let k = settled.length - 1; k > 0; k -= 1) {
            const at = settled[k];
            routes[at] += 1;
            routes[parentIndex[at]] += routes[at];
            const link = parentLink[at];
            if (link.isStraight) {
                straights[link.junctionId] += routes[at];
            } else {
                turns[link.junctionId] += routes[at];
            }
        }
    }
    return {turns, straights};
}

/**
 * A binary min-heap of items by cost.
 */
export class CostHeap {

    constructor() {
        this._costs = [];
        this._items = [];
    }

    /**
     * @returns {number}
     */
    get size() {
        return this._items.length;
    }

    /**
     * @returns {number}
     */
    peekCost() {
        return this._costs[0];
    }

    /**
     * @param {number} cost
     * @param {*} item
     * @returns {void}
     */
    push(cost, item) {
        const costs = this._costs;
        const items = this._items;
        let k = items.length;
        costs.push(cost);
        items.push(item);
        while (k > 0) {
            const up = (k - 1) >> 1;
            if (costs[up] <= cost) {
                break;
            }
            costs[k] = costs[up];
            items[k] = items[up];
            k = up;
        }
        costs[k] = cost;
        items[k] = item;
    }

    /**
     * @returns {*} the cheapest item, removed
     */
    pop() {
        const costs = this._costs;
        const items = this._items;
        const top = items[0];
        const lastCost = costs.pop();
        const lastItem = items.pop();
        const size = items.length;
        if (size === 0) {
            return top;
        }
        let k = 0;
        for (;;) {
            const left = 2 * k + 1;
            if (left >= size) {
                break;
            }
            let child = left;
            if (left + 1 < size && costs[left + 1] < costs[left]) {
                child = left + 1;
            }
            if (costs[child] >= lastCost) {
                break;
            }
            costs[k] = costs[child];
            items[k] = items[child];
            k = child;
        }
        costs[k] = lastCost;
        items[k] = lastItem;
        return top;
    }
}

/**
 * The four-way junctions with the lowest share of turning routes, never two side by side and
 * never on the outer face.
 * @param {Object} pass
 * @param {number} pass.seed
 * @param {Object} pass.lattice
 * @param {function(number, number): Object|null} pass.getStepOrNull
 * @param {Set<number>} pass.outerIds
 * @param {{turns: Float64Array, straights: Float64Array}} pass.turnCounts
 * @returns {Set<number>}
 */
function pickBridges({
    seed,
    lattice,
    getStepOrNull,
    outerIds,
    turnCounts,
}) {
    const getNeighborIds = (junctionId) => {
        const neighborIds = [];
        for (let arm = 0; arm < ARM_COUNT; arm += 1) {
            const away = getStepOrNull(junctionId, arm);
            if (away !== null) {
                neighborIds.push(away.target);
            }
        }
        return neighborIds;
    };
    const fourWayIds = [];
    for (let junctionId = 0; junctionId < lattice.junctions.length; junctionId += 1) {
        if (getNeighborIds(junctionId).length === ARM_COUNT) {
            fourWayIds.push(junctionId);
        }
    }
    const getTurnShare = (junctionId) => turnCounts.turns[junctionId] / Math.max(1, turnCounts.turns[junctionId] + turnCounts.straights[junctionId]);
    const candidates = fourWayIds
        .filter(junctionId => !outerIds.has(junctionId))
        .sort((a, b) => getTurnShare(a) - getTurnShare(b) || tileHash(seed ^ SALT_BRIDGE, a, 1) - tileHash(seed ^ SALT_BRIDGE, b, 1));
    const target = Math.round(BRIDGE_SHARE * fourWayIds.length);
    const bridgeIds = new Set();
    for (const junctionId of candidates) {
        if (bridgeIds.size >= target) {
            break;
        }
        if (getNeighborIds(junctionId).some(neighborId => bridgeIds.has(neighborId))) {
            continue;
        }
        bridgeIds.add(junctionId);
    }
    return bridgeIds;
}

/**
 * Numbers the tracks, drops the turns bridges forbid, and moves every point onto tile centers.
 * @param {Object} pass
 * @param {Object} pass.lattice
 * @param {Map<string, Object>} pass.edges
 * @param {Map<string, Object>} pass.tracksByKey
 * @param {Map<string, Object[]>} pass.movesByKey
 * @param {Set<number>} pass.bridgeIds
 * @param {number} pass.seed
 * @returns {RailNetworkIndex}
 */
function assembleNetwork({
    lattice,
    edges,
    tracksByKey,
    movesByKey,
    bridgeIds,
    seed,
}) {
    const junctions = lattice.junctions.map((each, junctionId) => new RailJunctionEntry(junctionId, each.x + TILE_CENTER, each.y + TILE_CENTER));
    for (const junctionId of bridgeIds) {
        const junction = junctions[junctionId];
        junction.isBridge = true;
        junction.isOverHorizontal = (tileHash(seed ^ SALT_BRIDGE, lattice.junctions[junctionId].i, lattice.junctions[junctionId].j) & 1) === 0;
    }
    const trackIdByKey = new Map();
    const tracks = [];
    for (const [key, {fromJunctionId, toJunctionId, points}] of tracksByKey) {
        trackIdByKey.set(key, tracks.length);
        tracks.push(new RailTrackEntry(tracks.length, fromJunctionId, toJunctionId, shiftToTileCenters(points)));
    }
    const movesByTrackId = tracks.map(() => []);
    for (const [key, moves] of movesByKey) {
        const fromTrackId = trackIdByKey.get(key);
        for (const move of moves) {
            if (bridgeIds.has(move.junctionId) && !isStraightMove(move.moveIndex)) {
                continue;
            }
            const entry = new RailMoveEntry(fromTrackId, trackIdByKey.get(move.toKey), move.junctionId, move.moveIndex, shiftToTileCenters(move.points));
            const isHorizontal = getToArm(move.moveIndex) % 2 === 0;
            entry.isUnderBridge = bridgeIds.has(move.junctionId) && isHorizontal !== junctions[move.junctionId].isOverHorizontal;
            movesByTrackId[fromTrackId].push(entry);
        }
    }
    const edgePaths = Array.from(edges.values(), edge => shiftToTileCenters(edge.points));
    return new RailNetworkIndex(junctions, tracks, movesByTrackId, edgePaths);
}

/**
 * @param {RailPoint[]} points
 * @returns {RailPoint[]}
 */
function shiftToTileCenters(points) {
    return points.map(([x, y]) => [x + TILE_CENTER, y + TILE_CENTER]);
}

/**
 * @param {RailPoint[]} points
 * @returns {RailPoint[]}
 */
function dedupe(points) {
    return points.filter((point, k) => k === 0 || point[0] !== points[k - 1][0] || point[1] !== points[k - 1][1]);
}

/**
 * Replaces each interior corner with a curve reaching up to a radius along both legs; two corners
 * closer than twice the radius become one S-curve.
 * @param {RailPoint[]} points
 * @param {number} radius
 * @returns {RailPoint[]}
 */
function roundCorners(points, radius) {
    const out = [points[0]];
    const last = points.length - 1;
    let k = 1;
    while (k < last) {
        const [inX, inY, lengthIn] = getUnit(points[k - 1], points[k]);
        let reachIn = Math.min(radius, lengthIn / 2);
        if (k === 1) {
            reachIn = Math.min(radius, lengthIn);
        }
        const corner = points[k];
        const lengthOut = getUnit(corner, points[k + 1])[2];
        const isJog = k + 1 < last && lengthOut < 2 * radius;
        let endIndex = k;
        if (isJog) {
            endIndex = k + 1;
        }
        const endCorner = points[endIndex];
        const [afterX, afterY, lengthAfter] = getUnit(endCorner, points[endIndex + 1]);
        let reachOut = Math.min(radius, lengthAfter / 2);
        if (endIndex === last - 1) {
            reachOut = Math.min(radius, lengthAfter);
        }
        const from = [corner[0] - inX * reachIn, corner[1] - inY * reachIn];
        const to = [endCorner[0] + afterX * reachOut, endCorner[1] + afterY * reachOut];
        // Two thirds toward each corner: a lone corner traces the quadratic through it.
        const controlA = [from[0] + (corner[0] - from[0]) * 2 / 3, from[1] + (corner[1] - from[1]) * 2 / 3];
        const controlB = [to[0] + (endCorner[0] - to[0]) * 2 / 3, to[1] + (endCorner[1] - to[1]) * 2 / 3];
        for (let c = 0; c <= CURVE_SAMPLES; c += 1) {
            const t = c / CURVE_SAMPLES;
            const u = 1 - t;
            out.push([
                u * u * u * from[0] + 3 * u * u * t * controlA[0] + 3 * u * t * t * controlB[0] + t * t * t * to[0],
                u * u * u * from[1] + 3 * u * u * t * controlA[1] + 3 * u * t * t * controlB[1] + t * t * t * to[1],
            ]);
        }
        k = endIndex + 1;
    }
    out.push(points[last]);
    return out.filter((point, n) => n === 0 || Math.hypot(point[0] - out[n - 1][0], point[1] - out[n - 1][1]) > 1e-6);
}

/**
 * @param {RailPoint} a
 * @param {RailPoint} b
 * @returns {number[]} the unit vector from a to b, then the distance
 */
export function getUnit(a, b) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length, length];
}

/**
 * Shifts a polyline to the right of travel, mitering each vertex.
 * @param {RailPoint[]} points
 * @param {number} offset
 * @returns {RailPoint[]}
 */
function offsetPolyline(points, offset) {
    const normals = [];
    for (let k = 0; k < points.length - 1; k += 1) {
        const dx = points[k + 1][0] - points[k][0];
        const dy = points[k + 1][1] - points[k][1];
        const length = Math.hypot(dx, dy);
        normals.push([-dy / length, dx / length]);
    }
    return points.map((point, k) => {
        const a = normals[Math.max(0, k - 1)];
        const b = normals[Math.min(normals.length - 1, k)];
        const mx = a[0] + b[0];
        const my = a[1] + b[1];
        const scale = offset * 2 / (mx * mx + my * my);
        return [point[0] + mx * scale, point[1] + my * scale];
    });
}

/**
 * Trims an axis-aligned polyline by a distance at each end.
 * @param {RailPoint[]} points
 * @param {number} distance
 * @returns {RailPoint[]}
 */
function clipEnds(points, distance) {
    const clipped = points.slice();
    const [ax, ay] = clipped[0];
    const [bx, by] = clipped[1];
    clipped[0] = [ax + Math.sign(bx - ax) * distance, ay + Math.sign(by - ay) * distance];
    const last = clipped.length - 1;
    const [cx, cy] = clipped[last - 1];
    const [dx, dy] = clipped[last];
    clipped[last] = [dx - Math.sign(dx - cx) * distance, dy - Math.sign(dy - cy) * distance];
    return clipped;
}

/**
 * A quadratic curve from a track's end to the next track's start, bent where their lines meet.
 * @param {RailPoint} from
 * @param {number} fromHeading
 * @param {RailPoint} to
 * @param {number} toHeading
 * @param {number} [samples]
 * @returns {RailPoint[]}
 */
function buildCurve(from, fromHeading, to, toHeading, samples = CURVE_SAMPLES) {
    const isHorizontal = HEADINGS[fromHeading][0] !== 0;
    let control = [from[0], to[1]];
    if (fromHeading === toHeading) {
        control = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    } else if (isHorizontal) {
        control = [to[0], from[1]];
    }
    const curve = [];
    for (let c = 0; c <= samples; c += 1) {
        const t = c / samples;
        const u = 1 - t;
        curve.push([
            u * u * from[0] + 2 * u * t * control[0] + t * t * to[0],
            u * u * from[1] + 2 * u * t * control[1] + t * t * to[1],
        ]);
    }
    return curve;
}

/**
 * The line midway between a move and its opposite.
 * @param {RailJunctionEntry} junction
 * @param {number} moveIndex fromArm * 4 + toArm
 * @returns {RailPoint[]}
 */
export function buildMoveCenterline(junction, moveIndex) {
    const fromArm = getFromArm(moveIndex);
    const toArm = getToArm(moveIndex);
    const [from, to] = [fromArm, toArm].map(arm => [
        junction.x + HEADINGS[arm][0] * JUNCTION_RADIUS,
        junction.y + HEADINGS[arm][1] * JUNCTION_RADIUS,
    ]);
    return buildCurve(from, (fromArm + 2) % ARM_COUNT, to, toArm);
}

// Clearance two trains need side by side.
const CONFLICT_CLEARANCE = 0.8;
const CONFLICT_SAMPLES = 48;

/**
 * Which junction moves (fromArm * 4 + toArm) cannot run at once: their paths cross, touch, or
 * share an end.
 * @returns {boolean[][]}
 */
export function buildMoveConflicts() {
    const getArmEnd = (arm, heading) => {
        const [ax, ay] = HEADINGS[arm];
        const [hx, hy] = HEADINGS[heading];
        return [ax * JUNCTION_RADIUS - hy * TRACK_OFFSET, ay * JUNCTION_RADIUS + hx * TRACK_OFFSET];
    };
    const curves = new Map();
    for (let fromArm = 0; fromArm < ARM_COUNT; fromArm += 1) {
        for (let toArm = 0; toArm < ARM_COUNT; toArm += 1) {
            if (fromArm !== toArm) {
                const inHeading = (fromArm + 2) % ARM_COUNT;
                curves.set(fromArm * ARM_COUNT + toArm, buildCurve(getArmEnd(fromArm, inHeading), inHeading, getArmEnd(toArm, toArm), toArm, CONFLICT_SAMPLES));
            }
        }
    }
    const moveCount = ARM_COUNT * ARM_COUNT;
    const conflicts = Array.from({length: moveCount}, () => new Array(moveCount).fill(false));
    for (const [a, curveA] of curves) {
        for (const [b, curveB] of curves) {
            conflicts[a][b] = curveA.some(p => curveB.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < CONFLICT_CLEARANCE));
        }
    }
    return conflicts;
}

/**
 * Strips every edge no loop runs through, dead ends among them, and every island but the largest.
 * @param {Map<string, Object>} edges
 * @param {number} junctionCount
 * @returns {void}
 */
function removeStrays(edges, junctionCount) {
    for (const key of findCutEdges(buildAdjacency(edges, junctionCount))) {
        edges.delete(key);
    }
    keepLargestComponent(edges, buildAdjacency(edges, junctionCount));
}

/**
 * @param {Map<string, Object>} edges
 * @param {number} junctionCount
 * @returns {Object[][]}
 */
function buildAdjacency(edges, junctionCount) {
    const adjacency = Array.from({length: junctionCount}, () => []);
    for (const [key, edge] of edges) {
        adjacency[edge.from].push({to: edge.to, key});
        adjacency[edge.to].push({to: edge.from, key});
    }
    return adjacency;
}

/**
 * The edges whose removal disconnects the graph.
 * @param {Object[][]} adjacency
 * @returns {string[]}
 */
function findCutEdges(adjacency) {
    const order = new Array(adjacency.length).fill(-1);
    const low = new Array(adjacency.length).fill(0);
    const cutKeys = [];
    let counter = 0;
    const visit = (junctionId, parentKey) => {
        order[junctionId] = counter;
        low[junctionId] = counter;
        counter += 1;
        for (const link of adjacency[junctionId]) {
            if (link.key === parentKey) {
                continue;
            }
            if (order[link.to] === -1) {
                visit(link.to, link.key);
                low[junctionId] = Math.min(low[junctionId], low[link.to]);
                if (low[link.to] > order[junctionId]) {
                    cutKeys.push(link.key);
                }
            } else {
                low[junctionId] = Math.min(low[junctionId], order[link.to]);
            }
        }
    };
    for (let junctionId = 0; junctionId < adjacency.length; junctionId += 1) {
        if (order[junctionId] === -1 && adjacency[junctionId].length > 0) {
            visit(junctionId, null);
        }
    }
    return cutKeys;
}

/**
 * @param {Map<string, Object>} edges
 * @param {Object[][]} adjacency
 * @returns {void}
 */
function keepLargestComponent(edges, adjacency) {
    const component = new Array(adjacency.length).fill(-1);
    const sizes = [];
    for (let junctionId = 0; junctionId < adjacency.length; junctionId += 1) {
        if (component[junctionId] !== -1 || adjacency[junctionId].length === 0) {
            continue;
        }
        const stack = [junctionId];
        component[junctionId] = sizes.length;
        let size = 0;
        while (stack.length > 0) {
            const at = stack.pop();
            size += 1;
            for (const link of adjacency[at]) {
                if (component[link.to] === -1) {
                    component[link.to] = sizes.length;
                    stack.push(link.to);
                }
            }
        }
        sizes.push(size);
    }
    let largest = 0;
    for (let k = 1; k < sizes.length; k += 1) {
        if (sizes[k] > sizes[largest]) {
            largest = k;
        }
    }
    for (const [key, edge] of edges) {
        if (component[edge.from] !== largest) {
            edges.delete(key);
        }
    }
}
