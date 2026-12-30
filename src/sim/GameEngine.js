import {ResourcePatchIndex} from "@/common/ResourcePatchIndex.js";
import {WorldNoise} from "@/common/WorldNoise.js";
import {EMPTY, NO_EID} from "@/sim/AbstractComponent.js";
import {World} from "@/sim/World.js";
import {chunkKeyAt} from "@/common/util.js";
import {portAt} from "@/common/portGeometry.js";
import {PLAYER_REF_NONE} from "@/common/constants.js";
import {ListenerList} from "@/common/ListenerList.js";
import {CreateObjectMessage, DeleteObjectMessage} from "@/common/CoreMessages.js";
import {PlacedObjectIndex} from "@/sim/PlacedObjectIndex.js";
import {OverworldTileIndex} from "@/sim/OverworldTileIndex.js";
import {WorkerNetworkIndex} from "@/sim/WorkerNetworkIndex.js";
import {PlacementLimitIndex} from "@/sim/PlacementLimitIndex.js";
import {ComponentRegistry} from "@/sim/ComponentRegistry.js";
import {SpatialIndex} from "@/sim/SpatialIndex.js";
import {TransferResolver} from "@/sim/TransferResolver.js";
import {PortItemSync} from "@/sim/PortItemSync.js";
import {FieldSync} from "@/sim/FieldSync.js";
import {PortIndex} from "@/sim/PortIndex.js";
import {LaneIndex} from "@/sim/LaneIndex.js";
import {SnapshotSerializer} from "@/sim/SnapshotSerializer.js";
import {AbstractSystem} from "@/sim/AbstractSystem.js";
import {ChunkOwnerIndex} from "@/sim/ChunkOwnerIndex.js";


/**
 * @typedef {Object} EngineGlobals
 * @property {number} nextObjectRef
 * @property {number} clock
 * @property {number} seed
 */

/**
 * @typedef {Object} PlacedPort
 * @property {number} port the shared edge port's eid
 * @property {Point} tile where a rendered port's item is drawn
 */

/**
 * The simulation engine Game drives: the port-transfer core over typed-array component
 * storage, the position/port indexes, (de)serialization, and the mod host — each loaded sim mod
 * registers its ECS content (components, systems, message handlers, chunk-sync contributors) via
 * {@link AbstractSimMod#init}. Generic — it knows no specific content, so it imports nothing from
 * `mods/`.
 */
export class GameEngine {

    /**
     * @param {ModRegistry} [modRegistry] - mods whose init registers content
     */
    constructor(modRegistry=null) {
        this.modRegistry = modRegistry;
        this._initHostSlots();

        /**
         * Every component the loadout registers, and the entity operations over them.
         * @type {ComponentRegistry}
         */
        this.components = new ComponentRegistry(this);
        this._initPortState();
        this._initSpatialState();

        /**
         * The transport lanes items step along, and the items on them.
         * @type {LaneIndex}
         */
        this.lanes = new LaneIndex(this);
        this._initSaveState();
        this._initRenderSinks();

        this.transfers.resetTick();
    }

    /**
     * Nulls the collaborators, service map, and mod-registered hook lists that init fills in.
     * @private
     * @returns {void}
     */
    _initHostSlots() {
        /**
         * The generic entity host for derived object types; built in init when a registry is given.
         * @type {PlacedObjectIndex|null}
         */
        this.placed = null;

        /**
         * The hot-read overworld tile bake over the placed objects; built with the entity host.
         * @type {OverworldTileIndex|null}
         */
        this.overworldTiles = null;

        /**
         * Road-network worker allocation over the placed objects; built with the entity host.
         * @type {WorkerNetworkIndex|null}
         */
        this.workers = null;

        /**
         * Per-player placed counts and placement limits over the placed objects; built with the entity host.
         * @type {PlacementLimitIndex|null}
         */
        this.limits = null;

        // Provided service instances by their exported marker class (see provide/resolve).
        this._services = new Map();

        // Fluid payload numbers (drawn as fill levels, never as item sprites); filled from the
        // registry at init.
        this._fluidTypes = new Set();

        /**
         * Every registered system in registration order; the lifecycle hooks run in it.
         * @type {AbstractSystem[]}
         */
        this.systems = [];
        // How many applyMessage calls are running, one inside the other.
        this._messageDepth = 0;

        /**
         * The same systems sorted by order then registration; the tick phases run in it.
         * @type {AbstractSystem[]}
         */
        this.tickSystems = [];

        /**
         * Who owns each chunk and who may build there; the open world until a Game sets its claims.
         * @type {ChunkOwnerIndex}
         */
        this.chunkOwners = new ChunkOwnerIndex();

        /**
         * The resource patches extractors bind to; none until a Game sets the seeded ones.
         * @type {ResourcePatchIndex}
         */
        this.resourcePatches = new ResourcePatchIndex(new WorldNoise(0, []), []);

        /**
         * @type {World|null}
         */
        this.world = null;
    }

