import {getOrAdd} from "@spup/sdk";
import {TRAIN_TILES} from "../common/constants.js";
import {buildMoveConflicts} from "../common/railNetwork.js";

// The clear track kept between two trains, in tiles.
export const TRAIN_GAP_TILES = 2;

// How far past its front a moving train keeps track reserved, in tiles.
const TRAIN_LOOKAHEAD_TILES = 12;

// The blocker of a train no other train holds back.
export const NO_TRAIN_REF = -1;

const MOVE_CONFLICTS = buildMoveConflicts();

/**
 * How far a train may reserve this tick, and the train that holds it short of further.
 */
export class ReservationEntry {

    /**
     * @param {number} limit
     * @param {number} blockerRef NO_TRAIN_REF when no train holds it back
     */
    constructor(limit, blockerRef) {
        this.limit = limit;
        this.blockerRef = blockerRef;
    }
}

/**
 * A stretch of one track or siding a train holds.
 */
class TrackClaimEntry {

    /**
     * @param {number} trainRef
     * @param {number} from
     * @param {number} to
     */
    constructor(trainRef, from, to) {
        this.trainRef = trainRef;
        this.from = from;
        this.to = to;
    }
}

/**
 * A move through a junction a train holds.
 */
class MoveClaimEntry {

    /**
     * @param {number} trainRef
     * @param {number} moveIndex
     */
    constructor(trainRef, moveIndex) {
        this.trainRef = trainRef;
        this.moveIndex = moveIndex;
    }
}

/**
 * The track and siding stretches and the junction moves moving trains hold, and how far a train may reserve past them.
 */
export class TrackClaimCache {

    /**
     * @param {RailNetworkIndex} rails
     */
    constructor(rails) {
        this._rails = rails;
        /** @type {Map<number, TrackClaimEntry[]>} */
        this._trackClaimsByTrackId = new Map();
        /** @type {Map<string, TrackClaimEntry[]>} */
        this._trackClaimsBySidingKey = new Map();
        /** @type {Map<number, MoveClaimEntry[]>} */
        this._moveClaimsByJunctionId = new Map();
        /**
         * The lists each train has a claim in.
         * @type {Map<number, Array<TrackClaimEntry[]|MoveClaimEntry[]>>}
         */
        this._claimListsByTrainRef = new Map();
    }

    /**
     * Claims the train's route from its tail to `reservedTo`.
     * @param {number} trainRef
     * @param {TrainRouteEntry} route
     * @param {number} distance the train's front along the route
     * @param {number} reservedTo
     * @returns {void}
     */
    add(trainRef, route, distance, reservedTo) {
        const from = distance - TRAIN_TILES;
        const claimLists = getOrAdd(this._claimListsByTrainRef, trainRef, () => []);
        for (const span of route.spans) {
            if (span.end <= from || span.start >= reservedTo) {
                continue;
            }
            if (span.isMove) {
                const claims = getOrAdd(this._moveClaimsByJunctionId, span.rail.junctionId, () => []);
                claims.push(new MoveClaimEntry(trainRef, span.rail.moveIndex));
                claimLists.push(claims);
                continue;
            }
            const claims = this._getOrAddTrackClaimsBySpan(span);
            claims.push(new TrackClaimEntry(trainRef, span.getTrackDistanceAt(from), span.getTrackDistanceAt(reservedTo)));
            claimLists.push(claims);
        }
    }

    /**
     * @private
     * @param {TrainRouteSpanEntry} span along a track or a siding
     * @returns {TrackClaimEntry[]}
     */
    _getOrAddTrackClaimsBySpan(span) {
        if (span.siding === null) {
            return getOrAdd(this._trackClaimsByTrackId, span.trackId, () => []);
        }
        return getOrAdd(this._trackClaimsBySidingKey, span.siding.key, () => []);
    }

    /**
     * @param {number} trainRef
     * @returns {void}
     */
    remove(trainRef) {
        for (const claims of this._claimListsByTrainRef.get(trainRef) || []) {
            removeByTrainRef(claims, trainRef);
        }
        this._claimListsByTrainRef.delete(trainRef);
    }

    /**
     * How far along its route a train may reserve this tick: up to its lookahead, short of other
     * trains' claims, and into a junction only when it can clear it.
     * @param {TrainRouteEntry} route
     * @param {number} distance the train's front along the route
     * @param {number} step how far the train runs this tick
     * @returns {ReservationEntry}
     */
    getReservation(route, distance, step) {
        const target = this._getReservationTarget(route, distance, step);
        const claimed = this._getClaimReservation(route, distance, target);
        return new ReservationEntry(this._applyJunctionRule(route, distance, claimed.limit), claimed.blockerRef);
    }

