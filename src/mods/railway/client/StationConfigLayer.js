import {
    ButtonStyle, ConnectedPanelLayer, ManagedPanel, PANEL_TITLE_TEXT, TextRole, UIPanel, buildPanelButton, buildToggleRow,
    panelText,
} from "@spup/sdk/client";
import {clamp} from "@spup/sdk";
import {ConfigureStationSlotMessage} from "../common/messages.js";
import {SLOT_MODE_BUY, SLOT_MODE_NONE, SLOT_MODE_SELL, STATION_SLOT_COUNT, TRAIN_CAPACITY} from "../common/constants.js";

const PANEL_WIDTH = 380;
const MAX_ITEM_ROWS = 3;

const MODE_OPTIONS = [
    {value: SLOT_MODE_NONE, label: "Off"},
    {value: SLOT_MODE_BUY, label: "Buy"},
    {value: SLOT_MODE_SELL, label: "Sell"},
];

/**
 * One station slot's setting as edited in the panel, sent on Confirm.
 */
export class StationSlotDraftEntry {

    /**
     * @param {SlotMode} mode
     * @param {number} itemTypeId
     * @param {number} price
     * @param {number} tripAmount
     */
    constructor(mode, itemTypeId, price, tripAmount) {
        this.mode = mode;
        this.itemTypeId = itemTypeId;
        this.price = price;
        this.tripAmount = tripAmount;
    }

    /**
     * @param {StationSnapshotEvent} snapshot
     * @param {number} slotIndex
     * @returns {boolean} whether the draft trades differently from the snapshot's slot
     */
    isChangedFrom(snapshot, slotIndex) {
        if (this.mode !== snapshot.modes[slotIndex]) {
            return true;
        }
        if (this.mode === SLOT_MODE_NONE) {
            return false;
        }
        return this.itemTypeId !== snapshot.itemTypeIds[slotIndex] || this.price !== snapshot.prices[slotIndex]
            || this.tripAmount !== snapshot.tripAmounts[slotIndex];
    }
}

/**
 * Sets what a placed station's slots trade: mode, item, price and, for a buy slot, how many its
 * train fetches per trip.
 */
export class StationConfigLayer extends ConnectedPanelLayer {

