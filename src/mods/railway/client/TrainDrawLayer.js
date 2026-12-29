import {AbstractDrawLayer, BODY_FILL, BODY_STROKE, Graphics, TILE_SIZE, Tween, ViewMode, linear} from "@spup/sdk/client";
import {buildSidingOrNull} from "../common/railSiding.js";
import {RouteSidingEntry, RouteStretchEntry, buildTrainRoute} from "../common/trainRoute.js";
import {TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "../common/events.js";
import {TRAIN_TILES} from "../common/constants.js";
import {MAP_TRAIN} from "../common/railPalette.js";
import {MapRouteEntry} from "./mapLine.js";

// Over the rails, under everything standing beside them.
const TRAIN_LAYER_INDEX = 3;
const WAGON_COUNT = 3;
// A wagon's width across the track, and the gap between two, in tiles.
const WAGON_WIDTH_TILES = 0.75;
const WAGON_GAP_TILES = 0.4;
// A wagon's rounded ends reach this far past its centerline.
const WAGON_CAP_TILES = WAGON_WIDTH_TILES / 2;
const WAGON_LENGTH_TILES = (TRAIN_TILES - (WAGON_COUNT - 1) * WAGON_GAP_TILES) / WAGON_COUNT;
// Between the two points of a wagon held over the track.
const WAGON_AXLE_TILES = WAGON_LENGTH_TILES - 2 * WAGON_CAP_TILES;
// The outline drawn around a wagon's body, in pixels.
const WAGON_OUTLINE_PX = 2;
// The least a train measures past world zoom, in screen pixels; its track's line is one wide.
const MAP_TRAIN_MIN_WIDTH_PX = 3;
const MAP_TRAIN_MIN_LENGTH_PX = 2 * MAP_TRAIN_MIN_WIDTH_PX;
// How long a train takes to cover one tick's run, so it moves smoothly between updates.
const TRAIN_EASE_MS = 600;

/**
 * A rigid part a train is drawn as, in tiles.
 */
class TrainPartEntry {

    /**
     * @param {number} offset from the train's front to its own
     * @param {number} length
     */
    constructor(offset, length) {
        this.offset = offset;
        this.length = length;
    }
}

const WAGON_PARTS = Array.from(
    {length: WAGON_COUNT},
    (_, wagon) => new TrainPartEntry(wagon * (WAGON_LENGTH_TILES + WAGON_GAP_TILES), WAGON_LENGTH_TILES),
);
const OVERWORLD_PARTS = [new TrainPartEntry(0, TRAIN_TILES)];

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
         * Null until first drawn on the map.
         * @type {MapRouteEntry|null}
         */
        this._mapRoute = null;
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
        const {trackIds, fromDistance, sidingTrackIndexes, sidingStarts} = this._routeSet;
        const sidings = sidingStarts.map((start, k) => {
            const trackIndex = sidingTrackIndexes[k];
            return new RouteSidingEntry(trackIndex, buildSidingOrNull(rails, trackIds[trackIndex], start));
        });
        this.route = buildTrainRoute(rails, trackIds, fromDistance, sidings.at(-1).siding.stopDistance, sidings);
        this._mapRoute = null;
    }

    /**
     * @param {RailNetworkIndex} rails
     * @returns {MapRouteEntry}
     */
    getOrCreateMapRoute(rails) {
        if (this._mapRoute === null) {
            this._mapRoute = new MapRouteEntry(rails, this.route);
        }
        return this._mapRoute;
    }

    /**
     * Runs the front on to a distance along the route.
     * @param {number} distance
     * @returns {void}
     */
    moveTo(distance) {
        if (this.distance === null) {
            this.distance = new Tween(distance, TRAIN_EASE_MS);
        } else {
            this.distance.to(distance, linear);
        }
    }
}

