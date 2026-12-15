import {Container} from "pixi.js";
import {ManagedPanel, UIPanel} from "@/client/hud/UIPanel.js";
import {TextInput} from "@/client/hud/TextInput.js";
import {SelectableText} from "@/client/hud/SelectableText.js";
import {ButtonStyle, buildPanelButton} from "@/client/hud/panelButton.js";
import {ROW_HEIGHT} from "@/client/hud/PanelRow.js";
import {panelText, TextRole} from "@/client/hud/PanelText.js";
import {ViewMode, viewportChunks} from "@/client/constants.js";
import {PANEL_TITLE_TEXT} from "@/client/Theme.js";
import {isValidFriendCode} from "@/common/FriendCode.js";
import {AddFriendByCodeResultEvent, WelcomeEvent} from "@/common/PlayerEvents.js";

const PANEL_WIDTH = 360;
const INPUT_HEIGHT = ROW_HEIGHT;
const INPUT_GAP = 8;
const MAX_CODE_LENGTH = 9; // "XXXX-XXXX"

/**
 * Friend list/management panel: granted rights, add-by-code field, visible-chunk-owners roster.
 */
export class FriendsPanelLayer extends Container {

    /**
     * @param {Application} app
     * @param {ClientCache} state
     */
    constructor(app, state) {
        super();
        this._app = app;
        this._claims = state.view("chunkClaims");
        this._players = state.view("players");
        this.textureCache = null;
        // The game viewport, for the currently-visible-owners roster (set by the host).
        this.viewport = null;
        // The friends button, to open below it by default (set by the host).
        this.anchorButton = null;
        // Overworld zoom shows too many claimed chunks at once for a meaningful roster.
        this._viewMode = ViewMode.WORLD;
        this.visible = false;
        this._managed = new ManagedPanel();
        this._codeInput = null;
        this._ownCodeSelection = null;
        this._pendingCode = "";
        this._onAddByCode = null;
        this._onAddFriend = null;
        this._onUnfriend = null;
        this._onError = null;

        const rebuild = () => this.rebuild();
        state.subscribe("chunkClaims.friendIds", rebuild);
        state.subscribe("chunkClaims.ownerByChunk", rebuild);
        state.subscribe("players.usernameByPlayer", rebuild);
    }

    /**
     * @param {function(code: string): void} callback
     */
    onAddByCode(callback) {
        this._onAddByCode = callback;
    }

    /**
     * @param {function(playerRef: number): void} callback
     */
    onAddFriend(callback) {
        this._onAddFriend = callback;
    }

    /**
     * @param {function(playerRef: number): void} callback
     */
    onUnfriend(callback) {
        this._onUnfriend = callback;
    }

    /**
     * @param {function(message: string): void} callback fired on a rejected add-by-code (bad
     * format locally, or unknown code once the server answers)
     */
    onError(callback) {
        this._onError = callback;
    }

    /**
     * @param {AbstractEvent} event
     * @returns {void}
     */
    onEvent(event) {
        if (event instanceof AddFriendByCodeResultEvent && !event.isFound) {
            this._onError(`No player with code "${event.code}"`);
        }
        if (event instanceof WelcomeEvent) {
            this.rebuild();
        }
    }

    /**
     * @param {ViewMode} mode
     * @returns {void}
     */
    setViewMode(mode) {
        this._viewMode = mode;
        this.rebuild();
    }

    /**
     * @returns {void}
     */
    toggle() {
        if (this.visible) {
            this.hide();
        } else {
            this.show();
        }
    }

    /**
     * @returns {void}
     */
    show() {
        this.visible = true;
        this._rebuild();
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        if (this.visible) {
            this._rebuild();
        }
    }

    /**
     * @returns {void}
     */
    hide() {
        this.visible = false;
        if (this._codeInput !== null) {
            // Blurs the DOM input before destroying it, so focus doesn't dangle.
            this._codeInput.blur();
            this._codeInput = null;
        }
        if (this._ownCodeSelection !== null) {
            this._ownCodeSelection.destroy();
            this._ownCodeSelection = null;
        }
        this._managed.hide();
    }

