import {ManagedPanel, UIPanel, ButtonStyle, TooltipContent, TooltipRowEntry, ConnectedPanelLayer, TextRole, TILE_SIZE, buildPanelButton, buildIconButton, buildDeleteButton, buildAddSlotButton, panelText, PanelStack, SWATCH_SIZE, ScrollView, IconPicker, IconPickerEntry, ROW_HEIGHT, Graphics, Container, TextInput, getIconTextureNameByType} from "@spup/sdk/client";
import {PANEL_TITLE_TEXT} from "@spup/sdk/client";
import {
    LOGIC_RULE_CAP,
    LOGIC_CONDITION_CAP,
    LOGIC_COMPARATOR_EXACTLY,
    LOGIC_COMPARATOR_AT_LEAST,
    LOGIC_CONDITION_KIND_STORED,
} from "../common/constants.js";
import {LogicRule, LogicCondition, deviceCondition, storedCondition} from "../sim/LogicRuleCache.js";
import {LogicTerminalType} from "../common/objectTypes.js";

const PANEL_WIDTH = 440;
const MAX_DEVICE_ROWS = 4;
const DROPDOWN_WIDTH = 300;
const DROPDOWN_ROWS = 8;
// The slot the "when"/"and" conjunction sits in, ahead of a condition's editors.
const CONJUNCTION_COLUMN_WIDTH = 50;
// Comparator glyphs indexed by LOGIC_COMPARATOR_* value.
const COMPARATOR_LABELS = ["≥", "≤", "=", "≠"];
// Suspended rules mark red (blocked).
const SUSPENDED_TINT = 0xcc4444;
// Clearance between a rule's card and the rows inside it, and between the rules' well and the cards.
const RULE_CARD_PADDING = 8;
// New stored/numeric conditions start here; the number box adjusts.
const DEFAULT_STORED_VALUE = 1;
const VALUE_INPUT_WIDTH = 80;
const VALUE_INPUT_MAX_DIGITS = 7;
// The rules box scrolls past this height instead of growing the panel.
const RULES_VIEWPORT_HEIGHT = 220;

/**
 * One entry of a dropdown list: its label and what picking it does.
 */
class DropdownOption {

    /**
     * @param {string} label
     * @param {function(): void} pick
     */
    constructor(label, pick) {
        this.label = label;
        this.pick = pick;
    }
}

/**
 * One network device as the editors see it: label, position, and its logic key lists.
 */
class PickerDevice {

    /**
     * @param {number} objectRef
     * @param {ObjectType} type
     * @param {number} tileX
     * @param {number} tileY
     * @param {number} ordinal - 1-based rank among the network's devices of this type
     */
    constructor(objectRef, type, tileX, tileY, ordinal) {
        this.objectRef = objectRef;
        this.type = type;
        this.tileX = tileX;
        this.tileY = tileY;
        this.ordinal = ordinal;
        this.readKeys = type.behavior.getLogicReadKeys();
        this.writeKeys = type.behavior.getLogicWriteKeys();
    }

    /**
     * @returns {string} e.g. "Gate #2"
     */
    get label() {
        return `${this.type.label} #${this.ordinal}`;
    }
}

/**
 * One storable item as the pickers see it.
 */
class StorableItem {

    /**
     * @param {number} itemTypeId
     * @param {ItemType} definition
     */
    constructor(itemTypeId, definition) {
        this.itemTypeId = itemTypeId;
        this.name = definition.name;
        this.textureName = definition.textureName;
    }
}

/**
 * Shows a placed Logic Terminal's network (linked state, tier, devices) and edits its rules
 * inline, train-schedule style: each rule is an action dropdown with AND'ed condition rows under
 * it, options picked from pop-up dropdown lists. Every edit sends the whole list.
 */
export class LogicTerminalConfigLayer extends ConnectedPanelLayer {

