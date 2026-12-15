import {Container} from "pixi.js";
import {format} from "d3-format";
import {ManagedPanel, UIPanel} from "@/client/hud/UIPanel.js";
import {PanelRowDescriptor, WELL_PADDING} from "@/client/hud/PanelStack.js";
import {PANEL_TITLE_TEXT, CHART_TINT, WELL_BORDER} from "@/client/Theme.js";
import {slotSprite} from "@/client/hud/slotFrame.js";
import {MetricsLineChart} from "@/client/hud/MetricsLineChart.js";
import {CHART_METRIC_COUNT, seriesRates} from "@/client/hud/MetricsChartData.js";
import {metricsRollupKey} from "@/common/MetricsEntry.js";
import {GameSettingsKey} from "@/common/constants.js";
import {DomOverlay} from "@/client/hud/DomOverlay.js";

const PANEL_WIDTH = 640;
const CHART_HEIGHT = 280;

const formatRate = format(",.1f");

/**
 * Production-rate panel: a draggable {@link UIPanel} with a white slot placeholder that a real
 * DOM/SVG {@link MetricsLineChart} overlays every tick, plus a scrollable per-item rate list
 * whose rows toggle a series highlight on the chart.
 */
export class ProductionPanelLayer extends Container {

    /**
     * @param {Application} app
     * @param {ClientCache} state
     * @param {MetricsEntryType} metricsType the chart plots
     * @param {MetricsQueryScope} scope echoed back through the (un)subscribe callbacks
     * @param {ItemRegistry} items - names the list's rows (a series' category is an item type)
     */
    constructor(
        app,
        state,
        metricsType,
        scope,
        items,
    ) {
        super();
        this._app = app;
        this._state = state;
        this._metricsType = metricsType;
        this._scope = scope;
        this._items = items;
        this._rollupKey = metricsRollupKey(metricsType, scope);
        this._metrics = state.view("metrics");
        this._gameSettings = state.view("gameSettings");
        this._clock = state.view("clock");
        this.textureCache = null;
        // The production button, to open below it by default (set by the host).
        this.anchorButton = null;
        this.visible = false;

        this._managed = new ManagedPanel();
        this._chartInset = null;
        this._chartRoot = null;
        this._chartOverlay = null;
        this._chart = null;
        this._tick = null;
        this._unbindRollup = null;
        this._unbindTickMs = null;
        this._unbindClock = null;
        this._onSubscribe = null;
        this._onUnsubscribe = null;
        this._rollup = undefined;
        this._listHandle = null;
        // Selected series key ("category:tag"), kept across close/reopen.
        this._selectedKey = null;
    }

    /**
     * @param {function(metricsType: number, scope: number, tier: number, windowTicks: number): void} callback
     */
    onSubscribe(callback) {
        this._onSubscribe = callback;
    }

    /**
     * @param {function(metricsType: number, scope: number): void} callback
     */
    onUnsubscribe(callback) {
        this._onUnsubscribe = callback;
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
        if (this.visible) {
            return;
        }
        this.visible = true;
        this._build();
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        if (this.visible) {
            this._teardown();
            this._build();
        }
    }

    /**
     * @returns {void}
     */
    hide() {
        if (!this.visible) {
            return;
        }
        this.visible = false;
        this._teardown();
    }

    /**
     * @private
     * @returns {number}
     */
    _panelWidth() {
        return UIPanel.fitWidth(this._app, PANEL_WIDTH);
    }

    /**
     * @private
     * @returns {void}
     */
    _build() {
        const width = this._panelWidth();
        const contentWidth = UIPanel.getContentWidth(width);
        const chartWidth = contentWidth - WELL_PADDING * 2;

        // Placeholder the real DOM/SVG chart overlay sits on top of every frame (see _positionChartRoot()).
        this._chartInset = slotSprite(chartWidth, CHART_HEIGHT, CHART_TINT, WELL_BORDER);

        const panel = this._managed.show({
            app: this._app,
            textureCache: this.textureCache,
            title: "Production",
            titleColor: PANEL_TITLE_TEXT,
            width,
            onClose: () => this.hide(),
        }, UIPanel.anchoredPosition(this._app, this.anchorButton, width), (stack) => {
            stack.section("Rate / min", "Live", (section) => {
                section.block(this._chartInset, CHART_HEIGHT);
            });
            stack.section("Items", "", (section) => {
                // Fixed-height list section, so pushes can swap the row set without resizing the panel.
                this._listHandle = section.scrollSection([], entry => this._describeEntry(entry),
                    "No production yet", {hasFixedHeight: true});
            });
        });
        this.addChild(panel);

        this._chartRoot = document.createElement("div");
        document.body.appendChild(this._chartRoot);
        this._chartOverlay = new DomOverlay(this._chartRoot, {overflow: "hidden", pointerEvents: "auto"});

        this._chart = new MetricsLineChart(this._chartRoot, {
            metric: CHART_METRIC_COUNT,
            width: chartWidth,
            height: CHART_HEIGHT,
            onWindowChange: (tier, windowTicks) => {
                if (this._onSubscribe !== null) {
                    this._onSubscribe(this._metricsType, this._scope, tier, windowTicks);
                }
            },
            onRangeChange: () => this._rebuildList(),
        });
        this._chart.setHighlightKey(this._selectedKey);
        this._rollup = this._metrics.rollup(this._metricsType, this._scope);
        this._chart.push(this._rollup);
        this._rebuildList();
        this._unbindRollup = this._state.subscribe("metrics.rollups", (key, value) => {
            if (key === this._rollupKey) {
                this._rollup = value;
                this._chart.push(value);
                this._rebuildList();
            }
        });

        this._chart.setTickIntervalMs(this._gameSettings.getValueByKey(GameSettingsKey.TICK_MS));
        this._unbindTickMs = this._state.subscribe("gameSettings.values", (key, value) => {
            if (key === GameSettingsKey.TICK_MS) {
                this._chart.setTickIntervalMs(value);
            }
        });

        this._chart.setClockTick(this._clock.tick());
        this._unbindClock = this._state.subscribe("clock.tick", (tick) => this._chart.setClockTick(tick));

        this._tick = () => this._positionChartRoot();
        this._app.ticker.add(this._tick);
        this._positionChartRoot();
    }

