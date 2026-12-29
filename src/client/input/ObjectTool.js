import {AbstractTool} from "@/client/input/AbstractTool.js";
import {Direction} from "@/common/constants.js";
import {DeleteObjectMessage, CreateObjectMessage} from "@/common/CoreMessages.js";
import Haptics from "@/client/Haptics.js";
import {Blueprint, BlueprintEntry} from "@/common/Blueprint.js";
import {BlockedPlacementEntry} from "@/client/state/ToolPreviewCache.js";
import {evaluatePlacement} from "@/client/input/placementEvaluation.js";
import {getIconTextureNameByType} from "@/client/schematic/objectSymbols.js";
import {ObjectClientEntry, ObjectPreviewEntry} from "@/client/state/ObjectsState.js";

/**
 * Tap-to-place tool: drops one object over its geometry, overwriting an aligned conveyor lane (and
 * optionally its own type), with orientation + center-lock. Placement knobs come from the type's
 * PlacementRule; `shouldDragToPlace` adds drag-to-lay, one placement per tile entered. Belt's drag-to-lay
 * tools are bespoke.
 */
export class ObjectTool extends AbstractTool {

    /**
     * @param {Client} client
     * @param {ObjectType} type - the object type placed (its objectTypeId on the message, its placement
     *     rule for the overwrite/advance knobs)
     * @param {ObjectGhostLayer} ghostLayer
     */
    constructor(client, type, ghostLayer) {
        super(client.session);
        if (type.toolId === null) {
            throw new Error(`Object type "${type.name}" has no toolId`);
        }
        this._client = client;
        this._cache = client.objects;
        this._type = type;
        this._ghostLayer = ghostLayer;
        this._advanceOnPlace = type.placement.shouldAdvanceOnPlace;
        this._dragToPlace = type.placement.shouldDragToPlace;
        this._placementFeedbackLayer = client.placementFeedbackLayer;
        // A non-directional type keeps _rotation null: rotate() no-ops, the rotate buttons hide
        // (orientable), and placement always faces UP. A snapping type faces the way its site does.
        const isTurnable = type.directional && !type.placement.shouldSnapToSite;
        this._rotation = isTurnable ? client.toolRotation : null;
        this._active = false;
        // Cache-listener unsubscribes, held only while active.
        this._unsubscribes = [];
        // The floating ghost calls back to repaint the placement feedback as it snaps.
        this._ghostLayer.setFollowCursor((baseX, baseY, direction) => this._previewFollow(baseX, baseY, direction));
        if (type.placement.shouldSnapToSite) {
            this._ghostLayer.setSiteLookup((x, y) => client.getSnappedPlacementOrNull(type, x, y));
        }
    }

    get label() {
        return this._type.label;
    }

    get toolSection() {
        return this._type.toolSection;
    }

    get id() {
        return this._type.toolId;
    }

    /**
     * The type's symbol icon, or its whole art for a type drawn without one.
     * @returns {string}
     */
    get textureName() {
        return getIconTextureNameByType(this._client.textureCache, this._type);
    }

    get remainingPlacements() {
        if (this._type.initialPlacementLimit === null) {
            return null;
        }
        return this._client.cache.view("placementLimits").getRemainingByTypeId(this._type.objectTypeId);
    }

    onTap(tileX, tileY) {
        // Snap and evaluate synchronously from the live cursor/rotation, so a tap never trusts a
        // ticker-stale preview.
        const placement = this._ghostLayer.getPlacementOrNull(this._placementDirection());
        if (placement === null) {
            return;
        }
        const blockedReason = this._placeAt(placement.tileX, placement.tileY, placement.direction);
        if (blockedReason !== null) {
            this._client.drawPlacementBlockedReason(placement.tileX, placement.tileY, blockedReason);
            return;
        }
        if (this._client.centerLock.enabled && this._advanceOnPlace) {
            // Advances the center-lock crosshair one tile so consecutive taps lay a line.
            this._client.centerLock.advance(tileX, tileY, placement.direction);
        }
    }

    /**
     * Places the object at the base tile facing `direction`, deleting its overwrites first.
     * @private
     * @returns {string|null} why it did not place, null when it did
     */
    _placeAt(baseX, baseY, direction) {
        const result = evaluatePlacement(this._client, this._type, baseX, baseY, direction);
        if (result.blockedReason !== null) {
            return result.blockedReason;
        }
        if (result.isAlreadyPlaced) {
            return null;
        }
        const overwritten = result.overwriteIds.map(id => this._client.objects.get(id));
        for (const id of result.overwriteIds) {
            this.session.sendMessage(new DeleteObjectMessage(id));
        }
        this.session.sendMessage(new CreateObjectMessage(this._type.objectTypeId, baseX, baseY, direction));
        this._client.undo.add(new Blueprint([new BlueprintEntry(this._type.objectTypeId, baseX, baseY, direction)]), overwritten);
        Haptics.tap();
        // Re-evaluate next frame so the just-placed tile now reads as occupied.
        this._ghostLayer.invalidateSnap();
        return null;
    }

