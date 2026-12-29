import {clamp} from "@spup/sdk";
import {CostHeap, getPolylinePointAt} from "./railNetwork.js";
import {TRAIN_TILES} from "./constants.js";

/**
 * A point in tiles.
 * @typedef {Object} RoutePoint
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {Object} TrackSearchEntry
 * @property {Float64Array} distances each track's distance to its start
 * @property {Int32Array} previousTrackIds the track a shortest way reaches each from
 */

// A stretch shorter than this, in tiles, is nothing.
const LEAST_STRETCH_TILES = 0.01;

/**
 * A stretch of a route, by the distances along it.
 */
export class RouteStretchEntry {

    /**
     * @param {number} from
     * @param {number} to
     */
    constructor(from, to) {
        this.from = from;
        this.to = to;
    }

    /**
     * What of this stretch lies outside the stations, none of them shorter inside than it.
     * @param {RouteStretchEntry[]} insides the stretches inside stations
     * @returns {RouteStretchEntry|null} null when it is all inside
     */
    getOutsideOrNull(insides) {
        let {from, to} = this;
        for (const inside of insides) {
            if (this.to > inside.from && this.to <= inside.to + LEAST_STRETCH_TILES) {
                to = inside.from;
            }
            if (this.from >= inside.from - LEAST_STRETCH_TILES && this.from < inside.to) {
                from = inside.to;
            }
        }
        if (to - from < LEAST_STRETCH_TILES) {
            return null;
        }
        return new RouteStretchEntry(from, to);
    }
}

/**
 * A siding a route runs through, and which of the route's tracks it is on.
 */
export class RouteSidingEntry {

    /**
     * @param {number} trackIndex
     * @param {RailSidingEntry} siding
     */
    constructor(trackIndex, siding) {
        this.trackIndex = trackIndex;
        this.siding = siding;
    }
}

/**
 * One piece of a route: a stretch of a track or of a siding, or a move through a junction.
 */
export class TrainRouteSpanEntry {

    /**
     * @param {Object} config
     * @param {boolean} config.isMove
     * @param {RailSidingEntry|null} config.siding the siding run along, null off one
     * @param {RailTrackEntry|RailMoveEntry|RailSidingEntry} config.rail the track, move or siding run along
     * @param {number} config.trackIndex which of the route's tracks it is on, or leads to for a move
     * @param {number} config.trackId that track
     * @param {number} config.from where along the polyline the span starts
     * @param {number} config.start where along the route the span starts
     * @param {number} config.length
     */
    constructor({
        isMove,
        siding,
        rail,
        trackIndex,
        trackId,
        from,
        start,
        length,
    }) {
        this.isMove = isMove;
        this.siding = siding;
        this.rail = rail;
        this.trackIndex = trackIndex;
        this.trackId = trackId;
        this.from = from;
        this.start = start;
        this.end = start + length;
    }

    /**
     * @returns {RouteStretchEntry} where along the route its siding is inside the station
     */
    get inside() {
        const to = this.start - this.from + this.siding.stopDistance - this.siding.start;
        return new RouteStretchEntry(to - TRAIN_TILES, to);
    }

    /**
     * @param {number} distance along the route, clamped to this span
     * @returns {number} the distance along the span's track, siding or move, as a stop there states it
     */
    getTrackDistanceAt(distance) {
        const along = this._getPolylineDistanceAt(distance);
        if (this.siding === null) {
            return along;
        }
        return this.siding.start + along;
    }

    /**
     * @private
     * @param {number} distance along the route, clamped to this span
     * @returns {number} the distance along the span's polyline
     */
    _getPolylineDistanceAt(distance) {
        return this.from + clamp(distance, this.start, this.end) - this.start;
    }

    /**
     * @param {number} distance along the route, within this span
     * @returns {RoutePoint}
     */
    getPointAt(distance) {
        const [x, y] = getPolylinePointAt(this.rail.points, this.rail.cumulative, this._getPolylineDistanceAt(distance));
        return {x, y};
    }
}

/**
 * A train's way across the network: tracks joined by the moves between them, and the sidings it
 * turns into, from a distance along the first track to a distance along the last.
 */
export class TrainRouteEntry {

    /**
     * @param {number[]} trackIds
     * @param {number} fromDistance
     * @param {number} toDistance
     * @param {TrainRouteSpanEntry[]} spans
     */
    constructor(trackIds, fromDistance, toDistance, spans) {
        this.trackIds = trackIds;
        this.fromDistance = fromDistance;
        this.toDistance = toDistance;
        this.spans = spans;
        this.length = spans.at(-1).end;
        // The spans along sidings, one for each it runs through.
        this.sidingSpans = spans.filter(span => span.siding !== null);
        // Where it runs inside stations.
        this.insides = this.sidingSpans.map(span => span.inside);
    }