    /**
     * Recomputes the rate rows from the current rollup and the chart's visible range; drops a
     * selection whose series vanished from the data.
     * @private
     * @returns {void}
     */
    _rebuildList() {
        const entries = this._listEntries();
        if (this._selectedKey !== null && !entries.some(entry => entry.key === this._selectedKey)) {
            this._selectedKey = null;
            this._chart.setHighlightKey(null);
        }
        this._listHandle.rebuild(entries);
    }

    /**
     * @private
     * @returns {SeriesRate[]}
     */
    _listEntries() {
        if (this._rollup === undefined) {
            return [];
        }
        // Same shifted "now" the chart plots against: the freshest completed point.
        const nowTick = this._rollup.toTick - 2 * this._rollup.tier;
        return seriesRates(this._rollup, this._chart.rangeTicks, nowTick);
    }

    /**
     * @private
     * @param {SeriesRate} entry
     * @returns {PanelRowDescriptor}
     */
    _describeEntry(entry) {
        return new PanelRowDescriptor({
            label: this._itemName(entry.category),
            lineColor: this._chart.getColorByKey(entry.key),
            lineDash: this._chart.getDashByKey(entry.key),
            rightLabel: this._rateLabel(entry.ratePerTick),
            isSelected: entry.key === this._selectedKey,
            onRowClick: () => this._toggleSelect(entry.key),
        });
    }

    /**
     * @private
     * @param {number} itemTypeId
     * @returns {string}
     */
    _itemName(itemTypeId) {
        const definition = this._items.getItemTypeByTypeIdOrNull(itemTypeId);
        if (definition === null) {
            return `Item ${itemTypeId}`;
        }
        return definition.name;
    }

    /**
     * The per-minute production rate, e.g. "13.4/m"; a dash until TICK_MS is synced.
     * @private
     * @param {number} ratePerTick
     * @returns {string}
     */
    _rateLabel(ratePerTick) {
        const tickMs = this._gameSettings.getValueByKey(GameSettingsKey.TICK_MS);
        if (tickMs === undefined) {
            return "-/m";
        }
        const perMinute = ratePerTick * (60000 / tickMs);
        return `${formatRate(perMinute)}/m`;
    }

    /**
     * Selects a series (highlighting its chart line, dimming the rest) or deselects it again.
     * @private
     * @param {string} key
     * @returns {void}
     */
    _toggleSelect(key) {
        if (this._selectedKey === key) {
            this._selectedKey = null;
        } else {
            this._selectedKey = key;
        }
        this._chart.setHighlightKey(this._selectedKey);
        this._rebuildList();
    }

    /**
     * The chart root div lives outside the pixi display tree, so a whole-app destroy needs this override to reach it.
     * @param {object} [options]
     * @returns {void}
     */
    destroy(options) {
        if (this.visible) {
            this.visible = false;
            this._teardown();
        }
        super.destroy(options);
    }

    /**
     * @private
     * @returns {void}
     */
    _teardown() {
        if (this._onUnsubscribe !== null) {
            this._onUnsubscribe(this._metricsType, this._scope);
        }
        this._app.ticker.remove(this._tick);
        this._tick = null;
        this._unbindRollup();
        this._unbindRollup = null;
        this._unbindTickMs();
        this._unbindTickMs = null;
        this._unbindClock();
        this._unbindClock = null;
        this._chart.destroy();
        this._chart = null;
        this._chartOverlay.remove();
        this._chartOverlay = null;
        this._chartRoot = null;
        this._chartInset = null;
        this._listHandle = null;
        this._managed.hide();
    }

    /**
     * Glues the chart root to the placeholder inset's current on-screen rect, so dragging the panel
     * drags the chart with it.
     * @private
     * @returns {void}
     */
    _positionChartRoot() {
        this._chartOverlay.layout(this._chartInset.getBounds(), this._app.canvas.getBoundingClientRect());
    }
}
