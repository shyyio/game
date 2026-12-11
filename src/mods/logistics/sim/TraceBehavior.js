import {AbstractBehavior} from "@spup/sdk";
import {LogicNetworkIndex} from "./LogicNetworkIndex.js";

/**
 * A signal trace tile: joins the traces beside it, and the devices whose pins it lies on, into one
 * logic network. Owns the shared LogicNetworkIndex service; no ports, no tick.
 */
export class TraceBehavior extends AbstractBehavior {

    install(engine) {
        engine.registerSystem(engine.provide(LogicNetworkIndex, new LogicNetworkIndex(engine)));
    }
}
