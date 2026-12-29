import {AbstractDrawLayer, BODY_FILL, BODY_STROKE, Graphics, TILE_SIZE, Tween, ViewMode, linear} from "@spup/sdk/client";
import {buildTrainRoute} from "../common/trainRoute.js";
import {TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "../common/events.js";
import {TRAIN_TILES} from "../common/constants.js";

// Over the rails, under everything standing beside them.
const TRAIN_LAYER_INDEX = 3;
const WAGON_COUNT = 3;
// A wagon's width across the track, and the gap between two, in tiles.
const WAGON_WIDTH_TILES = 0.9;
const WAGON_GAP_TILES = 0.4;
const WAGON_LENGTH_TILES = (TRAIN_TILES - (WAGON_COUNT - 1) * WAGON_GAP_TILES) / WAGON_COUNT;
// The outline drawn around a wagon's body, in pixels.
const WAGON_OUTLINE_PX = 2;
// Points sampled along each wagon, so it bends with the track.
const WAGON_SAMPLES = 4;
// How long a train takes to cover one tick's run, so it moves smoothly between updates.
const TRAIN_EASE_MS = 600;

/**
 * One train the client knows to be on the tracks: its route, and its front's distance along it.
 */
class TrainSpriteEntry {

    constructor() {
        /** @type {TrainRouteSetEvent|null} */
        this._routeSet = null;
        /**
         * Null until the rails are known.
         * @type {TrainRouteEntry|null}
         */
        this.route = null;
        /**
         * The front's drawn distance along the route; null until first moved.
         * @type {Tween|null}
         */
        this.distance = null;
        // Whether it has arrived home, and leaves the tracks once drawn there.
        this.isParked = false;
    }

    /**
     * Carries the train on along a new route from where it is.
     * @param {TrainRouteSetEvent} routeSet
     * @param {RailNetworkIndex|null} rails
     * @returns {void}
     */
    applyRouteSet(routeSet, rails) {
        this._routeSet = routeSet;
        if (rails !== null) {
            this.buildRoute(rails);
        }
    }

    /**
     * @returns {boolean} whether the train is parked and drawn all the way home
     */
    get isOffTracks() {
        return this.isParked && (this.distance === null || this.distance.isSettled);
    }

    /**
     * @param {RailNetworkIndex} rails
     * @returns {void}
     */
    buildRoute(rails) {
        const {trackIds, fromDistance, toDistance} = this._routeSet;
        this.route = buildTrainRoute(rails, trackIds, fromDistance, toDistance);
    }
}

/**
 * Every train out on the tracks, drawn as three wagons following its route.
 */
export class TrainDrawLayer extends AbstractDrawLayer {

    constructor() {
        super();
        /** @type {RailNetworkIndex|null} */
        this._rails = null;
        /** @type {Map<number, TrainSpriteEntry>} */
        this._trains = new Map();
        this._graphics = this.addChild(new Graphics());
        this._isDrawn = false;
    }

    get layerIndex() {
        return TRAIN_LAYER_INDEX;
    }

    get eventClasses() {
        return [TrainRouteSetEvent, TrainMovedBatchEvent, TrainParkedEvent];
    }

    /**
     * Routes the trains told of so far along the rails; null rails drop every train.
     * @param {RailNetworkIndex|null} rails
     * @returns {void}
     */
    setRails(rails) {
        this._rails = rails;
        if (rails === null) {
            this._trains.clear();
            return;
        }
        for (const train of this._trains.values()) {
            train.buildRoute(rails);
        }
    }

    /**
     * Trains show at world zoom only.
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this.visible = mode === ViewMode.WORLD;
    }

    /**
     * @param {AbstractEvent} event
     * @returns {void}
     */
    onEvent(event) {
        if (event instanceof TrainRouteSetEvent) {
            this._applyRouteSet(event);
        } else if (event instanceof TrainMovedBatchEvent) {
            this._applyMovedBatch(event);
        } else {
            this._applyParked(event);
        }
    }

    tick(frame, deltaMS, visibleChunks) {
        this._advanceTrains(deltaMS);
        const graphics = this._graphics;
        if (this._isDrawn) {
            graphics.clear();
            this._isDrawn = false;
        }
        if (!this.visible || this._rails === null) {
            return;
        }
        for (const train of this._trains.values()) {
            if (train.distance === null) {
                continue;
            }
            const distance = train.distance.value;
            if (this._isOnScreen(train.route.getPointAt(distance))) {
                this._drawTrain(graphics, train.route, distance);
                this._isDrawn = true;
            }
        }
    }

    /**
     * Runs every train on toward its last known place, dropping those that reached home.
     * @private
     * @param {number} deltaMS
     * @returns {void}
     */
    _advanceTrains(deltaMS) {
        for (const [trainRef, train] of this._trains) {
            if (train.distance !== null) {
                train.distance.advance(deltaMS);
            }
            if (train.isOffTracks) {
                this._trains.delete(trainRef);
            }
        }
    }

    /**
     * @private
     * @param {RoutePoint} front
     * @returns {boolean} whether a train with its front there can reach into the viewport
     */
    _isOnScreen(front) {
        const margin = TRAIN_TILES * TILE_SIZE;
        const x = front.x * TILE_SIZE;
        const y = front.y * TILE_SIZE;
        const viewport = this.viewport;
        return x > viewport.left - margin && x < viewport.right + margin && y > viewport.top - margin && y < viewport.bottom + margin;
    }

    /**
     * @private
     * @param {TrainRouteSetEvent} event
     * @returns {void}
     */
    _applyRouteSet(event) {
        let train = this._trains.get(event.trainRef);
        if (train === undefined || train.isParked) {
            train = new TrainSpriteEntry();
            this._trains.set(event.trainRef, train);
        }
        train.applyRouteSet(event, this._rails);
    }

    /**
     * @private
     * @param {TrainParkedEvent} event
     * @returns {void}
     */
    _applyParked(event) {
        const train = this._trains.get(event.trainRef);
        if (train !== undefined) {
            train.isParked = true;
        }
    }

    /**
     * @private
     * @param {TrainMovedBatchEvent} event
     * @returns {void}
     */
    _applyMovedBatch(event) {
        for (const [index, trainRef] of event.trainRefs.entries()) {
            const train = this._trains.get(trainRef);
            if (train === undefined) {
                continue;
            }
            const distance = event.distances[index];
            if (train.distance === null) {
                train.distance = new Tween(distance, TRAIN_EASE_MS);
            } else {
                train.distance.to(distance, linear);
            }
        }
    }

    /**
     * Draws the train's wagons back from its front, each an outlined band bending with the track.
     * @private
     * @param {Graphics} graphics
     * @param {TrainRouteEntry} route
     * @param {number} frontDistance
     * @returns {void}
     */
    _drawTrain(graphics, route, frontDistance) {
        const width = WAGON_WIDTH_TILES * TILE_SIZE;
        for (let wagon = 0; wagon < WAGON_COUNT; wagon++) {
            const front = frontDistance - wagon * (WAGON_LENGTH_TILES + WAGON_GAP_TILES);
            const points = [];
            for (let sample = 0; sample <= WAGON_SAMPLES; sample++) {
                const point = route.getPointAt(front - WAGON_LENGTH_TILES * sample / WAGON_SAMPLES);
                points.push(point.x * TILE_SIZE, point.y * TILE_SIZE);
            }
            graphics.poly(points, false).stroke({width, color: BODY_STROKE.color, cap: "round", join: "round"});
            graphics.poly(points, false).stroke({width: width - 2 * WAGON_OUTLINE_PX, color: BODY_FILL.color, cap: "round", join: "round"});
        }
    }
}
