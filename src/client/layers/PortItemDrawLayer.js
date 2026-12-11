import {AbstractDrawLayer} from "@/client/layers/AbstractDrawLayer.js";
import {Direction} from "@/common/constants.js";
import {rotate} from "@/common/util.js";
import {PortItemSetEvent, PortItemClearEvent} from "@/common/PortItemEvents.js";

// Item sprites resting in output ports share the item layer with lane items; their keys are
// namespaced from the lane item keys so the two can't collide.
export const PORT_SPRITE_KEY = portRef => `port:${portRef}`;
// Items handed into a center-routing object park under its id until one of its output ports takes them.
export const CENTER_HANDOFF_KEY = objectId => `center:${objectId}`;

/**
 * Where a port item rests: the port's tile, and the edge it entered over.
 * @typedef {Object} PortPlacement
 * @property {number} tileX
 * @property {number} tileY
 * @property {Direction} sourceDirection
 * @property {Point|null} origin - where a new item glides in from; null for its source edge
 * @property {string|null} handoffKey - where a new item's parked predecessor waits, if anywhere
 */

/**
 * Drives the ground item layer with the items resting in objects' output ports, from the
 * port-item events, with the render tile derived from the shared object index and the owning
 * object's PortDefinition.
 */
export class PortItemDrawLayer extends AbstractDrawLayer {

    /**
     * @param {ItemDrawLayer} itemLayer
     */
    constructor(itemLayer) {
        super();
        this._itemLayer = itemLayer;
    }

    get layerIndex() {
        // Draws nothing of its own; it drives the item layer, and sits with it.
        return 15;
    }

    get eventClasses() {
        return [PortItemSetEvent, PortItemClearEvent];
    }

    /**
     * Renders or clears a resting output port item; ignores ports not in the object index (a
     * lane's output port, which LaneItemDrawLayer draws).
     * @param {AbstractEvent} event
     * @returns {void}
     */
    onEvent(event) {
        const placement = this._getPlacementByPortRefOrNull(event.portRef);
        if (placement === null) {
            return;
        }
        if (event instanceof PortItemSetEvent) {
            this._itemLayer.moveItem({
                key: PORT_SPRITE_KEY(event.portRef),
                tileX: placement.tileX,
                tileY: placement.tileY,
                halfTile: true,
                sourceDirection: placement.sourceDirection,
                type: event.itemTypeId,
                birthTick: event.birthTick,
                origin: placement.origin,
                handoffKey: placement.handoffKey,
            });
        } else if (event.consumed === 1) {
            this._itemLayer.consumeItem(PORT_SPRITE_KEY(event.portRef), placement.sourceDirection);
        } else {
            this._itemLayer.removeItem(PORT_SPRITE_KEY(event.portRef));
        }
    }

    /**
     * Drops a removed object's resting output port items and the items parked inside it.
     * @param {CacheEntry} entry
     * @returns {void}
     */
    onCacheRemove(entry) {
        for (const portRef of Object.values(entry.ports)) {
            this._itemLayer.removeItem(PORT_SPRITE_KEY(portRef));
        }
        this._itemLayer.removeHandoffs(CENTER_HANDOFF_KEY(entry.id));
    }

    /**
     * @param {number} portRef
     * @returns {PortPlacement|null}
     * @private
     */
    _getPlacementByPortRefOrNull(portRef) {
        const entry = this.cache.getByPort(portRef);
        if (entry === null) {
            return null;
        }
        const portDef = entry.data.type.outputPorts.find(port => port.name === entry.portName(portRef));
        const world = rotate(portDef, entry.data.direction);
        let origin = null;
        let handoffKey = null;
        if (entry.data.type.shouldRouteItemsThroughCenter) {
            origin = entry.center;
            handoffKey = CENTER_HANDOFF_KEY(entry.id);
        }
        return {
            tileX: entry.tileX + world.x,
            tileY: entry.tileY + world.y,
            sourceDirection: Direction.invert(world.direction),
            origin,
            handoffKey,
        };
    }
}
