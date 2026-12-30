import {LAYER_SURFACE, Direction} from "@/common/constants.js";
import {ObjectGeometries} from "@/common/ObjectGeometry.js";
import {StaticBehavior} from "@/common/behaviors/StaticBehavior.js";
import {rotate} from "@/common/util.js";

// From a tile's center to its edge, in tiles.
const HALF_TILE = 0.5;

/**
 * @typedef {Object} BodyFill
 * @property {number} color
 * @property {number} fraction - how far up the body the fill reaches, in [0, 1]
 */

export class PortDefinition {
    /**
     * @param {string} name
     * @param [vec] {Vec|null} the edge the port sits on, for an UP-facing object: `x`/`y` offset
     *     in tiles from the origin (top-left) tile, UP being -y, and `direction` the flow across it.
     *     The edge is "flow entering tile (x, y) going direction", so a back input is
     *     {0, 0, UP} and a front output {0, -1, UP}; `engine.portFor` rotates it by the placement.
     *     null for an internal port.
     * @param [render] {boolean} the engine draws this output port's resting item, and the object's
     *     insert/sync events carry its ref (getRenderedPortEids, in outputPorts order); off for a
     *     virtual port or one the behavior draws itself
     * @param [fluid] {boolean} a fluid port: pipes connect to it, an item conveyor never does; the
     *     behavior claims it with `engine.ports.markFluid` on spawn (a pipe only ever delivers into a
     *     port `engine.ports.isFluidClaimed` answers true for)
     */
    constructor(name, vec=null, render=true, fluid=false) {
        this.name = name;
        this.render = render;
        this.fluid = fluid;
        if (vec !== null) {
            this.x = vec.x;
            this.y = vec.y;
            this.direction = vec.direction;
        } else {
            this.x = null;
            this.y = null;
            this.direction = null;
        }
    }
}

/**
 * The tile a signal trace must lie on to join an object to a logic network, for an UP-facing
 * object, in tiles from its origin (top-left) tile.
 */
export class SignalPinDefinition {

    /**
     * @param {number} x
     * @param {number} y
     */
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }
}

export class RecipeByproduct {

    /**
     * A recipe's chance-driven secondary output, landing in the object type's second output port.
     * @param {number} itemTypeId
     * @param {number} chance in [0, 1], rolled once per craft via a deterministic per-craft seed
     */
    constructor(itemTypeId, chance) {
        this.itemTypeId = itemTypeId;
        this.chance = chance;
    }
}

export class RecipeDefinition {

    /**
     * One recipe: a consumed input set mapping to an output item. A processor consumes one item type
     * per input port; an extractor consumes exactly one resource type (its sole input).
     * @param {number[]} inputs
     * @param {number} output
     * @param {RecipeByproduct} [byproduct] a chance-driven secondary output alongside the main one
     */
    constructor(inputs, output, byproduct=null) {
        this.inputs = inputs;
        this.output = output;
        this.byproduct = byproduct;
    }
}

export class PlacementRule {

    /**
     * How an object type may be placed.
     * @param {object} [config]
     * @param {boolean} [config.shouldReplaceSameKind] - placing over a same-kind conveyor lane overwrites it
     * @param {boolean} [config.shouldAdvanceOnPlace] - center-lock advances one tile after placing;
     *     off for one-off objects
     * @param {boolean} [config.isOnResourcePatch] - every footprint tile must lie on a resource patch
     * @param {boolean} [config.shouldDragToPlace] - dragging lays one placement per tile entered
     * @param {boolean} [config.isConveyor] - the type is a straight surface lane an aligned
     *     placement may overwrite
     * @param {boolean} [config.isCopyable] - a copy takes the object into a blueprint; off for
     *     one the sim spawns from another placement
     * @param {boolean} [config.shouldSnapToSite] - its mod picks the site nearest the cursor and the
     *     facing there
     */
    constructor({
        shouldReplaceSameKind = false,
        shouldAdvanceOnPlace = true,
        isOnResourcePatch = false,
        shouldDragToPlace = false,
        isConveyor = false,
        isCopyable = true,
        shouldSnapToSite = false,
    } = {}) {
        this.shouldReplaceSameKind = shouldReplaceSameKind;
        this.shouldAdvanceOnPlace = shouldAdvanceOnPlace;
        this.isOnResourcePatch = isOnResourcePatch;
        this.shouldDragToPlace = shouldDragToPlace;
        this.isConveyor = isConveyor;
        this.isCopyable = isCopyable;
        this.shouldSnapToSite = shouldSnapToSite;
    }
}