    /**
     * Repaints the placement feedback (green target where it lands) as the ghost snaps. Returns
     * whether it's blocked as a whole, for the ghost tint.
     * @private
     * @returns {boolean}
     */
    _previewFollow(baseX, baseY, direction) {
        const result = evaluatePlacement(this._client, this._type, baseX, baseY, direction);
        const isBlocked = result.blockedReason !== null;
        const isBlockedAsWhole = result.overwriteCells.length + result.clearCells.length === 0;
        let targetCells = result.clearCells;
        if (isBlocked) {
            targetCells = [];
        }
        this._placementFeedbackLayer.show({
            blocked: result.blockedCells,
            overwrite: result.overwriteCells,
            clear: targetCells,
            shouldShowTarget: true,
        });
        const entry = new ObjectPreviewEntry(0, baseX, baseY, new ObjectClientEntry(this._type, direction));
        if (isBlocked) {
            let outsideTiles = result.blockedOutsideCells;
            if (isBlockedAsWhole) {
                outsideTiles = null;
            }
            this._cache.clearPreview();
            this._client.toolPreview.setBlockedPlacement(new BlockedPlacementEntry(entry, outsideTiles));
        } else if (result.isAlreadyPlaced) {
            this._clearPreview();
        } else {
            this._client.toolPreview.setBlockedPlacement(null);
            this._cache.setPreview([entry], result.overwriteIds);
        }
        return isBlockedAsWhole;
    }

    /**
     * @private
     * @returns {void}
     */
    _clearPreview() {
        this._cache.clearPreview();
        this._client.toolPreview.setBlockedPlacement(null);
    }

    onActivate() {
        this._active = true;
        if (this._type.initialPlacementLimit !== null) {
            // A count or bonus landing re-tints the resting ghost.
            this._unsubscribes.push(this._client.cache.subscribe("placementLimits.countByTypeId", () => this._ghostLayer.invalidateSnap()));
            this._unsubscribes.push(this._client.cache.subscribe("placementLimits.bonusTypeIds", () => this._ghostLayer.invalidateSnap()));
        }
    }

    onDeactivate() {
        this._active = false;
        this._clearPreview();
        for (const unsubscribe of this._unsubscribes) {
            unsubscribe();
        }
        this._unsubscribes = [];
    }

    onTileEnter(tileX, tileY) {
        this._showGhost(tileX, tileY, this._placementDirection());
    }

    /**
     * The facing a placement uses: the shared rotation, or UP for a type that is not turned by hand.
     * @private
     * @returns {Direction}
     */
    _placementDirection() {
        if (this._rotation !== null) {
            return this._rotation.direction;
        }
        return Direction.UP;
    }

    onTileExit(tileX, tileY) {
        this._clearPreview();
        this._ghostLayer.clear();
        this._placementFeedbackLayer.clear();
    }

    onDragStart(tileX, tileY) {
        // The pressed tile gets its placement before the first step, so a dragged run starts under
        // the press.
        this._dragPlace(tileX, tileY);
    }

    onDragTile(tileX, tileY, direction) {
        // The step direction is ignored: placement keeps the tool facing.
        this._dragPlace(tileX, tileY);
    }

    /**
     * Lays one placement at a dragged-over tile, when the type opts into drag-to-lay. A tile already
     * holding this type is left untouched.
     * @private
     */
    _dragPlace(tileX, tileY) {
        if (!this._dragToPlace) {
            return;
        }
        const occupant = this._cache.getObjectAtOrNull(tileX, tileY, this._type.positionLayer);
        if (occupant !== null && occupant.data.type === this._type) {
            return;
        }
        this._placeAt(tileX, tileY, this._placementDirection());
    }

    /**
     * Draws the ghost (tinted red when it is blocked as a whole) and the per-tile geometry feedback
     * (blocked red, overwrite blue, clear green target).
     * @private
     */
    _showGhost(tileX, tileY, direction) {
        // The ghost floats onto its target (cursor, or screen center in center-lock): just (re)create
        // the sprite; the layer pins it and drives the snapped feedback via _previewFollow each frame.
        this._ghostLayer.showGhost(tileX, tileY, direction, false);
    }
}