    /**
     * Defines the Port component and every column indexed by port eid.
     * @private
     * @returns {void}
     */
    _initPortState() {
        /**
         * The ports items flow through, and the shared edge index over them.
         * @type {PortIndex}
         */
        this.ports = new PortIndex(this);
        this.Port = this.ports.ports.store;

        /**
         * What the client is told about resting port items.
         * @type {PortItemSync}
         */
        this.portItems = new PortItemSync(this, this.ports.capacity);

        /**
         * The port-transfer protocol: submitted intents, this tick's resolutions, and the commit.
         * @type {TransferResolver}
         */
        this.transfers = new TransferResolver(this, this.ports.capacity);

        /**
         * What the client is told about behaviors' synced component fields.
         * @type {FieldSync}
         */
        this.sync = new FieldSync(this);

        this.ports.ports.growListener = capacity => this.ports.growColumns(capacity);
    }

    /**
     * Builds the spatial index: positions, layers, and the occupied cells over them.
     * @private
     * @returns {void}
     */
    _initSpatialState() {
        /**
         * Where things sit: the Position/Occupancy components and the cell index over them.
         * @type {SpatialIndex}
         */
        this.space = new SpatialIndex(this);
        this.Position = this.space.positions.store;
    }

    /**
     * Initializes the persisted globals and the serializer that carries them into a save.
     * @private
     * @returns {void}
     */
    _initSaveState() {
        // Global client-facing object ref, shared across all object types so ids never collide.
        this._nextObjectRef = 1;

        // Whole ticks elapsed, incremented once per tick.
        // A stable per-tick seed component for deterministic per-craft rolls (see MachineBehavior).
        this.clock = 0;

        // World seed for terrain generation; set by Game, restored from a save.
        this.seed = 0;

        // Flat global counters that survive a save; mods stash their own here.
        this.globals = {};

        /**
         * The save format: the whole world to a snapshot and back.
         * @type {SnapshotSerializer}
         */
        this.snapshots = new SnapshotSerializer(this);
    }

    /**
     * Initializes the event, metrics, and subscription sinks.
     * @private
     * @returns {void}
     */
    _initRenderSinks() {
        // Sink for domain events (placement/path/delete + port-item render deltas). Game broadcasts each
        // synchronously by chunk; tests install an EventCollector. Null until one is installed.
        this._eventSink = null;
        // Sink for metrics entries, delivered whether or not the chunk has a subscriber.
        this._metricsSink = null;
        // Sink for events addressed to one player's sessions. Null until one is installed.
        this._playerEventSink = null;
        /**
         * Notified (playerRef, itemTypeId, amount) when a producer's output is delivered.
         * @type {ListenerList}
         */
        this.itemProduced = new ListenerList();
        // Whether any session is subscribed to a chunk. Emitters skip building an event nobody receives; a
        // session that subscribes later gets the state through chunkSync, not the missed deltas.
        this._isChunkSubscribed = () => false;
        // Bumped whenever the answer `_isChunkSubscribed` gives could have changed, so a system caching
        // "is this thing subscribed" per entity can revalidate on an integer compare. Starts at 1,
        // leaving 0 as "never computed" for those caches.
        this._subscriptionGeneration = 1;
    }

    /**
     * Passes a domain event to the event sink.
     * @param {AbstractChunkRoutedEvent} event
     * @returns {void}
     */
    emitEvent(event) {
        if (this._eventSink !== null) {
            this._eventSink(event);
        }
    }

    /**
     * Sets the sink each emitted event is delivered to, and optionally the predicate deciding whether
     * a chunk has any subscriber; without one every chunk counts as subscribed.
     * @param {function(AbstractChunkRoutedEvent): void} sink
     * @param {function(number): boolean} [isChunkSubscribed]
     * @returns {void}
     */
    setEventSink(sink, isChunkSubscribed) {
        this._eventSink = sink;
        this._isChunkSubscribed = isChunkSubscribed === undefined ? () => true : isChunkSubscribed;
        this.invalidateSubscriptions();
    }