// What a transport type carries, for adjacency rules.
export const CONVEYS_ITEM = 1;
export const CONVEYS_FLUID = 2;

/**
 * Whether two objects whose ports meet on one edge connect there: a fluid port never connects to
 * an object conveying items.
 * @param {PortDefinition} port
 * @param {ObjectType} type
 * @param {PortDefinition} otherPort
 * @param {ObjectType} otherType
 * @returns {boolean}
 */
export function isPortConnecting(port, type, otherPort, otherType) {
    const isFluidToItems = port.fluid && otherType.conveys === CONVEYS_ITEM;
    const isItemsToFluid = otherPort.fluid && type.conveys === CONVEYS_ITEM;
    return !isFluidToItems && !isItemsToFluid;
}

/**
 * An alternate symbol a type draws in some state: the same body, with pads on only some ports.
 */
export class SymbolVariantDefinition {

    /**
     * @param {string} name
     * @param {string[]} portNames the ports whose pads it draws
     */
    constructor(name, portNames) {
        this.name = name;
        this.portNames = portNames;
    }
}

export class ObjectType {

    /**
     * The entity blueprint for one placeable object: its geometry/ports (read by engine and client),
     * its sim behavior (a component+system bundle), and its placement/menu rules.
     * @param {object} config
     * @param config.name {string} the object type name (unique across the loadout)
     * @param [config.inputPorts] {PortDefinition[]}
     * @param [config.outputPorts] {PortDefinition[]}
     * @param [config.internalPorts] {PortDefinition[]}
     * @param config.geometry {string} a named geometry (key of ObjectGeometries, e.g. "1x1", "1x2")
     * @param [config.mapColor] {ThemedColor|null} map-mode tile color; null uses the shared default
     * @param [config.overworldVisible] {boolean} whether the overworld bake includes this type's
     *     tiles; off for buried objects
     * @param [config.drawLayerIndex] {number} z-level of the type's derived draw layer (ground
     *     cover like roads sits lower so figures walk over it)
     * @param [config.directional] {boolean} whether placement facing matters; a non-directional
     *     type always spawns facing UP and its tool ignores rotation
     * @param [config.label] {string|null} the placement tool's label
     * @param [config.behavior] {AbstractBehavior} the sim behavior; defaults to StaticBehavior
     *     (a bare spawn-managed entity)
     * @param [config.placement] {PlacementRule}
     * @param [config.inspectable] {boolean} wires the sim inspect path; also the client's default
     *     tap action when `tapAction` is left null
     * @param [config.tapAction] {function(entry: CacheEntry, session: AbstractSession, client: Client): void|null}
     *     the left-click (tool-less) action on a placed instance of this type; derived from
     *     `inspectable` when null
     * @param [config.bespokeClient] {boolean} the type's client mod brings its own layers/tools,
     *     so no derived client bundle is built
     * @param [config.toolId] {number|null} hand-authored stable identity for this type's derived
     *     placement tool (see AbstractTool#id); required unless bespokeClient, or the type never
     *     reaches Client._buildBundles (a sim-only test fixture)
     * @param [config.toolSection] {string|null} the toolbar section its tool sits in, required with
     *     a toolId; mods naming the same section share it
     * @param [config.conveys] {number|null} what this transport carries (CONVEYS_ITEM/CONVEYS_FLUID);
     *     null for non-transport types
     * @param [config.signalPin] {SignalPinDefinition|null} where a signal trace joins it to a logic
     *     network; null for a type outside logic
     * @param [config.initialPlacementLimit] {number|null} how many a player may have placed before
     *     bonuses; null for an unlimited type
     * @param [config.limitedType] {ObjectType|null} the type whose limit this one counts toward,
     *     for a variant of it
     * @param [config.shouldRouteItemsThroughCenter] {boolean} items entering it glide to its
     *     footprint's center, and items leaving start there
     */
    constructor({
        name,
        inputPorts=[],
        outputPorts=[],
        internalPorts=[],
        geometry,
        mapColor=null,
        overworldVisible=true,
        drawLayerIndex=20,
        directional=true,
        label=null,
        behavior=undefined,
        placement=undefined,
        inspectable=false,
        tapAction=null,
        bespokeClient=false,
        toolId=null,
        toolSection=null,
        conveys=null,
        signalPin=null,
        initialPlacementLimit=null,
        limitedType=null,
        shouldRouteItemsThroughCenter=false,
    }) {
        if (ObjectGeometries[geometry] === undefined) {
            throw new Error(`Unknown object geometry "${geometry}"`);
        }
        if (toolId !== null && toolSection === null) {
            throw new Error(`${name} has a tool but no toolSection`);
        }
        this.name = name;
        this.inputPorts = inputPorts;
        this.outputPorts = outputPorts;
        this.internalPorts = internalPorts;
        // The named geometry; the `geometry` getter resolves it to the ObjectGeometry.
        this.geometryName = geometry;
        this.mapColor = mapColor;
        this.overworldVisible = overworldVisible;
        this.drawLayerIndex = drawLayerIndex;
        this.directional = directional;
        this.label = label;
        // The position layer this object sits on. Objects on different layers coexist on a tile.
        this.positionLayer = LAYER_SURFACE;
        if (behavior === undefined) {
            this.behavior = new StaticBehavior();
        } else {
            this.behavior = behavior;
        }
        this.behavior._attachType(this);
        if (placement === undefined) {
            this.placement = new PlacementRule();
        } else {
            this.placement = placement;
        }
        this.bespokeClient = bespokeClient;
        this.toolId = toolId;
        this.toolSection = toolSection;
        this.conveys = conveys;
        this.signalPin = signalPin;
        this.initialPlacementLimit = initialPlacementLimit;
        this.limitedType = initialPlacementLimit === null ? limitedType : this;
        this.shouldRouteItemsThroughCenter = shouldRouteItemsThroughCenter;
        this.inspectable = inspectable;
        if (tapAction !== null) {
            this.tapAction = tapAction;
        } else if (inspectable) {
            this.tapAction = (entry, session, client) => client.inspectObject(entry.id);
        } else {
            this.tapAction = null;
        }
        // Stable numeric identity assigned at ModRegistry.freeze() (registration order); the wire
        // carries it and the client cache keys off this type.
        this._objectTypeId = null;
    }

