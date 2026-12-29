import {AbstractModDeclaration, MetricsGlobalQueryEntry} from "@spup/sdk";
import {METRICS_ENTRY_TYPE_TRADE_EXECUTED, METRICS_TRADE_SIDE_SELL} from "./common/constants.js";
import {StationType} from "./common/objectTypes.js";
import {ConfigureStationSlotMessage, StationSnapshotRequestMessage} from "./common/messages.js";
import {StationSnapshotEvent, TradeSettledEvent, TrainMovedBatchEvent, TrainParkedEvent, TrainRouteSetEvent} from "./common/events.js";

export class RailwayDeclaration extends AbstractModDeclaration {

    /**
     * @returns {string}
     */
    get name() {
        return "Railway";
    }

    get objectTypes() {
        return [StationType];
    }

    get wireClasses() {
        return [
            ConfigureStationSlotMessage,
            StationSnapshotRequestMessage,
            StationSnapshotEvent,
            TradeSettledEvent,
            TrainRouteSetEvent,
            TrainMovedBatchEvent,
            TrainParkedEvent,
        ];
    }

    get metricsGlobalQueries() {
        return [
            // SELL rows only, so the public price series counts each trade once.
            new MetricsGlobalQueryEntry(METRICS_ENTRY_TYPE_TRADE_EXECUTED, row => row.tag === METRICS_TRADE_SIDE_SELL),
        ];
    }
}