    /**
     * Passes an event addressed to one player to the player event sink; a no-op if none is installed.
     * @param {number} playerRef
     * @param {AbstractEvent} event
     * @returns {void}
     */
    emitPlayerEvent(playerRef, event) {
        if (this._playerEventSink !== null) {
            this._playerEventSink(playerRef, event);
        }
    }

    /**
     * @param {function(number, AbstractEvent): void} sink
     * @returns {void}
     */
    setPlayerEventSink(sink) {
        this._playerEventSink = sink;
    }

    /**
     * Passes a metrics entry to the metrics sink; a no-op if none is installed.
     * @param {MetricsEntryType} type
     * @param {number} playerRef PLAYER_REF_NONE when not player-scoped
     * @param {number} [category]
     * @param {number} [amount]
     * @param {number} [tag]
     * @returns {void}
     */
    emitMetrics(type, playerRef, category, amount, tag) {
        if (this._metricsSink !== null) {
            this._metricsSink(type, playerRef, category, amount, tag);
        }
    }

    /**
     * Sets the sink each emitted metrics entry is delivered to.
     * @param {function(number, number, number, number, number): void} sink
     * @returns {void}
     */
    setMetricsSink(sink) {
        this._metricsSink = sink;
    }

    /**
     * @param {ChunkOwnerIndex} chunkOwners
     * @returns {void}
     */
    setChunkOwners(chunkOwners) {
        if (!(chunkOwners instanceof ChunkOwnerIndex)) {
            throw new TypeError("chunk owners extend ChunkOwnerIndex");
        }
        this.chunkOwners = chunkOwners;
    }

    /**
     * @param {ResourcePatchIndex} resourcePatches
     * @returns {void}
     */
    setResourcePatches(resourcePatches) {
        this.resourcePatches = resourcePatches;
    }

    /**
     * Whether `playerRef` may modify `chunk`. Engine-originated messages (PLAYER_REF_NONE) are
     * trusted: their parent message already passed the gate.
     * @param {number} playerRef
     * @param {number} chunkKey
     * @returns {boolean}
     */
    canBuildIn(playerRef, chunkKey) {
        if (playerRef === PLAYER_REF_NONE) {
            return true;
        }
        return this.chunkOwners.canBuildIn(playerRef, chunkKey);
    }

    /**
     * Whether `playerRef` may change a placed object. Mod messages bypass the core placement gate, so
     * their handlers ask this themselves.
     * @param {number} playerRef
     * @param {number} eid
     * @returns {boolean}
     */
    canModifyObject(playerRef, eid) {
        return this.canBuildIn(playerRef, chunkKeyAt(this.Position.x[eid], this.Position.y[eid]));
    }

    /**
     * Marks every cached subscription answer stale. The owner of the subscriptions calls this whenever a
     * session's viewport changes, so the sim's per-entity caches recompute on their next check.
     * @returns {void}
     */
    invalidateSubscriptions() {
        this._subscriptionGeneration += 1;
    }

    /**
     * @returns {number} the current subscription generation; a cache stamped with it is still valid
     */
    get subscriptionGeneration() {
        return this._subscriptionGeneration;
    }

    /**
     * Whether an event about tile (x, y) would reach anyone. Emitters check this before building one.
     * @param {number} x
     * @param {number} y
     * @returns {boolean}
     */
    isTileSubscribed(x, y) {
        return this._isChunkSubscribed(chunkKeyAt(x, y));
    }

    /**
     * @returns {Promise<void>}
     */
    async init() {
        this.world = new World();
        this.components.bindAll();
        if (this.modRegistry !== null) {
            // The registry must be frozen (objectTypeIds assigned) before content wires up; the accessors
            // throw otherwise. The generic entity host installs every derived type's behavior first,
            // then bespoke sim mods register theirs.
            this._fluidTypes = this.modRegistry.fluidTypes;
            this.placed = new PlacedObjectIndex(this, this.modRegistry);
        }
        // After the host, so a chunk syncs its objects before the lanes over them, and a rebuild
        // binds every cell's ports before the lanes re-derive.
        this.registerSystem(this.lanes);
        if (this.modRegistry !== null) {
            this.placed.installBehaviors();
            this.overworldTiles = new OverworldTileIndex(this, this.placed);
            this.workers = new WorkerNetworkIndex(this, this.placed);
            this.limits = new PlacementLimitIndex(this, this.placed);
            for (const mod of this.modRegistry.simMods) {
                mod.init(this);
            }
        }
    }