    /**
     * @returns {number}
     */
    get objectTypeId() {
        if (this._objectTypeId === null) {
            throw new Error(`ObjectType "${this.name}" has no objectTypeId; freeze the ModRegistry first`);
        }
        return this._objectTypeId;
    }

    /**
     * Called by ModRegistry.freeze(). Loadouts share ObjectType instances, so the newest freeze owns
     * the number; a registry that outlives another loadout's freeze takes its own back through
     * ModRegistry.claimTypeIds().
     * @param {number} objectTypeId
     * @returns {void}
     */
    _assignObjectTypeId(objectTypeId) {
        this._objectTypeId = objectTypeId;
    }

    /**
     * The texture the client draws this type with: its tool icon, and its art wherever it stands
     * unless getTextureNameAt picks another.
     * @returns {string}
     */
    get textureName() {
        return `object/${this.name}`;
    }

    /**
     * The tile an object placed at (tileX, tileY) facing `direction` takes its signal from, or null
     * for a type outside logic.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {Point|null}
     */
    getSignalPinAt(tileX, tileY, direction) {
        if (this.signalPin === null) {
            return null;
        }
        const rotated = rotate({x: this.signalPin.x, y: this.signalPin.y, direction: Direction.UP}, direction);
        return {x: tileX + rotated.x, y: tileY + rotated.y};
    }

    /**
     * Client hook: the texture this type draws with at (tileX, tileY), facing UP, among the objects
     * standing around it; shape- and state-dependent art overrides this.
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {ObjectClientEntry|null} data - a placed instance's synced state; null for a ghost
     * @returns {string}
     */
    getTextureNameAt(objects, tileX, tileY, direction, data) {
        const variant = this.getSymbolVariantOrNull(data);
        if (variant === null) {
            return this.textureName;
        }
        return this.getTextureNameBySymbolVariant(variant);
    }

    /**
     * @param {SymbolVariantDefinition} variant
     * @returns {string} the texture this type draws the variant with
     */
    getTextureNameBySymbolVariant(variant) {
        return `${this.textureName}/${variant.name}`;
    }

