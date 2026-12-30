import {JoinedLineSelectionTool} from "@spup/sdk/client";
import {PipeType} from "../common/objectTypes.js";

// Shows around a full pipe's wash.
const HALO_WIDTH = 46;

/**
 * Holds selected pipes.
 */
export class PipeSelectionTool extends JoinedLineSelectionTool {

    /**
     * @param {Client} client
     * @param {JoinedLineGhostLayer} ghostLayer
     * @param {PipeTool} pipeTool
     */
    constructor(client, ghostLayer, pipeTool) {
        super(client, PipeType, ghostLayer, pipeTool);
    }

    get haloWidth() {
        return HALO_WIDTH;
    }

    get id() {
        return 44;
    }
}