    /**
     * @param {Application} app
     * @param {ClientCache} cache
     * @param {ModRegistry} modRegistry
     * @param {HoverTooltip} tooltip - names what a hovered device or item button holds
     */
    constructor(app, cache, modRegistry, tooltip) {
        super(app);
        this._cache = cache;
        this._modRegistry = modRegistry;
        this._tooltip = tooltip;
        this._objects = cache.view("objects");
        this.textureCache = null;
        this.visible = false;
        this._managed = new ManagedPanel();

        // The local rule list mirrors the last snapshot; edits send whole and re-sync.
        this._rules = [];
        // The rules box's number inputs, re-collected per rebuild for DOM clipping.
        this._valueInputs = [];
        // Every edit rebuilds the panel, which builds a fresh rules ScrollView; its offset is
        // carried across so opening a dropdown or adding a rule never scrolls the box away.
        this._rulesScroll = null;
        this._rulesScrollY = 0;

        this._connectors.set("terminal", () => this._managed.panel, () => this._getTargetTile());

        cache.subscribe("logistics.configTarget", value => {
            if (value === null) {
                this._hide();
            } else {
                this._rules = [];
                this._rulesScroll = null;
                this._rulesScrollY = 0;
                this._show();
            }
        });
        cache.subscribe("logistics.logicSnapshot", () => {
            if (this.visible) {
                this._applySnapshot();
                this._rebuild();
            }
        });
    }