    /**
     * @private
     * @returns {number}
     */
    _getReservationTarget(route, distance, step) {
        let target = distance + step + TRAIN_LOOKAHEAD_TILES;
        for (const span of route.spans) {
            if (span.isMove && span.end > distance && span.start < target) {
                target = Math.max(target, span.end + TRAIN_TILES + TRAIN_GAP_TILES);
            }
        }
        return Math.min(target, route.length);
    }

    /**
     * @private
     * @returns {ReservationEntry}
     */
    _getClaimReservation(route, distance, target) {
        for (const [index, span] of route.spans.entries()) {
            if (span.end <= distance || span.start >= target) {
                continue;
            }
            if (span.isMove) {
                const moveBlockerRef = this._getMoveBlockerRef(span);
                if (moveBlockerRef !== NO_TRAIN_REF) {
                    return new ReservationEntry(span.start - TRAIN_GAP_TILES, moveBlockerRef);
                }
                continue;
            }
            const trackFrom = span.getTrackDistanceAt(distance);
            const trackTo = span.getTrackDistanceAt(target);
            const isJoiningTrack = distance <= span.start && index > 0 && route.spans[index - 1].siding !== null;
            let blocker = null;
            for (const claim of this._getOrAddTrackClaimsBySpan(span)) {
                // A claim whose tail is behind this front is a train behind, which waits on this one.
                const isAhead = claim.from >= trackFrom && claim.from < trackTo + TRAIN_GAP_TILES;
                // A train passing the switch, or within a gap of it, comes first.
                const isPassingSwitch = isJoiningTrack && claim.from < trackFrom && claim.to > trackFrom - TRAIN_GAP_TILES;
                if ((isAhead || isPassingSwitch) && (blocker === null || claim.from < blocker.from)) {
                    blocker = claim;
                }
            }
            if (blocker !== null) {
                const clearTiles = Math.max(0, blocker.from - trackFrom);
                const clearFrom = Math.max(distance, span.start);
                return new ReservationEntry(clearFrom + clearTiles - TRAIN_GAP_TILES, blocker.trainRef);
            }
        }
        return new ReservationEntry(target, NO_TRAIN_REF);
    }

    /**
     * @private
     * @param {TrainRouteSpanEntry} span
     * @returns {number} the train holding a move at the span's junction that crosses it, NO_TRAIN_REF
     *     when none; a bridge crosses only its own move
     */
    _getMoveBlockerRef(span) {
        const isBridge = this._rails.junctions[span.rail.junctionId].isBridge;
        for (const claim of this._moveClaimsByJunctionId.get(span.rail.junctionId) || []) {
            if (isBridge && claim.moveIndex === span.rail.moveIndex) {
                return claim.trainRef;
            }
            if (!isBridge && MOVE_CONFLICTS[span.rail.moveIndex][claim.moveIndex]) {
                return claim.trainRef;
            }
        }
        return NO_TRAIN_REF;
    }

    /**
     * @private
     * @returns {number}
     */
    _applyJunctionRule(route, distance, limit) {
        for (const span of route.spans) {
            if (!span.isMove || distance > span.start) {
                continue;
            }
            const clearOfJunction = Math.min(span.end + TRAIN_TILES + TRAIN_GAP_TILES, route.length);
            if (limit > span.start - TRAIN_GAP_TILES && limit < clearOfJunction) {
                return span.start - TRAIN_GAP_TILES;
            }
        }
        return limit;
    }
}

/**
 * @param {Array<TrackClaimEntry|MoveClaimEntry>} claims
 * @param {number} trainRef
 * @returns {void}
 */
function removeByTrainRef(claims, trainRef) {
    for (let k = claims.length - 1; k >= 0; k--) {
        if (claims[k].trainRef === trainRef) {
            claims.splice(k, 1);
        }
    }
}

/**
 * @param {Map<number, number>} blockerRefByTrainRef each train's blocker
 * @param {number} trainRef
 * @returns {boolean} whether following the train's blockers leads back to it
 */
export function isInWaitCycle(blockerRefByTrainRef, trainRef) {
    let blockerRef = blockerRefByTrainRef.get(trainRef);
    for (let step = 0; step < blockerRefByTrainRef.size; step++) {
        if (blockerRef === trainRef) {
            return true;
        }
        if (!blockerRefByTrainRef.has(blockerRef)) {
            return false;
        }
        blockerRef = blockerRefByTrainRef.get(blockerRef);
    }
    return false;
}
