import {FederatedPointerEvent} from "pixi.js";
import {TILE_SIZE} from "@/client/constants.js";
import {Direction} from "@/common/constants.js";

const LONG_PRESS_MS = 400;
// Screen px squared a press may wander and still release as a tap or context gesture.
const TAP_MOVE_THRESHOLD_SQUARED = 64;

// A fast, near-cardinal drag flick locks painting to one axis, laying a straight
// run instead of a staircase of bends. A slow or angled drag releases the lock.
// Speeds are world px per ms, angles degrees off the locked axis.
const STRAIGHT_SNAP_SPEED_ON = 1.0;
const STRAIGHT_SNAP_SPEED_OFF = 0.5;
const STRAIGHT_SNAP_ANGLE_ON = 28;
const STRAIGHT_SNAP_ANGLE_OFF = 40;

function tilesInPath(x1, y1, x2, y2) {

    const tiles = [];

    x1 = Math.floor(x1 / TILE_SIZE);
    y1 = Math.floor(y1 / TILE_SIZE);
    x2 = Math.floor(x2 / TILE_SIZE);
    y2 = Math.floor(y2 / TILE_SIZE);

    const dx = x2 - x1;
    const dy = y2 - y1;

    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    const xIncr = dx / steps;
    const yIncr = dy / steps;

    let prevTileX = null;
    let prevTileY = null;

    let x = x1;
    let y = y1;
    for (let i = 0; i <= steps; i += 1) {
        let tileX = Math.round(x);
        let tileY = Math.round(y);

        if (tileX === prevTileX && tileY === prevTileY) {
            continue;
        }

        // Insert an axis-aligned intermediate tile to avoid diagonal steps. Guarded
        // on a real previous tile: on the first iteration prevTileX/Y are null, and
        // `null + 1 === 1` would spuriously match a first tile at (1, 1) and prepend a
        // bogus tile, leaving the real start tile duplicated (a zero-length step).
        if (prevTileX !== null) {
            if (tileX === prevTileX - 1 && tileY === prevTileY - 1) {
                tiles.push([tileX, tileY + 1]);
            } else if (tileX === prevTileX + 1 && tileY === prevTileY - 1) {
                tiles.push([tileX, tileY + 1]);
            } else if (tileX === prevTileX - 1 && tileY === prevTileY + 1) {
                tiles.push([tileX, tileY - 1]);
            } else if (tileX === prevTileX + 1 && tileY === prevTileY + 1) {
                tiles.push([tileX, tileY - 1]);
            }
        }

        tiles.push([tileX, tileY]);

        x += xIncr;
        y += yIncr;

        prevTileX = tileX;
        prevTileY = tileY;
    }

    return tiles;
}


/**
 * @typedef {Object} DragEnd
 * @property {number|null} endX
 * @property {number|null} endY
 */

class Mouse {
    constructor() {
        this._clickStartX = null;
        this._clickStartY = null;
        this._clickStartTileX = null;
        this._clickStartTileY = null;
        this._clickStartScreenX = null;
        this._clickStartScreenY = null;
        this._longPressTimer = null;
        this._hasDragged = false;
        // Whether onDragStart fired for the press in flight, so its release fires onDragEnd.
        this._isDragging = false;

        // Straight-snap: axis the drag is locked to ("x"/"y"/null) and the previous
        // velocity sample used to detect a fast flick.
        this._dragAxis = null;
        this._lastMoveTime = null;
        this._lastMoveX = null;
        this._lastMoveY = null;

        /**
         * @type {number|null}
         */
        this.currentX = null;
        /**
         * @type {number|null}
         */
        this.currentY = null;

        this._hoverTileX = null;
        this._hoverTileY = null;
        // The right button's press: its screen origin, the pointer's screen position last frame
        // (the pan steps from it), and the tile it fires the context gesture on if it never drags.
        this._rightPressScreenX = null;
        this._rightPressScreenY = null;
        this._rightLastScreenX = null;
        this._rightLastScreenY = null;
        this._rightPressTileX = null;
        this._rightPressTileY = null;
        this._hasRightDragged = false;
        /**
         * The world point the press in flight aimed at, null between presses.
         * @type {number|null}
         */
        this.pressX = null;
        /** @type {number|null} */
        this.pressY = null;
        // The pointer's screen position last frame, and whether HUD sat under it then.
        this._pointerScreenX = null;
        this._pointerScreenY = null;
        this._pointerWasOverInteractive = false;
        // Whether last frame's hit under the resting pointer still has to be confirmed.
        this._isInteractiveHitPending = false;
        // Mobile-mode lock: while a tool is active the "cursor" is pinned to the
        // screen center, so hover and tap-to-place use the center tile and the
        // player pans the map to aim (see setCenterLock).
        this._centerLock = false;

        this._viewport = null;
        this._app = null;

        this._resetCallbacks();
    }