    /**
     * @param {number} distance along the route, clamped to its ends
     * @returns {TrainRouteSpanEntry}
     */
    getSpanAt(distance) {
        const clamped = Math.min(distance, this.length);
        let k = 0;
        while (clamped > this.spans[k].end) {
            k++;
        }
        return this.spans[k];
    }

    /**
     * @param {number} distance along the route, clamped to its ends
     * @returns {RoutePoint}
     */
    getPointAt(distance) {
        return this.getSpanAt(distance).getPointAt(distance);
    }

    /**
     * Where a route onward from the given distance starts: inside a junction, the track the move leads to.
     * @param {number} distance along the route, clamped to its ends
     * @returns {RailStop}
     */
    getStopAt(distance) {
        const span = this.getSpanAt(distance);
        if (span.isMove) {
            return {trackId: span.trackId, distance: 0, siding: null};
        }
        return {trackId: span.trackId, distance: span.getTrackDistanceAt(distance), siding: span.siding};
    }
}

/**
 * Lays a route's spans end to end.
 */
class TrainRouteBuilder {

    constructor() {
        /** @type {TrainRouteSpanEntry[]} */
        this.spans = [];
        this._length = 0;
    }

    /**
     * @param {RailMoveEntry} move
     * @param {number} trackIndex
     * @returns {void}
     */
    pushMove(move, trackIndex) {
        this._push({isMove: true, siding: null, rail: move, trackIndex, trackId: move.toTrackId}, 0, move.length);
    }

    /**
     * @param {RailTrackEntry} track
     * @param {number} trackIndex
     * @param {number} from
     * @param {number} to
     * @returns {void}
     */
    pushTrack(track, trackIndex, from, to) {
        this._push({isMove: false, siding: null, rail: track, trackIndex, trackId: track.trackId}, from, to);
    }

    /**
     * @param {RailSidingEntry} siding
     * @param {number} trackIndex
     * @param {number} from along the siding's own polyline
     * @param {number} to
     * @returns {void}
     */
    pushSiding(siding, trackIndex, from, to) {
        this._push({isMove: false, siding, rail: siding, trackIndex, trackId: siding.trackId}, from, to);
    }

    /**
     * @private
     * @param {Object} place the span's fields but for its extent
     * @param {number} from
     * @param {number} to
     * @returns {void}
     */
    _push(place, from, to) {
        const length = to - from;
        this.spans.push(new TrainRouteSpanEntry({...place, from, start: this._length, length}));
        this._length += length;
    }
}

/**
 * The route over the given tracks, from a distance along the first to one along the last; either
 * may lie in a siding.
 * @param {RailNetworkIndex} rails
 * @param {number[]} trackIds
 * @param {number} fromDistance
 * @param {number} toDistance
 * @param {RouteSidingEntry[]} [sidings] in the order it runs through them
 * @returns {TrainRouteEntry}
 */
export function buildTrainRoute(rails, trackIds, fromDistance, toDistance, sidings = []) {
    const builder = new TrainRouteBuilder();
    for (const [trackIndex, trackId] of trackIds.entries()) {
        const track = rails.getTrackById(trackId);
        let from = 0;
        if (trackIndex === 0) {
            from = fromDistance;
        } else {
            builder.pushMove(rails.getMoveByTrackIds(trackIds[trackIndex - 1], trackId), trackIndex);
        }
        let to = track.length;
        if (trackIndex === trackIds.length - 1) {
            to = toDistance;
        }
        for (const {siding} of sidings.filter(each => each.trackIndex === trackIndex)) {
            if (from < siding.start) {
                builder.pushTrack(track, trackIndex, from, siding.start);
                from = siding.start;
            }
            let sidingTo = siding.length;
            if (trackIndex === trackIds.length - 1) {
                sidingTo = Math.min(to - siding.start, siding.length);
            }
            builder.pushSiding(siding, trackIndex, from - siding.start, sidingTo);
            from = siding.trackEnd;
            if (sidingTo < siding.length) {
                to = from;
            }
        }
        if (from < to) {
            builder.pushTrack(track, trackIndex, from, to);
        }
    }
    return new TrainRouteEntry(trackIds.slice(), fromDistance, toDistance, builder.spans);
}

/**
 * The route a train has run so far, carried on along another; distances up to the front stay as they were.
 * @param {RailNetworkIndex} rails
 * @param {TrainRouteEntry} route
 * @param {number} distance the train's front along `route`
 * @param {TrainRouteEntry} nextRoute from the front's stop onward
 * @returns {TrainRouteEntry}
 */
