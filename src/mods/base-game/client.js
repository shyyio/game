import {AbstractClientMod} from "@spup/sdk/client";
import {collectSymbolIcons} from "./client/symbolIcons.js";

/**
 * The base game's client part: the icons its machines and resources show.
 */
export class BaseGameClientMod extends AbstractClientMod {

    symbolIcons() {
        return collectSymbolIcons();
    }
}