    /**
     * Empties every callback list.
     * @private
     * @returns {void}
     */
    _resetCallbacks() {
        this._tapCallbacks = [];
        this._pressCallbacks = [];
        this._dragStartCallbacks = [];
        this._tileDragCallbacks = [];
        this._longPressCallbacks = [];
        this._tileEnterCallbacks = [];
        this._hoverMoveCallbacks = [];
        /**
         * The aimed world point at the last hover move, null while no tile is hovered.
         * @type {Point|null}
         */
        this._hoverPoint = null;
        this._tileExitCallbacks = [];
        this._dragEndCallbacks = [];
    }

    /**
     * @param {FederatedPointerEvent} event
     * @returns {Point}
     */
    _worldFromEvent(event) {
        return this._viewport.toWorld(event.global.x, event.global.y);
    }

    /**
     * @param {Application} app
     * @param {Viewport} viewport
     */
    init(app, viewport) {
        if (this._viewport != null) {
            return;
        }

        this._viewport = viewport;
        this._app = app;

        app.canvas.addEventListener("contextmenu", e => e.preventDefault());

        this._viewport.on("pointerdown", event => this._onPointerDown(event));
        this._viewport.on("pointerup",   event => this._onPointerUp(event));
        // A release over a HUD element (or off the canvas) must still end the gesture.
        this._viewport.on("pointerupoutside", event => this._onPointerUp(event));

        this._app.ticker.add(() => this._resyncCurrentMousePos());
    }

    /**
     * Forgets the bound app/viewport (both destroyed already), drops in-flight gesture state, and
     * clears every callback list, so the next {@link init} rebinds to a fresh pixi Application and
     * the next InputDispatcher's callbacks start clean.
     * @returns {void}
     */
    reset() {
        this.cancelInteraction();
        this._viewport = null;
        this._app = null;
        this.currentX = null;
        this.currentY = null;
        this._hoverTileX = null;
        this._hoverTileY = null;
        this._pointerWasOverInteractive = false;
        this._resetCallbacks();
    }

    /**
     * Left-click (or touch tap) on a tile with no dragging.
     * @param {function(tileX: number, tileY: number)} callback
     */
    onTap(callback) {
        this._tapCallbacks.push(callback);
    }

    /**
     * Every primary press on the world with the tile under it, before any drag starts
     * (the center tile under center-lock).
     * @param {function(tileX: number, tileY: number, shiftKey: boolean)} callback
     */
    onPress(callback) {
        this._pressCallbacks.push(callback);
    }

    /**
     * @callback tileDragCallback
     * @param {number} tileX - destination tile x
     * @param {number} tileY - destination tile y
     * @param {Direction} direction - cardinal direction of this step
     */

    /**
     * @param {tileDragCallback} callback
     */
    onTileDrag(callback) {
        this._tileDragCallbacks.push(callback);
    }

    /**
     * A drag gesture began; fires once before the first onTileDrag with the start tile.
     * @param {function(tileX: number, tileY: number)} callback
     */
    onDragStart(callback) {
        this._dragStartCallbacks.push(callback);
    }

    /**
     * A drag gesture ended; fires once after the last onTileDrag with the tile released over.
     * @param {function(tileX: number, tileY: number)} callback
     */
    onDragEnd(callback) {
        this._dragEndCallbacks.push(callback);
    }

    /**
     * The context gesture: a left button held on the same tile for LONG_PRESS_MS
     * without dragging (touch long-press), or a desktop right-click.
     * @param {function(tileX: number, tileY: number, screenX: number, screenY: number)} callback
     */
    onLongPress(callback) {
        this._longPressCallbacks.push(callback);
    }

    /**
     * Cursor moved onto a new tile (hover; fires regardless of button state).
     * @param {function(tileX: number, tileY: number)} callback
     */
    onTileEnter(callback) {
        this._tileEnterCallbacks.push(callback);
    }

    /**
     * The aimed point moved within the hovered tile.
     * @param {function(tileX: number, tileY: number)} callback
     */
    onHoverMove(callback) {
        this._hoverMoveCallbacks.push(callback);
    }