export function joinTrainRoutes(rails, route, distance, nextRoute) {
    const frontTrackIndex = route.getSpanAt(distance).trackIndex;
    const trackIds = [...route.trackIds.slice(0, frontTrackIndex), ...nextRoute.trackIds];
    const sidings = route.sidingSpans.filter(span => span.start < distance)
        .map(span => new RouteSidingEntry(span.trackIndex, span.siding));
    const lastSiding = sidings.at(-1);
    for (const next of nextRoute.sidingSpans) {
        const trackIndex = next.trackIndex + frontTrackIndex;
        const isAlreadyIn = lastSiding !== undefined && lastSiding.trackIndex === trackIndex && lastSiding.siding.isSameAs(next.siding);
        if (!isAlreadyIn) {
            sidings.push(new RouteSidingEntry(trackIndex, next.siding));
        }
    }
    return buildTrainRoute(rails, trackIds, route.fromDistance, nextRoute.toDistance, sidings);
}

/**
 * How far along its track a stop is; inside a siding, no farther than where the siding ends.
 * @param {RailStop} stop
 * @returns {number}
 */
function getTrackDistance(stop) {
    if (stop.siding === null) {
        return stop.distance;
    }
    return Math.min(stop.distance, stop.siding.trackEnd);
}

/**
 * @param {RailStop} from
 * @param {RailStop} to
 * @returns {boolean} whether a train at `from` reaches `to` without leaving the track they share
 */
export function isStopAhead(from, to) {
    if (from.trackId !== to.trackId) {
        return false;
    }
    if (to.siding === null || to.siding.isSameAs(from.siding)) {
        return to.distance >= from.distance;
    }
    return getTrackDistance(from) <= to.siding.start;
}

/**
 * The shortest distance from a train's front to the start of every track; Infinity where none
 * leads.
 * @param {RailNetworkIndex} rails
 * @param {RailStop} from
 * @returns {Float64Array}
 */
export function getDistancesFrom(rails, from) {
    return searchFrom(rails, from).distances;
}

/**
 * The shortest route from a train's front to a stop, starting a train length behind the front; null
 * when no track leads there.
 * @param {RailNetworkIndex} rails
 * @param {RailStop} from
 * @param {RailStop} to
 * @returns {TrainRouteEntry|null}
 */
export function getTrainRouteOrNull(rails, from, to) {
    const tailDistance = Math.max(0, from.distance - TRAIN_TILES);
    if (isStopAhead(from, to)) {
        return buildTrainRoute(rails, [from.trackId], tailDistance, to.distance, collectStopSidings(from, to, 0));
    }
    const {distances, previousTrackIds} = searchFrom(rails, from);
    if (distances[to.trackId] === Infinity) {
        return null;
    }
    const trackIds = [to.trackId];
    let trackId = to.trackId;
    do {
        trackId = previousTrackIds[trackId];
        trackIds.push(trackId);
    } while (trackId !== from.trackId);
    trackIds.reverse();
    return buildTrainRoute(rails, trackIds, tailDistance, to.distance, collectStopSidings(from, to, trackIds.length - 1));
}

/**
 * The sidings a route between two stops runs through.
 * @param {RailStop} from
 * @param {RailStop} to
 * @param {number} toTrackIndex
 * @returns {RouteSidingEntry[]}
 */
function collectStopSidings(from, to, toTrackIndex) {
    const sidings = [];
    if (from.siding !== null) {
        sidings.push(new RouteSidingEntry(0, from.siding));
    }
    const isSameVisit = toTrackIndex === 0 && to.siding !== null && to.siding.isSameAs(from.siding);
    if (to.siding !== null && !isSameVisit) {
        sidings.push(new RouteSidingEntry(toTrackIndex, to.siding));
    }
    return sidings;
}

/**
 * Dijkstra over the tracks from a front position: each track's distance to its start, and the
 * track a shortest way reaches it from.
 * @param {RailNetworkIndex} rails
 * @param {RailStop} from
 * @returns {TrackSearchEntry}
 */
function searchFrom(rails, from) {
    const trackCount = rails.tracks.length;
    const distances = new Float64Array(trackCount).fill(Infinity);
    const previousTrackIds = new Int32Array(trackCount).fill(-1);
    const heap = new CostHeap();
    const relax = (fromTrackId, leaveCost) => {
        for (const move of rails.getMovesByTrackId(fromTrackId)) {
            const cost = leaveCost + move.length;
            if (cost < distances[move.toTrackId]) {
                distances[move.toTrackId] = cost;
                previousTrackIds[move.toTrackId] = fromTrackId;
                heap.push(cost, move.toTrackId);
            }
        }
    };
    relax(from.trackId, rails.getTrackById(from.trackId).length - getTrackDistance(from));
    while (heap.size > 0) {
        const cost = heap.peekCost();
        const trackId = heap.pop();
        if (cost > distances[trackId]) {
            continue;
        }
        relax(trackId, cost + rails.getTrackById(trackId).length);
    }
    return {distances, previousTrackIds};
}