    /**
     * Re-renders while open; a no-op while hidden (the next {@link show} rebuilds fresh).
     * @returns {void}
     */
    rebuild() {
        if (this.visible) {
            this._rebuild();
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _rebuild() {
        const friendIds = this._sortByUsername(this._claims.friendIds());
        const panel = this._managed.show({
            app: this._app,
            textureCache: this.textureCache,
            title: "Friends",
            titleColor: PANEL_TITLE_TEXT,
            width: PANEL_WIDTH,
            onClose: () => this.hide(),
        }, UIPanel.anchoredPosition(this._app, this.anchorButton, PANEL_WIDTH), (stack) => this._buildBody(stack, friendIds));
        this.addChild(panel);
    }

    /**
     * @private
     * @param {PanelStack} stack
     * @param {number[]} friendIds
     * @returns {void}
     */
    _buildBody(stack, friendIds) {
        stack.section("Friends", `${friendIds.length}`, (section) => {
            section.scrollSection(friendIds, (id) => ({
                label: this._players.getUsernameByPlayerRef(id),
                buttonLabel: "Remove",
                onClick: () => this._onUnfriend(id),
            }), "Not friends with anyone yet");
        });

        if (this._viewMode !== ViewMode.OVERWORLD) {
            const roster = this._sortByUsername(this._nearbyOwners());
            stack.section("Nearby (in view)", `${roster.length}`, (section) => {
                section.scrollSection(roster, (id) => ({
                    label: this._players.getUsernameByPlayerRef(id),
                    buttonLabel: "Add",
                    onClick: () => this._onAddFriend(id),
                }), "No other claimed chunks in view");
            });
        }

        const ownFriendCode = this._claims.ownFriendCode;
        let ownCode;
        if (ownFriendCode !== null) {
            ownCode = ownFriendCode;
        } else {
            ownCode = "(connecting...)";
        }
        stack.section("Add by code", "", (section) => {
            section.slotRow((row) => this._buildOwnCodeRow(row, ownCode));
            section.row((row) => this._buildCodeRow(row));
        });
    }

    /**
     * @private
     * @param {number[]} ids
     * @returns {number[]}
     */
    _sortByUsername(ids) {
        return Array.from(ids).sort((a, b) => this._players.getUsernameByPlayerRef(a).localeCompare(this._players.getUsernameByPlayerRef(b)));
    }

    /**
     * The distinct foreign, non-friend owners of the chunks currently in view;
     * unbounded, scrolled by the caller.
     * @private
     * @returns {number[]}
     */
    _nearbyOwners() {
        if (this.viewport === null) {
            return [];
        }
        const center = this.viewport.center;
        return this._claims.nearbyForeignOwners(viewportChunks(this.viewport), center.x, center.y);
    }

    /**
     * The add-by-code row: a text input plus its Add button. The input is reused across
     * rebuilds (re-parented into the fresh row), so its DOM element never flickers.
     * @private
     * @param {PanelRow} row
     * @returns {void}
     */
    _buildCodeRow(row) {
        const submit = () => this._submitCode(this._codeInput);
        row.pushRight(buildPanelButton("Add", ButtonStyle.PRIMARY, submit), INPUT_GAP);
        // Sized against the button actually built, so a relabeled button can never crowd the input.
        row.fill((width) => {
            if (this._codeInput === null) {
                this._codeInput = new TextInput(this._app, width, INPUT_HEIGHT, MAX_CODE_LENGTH, "Code");
                this._codeInput.value = this._pendingCode;
            }
            this._codeInput.onInput(value => this._pendingCode = value);
            this._codeInput.onSubmit(submit);
            return this._codeInput;
        });
    }

    /**
     * The "Your code:" label plus the code itself; only the code is selectable/copyable, via a
     * {@link SelectableText} overlay kept pointed at the current row's Text (a fresh instance
     * every rebuild).
     * @private
     * @param {Container} row
     * @param {string} ownCode
     * @returns {void}
     */
    _buildOwnCodeRow(row, ownCode) {
        row.pushLeft(panelText("Your code", TextRole.MUTED));
        const code = row.pushRight(panelText(ownCode, TextRole.HEADER));

        if (this._ownCodeSelection === null) {
            this._ownCodeSelection = new SelectableText(this._app, code);
        } else {
            this._ownCodeSelection.setTarget(code);
        }
        this._ownCodeSelection.setText(ownCode);
    }

    /**
     * @private
     * @param {TextInput} input
     * @returns {void}
     */
    _submitCode(input) {
        const code = input.value;
        if (!isValidFriendCode(code)) {
            this._onError("Format: XXXX-XXXX");
            return;
        }
        this._onAddByCode(code);
        this._pendingCode = "";
        input.blur();
    }
}
