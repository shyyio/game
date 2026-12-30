import {JoinedLineTool} from "@spup/sdk/client";
import {PipeType} from "../common/objectTypes.js";

export const BLOCKED_REASON_MIXES_FLUIDS = "Would mix fluids";

/**
 * Draws pipes, refusing a line that joins two fluids.
 */
export class PipeTool extends JoinedLineTool {

    /**
     * @param {Client} client
     * @param {JoinedLineGhostLayer} ghostLayer
     * @param {PipeNetworkCache} networks
     */
    constructor(client, ghostLayer, networks) {
        super(client, PipeType, ghostLayer);
        this._networks = networks;
    }

    getPathBlockedReasonOrNull(tiles) {
        if (this._networks.isMixingFluids(this._client, tiles)) {
            return BLOCKED_REASON_MIXES_FLUIDS;
        }
        return null;
    }
}
