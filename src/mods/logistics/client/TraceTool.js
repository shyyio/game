import {JoinedLineTool} from "@spup/sdk/client";
import {TraceType} from "../common/objectTypes.js";
import {isJoiningTerminals} from "../common/traceTerminals.js";

const BLOCKED_REASON_TWO_TERMINALS = "Joins two terminals";

/**
 * Draws signal traces, refusing a line that joins two logic terminals.
 */
export class TraceTool extends JoinedLineTool {

    /**
     * @param {Client} client
     * @param {JoinedLineGhostLayer} ghostLayer
     */
    constructor(client, ghostLayer) {
        super(client, TraceType, ghostLayer);
    }

    getPathBlockedReasonOrNull(tiles) {
        if (isJoiningTerminals(this._client.objects, tiles)) {
            return BLOCKED_REASON_TWO_TERMINALS;
        }
        return null;
    }
}
