import {AbstractClientMod} from "@spup/sdk/client";
import {collectSymbolIcons} from "./client/symbolIcons.js";
import {collectResourceIcons} from "./client/resourceIcons.js";

/**
 * The base game's client part: the icons its machines and resource patches show.
 */
export class BaseGameClientMod extends AbstractClientMod {

    symbolIcons() {
        return collectSymbolIcons();
    }

    resourceIcons() {
        return collectResourceIcons();
    }
}