    /**
     * Runs one whole tick: the resolver brackets SUBMIT_INTENTS and closes POST_RESOLVE, then the
     * engine emits what the clients are subscribed to.
     * @returns {void}
     */
    tick() {
        this.clock += 1;
        this.transfers.resetTick();
        for (const system of this.tickSystems) {
            system.submitIntents();
        }
        this.transfers.resolve();
        for (const system of this.tickSystems) {
            system.postResolve();
        }
        this.transfers.fillDestinations();
        this.portItems.emitPortItemBatch();
        this.sync.emitObjectFieldsBatch();
    }

    /**
     * Registers a system; the engine calls its hooks by name from here on.
     * @template {AbstractSystem} T
     * @param {T} system
     * @returns {T}
     */
    registerSystem(system) {
        if (!(system instanceof AbstractSystem)) {
            throw new TypeError("a system extends AbstractSystem");
        }
        this.systems.push(system);
        this.tickSystems = this.systems.slice().sort((a, b) => a.order - b.order);
        return system;
    }

    /**
     * @param {number} item
     * @returns {boolean} whether `item` is a declared fluid payload
     */
    isFluid(item) {
        return this._fluidTypes.has(item);
    }

    /**
     * The persisted globals as one flat object: the engine's own counters plus whatever mods stashed.
     * @returns {EngineGlobals}
     */
    saveGlobals() {
        return {nextObjectRef: this._nextObjectRef, clock: this.clock, seed: this.seed, ...this.globals};
    }

    /**
     * Restores what {@link saveGlobals} wrote; a pre-clock save reads as tick 0.
     * @param {object} globals
     * @returns {void}
     */
    restoreGlobals(globals) {
        this._nextObjectRef = globals.nextObjectRef;
        this.clock = globals.clock === undefined ? 0 : globals.clock;
        this.seed = globals.seed;
        for (const key of Object.keys(globals)) {
            if (key !== "nextObjectRef" && key !== "clock" && key !== "seed") {
                this.globals[key] = globals[key];
            }
        }
    }

    /**
     * Creates the next global client-facing object ref.
     * @returns {number}
     */
    createObjectRef() {
        const id = this._nextObjectRef;
        this._nextObjectRef += 1;
        return id;
    }

    /**
     * Whether every registered system allows spawning `type` at (x, y).
     * @param {ObjectType} type
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @returns {boolean}
     */
    isPlacementAllowed(type, x, y, direction) {
        return this.systems.every(system => system.isPlacementAllowed(type, x, y, direction));
    }

    /**
     * @param {number} eid
     * @param {number} objectRef
     * @returns {void}
     */
    notifySpawn(eid, objectRef) {
        for (const system of this.systems) {
            system.onSpawn(eid, objectRef);
        }
    }

    /**
     * @param {number} eid
     * @param {number} objectRef
     * @returns {void}
     */
    notifyDespawn(eid, objectRef) {
        for (const system of this.systems) {
            system.onDespawn(eid, objectRef);
        }
    }

    /**
     * @param {number} chunkKey
     * @returns {void}
     */
    notifyChunkChanged(chunkKey) {
        for (const system of this.systems) {
            system.onChunkChanged(chunkKey);
        }
    }

    /**
     * Provides a service instance under its exported marker class, for cross-mod + test access.
     * @template T
     * @param {Function} key - the service's marker class
     * @param {T} instance
     * @returns {T} the instance
     */
    provide(key, instance) {
        if (this._services.has(key)) {
            throw new Error(`Service "${key.name}" already provided`);
        }
        this._services.set(key, instance);
        return instance;
    }

    /**
     * The service provided under `key`; throws when no provider registered it.
     * @template T
     * @param {{new(...args: *): T}} key - the service's marker class
     * @returns {T}
     */
    resolve(key) {
        const instance = this._services.get(key);
        if (instance === undefined) {
            throw new Error(`No provider for service "${key.name}"`);
        }
        return instance;
    }

    /**
     * The current inspect snapshot for an object, or null if no module owns that client id.
     * @param {number} objectRef
     * @returns {InspectHeartbeatEvent|null}
     */
    inspectSnapshot(objectRef) {
        for (const system of this.systems) {
            const snapshot = system.inspect(objectRef);
            if (snapshot !== null) {
                return snapshot;
            }
        }
        return null;
    }

    /**
     * @param {AbstractMessage} message
     * @param {number} [playerRef] - the acting player; PLAYER_REF_NONE for engine-originated messages
     * @returns {boolean}
     */
    applyMessage(message, playerRef = PLAYER_REF_NONE) {
        this._messageDepth += 1;
        let handled;
        try {
            handled = this._applyNestedMessage(message, playerRef);
        } finally {
            this._messageDepth -= 1;
        }
        if (this._messageDepth === 0) {
            for (const system of this.systems) {
                system.onMessageApplied();
            }
        }
        return handled;
    }

