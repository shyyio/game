import {clamp} from "@spup/sdk";
import {CostHeap} from "./railNetwork.js";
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

/**
 * One piece of a route: a stretch of a track, or a move through a junction.
 */
export class TrainRouteSpanEntry {

    /**
     * @param {Object} config
     * @param {boolean} config.isMove
     * @param {RailTrackEntry|RailMoveEntry} config.rail the track or move run along
     * @param {number} config.trackId the track, or the track a move leads to
     * @param {number} config.from where along the polyline the span starts
     * @param {number} config.start where along the route the span starts
     * @param {number} config.length
     */
    constructor({
        isMove,
        rail,
        trackId,
        from,
        start,
        length,
    }) {
        this.isMove = isMove;
        this.rail = rail;
        this.trackId = trackId;
        this.from = from;
        this.start = start;
        this.end = start + length;
    }

    /**
     * @param {number} distance along the route, clamped to this span
     * @returns {number} the distance along the span's polyline
     */
    getTrackDistanceAt(distance) {
        return this.from + clamp(distance, this.start, this.end) - this.start;
    }

    /**
     * @param {number} distance along the route, within this span
     * @returns {RoutePoint}
     */
    getPointAt(distance) {
        const along = this.getTrackDistanceAt(distance);
        const {points, cumulative} = this.rail;
        let k = 0;
        while (k < points.length - 2 && cumulative[k + 1] < along) {
            k++;
        }
        const span = cumulative[k + 1] - cumulative[k];
        let fraction = 0;
        if (span > 0) {
            fraction = clamp((along - cumulative[k]) / span, 0, 1);
        }
        return {
            x: points[k][0] + (points[k + 1][0] - points[k][0]) * fraction,
            y: points[k][1] + (points[k + 1][1] - points[k][1]) * fraction,
        };
    }
}

/**
 * A train's way across the network: tracks joined by the moves between them, from a distance
 * along the first to a distance along the last.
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
            return {trackId: span.trackId, distance: 0};
        }
        return {trackId: span.trackId, distance: span.getTrackDistanceAt(distance)};
    }
}

/**
 * The route over the given tracks, from a distance along the first to one along the last.
 * @param {RailNetworkIndex} rails
 * @param {number[]} trackIds
 * @param {number} fromDistance
 * @param {number} toDistance
 * @returns {TrainRouteEntry}
 */
export function buildTrainRoute(rails, trackIds, fromDistance, toDistance) {
    const spans = [];
    let start = 0;
    for (let k = 0; k < trackIds.length; k++) {
        const track = rails.getTrackById(trackIds[k]);
        if (k > 0) {
            const move = rails.getMoveByTrackIds(trackIds[k - 1], trackIds[k]);
            spans.push(new TrainRouteSpanEntry({
                isMove: true,
                rail: move,
                trackId: move.toTrackId,
                from: 0,
                start,
                length: move.length,
            }));
            start += move.length;
        }
        let from = 0;
        if (k === 0) {
            from = fromDistance;
        }
        let to = track.length;
        if (k === trackIds.length - 1) {
            to = toDistance;
        }
        spans.push(new TrainRouteSpanEntry({
            isMove: false,
            rail: track,
            trackId: track.trackId,
            from,
            start,
            length: to - from,
        }));
        start += to - from;
    }
    return new TrainRouteEntry(trackIds.slice(), fromDistance, toDistance, spans);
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
    // Spans alternate track and move, and a move belongs to the track it leads to.
    const frontTrackIndex = Math.ceil(route.spans.indexOf(route.getSpanAt(distance)) / 2);
    const trackIds = [...route.trackIds.slice(0, frontTrackIndex), ...nextRoute.trackIds];
    return buildTrainRoute(rails, trackIds, route.fromDistance, nextRoute.toDistance);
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
    if (from.trackId === to.trackId && to.distance >= from.distance) {
        return buildTrainRoute(rails, [from.trackId], tailDistance, to.distance);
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
    return buildTrainRoute(rails, trackIds, tailDistance, to.distance);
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
    relax(from.trackId, rails.getTrackById(from.trackId).length - from.distance);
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
