import {ObjectType, PortDefinition, PlacementRule, Direction, SymbolVariantDefinition} from "@spup/sdk";
import {TradingTerminalBehavior} from "../sim/TradingTerminalBehavior.js";
import {MARKET_MODE_SELL, MARKET_MODE_BUY} from "./constants.js";

// The toolbar sections this mod's tools sit in.
const TOOL_SECTION_LOGISTICS = "Logistics";

const SYMBOL_VARIANT_UNCONFIGURED = new SymbolVariantDefinition("unconfigured", []);
const SYMBOL_VARIANT_BUY = new SymbolVariantDefinition("buy", ["outputPort"]);
const SYMBOL_VARIANT_SELL = new SymbolVariantDefinition("sell", ["inputPort"]);

// Draws only the pad its mode trades through.
class TradingTerminalObjectType extends ObjectType {

    get symbolVariants() {
        return [SYMBOL_VARIANT_UNCONFIGURED, SYMBOL_VARIANT_BUY, SYMBOL_VARIANT_SELL];
    }

    getSymbolVariantOrNull(data) {
        if (data === null) {
            return SYMBOL_VARIANT_UNCONFIGURED;
        }
        if (data.mode === MARKET_MODE_BUY) {
            return SYMBOL_VARIANT_BUY;
        }
        if (data.mode === MARKET_MODE_SELL) {
            return SYMBOL_VARIANT_SELL;
        }
        return SYMBOL_VARIANT_UNCONFIGURED;
    }
}

export const TradingTerminalType = new TradingTerminalObjectType({
    name: "TradingTerminal",
    toolId: 9,
    toolSection: TOOL_SECTION_LOGISTICS,
    inputPorts: [new PortDefinition("inputPort", {x: 0, y: 0, direction: Direction.UP})],
    outputPorts: [new PortDefinition("outputPort", {x: 0, y: -1, direction: Direction.UP})],
    geometry: "1x1",
    label: "Trading Terminal",
    placement: new PlacementRule({shouldReplaceSameKind: true}),
    // Never sends a message itself; submitting the panel is what sends ConfigureTradingTerminalMessage.
    tapAction: (entry, session, client) => client.cache.writer("market").openConfig(entry.id),
    behavior: new TradingTerminalBehavior(),
});