    /**
     * Cursor left the tile it was hovering.
     * @param {function(tileX: number, tileY: number)} callback
     */
    onTileExit(callback) {
        this._tileExitCallbacks.push(callback);
    }

    /**
     * Toggles center-lock (mobile mode): hover/tap use the screen-center tile and re-evaluate immediately.
     * @param {boolean} enabled
     */
    setCenterLock(enabled) {
        this._centerLock = enabled;
        this._resyncHoverTile();
    }

    /**
     * Abandons the in-flight gesture without firing tap/drag/long-press, when a second finger lands (a pinch).
     */
    cancelInteraction() {
        if (this._longPressTimer != null) {
            window.clearTimeout(this._longPressTimer);
            this._longPressTimer = null;
        }
        this._clickStartX = null;
        this._clickStartY = null;
        this._clickStartTileX = null;
        this._clickStartTileY = null;
        this._clickStartScreenX = null;
        this._clickStartScreenY = null;
        this.pressX = null;
        this.pressY = null;
        this._hasDragged = false;
        this._isDragging = false;
        this._dragAxis = null;
        this._resetRightPress();
    }

    get tileX() {
        return Math.floor(this.currentX / TILE_SIZE);
    }

    get tileY() {
        return Math.floor(this.currentY / TILE_SIZE);
    }

    /**
     * The world point the gesture aims at: the screen center under center-lock, the pointer
     * otherwise. `currentX`/`currentY` are the raw pointer either way, which under center-lock is
     * a stale finger position — anything acting on the aimed tile wants this instead.
     * @returns {Point|null} null before the first pointer position is known
     */
    aimPoint() {
        if (this._centerLock) {
            return this._centerWorld();
        }
        if (this.currentX === null) {
            return null;
        }
        return {x: this.currentX, y: this.currentY};
    }

    /**
     * The world point under the screen center.
     * @private
     * @returns {Point}
     */
    _centerWorld() {
        return this._viewport.toWorld(
            this._viewport.screenWidth / 2,
            this._viewport.screenHeight / 2,
        );
    }

    /**
     * The tile under the screen center, used as the gesture target while
     * center-lock is on.
     * @private
     * @returns {TilePosition}
     */
    _centerTile() {
        const world = this._centerWorld();
        return {
            tileX: Math.floor(world.x / TILE_SIZE),
            tileY: Math.floor(world.y / TILE_SIZE),
        };
    }

    _onPointerDown(event) {
        if (event.button === 2) {
            // A right button pans while it drags; released in place, it is the desktop equivalent
            // of a touch long-press and fires the same context gesture.
            event.stopPropagation();
            event.nativeEvent.stopPropagation();
            const world = this._worldFromEvent(event);
            this._rightPressScreenX = event.global.x;
            this._rightPressScreenY = event.global.y;
            this._rightLastScreenX = event.global.x;
            this._rightLastScreenY = event.global.y;
            this._rightPressTileX = Math.floor(world.x / TILE_SIZE);
            this._rightPressTileY = Math.floor(world.y / TILE_SIZE);
            this._hasRightDragged = false;
            return;
        }

        if (this._clickStartX != null) {
            // A press is already in flight, so this is a second finger: a pinch,
            // not a tap or long-press. Drop the single-finger gesture so the pinch
            // can't fire a tap or a long-press.
            this.cancelInteraction();
            return;
        }

        const world = this._worldFromEvent(event);
        this._clickStartX = world.x;
        this._clickStartY = world.y;
        this._clickStartTileX = Math.floor(world.x / TILE_SIZE);
        this._clickStartTileY = Math.floor(world.y / TILE_SIZE);
        this._clickStartScreenX = event.global.x;
        this._clickStartScreenY = event.global.y;
        this._hasDragged = false;
        this._isDragging = false;
        this._dragAxis = null;
        this._lastMoveTime = null;

        let pressTileX = this._clickStartTileX;
        let pressTileY = this._clickStartTileY;
        if (this._centerLock) {
            ({tileX: pressTileX, tileY: pressTileY} = this._centerTile());
        }
        const aim = this.aimPoint();
        this.pressX = aim.x;
        this.pressY = aim.y;
        for (const cb of this._pressCallbacks) {
            cb(pressTileX, pressTileY, event.shiftKey);
        }

        // Center-lock (mobile, tool active) has no context gesture — orientation is
        // set by the rotate buttons and a tap places — so the long-press timer is
        // only armed when the cursor isn't locked to center.
        if (this._centerLock) {
            return;
        }

        this._longPressTimer = window.setTimeout(() => {
            this._longPressTimer = null;
            this._hasDragged = true;
            // The long-press fires the context gesture; clear the hovered tile first
            // so the active tool's ghost preview drops while it is up.
            this._notifyTileExit();
            for (const cb of this._longPressCallbacks) {
                cb(this._clickStartTileX, this._clickStartTileY, this._clickStartScreenX, this._clickStartScreenY);
            }
        }, LONG_PRESS_MS);
    }