    /**
     * Client hook: every symbol variant getSymbolVariantOrNull can pick, each drawn at startup.
     * @returns {SymbolVariantDefinition[]}
     */
    get symbolVariants() {
        return [];
    }

    /**
     * Client hook: the symbol variant a placed instance draws, or null for the full symbol.
     * @param {ObjectClientEntry|null} data - null for a ghost
     * @returns {SymbolVariantDefinition|null}
     */
    getSymbolVariantOrNull(data) {
        return null;
    }

    /**
     * Client hook: the sides a line-drawn type runs to from the tile's center, which its map line
     * traces; null for a type drawn as a box.
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {ObjectClientEntry|null} data
     * @returns {Direction[]|null}
     */
    getLineSidesAt(objects, tileX, tileY, direction, data) {
        return null;
    }

    /**
     * Client hook: the polylines a line-drawn type draws, which its hover follows, in tiles from the
     * origin tile's center; null for a type drawn as a box.
     * @param {ObjectsView} objects
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @param {ObjectClientEntry|null} data
     * @returns {Point[][]|null}
     */
    getLinePathsAt(objects, tileX, tileY, direction, data) {
        const sides = this.getLineSidesAt(objects, tileX, tileY, direction, data);
        if (sides === null) {
            return null;
        }
        const center = {x: 0, y: 0};
        if (sides.length === 0) {
            return [[center]];
        }
        return sides.map(side => [center, {x: Direction.dx(side) * HALF_TILE, y: Direction.dy(side) * HALF_TILE}]);
    }

    /**
     * Client hook: the objects a line-drawn one runs through as one line, which its hover draws bold.
     * @param {ObjectsView} objects
     * @param {CacheEntry} entry
     * @returns {CacheEntry[]}
     */
    collectLineEntries(objects, entry) {
        return [entry];
    }

    /**
     * Client hook: how far the symbol's body fills, and in what color; null for an unfilled body.
     * @param {ObjectClientEntry} data
     * @returns {BodyFill|null}
     */
    getBodyFillOrNull(data) {
        return null;
    }

    /**
     * Client hook: a bespoke draw layer for this type; null selects the derived ObjectDrawLayer.
     * @param {Client} client
     * @returns {AbstractDrawLayer|null}
     */
    createDrawLayer(client) {
        return null;
    }

    /**
     * Client hook: a bespoke placement ghost; null selects the derived ObjectGhostLayer.
     * @param {Client} client
     * @returns {AbstractDrawLayer|null}
     */
    createGhostLayer(client) {
        return null;
    }

    /**
     * The geometry (tiles/corner/isSpanningChunks) for this object's named size.
     * @returns {ObjectGeometry}
     */
    get geometry() {
        return ObjectGeometries[this.geometryName];
    }

    /**
     * The cells an object of this type covers at (tileX, tileY) facing `direction`, each with its
     * position layer.
     * @param {number} tileX
     * @param {number} tileY
     * @param {Direction} direction
     * @returns {{x: number, y: number, layer: string}[]}
     */
    getFootprintAt(tileX, tileY, direction) {
        return this.getPositionLayerTilesByDirection(direction).flatMap(group =>
            group.cells.map(cell => ({x: tileX + cell.x, y: tileY + cell.y, layer: group.layer})));
    }

    /**
     * The tiles this object occupies per layer facing `direction`: `{layer, cells}` entries, its
     * geometry body on each of its behavior's layers. Used by both positionLayer lookups (existing
     * objects) and the placement overlap check (the new object), so placement is symmetric.
     * @param {Direction} direction
     * @returns {{layer: string, cells: {x: number, y: number}[]}[]}
     */
    getPositionLayerTilesByDirection(direction) {
        const cells = this.geometry.getTilesByDirection(direction);
        return this.behavior.getPositionLayersByDirection(direction).map(layer => ({layer, cells}));
    }

    /**
     * Whether the sim may have swapped this type for `type` since it was placed.
     * @param {ObjectType} type
     * @returns {boolean}
     */
    isInterchangeableWith(type) {
        return type === this;
    }

    /**
     * The `portKind` ports a surface neighbor can connect to (for the client's connection
     * rendering / adjacency). The default is all of them; objects that bury a port
     * override this.
     * @param {("inputPorts"|"outputPorts")} portKind
     * @returns {PortDefinition[]}
     */
    getSurfacePortsByKind(portKind) {
        return this[portKind];
    }
}
