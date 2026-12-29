import {clamp} from "@spup/sdk/client";
import {TRACK_OFFSET, getPolylinePointAt, getSegmentIndexAt} from "../common/railNetwork.js";
import {SIDING_OFFSET_TILES} from "../common/railSiding.js";
import {RouteStretchEntry} from "../common/trainRoute.js";

// A train turns at a junction over this much of the line either side of its center, in tiles.
const TURN_TILES = 3;
const TURN_SAMPLES = 8;
// Points closer than this, in tiles, are one.
const SAME_POINT_TILES = 0.001;
// How far either side of a point, in tiles, the way a route runs there is measured.
const HEADING_REACH_TILES = 0.25;

/**
 * A siding as the map draws it: leaving and joining the one line its pair of tracks shows as.
 * @param {RailSidingEntry} siding
 * @returns {RailPoint[]}
 */
export function getSidingMapPoints(siding) {
    return siding.points.map(([x, y]) => getSidingMapPoint(siding, x, y));
}

/**
 * One place on a route, and where the map shows it.
 */
class MapSampleEntry {

    /**
     * @param {number} distance along the route
     * @param {RailPoint} point on the map's lines
     * @param {boolean} isAnchor whether a train there shows exactly there
     * @param {boolean} isInside whether the route runs inside a station up to it
     */
    constructor(distance, point, isAnchor, isInside) {
        this.distance = distance;
        this.point = point;
        this.isAnchor = isAnchor;
        this.isInside = isInside;
        // Along the route's line on the map.
        this.mapDistance = 0;
    }
}

/**
 * A route along the map's lines, which turn at junctions over another length than the tracks do.
 * That difference is spread over the tracks on both sides, so a train keeps its speed through a turn.
 */
export class MapRouteEntry {

    /**
     * @param {RailNetworkIndex} rails
     * @param {TrainRouteEntry} route
     */
    constructor(rails, route) {
        const samples = collectSamples(rails, route);
        for (let k = 1; k < samples.length; k++) {
            const previous = samples[k - 1];
            const sample = samples[k];
            let step = Math.hypot(sample.point[0] - previous.point[0], sample.point[1] - previous.point[1]);
            if (sample.isInside) {
                step = sample.distance - previous.distance;
            }
            sample.mapDistance = previous.mapDistance + step;
        }
        this._points = samples.map(sample => sample.point);
        this._mapDistances = samples.map(sample => sample.mapDistance);
        this._anchors = samples.filter(sample => sample.isAnchor);
        this._anchorDistances = this._anchors.map(anchor => anchor.distance);
        // Where it runs inside stations.
        this.insides = route.insides.map(inside => new RouteStretchEntry(this.getMapDistanceAt(inside.from), this.getMapDistanceAt(inside.to)));
    }

    /**
     * @param {number} distance along the route
     * @returns {number} the distance along the line on the map
     */
    getMapDistanceAt(distance) {
        const k = getSegmentIndexAt(this._anchorDistances, distance);
        const from = this._anchors[k];
        const to = this._anchors[k + 1];
        const fraction = clamp((distance - from.distance) / (to.distance - from.distance), 0, 1);
        return from.mapDistance + (to.mapDistance - from.mapDistance) * fraction;
    }

    /**
     * @param {number} mapDistance along the line on the map, clamped to its ends
     * @returns {RoutePoint}
     */
    getPointAt(mapDistance) {
        const [x, y] = getPolylinePointAt(this._points, this._mapDistances, mapDistance);
        return {x, y};
    }
}

/**
 * @param {RailNetworkIndex} rails
 * @param {TrainRouteEntry} route
 * @returns {MapSampleEntry[]} at every bend of the route, no two in one place but either end of a station's inside
 */