/**
 * Every train out on the tracks, drawn as three wagons following its route: past
 * world zoom in one color on the map's lines, in the overworld as one bar.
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
        this._viewMode = ViewMode.WORLD;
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
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this._viewMode = mode;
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
        if (this._rails === null) {
            return;
        }
        for (const train of this._trains.values()) {
            if (train.distance === null) {
                continue;
            }
            const distance = train.distance.value;
            if (!this._isOnScreen(train.route.getPointAt(distance))) {
                continue;
            }
            if (this._viewMode === ViewMode.WORLD) {
                this._drawTrain(graphics, train, distance);
            } else if (this._viewMode === ViewMode.MAP) {
                this._drawMapTrain(graphics, train, distance, WAGON_PARTS);
            } else {
                this._drawMapTrain(graphics, train, distance, OVERWORLD_PARTS);
            }
            this._isDrawn = true;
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
            train.moveTo(event.distances[index]);
        }
    }

    /**
     * Draws what is in sight of the train's parts on the map's lines.
     * @private
     * @param {Graphics} graphics
     * @param {TrainSpriteEntry} train
     * @param {number} frontDistance
     * @param {TrainPartEntry[]} parts
     * @returns {void}
     */
    _drawMapTrain(graphics, train, frontDistance, parts) {
        const mapRoute = train.getOrCreateMapRoute(this._rails);
        const pixelTiles = 1 / (this.viewport.scale.x * TILE_SIZE);
        const trainTiles = Math.max(TRAIN_TILES, MAP_TRAIN_MIN_LENGTH_PX * pixelTiles);
        const growth = trainTiles / TRAIN_TILES;
        const reachTiles = (trainTiles - TRAIN_TILES) / 2;
        const trainFront = mapRoute.getMapDistanceAt(frontDistance) + reachTiles;
        const insides = mapRoute.insides.map(inside => new RouteStretchEntry(inside.from - reachTiles, inside.to + reachTiles));
        for (const part of parts) {
            const front = trainFront - part.offset * growth;
            const outside = new RouteStretchEntry(front - part.length * growth, front).getOutsideOrNull(insides);
            if (outside !== null) {
                graphics.poly(getRigidLine(mapRoute, outside), false);
            }
        }
        const width = Math.max(WAGON_WIDTH_TILES, MAP_TRAIN_MIN_WIDTH_PX * pixelTiles) * TILE_SIZE;
        graphics.stroke({width, color: MAP_TRAIN.color});
    }

    /**
     * Draws what is in sight of the train's wagons back from its front, each a rigid outlined body
     * with both ends over the track.
     * @private
     * @param {Graphics} graphics
     * @param {TrainSpriteEntry} train
     * @param {number} frontDistance
     * @returns {void}
     */
    _drawTrain(graphics, train, frontDistance) {
        const width = WAGON_WIDTH_TILES * TILE_SIZE;
        for (const wagon of WAGON_PARTS) {
            const front = frontDistance - wagon.offset - WAGON_CAP_TILES;
            const outside = new RouteStretchEntry(front - WAGON_AXLE_TILES, front).getOutsideOrNull(train.route.insides);
            if (outside === null) {
                continue;
            }
            const points = getRigidLine(train.route, outside);
            graphics.poly(points, false).stroke({width, color: BODY_STROKE.color, cap: "round"});
            graphics.poly(points, false).stroke({width: width - 2 * WAGON_OUTLINE_PX, color: BODY_FILL.color, cap: "round"});
        }
    }
}

/**
 * A straight line as long as a stretch of a route, held over the route at its ends.
 * @param {TrainRouteEntry|MapRouteEntry} route
 * @param {RouteStretchEntry} stretch
 * @returns {number[]} its ends' x and y, in pixels
 */
function getRigidLine(route, stretch) {
    const frontPoint = route.getPointAt(stretch.to);
    const backPoint = route.getPointAt(stretch.from);
    const angle = Math.atan2(frontPoint.y - backPoint.y, frontPoint.x - backPoint.x);
    const middleX = (frontPoint.x + backPoint.x) / 2;
    const middleY = (frontPoint.y + backPoint.y) / 2;
    const reachX = Math.cos(angle) * (stretch.to - stretch.from) / 2;
    const reachY = Math.sin(angle) * (stretch.to - stretch.from) / 2;
    return [
        (middleX + reachX) * TILE_SIZE,
        (middleY + reachY) * TILE_SIZE,
        (middleX - reachX) * TILE_SIZE,
        (middleY - reachY) * TILE_SIZE,
    ];
}
