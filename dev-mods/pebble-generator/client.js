import {AbstractClientMod, CounterEntry, SymbolIconEntry, strokePolyline} from "@spup/sdk/client";
import {GeneratorCountRequestMessage} from "./common/messages.js";
import {GeneratorCountEvent} from "./common/events.js";
import {PebbleGeneratorType} from "./common/objectTypes.js";
import {drawPebbleIcon, PEBBLE_COLOR} from "./client/icons.js";

// This mod's row in the core counter list.
const GENERATOR_COUNTER = "pebbleGenerators";
const GENERATOR_ENTRY = new CounterEntry(drawPebbleIcon, PEBBLE_COLOR, "Pebble Generators");

/**
 * The half of the mod that runs in the browser. The machine already gets its symbol, toolbar button
 * and placement ghost from its ObjectType, so this part only names the symbol's icon and shows what
 * the server reports.
 */
export class PebbleGeneratorClientMod extends AbstractClientMod {

    /**
     * The icon inside the machine's symbol, stroked within a `size` box around (0, 0).
     * @returns {SymbolIconEntry[]}
     */
    symbolIcons() {
        // A pebble on a pile.
        return [new SymbolIconEntry(PebbleGeneratorType, (context, size) => {
            const half = size / 2;
            strokePolyline(context, [-0.6, -0.1, -0.2, -0.5, 0.4, -0.45, 0.65, -0.05, 0.3, 0.25, -0.35, 0.2], half, true);
            strokePolyline(context, [-0.9, 0.8, -0.4, 0.45, 0, 0.6, 0.45, 0.4, 0.9, 0.8], half);
        })];
    }

    /**
     * One request is enough: the server tells this session again whenever the count changes.
     * @param {Client} client
     * @returns {void}
     */
    onReady(client) {
        client.sendMessage(new GeneratorCountRequestMessage());
    }

    /**
     * Every event the server sends comes through here, this mod's own and the game's alike.
     * @param {AbstractEvent} event
     * @param {Client} client
     * @returns {void}
     */
    onEvent(event, client) {
        if (event instanceof GeneratorCountEvent) {
            client.hud.counterListLayer.setCounter(GENERATOR_COUNTER, GENERATOR_ENTRY, event.count);
        }
    }
}