function collectSamples(rails, route) {
    const samples = [];
    const push = (distance, point, isAnchor) => {
        const last = samples.at(-1);
        if (last !== undefined && Math.hypot(point[0] - last.point[0], point[1] - last.point[1]) < SAME_POINT_TILES) {
            last.isAnchor = last.isAnchor || isAnchor;
            return;
        }
        samples.push(new MapSampleEntry(distance, point, isAnchor, false));
    };
    for (const span of route.spans) {
        if (span.isMove) {
            for (const [distance, point] of collectMovePoints(rails.junctions[span.rail.junctionId], span)) {
                push(distance, point, false);
            }
            continue;
        }
        if (span.siding !== null) {
            for (const sample of collectSidingSamples(span)) {
                if (sample.isInside) {
                    samples.push(sample);
                } else {
                    push(sample.distance, sample.point, sample.isAnchor);
                }
            }
            continue;
        }
        const middle = span.start + span.rail.length / 2 - span.from;
        const inner = span.rail.cumulative.map(along => span.start + along - span.from);
        const distances = [span.start, ...inner, middle, span.end].filter(each => each >= span.start && each <= span.end).sort((a, b) => a - b);
        for (const distance of distances) {
            push(distance, getCenterlinePoint(span, distance), distance === middle);
        }
    }
    samples[0].isAnchor = true;
    samples.at(-1).isAnchor = true;
    return samples;
}

/**
 * @param {TrainRouteSpanEntry} span along a siding
 * @returns {MapSampleEntry[]} at its bends, its ends and either end of its station's inside
 */
function collectSidingSamples(span) {
    const {inside, siding} = span;
    const from = clamp(inside.from, span.start, span.end);
    const to = clamp(inside.to, span.start, span.end);
    const bends = siding.cumulative.map(along => span.start + along - span.from).filter(each => each > span.start && each < span.end);
    const distances = [span.start, ...bends.filter(each => each < from), from, to, ...bends.filter(each => each > to), span.end];
    return distances.map((distance, k) => {
        const {x, y} = span.getPointAt(distance);
        const isAnchor = distance === span.start || distance === span.end || distance === from || distance === to;
        const isInside = distance === to && distances[k - 1] === from && to > from;
        return new MapSampleEntry(distance, getSidingMapPoint(siding, x, y), isAnchor, isInside);
    });
}

/**
 * @param {RailSidingEntry} siding
 * @param {number} x of a point on the siding
 * @param {number} y
 * @returns {RailPoint}
 */
function getSidingMapPoint(siding, x, y) {
    const [fromX, fromY] = siding.points[0];
    const rightX = -siding.alongY;
    const rightY = siding.alongX;
    const across = (x - fromX) * rightX + (y - fromY) * rightY;
    const shift = TRACK_OFFSET * (1 - across / SIDING_OFFSET_TILES);
    return [x - rightX * shift, y - rightY * shift];
}

/**
 * The map's lines meet at a junction's center, where a move turns from one into the other.
 * @param {RailJunctionEntry} junction
 * @param {TrainRouteSpanEntry} span
 * @returns {Array<[number, RailPoint]>} each point with its distance along the route
 */
function collectMovePoints(junction, span) {
    const [fromX, fromY] = getCenterlinePoint(span, span.start);
    const [toX, toY] = getCenterlinePoint(span, span.end);
    const intoShare = TURN_TILES / Math.hypot(fromX - junction.x, fromY - junction.y);
    const outShare = TURN_TILES / Math.hypot(toX - junction.x, toY - junction.y);
    const points = [[fromX, fromY]];
    for (let sample = 0; sample <= TURN_SAMPLES; sample++) {
        const t = sample / TURN_SAMPLES;
        const into = intoShare * (1 - t) * (1 - t);
        const out = outShare * t * t;
        points.push([
            junction.x + (fromX - junction.x) * into + (toX - junction.x) * out,
            junction.y + (fromY - junction.y) * into + (toY - junction.y) * out,
        ]);
    }
    points.push([toX, toY]);
    return points.map((point, k) => [span.start + (span.end - span.start) * k / (points.length - 1), point]);
}

/**
 * The point midway between a pair of tracks, beside a point of one of them.
 * @param {TrainRouteSpanEntry} span
 * @param {number} distance along the route
 * @returns {RailPoint}
 */
function getCenterlinePoint(span, distance) {
    const {x, y} = span.getPointAt(distance);
    const behind = span.getPointAt(distance - HEADING_REACH_TILES);
    const ahead = span.getPointAt(distance + HEADING_REACH_TILES);
    const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
    return [x + Math.sin(angle) * TRACK_OFFSET, y - Math.cos(angle) * TRACK_OFFSET];
}
