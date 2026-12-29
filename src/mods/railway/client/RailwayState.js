import {AbstractCacheWriter, schemaScalar} from "@spup/sdk/client";
import {StationSnapshotEvent} from "../common/events.js";
import {StationSnapshotRequestMessage} from "../common/messages.js";

export const RAILWAY_SCHEMA = {
    // objectRef of the station the config panel is open for, or null when closed.
    configTarget: schemaScalar(null),
    // The last StationSnapshotEvent, or null until the open station's arrives.
    snapshot: schemaScalar(null),
};

/**
 * Feeds the "railway" namespace: the station whose config panel is open, and its snapshot.
 */
export class RailwayWriter extends AbstractCacheWriter {

    /**
     * @param {ClientCache} state
     * @param {AbstractSession} session
     */
    constructor(state, session) {
        super(state);
        this._session = session;
    }

    /**
     * @param {AbstractEvent} event
     * @returns {void}
     */
    onEvent(event) {
        if (event instanceof StationSnapshotEvent && event.objectRef === this._state.get("railway.configTarget")) {
            this._state.set("railway.snapshot", event);
        }
    }

    /**
     * Opens the config panel for a placed station and asks for its snapshot.
     * @param {number} objectRef
     * @returns {void}
     */
    openConfig(objectRef) {
        this._state.set("railway.snapshot", null);
        this._state.set("railway.configTarget", objectRef);
        this._session.sendMessage(new StationSnapshotRequestMessage(objectRef));
    }

    /**
     * @returns {void}
     */
    closeConfig() {
        this._state.set("railway.configTarget", null);
    }
}
