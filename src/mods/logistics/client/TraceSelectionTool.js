import {JoinedLineSelectionTool} from "@spup/sdk/client";
import {TraceType} from "../common/objectTypes.js";

/**
 * Holds selected signal traces.
 */
export class TraceSelectionTool extends JoinedLineSelectionTool {

    /**
     * @param {Client} client
     * @param {JoinedLineGhostLayer} ghostLayer
     * @param {TraceTool} traceTool
     */
    constructor(client, ghostLayer, traceTool) {
        super(client, TraceType, ghostLayer, traceTool);
    }

    get id() {
        return 45;
    }
}
