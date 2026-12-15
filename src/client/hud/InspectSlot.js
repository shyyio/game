import {Container, Sprite} from "pixi.js";
import {fitIcon} from "@/client/layers/pixiUtils.js";
import {slotSprite} from "@/client/hud/slotFrame.js";
import {WELL_TINT, MUTED_TEXT} from "@/client/Theme.js";

export const SLOT_SIZE = 46;
const ITEM_INSET = 6;
// An item the machine holds but that is not resting in the port.
const ABSENT_ALPHA = 0.6;

/**
 * One inspect item slot: frame plus item icon, dimmed while the item is not in the port.
 * Persistent — {@link InspectSlot#setItem} mutates it, so a per-tick snapshot never rebuilds it.
 */
export class InspectSlot extends Container {

    /**
     * @param {TextureCache} textureCache
     * @param {ItemRegistry} items
     * @param {SlotTooltip} tooltip - raised while the pointer rests on this slot
     */
    constructor(textureCache, items, tooltip) {
        super();
        this._textureCache = textureCache;
        this._items = items;
        this._item = 0;
        this._isPresent = false;

        this._isHovered = false;
        this._frame = this._buildFrame();
        this.addChild(this._frame);

        this._icon = new Sprite();
        this._icon.visible = false;
        this.addChild(this._icon);

        this.eventMode = "static";
        this.on("pointerenter", () => {
            tooltip.setTarget(this);
            this._setHovered(true);
        });
        this.on("pointerleave", () => {
            tooltip.clearTarget(this);
            this._setHovered(false);
        });
    }

    /**
     * @returns {number} the item shown (0 = empty)
     */
    get item() {
        return this._item;
    }

    /**
     * @returns {string|null} the held item's name, null while the slot is empty
     */
    get itemName() {
        if (this._item === 0) {
            return null;
        }
        return this._items.getItemTypeOrDefaultByTypeId(this._item).name;
    }

    /**
     * Shows an item (0 = empty); the presence drives the icon opacity.
     * @param {number} item
     * @param {boolean} isPresent - whether the item is resting in the port
     * @returns {void}
     */
    setItem(item, isPresent) {
        if (item === this._item && isPresent === this._isPresent) {
            return;
        }
        this._item = item;
        this._isPresent = isPresent;
        this._resync();
    }

    /**
     * Repaints for the current theme.
     * @returns {void}
     */
    restyle() {
        this._rebuildFrame();
    }

    /**
     * @private
     * @param {boolean} isHovered
     * @returns {void}
     */
    _setHovered(isHovered) {
        this._isHovered = isHovered;
        this._rebuildFrame();
    }

    /**
     * @private
     * @returns {void}
     */
    _rebuildFrame() {
        this._frame.destroy({children: true});
        this._frame = this._buildFrame();
        this.addChildAt(this._frame, 0);
    }

    /**
     * The slot, lit while hovered.
     * @private
     * @returns {Container}
     */
    _buildFrame() {
        if (this._isHovered) {
            return slotSprite(SLOT_SIZE, SLOT_SIZE, WELL_TINT, MUTED_TEXT);
        }
        return slotSprite(SLOT_SIZE, SLOT_SIZE);
    }

    /**
     * @returns {void}
     * @private
     */
    _resync() {
        if (this._item === 0) {
            this._icon.visible = false;
            return;
        }
        const definition = this._items.getItemTypeOrDefaultByTypeId(this._item);
        this._icon.texture = this._textureCache.get(definition.textureName);
        fitIcon(this._icon, SLOT_SIZE, ITEM_INSET);
        this._icon.visible = true;
        if (this._isPresent) {
            this._icon.alpha = 1;
        } else {
            this._icon.alpha = ABSENT_ALPHA;
        }
    }
}
