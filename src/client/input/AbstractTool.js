import {Direction} from "@/common/constants.js";
import {NotImplementedError} from "@/common/error.js";

// The section the core edit tools sit in.
export const TOOL_SECTION_TOOLS = "Tools";

/**
 * One action a tool offers while it is active: a top status bar button and the rebindable key
 * that fires it.
 */
export class ToolActionEntry {

    /**
     * @param {string} label
     * @param {KeybindingEntry} keybinding
     * @param {function(): void} onPress
     */
    constructor(label, keybinding, onPress) {
        this.label = label;
        this.keybinding = keybinding;
        this.onPress = onPress;
    }
}

/**
 * @abstract
 *
 * Contract: onDragTile is called at most once per tile per drag, and always
 * moves exactly one step in a cardinal direction (never diagonal).
 * Enforcement is the InputDispatcher's responsibility.
 */
export class AbstractTool {

    /**
     * @param {AbstractSession} session
     */
    constructor(session) {
        this.session = session;
        // Orientable tools assign the shared ToolFacingCache here so the placement
        // facing persists across tool switches; tools with no orientation leave it
        // null and rotate() is a no-op for them.
        this._rotation = null;
        // Set by the host while this tool is active, to redraw its status line.
        this._onStatusChange = null;
    }

    /**
     * Registers the host callback that redraws this tool's status line; null unregisters.
     * @param {function(): void|null} callback
     * @returns {void}
     */
    onStatusChange(callback) {
        this._onStatusChange = callback;
    }

    /**
     * Tells the host that {@link statusText} or {@link actions} changed, for a tool whose state
     * moves on its own placements rather than only on a status-bar action.
     * @returns {void}
     */
    notifyStatusChange() {
        if (this._onStatusChange !== null) {
            this._onStatusChange();
        }
    }

    /**
     * @abstract
     * @returns {string}
     */
    get label() {
        throw new NotImplementedError();
    }

    /**
     * Stable identity for persisting a player's custom toolbar order: a hand-authored constant,
     * unique across every tool (collisions throw when the mod tools are gathered). Must survive
     * mod reload/reorder, so never derived from position (e.g. an ObjectType's objectTypeId).
     * @abstract
     * @returns {number}
     */
    get id() {
        throw new NotImplementedError();
    }

    /**
     * The toolbar section it sits in; tools naming the same section share it.
     * @abstract
     * @returns {string}
     */
    get toolSection() {
        throw new NotImplementedError();
    }

    /**
     * Texture name for the tool's toolbar icon.
     * @abstract
     * @returns {string}
     */
    get textureName() {
        throw new NotImplementedError();
    }

    /**
     * Line shown in the top status bar while this tool is active.
     * @returns {string}
     */
    get statusText() {
        return this.label;
    }

    /**
     * How many more the own player may place, drawn in the tool icon's corner; null for a tool
     * without a limit.
     * @returns {number|null}
     */
    get remainingPlacements() {
        return null;
    }

    /**
     * Actions the top status bar offers beside Back while this tool is active; their keys are
     * bound with the tool and the bar redraws after one fires.
     * @returns {ToolActionEntry[]}
     */
    get actions() {
        return [];
    }

    /**
     * @returns {boolean}
     */
    get usesCenterLock() {
        return true;
    }

    /**
     * Whether a drag paints with this tool. False leaves dragging to the viewport, so the map
     * still pans while the tool is active (and onDragStart/onDragTile never fire).
     * @returns {boolean}
     */
    get paintsOnDrag() {
        return true;
    }

    /**
     * The rebindable key that selects this core tool; mod tools return null and get a toolbar
     * slot binding instead.
     * @returns {KeybindingEntry|null}
     */
    get keybinding() {
        return null;
    }

    /**
     * @returns {boolean}
     */
    get orientable() {
        return this._rotation !== null;
    }

    /**
     * Called when the user taps (clicks without dragging) a tile.
     * @abstract
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    onTap(tileX, tileY) {
        throw new NotImplementedError();
    }

    /**
     * Called on every press in the world, before a tap or drag comes of it.
     * @param {number} tileX
     * @param {number} tileY
     */
    onPress(tileX, tileY) {}

    /**
     * Called when a drag gesture begins, before onDragTile.
     * @param {number} tileX
     * @param {number} tileY
     */
    onDragStart(tileX, tileY) {}

    /**
     * Called once per tile entered during a drag, one cardinal step at a time.
     * @abstract
     * @param {number} tileX - destination tile x
     * @param {number} tileY - destination tile y
     * @param {Direction} direction - the step direction (UP / RIGHT / DOWN / LEFT)
     * @returns {void}
     */
    onDragTile(tileX, tileY, direction) {
        throw new NotImplementedError();
    }

    /**
     * Called when a drag gesture ends, with the tile released over.
     * @param {number} tileX
     * @param {number} tileY
     */
    onDragEnd(tileX, tileY) {}

    /**
     * Optional lifecycle hook: this tool became the active tool.
     */
    onActivate() {}

    /**
     * Optional lifecycle hook: this tool stopped being the active tool.
     */
    onDeactivate() {}

    /**
     * Optional hover hook: the cursor entered a tile (desktop only), for a ghost preview.
     * @param {number} tileX
     * @param {number} tileY
     */
    onTileEnter(tileX, tileY) {}

    /**
     * Optional hover hook: the cursor left a tile, pairing with onTileEnter.
     * @param {number} tileX
     * @param {number} tileY
     */
    onTileExit(tileX, tileY) {}

    /**
     * Rotates the facing by `rotation` clockwise quarter-turns; a no-op for tools with
     * no orientation (`_rotation` unset).
     * @param {number} rotation
     * @returns {void}
     */
    rotate(rotation) {
        if (this._rotation != null) {
            this._rotation.rotate(rotation);
        }
    }
}