    _onPointerUp(event) {
        if (event.button === 2) {
            this._onRightPointerUp(event);
            return;
        }
        if (this._clickStartX == null) {
            return;
        }

        if (this._longPressTimer != null) {
            window.clearTimeout(this._longPressTimer);
            this._longPressTimer = null;
        }

        if (!this._hasDragged) {
            const dx = event.global.x - this._clickStartScreenX;
            const dy = event.global.y - this._clickStartScreenY;
            if (dx * dx + dy * dy > TAP_MOVE_THRESHOLD_SQUARED) {
                this._hasDragged = true;
            }
        }

        if (!this._hasDragged) {
            // Center-lock places under the screen center, not where the finger
            // landed: the mouse is treated as locked to center.
            let tapTileX = this._clickStartTileX;
            let tapTileY = this._clickStartTileY;
            if (this._centerLock) {
                ({tileX: tapTileX, tileY: tapTileY} = this._centerTile());
            }
            for (const cb of this._tapCallbacks) {
                cb(tapTileX, tapTileY);
            }
        }
        if (this._isDragging) {
            this._isDragging = false;
            for (const cb of this._dragEndCallbacks) {
                cb(this.tileX, this.tileY);
            }
        }

        this._clickStartX = null;
        this._clickStartY = null;
        this._clickStartTileX = null;
        this._clickStartTileY = null;
        this._clickStartScreenX = null;
        this._clickStartScreenY = null;
        this.pressX = null;
        this.pressY = null;
        this._hasDragged = false;
    }

