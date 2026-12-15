import {KEYBINDING_CONFIRM} from "@/common/KeybindingEntry.js";
import {FRAME_MARGIN} from "@/client/hud/UIPanel.js";
import {ButtonStyle, buildPanelButton, hotkeyLabel} from "@/client/hud/panelButton.js";
import {
    AbstractEdgeBarLayer,
    MIN_TEXT_WIDTH,
    TEXT_PADDING,
} from "@/client/hud/AbstractEdgeBarLayer.js";
import SafeArea from "@/client/SafeArea.js";

/**
 * One mode's forward action: the bar's text and the Confirm handler.
 */
export class BottomBarAction {

    /**
     * @param {string} text
     * @param {function(): void} onConfirm
     */
    constructor(text, onConfirm) {
        this.text = text;
        this.onConfirm = onConfirm;
    }
}

/**
 * Full-width bar docked to the screen bottom: the active mode's forward action — its text and
 * the Confirm button, rightmost (docs/ux-conventions.md). Hidden without an action.
 */
export class BottomActionBarLayer extends AbstractEdgeBarLayer {

    /**
     * @param {Application} app
     * @param {KeybindingCache} keybindings
     */
    constructor(app, keybindings) {
        super(app);
        this._keybindings = keybindings;
        /** @type {BottomBarAction|null} */
        this._action = null;
    }

    /**
     * Sets the forward action; null clears and hides the bar. No-op if unchanged.
     * @param {BottomBarAction|null} action
     * @returns {void}
     */
    set(action) {
        const previousText = this._action === null ? null : this._action.text;
        const text = action === null ? null : action.text;
        // Same display, fresher handler: swap without a rebuild.
        this._action = action;
        if (previousText === text) {
            return;
        }
        this.rebuild();
    }

    /**
     * Fires the current action's Confirm (the keybind's path); a no-op while hidden.
     * @returns {void}
     */
    pressConfirm() {
        if (this._action !== null && this.visible) {
            this._action.onConfirm();
        }
    }

    /**
     * @protected
     * @returns {boolean}
     */
    _hasBarContent() {
        return this._action !== null;
    }

    /**
     * Builds the bar's content — text left, Confirm rightmost — and the
     * background sized to fit it.
     * @protected
     * @returns {number} the bar's total height
     */
    _rebuildContent() {
        const insets = SafeArea.insets();
        const width = this._app.screen.width;
        const contentTop = FRAME_MARGIN;
        const contentRight = width - insets.right - FRAME_MARGIN;

        const confirmLabel = hotkeyLabel("Confirm", this._keybindings.getKeyByEntry(KEYBINDING_CONFIRM));
        const button = buildPanelButton(confirmLabel,
            ButtonStyle.PRIMARY, () => this._action.onConfirm());
        button.x = contentRight - button.width;

        const textX = insets.left + FRAME_MARGIN + TEXT_PADDING;
        const textWidth = Math.max(button.x - TEXT_PADDING - textX, MIN_TEXT_WIDTH);
        const text = this._barText(this._action.text, textWidth);

        const rowHeight = Math.max(text.height, button.height);
        button.y = contentTop + (rowHeight - button.height) / 2;
        this._addNode(button);

        text.x = textX;
        text.y = contentTop + (rowHeight - text.height) / 2;
        this._addNode(text);

        const height = contentTop + rowHeight + FRAME_MARGIN + insets.bottom;
        // The frame's border reads on the bar's top edge, so it bleeds off the other three.
        this._rebuildFrame(width, height, 0);
        this._panel.y = this._app.screen.height - height;
        return height;
    }
}