    /**
     * The tile the connector points at, null while no terminal is targeted or cached.
     * @private
     * @returns {Point|null}
     */
    _getTargetTile() {
        const objectRef = this._targetObjectRef();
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
     * @returns {number|null}
     */
    _targetObjectRef() {
        return this._cache.get("logistics.configTarget");
    }

    /**
     * @private
     * @returns {LogicSnapshotEvent|null}
     */
    _snapshot() {
        return this._cache.get("logistics.logicSnapshot");
    }

    /**
     * Repaints for the current theme; the engine calls this on any HUD layer defining it.
     * @returns {void}
     */
    restyle() {
        if (this.visible) {
            this._rebuild();
        }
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
        this._rulesScroll = null;
        this.popovers.close();
        this._managed.hide();
    }

    /**
     * Seeds the local rule list from a fresh snapshot.
     * @private
     * @returns {void}
     */
    _applySnapshot() {
        const snapshot = this._snapshot();
        if (snapshot === null) {
            return;
        }
        let conditionAt = 0;
        this._rules = snapshot.ruleActionDeviceIds.map((actionDeviceId, i) => {
            const conditions = [];
            for (let c = conditionAt; c < conditionAt + snapshot.ruleConditionCounts[i]; c += 1) {
                conditions.push(new LogicCondition(
                    snapshot.condKinds[c],
                    snapshot.condDeviceIds[c],
                    snapshot.condItemTypeIds[c],
                    snapshot.condKeys[c],
                    snapshot.condComparators[c],
                    snapshot.condValues[c],
                ));
            }
            conditionAt += snapshot.ruleConditionCounts[i];
            const rule = new LogicRule(
                actionDeviceId,
                snapshot.ruleActionKeys[i],
                snapshot.ruleActionValues[i],
                conditions,
            );
            rule.suspended = snapshot.ruleSuspended[i] === 1;
            return rule;
        });
    }

    /**
     * Sends the local rule list whole; the answering snapshot re-syncs the panel.
     * @private
     * @returns {void}
     */
    _sendConfigureLogicRules() {
        this._cache.writer("logistics").configureLogicRules(this._targetObjectRef(), this._rules);
    }

    /**
     * @private
     * @returns {void}
     */
    _rebuild() {
        const objectRef = this._targetObjectRef();
        if (objectRef === null) {
            return;
        }
        if (this._rulesScroll !== null) {
            this._rulesScrollY = this._rulesScroll.scrollY;
            this._rulesScroll = null;
        }
        const snapshot = this._snapshot();

        const panel = this._managed.show({
            app: this._app,
            textureCache: this.textureCache,
            title: "Logic Terminal",
            titleColor: PANEL_TITLE_TEXT,
            width: PANEL_WIDTH,
            onClose: () => this._cache.writer("logistics").closeTerminalConfig(),
        }, UIPanel.centerPosition(this._app, PANEL_WIDTH), (stack) => this._buildBody(stack, snapshot));
        this.addChild(panel);
    }

    /**
     * @private
     * @param {PanelStack} stack
     * @param {LogicSnapshotEvent|null} snapshot
     * @returns {void}
     */
    _buildBody(stack, snapshot) {
        if (snapshot === null) {
            stack.text("Loading...");
            return;
        }
        if (snapshot.linked === 0) {
            stack.text("No trace on its pin.", TextRole.MUTED);
            return;
        }
        stack.section("Devices", `${snapshot.deviceObjectRefs.length}`, (section) => {
            section.scrollSection(this._pickerDevices(snapshot), (device) => ({
                label: device.label,
                rightLabel: `${device.tileX}, ${device.tileY}`,
                onRowClick: () => this._glideToDevice(device.tileX, device.tileY),
            }), "No devices on this network.", {visibleRows: MAX_DEVICE_ROWS});
        });
        stack.section("Rules", `${this._rules.length}/${LOGIC_RULE_CAP}`, (section) => {
            this._buildRulesBox(section, snapshot);
            section.gap();
            section.row((row) => {
                const actions = this._getAddActionOptionsBySnapshot(snapshot);
                const add = buildAddSlotButton("+ Add action", section.contentWidth, () => {
                    this._openDropdown(actions, add);
                }, this._rules.length >= LOGIC_RULE_CAP || actions.length === 0);
                row.pushLeft(add);
            });
        });
    }

    /**
     * The rules in their own scroll box, so a long list never grows the panel.
     * @private
     * @param {PanelStack} stack
     * @param {LogicSnapshotEvent} snapshot
     * @returns {void}
     */
    _buildRulesBox(stack, snapshot) {
        const viewWidth = stack.contentWidth;
        const fullStack = this._buildRulesStack(snapshot, viewWidth);
        if (fullStack.contentHeight <= RULES_VIEWPORT_HEIGHT) {
            stack.block(fullStack, fullStack.contentHeight);
            return;
        }
        // Too tall to show whole: rebuilt narrower, clear of the scrollbar.
        fullStack.destroy({children: true});
        const rulesStack = this._buildRulesStack(snapshot, ScrollView.getContentWidth(viewWidth));
        const height = rulesStack.contentHeight;
        const scrollView = new ScrollView(this.textureCache, viewWidth, RULES_VIEWPORT_HEIGHT);
        scrollView.content.addChild(rulesStack);
        scrollView.setContentHeight(height);
        scrollView.scrollY = this._rulesScrollY;
        this._rulesScroll = scrollView;
        stack.block(scrollView, RULES_VIEWPORT_HEIGHT);
        // The scroll mask cannot clip the DOM inputs; mirror it onto them.
        for (const input of this._valueInputs) {
            input.setClip(() => scrollView.getBounds());
        }
    }

    /**
     * Opens the option list under the button that asked for it.
     * @private
     * @param {DropdownOption[]} options
     * @param {Container} button
     * @returns {void}
     */
    _openDropdown(options, button) {
        const list = new PanelStack(this.textureCache, DROPDOWN_WIDTH);
        list.scrollSection(options, (option) => ({
            label: option.label,
            onRowClick: () => {
                this.popovers.close();
                option.pick();
                this._rebuild();
            },
        }), "Nothing available.", {visibleRows: DROPDOWN_ROWS});
        this.popovers.open({content: list, height: list.contentHeight, anchorTo: button});
    }

    /**
     * Opens the icon grid under the button that asked for it.
     * @private
     * @param {IconPickerEntry[]} entries
     * @param {number|null} selectedId
     * @param {function(number): void} onPick
     * @param {Container} button
     * @returns {void}
     */
    _openIconPicker(entries, selectedId, onPick, button) {
        const picker = new IconPicker(this.textureCache, DROPDOWN_WIDTH, entries, (id) => {
            this.popovers.close();
            onPick(id);
            this._rebuild();
        }, {selectedId});
        this.popovers.open({content: picker, height: picker.pickerHeight, anchorTo: button});
    }

    /**
     * Shows `content` in the tooltip while the pointer rests on `button`.
     * @private
     * @param {Container} button
     * @param {TooltipContent} content
     * @returns {void}
     */
    _addTooltip(button, content) {
        button.tooltipContent = content;
        button.on("pointerover", () => this._tooltip.setTarget(button));
        button.on("pointerout", () => this._tooltip.clearTarget(button));
    }

    /**
     * A device button's tooltip: the device and where it stands.
     * @private
     * @param {PickerDevice|undefined} device
     * @returns {TooltipContent}
     */
    _getTooltipContentByDevice(device) {
        if (device === undefined) {
            return new TooltipContent("No device", {hintKey: "Click", hintText: "Pick a device"});
        }
        return new TooltipContent(device.label, {
            rows: [new TooltipRowEntry("Position", `${device.tileX}, ${device.tileY}`)],
            hintKey: "Click",
            hintText: "Pick another",
        });
    }

    /**
     * Every rule's card, stacked `width` wide.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {number} width
     * @returns {PanelStack}
     */
    _buildRulesStack(snapshot, width) {
        this._valueInputs = [];
        const rulesStack = new PanelStack(this.textureCache, width);
        if (this._rules.length === 0) {
            rulesStack.text("No rules yet.", TextRole.MUTED);
        }
        for (const [index, rule] of this._rules.entries()) {
            if (index > 0) {
                rulesStack.gap();
            }
            this._buildRuleCard(rulesStack, snapshot, rule, index);
        }
        return rulesStack;
    }

    /**
     * One rule on its own slot.
     * @private
     * @param {PanelStack} stack
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicRule} rule
     * @param {number} index
     * @returns {void}
     */
    _buildRuleCard(stack, snapshot, rule, index) {
        const ruleStack = new PanelStack(this.textureCache, stack.contentWidth - RULE_CARD_PADDING * 2);
        this._buildRuleRows(ruleStack, snapshot, rule, index);
        if (ruleStack.overflow > 0) {
            throw new Error(`Logic rule ${index} has a row overflowing by ${ruleStack.overflow}px`);
        }
        const cardHeight = ruleStack.contentHeight + RULE_CARD_PADDING * 2;
        const card = new Container();
        card.addChild(UIPanel.slotSprite(stack.contentWidth, cardHeight));
        ruleStack.position.set(RULE_CARD_PADDING, RULE_CARD_PADDING);
        card.addChild(ruleStack);
        stack.block(card, cardHeight);
    }

    /**
     * One rule's rows: the action dropdown row, a row per condition, and the add-condition slot.
     * @private
     * @param {PanelStack} stack
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicRule} rule
     * @param {number} index
     * @returns {void}
     */
    _buildRuleRows(stack, snapshot, rule, index) {
        stack.row((row) => {
            if (rule.suspended) {
                row.pushLeft(new Graphics()
                    .roundRect(0, 0, SWATCH_SIZE, SWATCH_SIZE, 3)
                    .fill(SUSPENDED_TINT));
            }
            const verb = buildPanelButton(`${this._actionVerb(rule)} ▾`,
                ButtonStyle.PLAIN,
                () => this._openDropdown(this._getActionVerbOptionsByRule(snapshot, rule), verb),
            );
            row.pushLeft(verb);
            const deviceTexture = this._getIconTextureNameByDevice(this._deviceById(snapshot, rule.actionDeviceId));
            // Only devices holding the rule's own key: the verb stays true of whatever is picked.
            const target = buildIconButton(this.textureCache, deviceTexture,
                () => this._openDropdown(
                    this._devicesWithWriteKey(snapshot, rule.actionKey).map(held => new DropdownOption(held.label, () => {
                        rule.actionDeviceId = held.objectRef;
                        this._sendConfigureLogicRules();
                    })), target));
            this._addTooltip(target, this._getTooltipContentByDevice(this._deviceById(snapshot, rule.actionDeviceId)));
            row.pushLeft(target);
            row.pushRight(buildDeleteButton(this.textureCache, () => {
                this._rules.splice(index, 1);
                this._sendConfigureLogicRules();
            }));
        });
        for (const [conditionIndex, condition] of rule.conditions.entries()) {
            this._buildConditionRows(stack, snapshot, rule, condition, conditionIndex);
        }
        stack.row((row) => {
            const conditionTypes = this._getConditionTypeOptionsByRule(snapshot, rule);
            const add = buildAddSlotButton("+ Add condition", stack.contentWidth, () => {
                this._openDropdown(conditionTypes, add);
            }, rule.conditions.length >= LOGIC_CONDITION_CAP || conditionTypes.length === 0);
            row.pushLeft(add);
        });
    }

    /**
     * One condition's rows, per kind: a stated device condition is a device picker plus a state
     * dropdown; a stored condition is (container picker +) item picker, then a comparator glyph
     * and number box on a second row.
     * @private
     * @param {PanelStack} stack
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicRule} rule
     * @param {LogicCondition} condition
     * @param {number} conditionIndex
     * @returns {void}
     */
    _buildConditionRows(stack, snapshot, rule, condition, conditionIndex) {
        stack.row((row) => {
            let word = "and";
            if (conditionIndex === 0) {
                word = "when";
            }
            row.indent();
            // A fixed slot, so "when" and "and" rows line their editors up down the rule.
            row.pushColumn(panelText(word, TextRole.MUTED), CONJUNCTION_COLUMN_WIDTH);
            for (const button of this._conditionButtons(snapshot, condition)) {
                row.pushLeft(button);
            }
            if (this._isConditionNumeric(condition)) {
                const comparator = buildPanelButton(COMPARATOR_LABELS[condition.comparator],
                    ButtonStyle.PLAIN,
                    () => this._openDropdown(COMPARATOR_LABELS.map((label, value) => new DropdownOption(label, () => {
                        condition.comparator = value;
                        this._sendConfigureLogicRules();
                    })), comparator),
                );
                row.pushLeft(comparator);
                row.pushLeft(this._buildValueInput(condition));
            }
            row.pushRight(buildDeleteButton(this.textureCache, () => {
                rule.conditions.splice(conditionIndex, 1);
                this._sendConfigureLogicRules();
            }));
        });
    }

    /**
     * Whether the condition compares a number (stored totals, numeric device keys).
     * @private
     * @param {LogicCondition} condition
     * @returns {boolean}
     */
    _isConditionNumeric(condition) {
        if (condition.kind === LOGIC_CONDITION_KIND_STORED) {
            return true;
        }
        return this._statedValueLabel(condition) === null;
    }

    /**
     * A condition's editor buttons, left to right.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicCondition} condition
     * @returns {Container[]}
     */
    _conditionButtons(snapshot, condition) {
        if (condition.kind === LOGIC_CONDITION_KIND_STORED) {
            return this._storedConditionButtons(snapshot, condition);
        }
        return this._deviceConditionButtons(snapshot, condition);
    }

    /**
     * Stored condition: an optional container icon (its type icon), then the item icon; tapping
     * either opens its picker.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicCondition} condition
     * @returns {Container[]}
     */
    _storedConditionButtons(snapshot, condition) {
        const buttons = [];
        if (condition.deviceId !== 0) {
            const containers = this._pickerDevices(snapshot).filter(device => this._isContainer(device));
            const containerTexture = this._getIconTextureNameByDevice(this._deviceById(snapshot, condition.deviceId));
            const containerButton = buildIconButton(this.textureCache, containerTexture,
                () => this._openDropdown(containers.map(device => new DropdownOption(device.label, () => {
                    condition.deviceId = device.objectRef;
                    this._sendConfigureLogicRules();
                })), containerButton));
            this._addTooltip(containerButton, this._getTooltipContentByDevice(this._deviceById(snapshot, condition.deviceId)));
            buttons.push(containerButton);
        }
        const item = this._modRegistry.items.getItemTypeOrDefaultByTypeId(condition.itemTypeId);
        const itemButton = buildIconButton(this.textureCache, item.textureName,
            () => this._openIconPicker(this._storableEntries(), condition.itemTypeId, (itemTypeId) => {
                condition.itemTypeId = itemTypeId;
                this._sendConfigureLogicRules();
            }, itemButton));
        this._addTooltip(itemButton, new TooltipContent(item.name, {code: item.code, hintKey: "Click", hintText: "Pick another"}));
        buttons.push(itemButton);
        return buttons;
    }

    /**
     * Stated device condition: the device icon (its type icon, tap picks another), then the
     * state dropdown.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicCondition} condition
     * @returns {Container[]}
     */
    _deviceConditionButtons(snapshot, condition) {
        const buttons = [];
        const devices = this._devicesWithReadKey(snapshot, condition.key);
        const deviceTexture = this._getIconTextureNameByDevice(this._deviceById(snapshot, condition.deviceId));
        const deviceButton = buildIconButton(this.textureCache, deviceTexture,
            () => this._openDropdown(devices.map(held => new DropdownOption(held.label, () => {
                condition.deviceId = held.objectRef;
                this._sendConfigureLogicRules();
            })), deviceButton));
        this._addTooltip(deviceButton, this._getTooltipContentByDevice(this._deviceById(snapshot, condition.deviceId)));
        buttons.push(deviceButton);
        const entry = this._modRegistry.getLogicKeyEntryByKey(condition.key);
        if (entry.states === null) {
            buttons.push(panelText(entry.name, TextRole.MUTED));
            return buttons;
        }
        let stateLabel = this._statedValueLabel(condition);
        if (stateLabel === null) {
            stateLabel = "?";
        }
        const stateButton = buildPanelButton(`${stateLabel} ▾`, ButtonStyle.PLAIN,
            () => this._openDropdown(entry.states.map(state => new DropdownOption(state.state, () => {
                condition.comparator = LOGIC_COMPARATOR_EXACTLY;
                condition.value = state.value;
                this._sendConfigureLogicRules();
            })), stateButton));
        buttons.push(stateButton);
        return buttons;
    }

    /**
     * The condition's number box; Enter or leaving the box commits and sends.
     * @private
     * @param {LogicCondition} condition
     * @returns {TextInput}
     */
    _buildValueInput(condition) {
        const input = new TextInput(this._app, VALUE_INPUT_WIDTH, ROW_HEIGHT, VALUE_INPUT_MAX_DIGITS, "", true);
        this._valueInputs.push(input);
        input.value = `${condition.value}`;
        const commit = (raw) => {
            const parsed = Number.parseInt(raw, 10);
            if (!Number.isInteger(parsed) || parsed < 0 || parsed === condition.value) {
                input.value = `${condition.value}`;
                return;
            }
            condition.value = parsed;
            this._sendConfigureLogicRules();
        };
        input.onSubmit(commit);
        input.onBlur(commit);
        return input;
    }

    /**
     * The verbs of the rule's own key ("Open"/"Close", "Enable"/"Disable"): one option per state
     * position. A rule whose target no longer holds the key falls back to another device holding
     * it, then to any switchable device (adopting its key).
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicRule} rule
     * @returns {DropdownOption[]}
     */
    _getActionVerbOptionsByRule(snapshot, rule) {
        let key = rule.actionKey;
        let device = this._deviceById(snapshot, rule.actionDeviceId);
        if (device === undefined || !device.writeKeys.includes(key)) {
            const holders = this._devicesWithWriteKey(snapshot, key);
            if (holders.length > 0) {
                device = holders[0];
            } else {
                const targets = this._switchableDevices(snapshot);
                if (targets.length === 0) {
                    return [];
                }
                device = targets[0];
                key = this._statedWriteKey(device);
            }
        }
        return this._modRegistry.getLogicKeyEntryByKey(key).states.map((state, stateIndex) =>
            new DropdownOption(state.verb, () => {
                this._applySwitch(rule, device, key, stateIndex);
                this._sendConfigureLogicRules();
            }));
    }

    /**
     * The "Add action" verbs: each distinct stated write key among the network's devices, its
     * states in order ("Open", "Close", "Enable", "Disable"). Picking appends a rule on the first
     * device holding that key; the rule's own row retargets it from there.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @returns {DropdownOption[]}
     */
    _getAddActionOptionsBySnapshot(snapshot) {
        const options = [];
        const seenKeys = [];
        for (const device of this._switchableDevices(snapshot)) {
            const key = this._statedWriteKey(device);
            if (seenKeys.includes(key)) {
                continue;
            }
            seenKeys.push(key);
            for (const [stateIndex, state] of this._modRegistry.getLogicKeyEntryByKey(key).states.entries()) {
                options.push(new DropdownOption(state.verb, () => {
                    const appended = new LogicRule(device.objectRef, 0, 0, []);
                    this._applySwitch(appended, device, key, stateIndex);
                    this._rules.push(appended);
                    this._sendConfigureLogicRules();
                }));
            }
        }
        return options;
    }

    /**
     * Points the rule's action at `device`'s `key`, in the given state position.
     * @private
     * @param {LogicRule} rule
     * @param {PickerDevice} device
     * @param {number} key
     * @param {number} stateIndex - position in the key's states (0 = permissive)
     * @returns {void}
     */
    _applySwitch(rule, device, key, stateIndex) {
        rule.actionDeviceId = device.objectRef;
        rule.actionKey = key;
        rule.actionValue = this._modRegistry.getLogicKeyEntryByKey(key).states[stateIndex].value;
    }

    /**
     * The device's first stated writable key, or null when it has no switch.
     * @private
     * @param {PickerDevice} device
     * @returns {number|null}
     */
    _statedWriteKey(device) {
        for (const key of device.writeKeys) {
            if (this._modRegistry.getLogicKeyEntryByKey(key).states !== null) {
                return key;
            }
        }
        return null;
    }

    /**
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @returns {PickerDevice[]}
     */
    _switchableDevices(snapshot) {
        return this._pickerDevices(snapshot).filter(device => this._statedWriteKey(device) !== null);
    }

    /**
     * The finite condition types: "Total Amount stored" (network sum), "Amount stored" (one
     * container), and one "<X> state" per stated readable key among the network's devices.
     * Picking appends a condition on its defaults; the row's own buttons edit it from there.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {LogicRule} rule
     * @returns {DropdownOption[]}
     */
    _getConditionTypeOptionsByRule(snapshot, rule) {
        const options = [];
        const append = (condition) => {
            rule.conditions.push(condition);
            this._sendConfigureLogicRules();
        };
        const storables = this._storableItems();
        const containers = this._pickerDevices(snapshot).filter(device => this._isContainer(device));
        if (storables.length > 0) {
            options.push(new DropdownOption("Total Amount stored", () => append(storedCondition(
                storables[0].itemTypeId, LOGIC_COMPARATOR_AT_LEAST, DEFAULT_STORED_VALUE))));
            if (containers.length > 0) {
                options.push(new DropdownOption("Amount stored", () => append(storedCondition(
                    storables[0].itemTypeId, LOGIC_COMPARATOR_AT_LEAST, DEFAULT_STORED_VALUE,
                    containers[0].objectRef))));
            }
        }
        const statedKeys = [];
        for (const device of this._pickerDevices(snapshot)) {
            for (const key of device.readKeys) {
                if (this._modRegistry.getLogicKeyEntryByKey(key).states !== null && !statedKeys.includes(key)) {
                    statedKeys.push(key);
                }
            }
        }
        for (const key of statedKeys) {
            const entry = this._modRegistry.getLogicKeyEntryByKey(key);
            const devices = this._devicesWithReadKey(snapshot, key);
            options.push(new DropdownOption(entry.stateLabel, () => append(deviceCondition(
                devices[0].objectRef, key, LOGIC_COMPARATOR_EXACTLY, entry.states[0].value))));
        }
        return options;
    }

    /**
     * Whether a device holds a stored total: it exposes a numeric readable key.
     * @private
     * @param {PickerDevice} device
     * @returns {boolean}
     */
    _isContainer(device) {
        return device.readKeys.some(key => this._modRegistry.getLogicKeyEntryByKey(key).states === null);
    }

    /**
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {number} key
     * @returns {PickerDevice[]}
     */
    _devicesWithReadKey(snapshot, key) {
        return this._pickerDevices(snapshot).filter(device => device.readKeys.includes(key));
    }

    /**
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {number} key
     * @returns {PickerDevice[]}
     */
    _devicesWithWriteKey(snapshot, key) {
        return this._pickerDevices(snapshot).filter(device => device.writeKeys.includes(key));
    }

    /**
     * The storable item types, name-sorted. Tanks are the only storage, so only fluids qualify.
     * @private
     * @returns {StorableItem[]}
     */
    _storableItems() {
        const fluidTypes = this._modRegistry.fluidTypes;
        return Array.from(this._modRegistry.items.getEntries())
            .filter(([itemTypeId]) => fluidTypes.has(itemTypeId))
            .map(([itemTypeId, definition]) => new StorableItem(itemTypeId, definition))
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    /**
     * @private
     * @returns {IconPickerEntry[]}
     */
    _storableEntries() {
        return this._storableItems().map(item => new IconPickerEntry(item.itemTypeId, item.textureName));
    }

    /**
     * The verb button's current label, e.g. "Close".
     * @private
     * @param {LogicRule} rule
     * @returns {string}
     */
    _actionVerb(rule) {
        const entry = this._modRegistry.getLogicKeyEntryByKey(rule.actionKey);
        if (entry.states !== null) {
            const state = entry.states.find(held => held.value === rule.actionValue);
            if (state !== undefined) {
                return state.verb;
            }
        }
        return `Set ${entry.name} ${rule.actionValue}`;
    }

    /**
     * A stated device condition's phrase ("is open"), or null when the condition is numeric.
     * @private
     * @param {LogicCondition} condition
     * @returns {string|null}
     */
    _statedValueLabel(condition) {
        if (condition.kind === LOGIC_CONDITION_KIND_STORED || condition.comparator !== LOGIC_COMPARATOR_EXACTLY) {
            return null;
        }
        const entry = this._modRegistry.getLogicKeyEntryByKey(condition.key);
        if (entry.states === null) {
            return null;
        }
        const state = entry.states.find(held => held.value === condition.value);
        if (state === undefined) {
            return null;
        }
        return state.state;
    }

    /**
     * The snapshot's devices as picker entries: per-type ordinals count up in the snapshot's
     * objectRef order, so "Gate #2" stays stable while the network's membership holds.
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @returns {PickerDevice[]}
     */
    _pickerDevices(snapshot) {
        const countByType = new Map();
        return snapshot.deviceObjectRefs.map((deviceObjectRef, i) => {
            const objectTypeId = snapshot.deviceTypeIds[i];
            const ordinal = (countByType.get(objectTypeId) || 0) + 1;
            countByType.set(objectTypeId, ordinal);
            return new PickerDevice(
                deviceObjectRef,
                this._modRegistry.getObjectTypeByTypeId(objectTypeId),
                snapshot.deviceTileXs[i],
                snapshot.deviceTileYs[i],
                ordinal,
            );
        });
    }

    /**
     * The device's type icon; the terminal's while no device is picked.
     * @private
     * @param {PickerDevice|undefined} device
     * @returns {string}
     */
    _getIconTextureNameByDevice(device) {
        if (device === undefined) {
            return getIconTextureNameByType(this.textureCache, LogicTerminalType);
        }
        return getIconTextureNameByType(this.textureCache, device.type);
    }

    /**
     * @private
     * @param {LogicSnapshotEvent} snapshot
     * @param {number} deviceObjectRef
     * @returns {PickerDevice|undefined}
     */
    _deviceById(snapshot, deviceObjectRef) {
        return this._pickerDevices(snapshot).find(device => device.objectRef === deviceObjectRef);
    }

    /**
     * Glides the game viewport to a device's tile, keeping the panel open.
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    _glideToDevice(tileX, tileY) {
        this.viewport.glideTo({
            x: tileX * TILE_SIZE + TILE_SIZE / 2,
            y: tileY * TILE_SIZE + TILE_SIZE / 2,
        });
    }
}