    /**
     * Ends the right button's press: a press that never dragged fires the context gesture.
     * @private
     * @param {FederatedPointerEvent} event
     * @returns {void}
     */
    _onRightPointerUp(event) {
        if (this._rightPressScreenX === null) {
            return;
        }
        const tileX = this._rightPressTileX;
        const tileY = this._rightPressTileY;
        const screenX = this._rightPressScreenX;
        const screenY = this._rightPressScreenY;
        const hasDragged = this._hasRightDragged;
        this._resetRightPress();
        if (hasDragged) {
            return;
        }
        // Clear the hovered tile first so the active tool's ghost preview drops while the context
        // gesture is up, matching the long-press path.
        this._notifyTileExit();
        for (const cb of this._longPressCallbacks) {
            cb(tileX, tileY, screenX, screenY);
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _resetRightPress() {
        this._rightPressScreenX = null;
        this._rightPressScreenY = null;
        this._rightLastScreenX = null;
        this._rightLastScreenY = null;
        this._rightPressTileX = null;
        this._rightPressTileY = null;
        this._hasRightDragged = false;
    }

    /**
     * Pans the viewport by the pointer's screen movement since last frame while the right button
     * is held; past the tap threshold the press counts as a drag.
     * @private
     * @returns {void}
     */
    _resyncRightDrag() {
        if (this._rightPressScreenX === null) {
            return;
        }
        const pointer = this._app.renderer.events.pointer.global;
        const dx = pointer.x - this._rightLastScreenX;
        const dy = pointer.y - this._rightLastScreenY;
        this._rightLastScreenX = pointer.x;
        this._rightLastScreenY = pointer.y;
        if (dx === 0 && dy === 0) {
            return;
        }
        const fromPressX = pointer.x - this._rightPressScreenX;
        const fromPressY = pointer.y - this._rightPressScreenY;
        if (fromPressX * fromPressX + fromPressY * fromPressY > TAP_MOVE_THRESHOLD_SQUARED) {
            this._hasRightDragged = true;
        }
        this._viewport.x += dx;
        this._viewport.y += dy;
        this._viewport.emit("moved", {viewport: this._viewport, type: "drag"});
    }

    /**
     * True when something interactive sits under the global pointer: a HUD element over the world,
     * or an interactive object inside it (a note marker). The bare viewport is not one.
     * @returns {boolean}
     * @private
     */
    _isPointerOverInteractive() {
        const events = this._app.renderer.events;
        const boundary = events.rootBoundary;
        boundary.rootTarget = this._app.stage;
        const hit = boundary.hitTest(events.pointer.global.x, events.pointer.global.y);
        return hit != null && hit !== this._viewport;
    }

    /**
     * Same as {@link _isPointerOverInteractive}, re-tested only once the pointer has moved: HUD
     * rebuilt under a resting pointer (a panel redrawn by its own button) carries stale transforms
     * until it renders, so a hit test that frame misses it or lands on it from elsewhere. A HUD
     * element appearing under a resting pointer therefore counts from its second frame on.
     * @returns {boolean}
     * @private
     */
    _isPointerRestingOverInteractive() {
        const pointer = this._app.renderer.events.pointer.global;
        const moved = pointer.x !== this._pointerScreenX || pointer.y !== this._pointerScreenY;
        this._pointerScreenX = pointer.x;
        this._pointerScreenY = pointer.y;
        if (!moved && this._pointerWasOverInteractive) {
            return true;
        }
        const isOverInteractive = this._isPointerOverInteractive();
        if (moved || this._isInteractiveHitPending) {
            this._pointerWasOverInteractive = isOverInteractive;
            this._isInteractiveHitPending = false;
        } else {
            this._isInteractiveHitPending = isOverInteractive;
        }
        return this._pointerWasOverInteractive;
    }

    _resyncCurrentMousePos() {
        this._resyncRightDrag();
        const world = this._viewport.toWorld(
            this._app.renderer.events.pointer.global.x,
            this._app.renderer.events.pointer.global.y,
        );

        this.currentX = world.x;
        this.currentY = world.y;

        // Center-lock ignores HUD hover; otherwise skip the hover ghost and the inspect highlight
        // over a panel or a world marker, unless a press is in flight (a drag crossing the HUD
        // keeps its hover).
        if (this._centerLock) {
            this._resyncHoverTile();
        } else if (this._clickStartX == null && this._isPointerRestingOverInteractive()) {
            this._notifyTileExit();
        } else {
            this._resyncHoverTile();
        }

        if (this._clickStartX == null) {
            return;
        }

        if (this._centerLock) {
            // The cursor is locked to center, so finger movement pans the viewport
            // (left to the pan plugin) and never paints. The release still becomes a
            // tap only if the finger barely moved (the screen-distance check in
            // _onPointerUp), so a pan doesn't place.
            return;
        }

        if (this._longPressTimer != null) {
            const screenDx = this._app.renderer.events.pointer.global.x - this._clickStartScreenX;
            const screenDy = this._app.renderer.events.pointer.global.y - this._clickStartScreenY;
            if (screenDx * screenDx + screenDy * screenDy > TAP_MOVE_THRESHOLD_SQUARED) {
                window.clearTimeout(this._longPressTimer);
                this._longPressTimer = null;
            }
        }

        const speed = this._sampleDragSpeed();
        this._resyncAxisLock(speed);

        // A locked drag paints toward the pointer projected onto the axis, so the
        // perpendicular drift is dropped and the run stays straight.
        const {endX, endY} = this._axisSnappedEnd();

        const startXTile = Math.floor(this._clickStartX / TILE_SIZE);
        const startYTile = Math.floor(this._clickStartY / TILE_SIZE);
        const endXTile = Math.floor(endX / TILE_SIZE);
        const endYTile = Math.floor(endY / TILE_SIZE);

        if (startXTile === endXTile && startYTile === endYTile) {
            return;
        }

        if (!this._hasDragged) {
            this._hasDragged = true;
            this._isDragging = true;
            if (this._longPressTimer != null) {
                window.clearTimeout(this._longPressTimer);
                this._longPressTimer = null;
            }
            for (const cb of this._dragStartCallbacks) {
                cb(startXTile, startYTile);
            }
        }

        const tiles = tilesInPath(this._clickStartX, this._clickStartY, endX, endY);

        let x = startXTile;
        let y = startYTile;

        for (const tile of tiles.slice(1)) {
            const direction = Direction.fromDelta(tile[0] - x, tile[1] - y);
            for (const cb of this._tileDragCallbacks) {
                cb(tile[0], tile[1], direction);
            }
            x = tile[0];
            y = tile[1];
        }

        // Advance the anchor to the projected endpoint, not the raw cursor, so an
        // unlock mid-drag continues from the straight line without a jump.
        this._clickStartX = endX;
        this._clickStartY = endY;
    }

    /**
     * Samples pointer speed (world px per ms) since the last drag frame, seeding the
     * baseline on the first frame of a press.
     * @private
     * @returns {number}
     */
    _sampleDragSpeed() {
        const now = performance.now();
        if (this._lastMoveTime === null) {
            this._lastMoveTime = now;
            this._lastMoveX = this.currentX;
            this._lastMoveY = this.currentY;
            return 0;
        }
        const dt = Math.max(now - this._lastMoveTime, 1);
        const dx = this.currentX - this._lastMoveX;
        const dy = this.currentY - this._lastMoveY;
        this._lastMoveTime = now;
        this._lastMoveX = this.currentX;
        this._lastMoveY = this.currentY;
        return Math.hypot(dx, dy) / dt;
    }

    /**
     * Engages the straight-snap axis lock on a fast near-cardinal flick, releases it
     * when the drag slows or angles away.
     * @private
     * @param {number} speed - world px per ms from the last frame
     * @returns {void}
     */
    _resyncAxisLock(speed) {
        const vx = this.currentX - this._clickStartX;
        const vy = this.currentY - this._clickStartY;
        const isHorizontal = Math.abs(vx) > Math.abs(vy);
        let offAxisRad;
        if (isHorizontal) {
            offAxisRad = Math.abs(Math.atan2(vy, vx));
        } else {
            offAxisRad = Math.abs(Math.atan2(vx, vy));
        }
        const offAxis = offAxisRad * (180 / Math.PI);

        if (this._dragAxis === null) {
            const moved = Math.hypot(vx, vy) > TILE_SIZE / 4;
            if (moved && speed > STRAIGHT_SNAP_SPEED_ON && offAxis < STRAIGHT_SNAP_ANGLE_ON) {
                this._dragAxis = isHorizontal ? "x" : "y";
            }
            return;
        }
        if (speed < STRAIGHT_SNAP_SPEED_OFF || offAxis > STRAIGHT_SNAP_ANGLE_OFF) {
            this._dragAxis = null;
        }
    }

    /**
     * The drag endpoint with the off-axis component dropped while axis-locked, else the raw pointer.
     * @private
     * @returns {DragEnd}
     */
    _axisSnappedEnd() {
        if (this._dragAxis === "x") {
            return {endX: this.currentX, endY: this._clickStartY};
        }
        if (this._dragAxis === "y") {
            return {endX: this._clickStartX, endY: this.currentY};
        }
        return {endX: this.currentX, endY: this.currentY};
    }

    /**
     * Fires tile enter/exit callbacks when the hovered tile changes.
     * @private
     */
    _resyncHoverTile() {
        let tileX = this.tileX;
        let tileY = this.tileY;
        if (this._centerLock) {
            // Locked to center: hover the tile under the screen center so the ghost
            // tracks the center as the player pans (this runs every ticker frame).
            ({tileX, tileY} = this._centerTile());
        }

        const aim = this.aimPoint();
        if (tileX === this._hoverTileX && tileY === this._hoverTileY) {
            this._notifyHoverMove(aim);
            return;
        }
        this._hoverPoint = aim;

        if (this._hoverTileX != null) {
            for (const cb of this._tileExitCallbacks) {
                cb(this._hoverTileX, this._hoverTileY);
            }
        }

        this._hoverTileX = tileX;
        this._hoverTileY = tileY;
        for (const cb of this._tileEnterCallbacks) {
            cb(tileX, tileY);
        }
    }

    /**
     * Fires a hover move when the aimed point left where the last one saw it.
     * @private
     * @param {Point|null} aim
     * @returns {void}
     */
    _notifyHoverMove(aim) {
        if (aim === null || this._hoverPoint === null) {
            return;
        }
        if (aim.x === this._hoverPoint.x && aim.y === this._hoverPoint.y) {
            return;
        }
        this._hoverPoint = aim;
        for (const cb of this._hoverMoveCallbacks) {
            cb(this._hoverTileX, this._hoverTileY);
        }
    }

    /**
     * Fires a tile-exit for the currently hovered tile, if any, and forgets it
     * so the next hover update re-enters cleanly.
     * @private
     */
    _notifyTileExit() {
        if (this._hoverTileX == null) {
            return;
        }

        for (const cb of this._tileExitCallbacks) {
            cb(this._hoverTileX, this._hoverTileY);
        }
        this._hoverTileX = null;
        this._hoverTileY = null;
    }
}

export default new Mouse();
