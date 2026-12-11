import {AbstractTool, Haptics, Mobile, LAYER_SURFACE} from "@spup/sdk/client";
import {isWithinWireRange} from "../common/constants.js";
import {WireLinkMessage, WireUnlinkMessage} from "../common/messages.js";
import {WIRE_TOOL_TEXTURE} from "./objectArt.js";

/**
 * Two-click wiring, toggle semantics: tap a wireable endpoint, then tap a second one — an
 * existing wire between them is removed, otherwise one is added. Tapping the selection again
 * clears it; so does empty ground, except on mobile, where the crosshair aims and a miss keeps
 * the selection.
 */
export class WireTool extends AbstractTool {

    /**
     * @param {Client} client
     * @param {WireDrawLayer} wireLayer
     */
    constructor(client, wireLayer) {
        super(client.session);
        this._client = client;
        this._cache = client.objects;
        this._placementFeedbackLayer = client.placementFeedbackLayer;
        this._wireLayer = wireLayer;
        this._selectedId = null;
    }

    get label() {
        return "Wire";
    }

    get id() {
        return 31;
    }

    get textureName() {
        return WIRE_TOOL_TEXTURE;
    }

    get statusText() {
        if (this._selectedId === null) {
            return "Wire: select a pole or device";
        }
        return "Wire: select the other end";
    }

    onTap(tileX, tileY) {
        const entry = this._cache.getObjectAtOrNull(tileX, tileY, LAYER_SURFACE);
        if (entry === null || !WireTool._isEntryWireable(entry)) {
            if (!Mobile.isEnabled) {
                this._select(null);
            }
            return;
        }
        if (entry.id === this._selectedId) {
            this._select(null);
            return;
        }
        if (this._selectedId === null) {
            this._select(entry.id);
            return;
        }
        const selected = this._cache.get(this._selectedId);
        if (selected === null) {
            this._select(entry.id);
            return;
        }
        if (!this._isInRange(selected, entry)) {
            return;
        }
        if (this._hasWire(selected, entry)) {
            this.session.sendMessage(new WireUnlinkMessage(selected.id, entry.id));
        } else {
            this.session.sendMessage(new WireLinkMessage(selected.id, entry.id));
        }
        Haptics.tap();
        this._select(null);
    }

    onDragStart(tileX, tileY) {
    }

    /**
     * No-op: wires place by tap only.
     * @returns {void}
     */
    onDragTile(tileX, tileY, direction) {
    }

    onTileEnter(tileX, tileY) {
        this._showPreview(tileX, tileY);
        const entry = this._cache.getObjectAtOrNull(tileX, tileY, LAYER_SURFACE);
        const tile = [{x: tileX, y: tileY}];
        if (entry === null) {
            this._placementFeedbackLayer.show({blocked: [], overwrite: [], clear: [], shouldShowTarget: true});
            return;
        }
        if (this._isEntryActionable(entry)) {
            this._placementFeedbackLayer.show({blocked: [], overwrite: [], clear: tile, shouldShowTarget: true});
        } else {
            this._placementFeedbackLayer.show({blocked: tile, overwrite: [], clear: [], shouldShowTarget: true});
        }
    }

    onTileExit(tileX, tileY) {
        this._placementFeedbackLayer.clear();
    }

    onDeactivate() {
        this._select(null);
        this._placementFeedbackLayer.clear();
    }

    /**
     * Whether the entry can carry a wire.
     * @private
     * @param {CacheEntry} entry
     * @returns {boolean}
     */
    static _isEntryWireable(entry) {
        return entry.data.type.wireAnchor !== null;
    }

    /**
     * @private
     * @param {CacheEntry} a
     * @param {CacheEntry} b
     * @returns {boolean}
     */
    _isInRange(a, b) {
        return isWithinWireRange(a.tileX, a.tileY, b.tileX, b.tileY);
    }

    /**
     * Whether a wire already runs between the endpoints, off the synced client state.
     * @private
     * @param {CacheEntry} a
     * @param {CacheEntry} b
     * @returns {boolean}
     */
    _hasWire(a, b) {
        return this._wireLayer.hasEdge(a.id, b.id);
    }

    /**
     * @private
     * @param {number|null} id
     * @returns {void}
     */
    _select(id) {
        this._selectedId = id;
        if (id === null) {
            this._wireLayer.clearPreview();
            return;
        }
        Haptics.tap();
        const selected = this._cache.get(id);
        if (selected !== null) {
            this._wireLayer.showPreview(selected, null);
        }
    }

    /**
     * Points the in-progress wire at the hovered endpoint, or lets it follow the pointer.
     * @private
     * @param {number} tileX
     * @param {number} tileY
     * @returns {void}
     */
    _showPreview(tileX, tileY) {
        if (this._selectedId === null) {
            return;
        }
        const selected = this._cache.get(this._selectedId);
        if (selected === null) {
            this._select(null);
            return;
        }
        const entry = this._cache.getObjectAtOrNull(tileX, tileY, LAYER_SURFACE);
        let snap = null;
        if (entry !== null && entry.id !== selected.id && WireTool._isEntryWireable(entry)) {
            snap = entry;
        }
        this._wireLayer.showPreview(selected, snap);
    }

    /**
     * Whether tapping the entry advances the flow: an endpoint always selects; with a selection,
     * a pairable partner must also be in range.
     * @private
     * @param {CacheEntry} entry
     * @returns {boolean}
     */
    _isEntryActionable(entry) {
        if (!WireTool._isEntryWireable(entry)) {
            return false;
        }
        if (this._selectedId === null || entry.id === this._selectedId) {
            return true;
        }
        const selected = this._cache.get(this._selectedId);
        if (selected === null) {
            return true;
        }
        return this._isInRange(selected, entry);
    }
}