    /**
     * @private
     * @param {AbstractMessage} message
     * @param {number} playerRef
     * @returns {boolean}
     */
    _applyNestedMessage(message, playerRef) {
        // Both ownership gates live here, above every create/delete handler (bespoke ones too).
        if (message instanceof CreateObjectMessage
            && !this.canBuildIn(playerRef, chunkKeyAt(message.x, message.y))) {
            return true;
        }
        let handled;
        if (message instanceof DeleteObjectMessage) {
            // Gate before untrack: a rejection after it would leave the object half-deleted.
            if (!this._isDeleteAllowed(message.objectRef, playerRef)) {
                return true;
            }
            this.untrack(message.objectRef);
            handled = this._dispatchMessage(message, playerRef);
            // A delete (and any belt relink it triggered) can strand ports; destroy them now.
            this.ports.collectUnreferenced();
        } else {
            handled = this._dispatchMessage(message, playerRef);
        }
        if (this.workers !== null) {
            this.workers.rebuildDirtyAllocation();
        }
        return handled;
    }

    /**
     * Deletes every placed object of a type, as the engine rather than a player: no ownership gate.
     * @param {number} objectTypeId
     * @returns {number} how many were deleted
     */
    removeObjectsOfType(objectTypeId) {
        const eids = this.placed.getEidsByTypeId(objectTypeId);
        for (const eid of eids) {
            const message = new DeleteObjectMessage(this.placed.getObjectRefByEid(eid));
            this.untrack(message.objectRef);
            this._dispatchMessage(message, PLAYER_REF_NONE);
        }
        this.ports.collectUnreferenced();
        return eids.length;
    }

    /**
     * @private
     * @param {AbstractMessage} message
     * @param {number} playerRef
     * @returns {boolean} whether a system handled it
     */
    _dispatchMessage(message, playerRef) {
        return this.systems.some(system => system.dispatchMessage(message, playerRef));
    }

    /**
     * Whether `playerRef` may delete the object; unknown ids pass through to the handlers.
     * @private
     * @param {number} objectRef
     * @param {number} playerRef
     * @returns {boolean}
     */
    _isDeleteAllowed(objectRef, playerRef) {
        if (this.placed === null) {
            return true;
        }
        const eid = this.placed.getEidByObjectRefOrNull(objectRef);
        if (eid === null) {
            return true;
        }
        return this.canModifyObject(playerRef, eid);
    }

    /**
     * @param {number} chunkKey
     * @returns {object[]}
     */
    chunkSync(chunkKey) {
        const events = [];
        for (const system of this.systems) {
            for (const event of system.chunkSync(chunkKey)) {
                events.push(event);
            }
        }
        // After the systems: the client patches synced fields onto, and resolves a port item
        // against, the object/path the contributors' events just recreated.
        for (const event of this.sync.chunkSync(chunkKey)) {
            events.push(event);
        }
        const portItemBatch = this.portItems.chunkSync(chunkKey);
        if (portItemBatch !== null) {
            events.push(portItemBatch);
        }
        return events;
    }

    /**
     * The existing shared edge port for a PortDefinition on an object placed with its origin tile
     * at (x, y) facing `direction`: the definition's UP-frame offset and flow direction rotated by
     * the placement. `tile` is the tile the flow enters, which is where a rendered port's item is
     * drawn.
     * @param {PortDefinition} port
     * @param {number} x
     * @param {number} y
     * @param {Direction} direction
     * @returns {PlacedPort}
     */
    getPlacedPortAt(port, x, y, direction) {
        const placed = portAt(port, x, y, direction);
        const tile = {x: placed.x, y: placed.y};
        return {port: this.ports.getPortEidAt(placed.x, placed.y, placed.direction), tile};
    }

    /**
     * Occupies a placed object's footprint, tagged with its client id so a delete destroys it.
     * @param {number} objectRef
     * @param {{x:number, y:number, layer:string}[]} footprint
     * @returns {void}
     */
    track(objectRef, footprint) {
        this.space.occupy(footprint, objectRef);
    }

    /**
     * Destroys a deleted object's footprint.
     * @param {number} objectRef
     * @returns {void}
     */
    untrack(objectRef) {
        this.space.destroyOwnerCells(objectRef);
    }
}