    /**
     * @param {Application} app
     * @param {ClientCache} cache
     * @param {AbstractSession} session
     * @param {ItemRegistry} items
     */
    constructor(app, cache, session, items) {
        super(app);
        this._cache = cache;
        this._session = session;
        this._items = items;
        this._itemTypeIds = Array.from(items.getEntries(), ([itemTypeId]) => itemTypeId);
        this._objects = cache.view("objects");
        this.textureCache = null;
        this.visible = false;
        this._managed = new ManagedPanel();
        this._slotIndex = 0;
        /**
         * In slot order; empty until the open station's snapshot arrives.
         * @type {StationSlotDraftEntry[]}
         */
        this._drafts = [];

        this._connectors.set("station", () => this._managed.panel, () => this._getTargetTile());

        cache.subscribe("railway.configTarget", value => {
            if (value === null) {
                this._hide();
            } else {
                this._slotIndex = 0;
                this._show();
            }
        });
        cache.subscribe("railway.snapshot", snapshot => {
            if (this.visible && snapshot !== null) {
                this._drafts = snapshot.modes.map((mode, slotIndex) => this._buildDraft(snapshot, slotIndex));
                this._rebuild();
            }
        });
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
     * @private
     * @returns {Point|null}
     */
    _getTargetTile() {
        const objectRef = this._cache.get("railway.configTarget");
        if (objectRef === null) {
            return null;
        }
        const entry = this._objects.get(objectRef);
        if (entry === null) {
            return null;
        }
        return {x: entry.tileX, y: entry.tileY};
    }

    /**
     * @private
     * @returns {void}
     */
    _show() {
        this.visible = true;
        this._rebuild();
    }

    /**
     * @private
     * @returns {void}
     */
    _hide() {
        this.visible = false;
        this._managed.hide();
    }

    /**
     * A slot's setting as the snapshot has it; an unset slot starts at the guide price.
     * @private
     * @param {StationSnapshotEvent} snapshot
     * @param {number} slotIndex
     * @returns {StationSlotDraftEntry}
     */
    _buildDraft(snapshot, slotIndex) {
        const mode = snapshot.modes[slotIndex];
        if (mode === SLOT_MODE_NONE) {
            let itemTypeId = snapshot.itemTypeIds[slotIndex];
            if (!this._itemTypeIds.includes(itemTypeId)) {
                itemTypeId = this._itemTypeIds[0];
            }
            return new StationSlotDraftEntry(mode, itemTypeId, this._getGuidePrice(snapshot, itemTypeId), TRAIN_CAPACITY);
        }
        return new StationSlotDraftEntry(mode, snapshot.itemTypeIds[slotIndex], snapshot.prices[slotIndex], snapshot.tripAmounts[slotIndex]);
    }

    /**
     * @private
     * @param {StationSnapshotEvent} snapshot
     * @param {number} itemTypeId
     * @returns {number} the item's guide price; 1 when it has none
     */
    _getGuidePrice(snapshot, itemTypeId) {
        const index = snapshot.guideItemTypeIds.indexOf(itemTypeId);
        if (index === -1) {
            return 1;
        }
        return snapshot.guidePrices[index];
    }

    /**
     * Sends every slot whose draft differs from the snapshot.
     * @private
     * @param {number} objectRef
     * @param {StationSnapshotEvent} snapshot
     * @returns {void}
     */
    _sendChangedSlots(objectRef, snapshot) {
        for (const [slotIndex, draft] of this._drafts.entries()) {
            if (draft.isChangedFrom(snapshot, slotIndex)) {
                this._session.sendMessage(new ConfigureStationSlotMessage(objectRef, slotIndex, draft.mode, draft.itemTypeId, draft.price, draft.tripAmount));
            }
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _rebuild() {
        const objectRef = this._cache.get("railway.configTarget");
        if (objectRef === null) {
            return;
        }
        const snapshot = this._cache.get("railway.snapshot");
        if (snapshot === null) {
            this._managed.hide();
            return;
        }
        const panel = this._managed.show({
            app: this._app,
            textureCache: this.textureCache,
            title: "Train Station",
            titleColor: PANEL_TITLE_TEXT,
            width: PANEL_WIDTH,
            onClose: () => this._cache.writer("railway").closeConfig(),
        }, UIPanel.centerPosition(this._app, PANEL_WIDTH), stack => this._buildBody(stack, objectRef, snapshot));
        this.addChild(panel);
    }

    /**
     * @private
     * @param {PanelStack} stack
     * @param {number} objectRef
     * @param {StationSnapshotEvent} snapshot
     * @returns {void}
     */
    _buildBody(stack, objectRef, snapshot) {
        const draft = this._drafts[this._slotIndex];
        stack.section("Slot", `Stock: ${snapshot.stocks[this._slotIndex]}`, section => {
            section.row(row => {
                row.pushLeft(this._buildSlotToggle());
                row.pushRight(buildToggleRow(MODE_OPTIONS, draft.mode, mode => {
                    draft.mode = mode;
                    this._rebuild();
                }));
            });
        });
        if (draft.mode !== SLOT_MODE_NONE) {
            this._buildTradeSections(stack, snapshot, draft);
        }
        stack.row(row => row.pushRight(buildPanelButton("Confirm", ButtonStyle.PRIMARY, () => {
            this._sendChangedSlots(objectRef, snapshot);
            this._cache.writer("railway").closeConfig();
        })));
    }

    /**
     * @private
     * @returns {Container}
     */
    _buildSlotToggle() {
        const options = [];
        for (let slotIndex = 0; slotIndex < STATION_SLOT_COUNT; slotIndex++) {
            options.push({value: slotIndex, label: String(slotIndex + 1)});
        }
        return buildToggleRow(options, this._slotIndex, slotIndex => {
            this._slotIndex = slotIndex;
            this._rebuild();
        });
    }

    /**
     * The item, price and, for a buy slot, trip amount sections.
     * @private
     * @param {PanelStack} stack
     * @param {StationSnapshotEvent} snapshot
     * @param {StationSlotDraftEntry} draft
     * @returns {void}
     */
    _buildTradeSections(stack, snapshot, draft) {
        stack.section("Item", "", section => {
            section.scrollSection(this._itemTypeIds, itemTypeId => {
                const isSelected = itemTypeId === draft.itemTypeId;
                const buttonLabel = isSelected ? "Selected" : "Select";
                const buttonStyle = isSelected ? ButtonStyle.PRIMARY : ButtonStyle.PLAIN;
                return {
                    label: this._items.getItemTypeByTypeId(itemTypeId).name,
                    buttonLabel,
                    buttonStyle,
                    onClick: () => {
                        draft.itemTypeId = itemTypeId;
                        draft.price = this._getGuidePrice(snapshot, itemTypeId);
                        this._rebuild();
                    },
                };
            }, "No items.", {visibleRows: MAX_ITEM_ROWS});
        });
        stack.section("Trade", "", section => {
            let priceLabel = "Price";
            if (draft.mode === SLOT_MODE_BUY) {
                priceLabel = "Max price";
            }
            section.row(row => this._buildStepper(row, `${priceLabel}: ${draft.price}`, delta => {
                draft.price = Math.max(1, draft.price + delta);
            }));
            if (draft.mode === SLOT_MODE_BUY) {
                section.row(row => this._buildStepper(row, `Per trip: ${draft.tripAmount}`, delta => {
                    draft.tripAmount = clamp(draft.tripAmount + delta, 1, TRAIN_CAPACITY);
                }));
            }
        });
    }

    /**
     * A value with - and + buttons; a step rebuilds the panel.
     * @private
     * @param {PanelRow} row
     * @param {string} label
     * @param {function(number): void} step
     * @returns {void}
     */
    _buildStepper(row, label, step) {
        row.pushLeft(panelText(label, TextRole.BODY));
        row.pushRight(buildPanelButton("+", ButtonStyle.PLAIN, () => {
            step(1);
            this._rebuild();
        }));
        row.pushRight(buildPanelButton("-", ButtonStyle.PLAIN, () => {
            step(-1);
            this._rebuild();
        }));
    }
}
