import {CORE_PLAYER_SETTING_ENTRIES, PlayerSettingEntry} from "@/common/PlayerSettingEntry.js";
import {CORE_KEYBINDING_ENTRIES} from "@/common/KeybindingEntry.js";
import {BINDABLE_KEYS} from "@/common/bindableKeys.js";
import {FrozenSet} from "@/common/FrozenSet.js";
import {LOGIC_KEY_ENABLED, LOGIC_KEY_PROCESSING} from "@/common/constants.js";
import {LogicKeyEntry, LogicKeyStateEntry} from "@/common/LogicKeys.js";
import {ItemRegistry} from "@/common/ItemRegistry.js";
import {ItemCategory} from "@/common/ItemCategory.js";
import {CORE_NOISE_CHANNELS} from "@/common/Terrain.js";

// Terrain bakes store one byte per tile.
const BIOME_LIMIT = 255;

// Logic keys the engine's own behaviors expose; mods add theirs via declaration.logicKeys.
const CORE_LOGIC_KEYS = {
    [LOGIC_KEY_ENABLED]: new LogicKeyEntry("Enabled", [
        new LogicKeyStateEntry(1, "Enable", "is enabled"),
        new LogicKeyStateEntry(0, "Disable", "is disabled"),
    ], "Enabled state"),
    [LOGIC_KEY_PROCESSING]: new LogicKeyEntry("Processing", [
        new LogicKeyStateEntry(1, null, "is processing"),
        new LogicKeyStateEntry(0, null, "is idle"),
    ], "Processing state"),
};

/**
 * The declarative register of loaded mods. Mods are registered as ModPackages, then freeze()
 * assigns every object type its positional objectTypeId exactly once; every accessor throws before the
 * freeze, and register throws after it, so the lifecycle is: register loadout, freeze, build the
 * engine/client on the frozen registry.
 */
export class ModRegistry {

    constructor() {
        /**
         * @type {ModPackage[]}
         */
        this._packages = [];
        this._frozen = false;
        this._objectTypes = [];
        this._objectTypeById = new Map();
        /** @type {Map<string, ObjectType>} */
        this._objectTypeByName = new Map();
        /**
         * @type {ObjectType[]}
         */
        this._limitedObjectTypes = [];
        // Aggregates computed once at freeze; the getters are on per-event hot paths.
        this._wireClasses = [];
        this._simMods = [];
        this._clientMods = [];
        this._textureAtlases = [];
        /**
         * @type {ItemRegistry}
         */
        this._items = new ItemRegistry();
        /**
         * @type {ItemCategory[]}
         */
        this._itemCategories = [];
        /**
         * @type {Set<number>}
         */
        this._fluidTypes = new Set();
        /**
         * @type {Map<number, PlayerSettingEntry>}
         */
        this._playerSettingEntries = new Map();

        /**
         * @type {KeybindingEntry[]}
         */
        this._keybindingEntries = [];
        /**
         * @type {Map<number, KeybindingEntry>}
         */
        this._keybindingEntriesByPlayerSettingKey = new Map();
        /**
         * @type {NoiseChannel[]}
         */
        this._noiseChannels = [];
        /**
         * @type {Biome[]}
         */
        this._biomes = [];
        /**
         * @type {ResourceType[]}
         */
        this._resourceTypes = [];
        /**
         * @type {MarketListingEntry[]}
         */
        this._marketListings = [];
        /**
         * @type {PlacementLimitBonusType[]}
         */
        this._placementLimitBonuses = [];
        /**
         * @type {Map<number, MetricsGlobalQueryEntry>}
         */
        this._metricsGlobalQueries = new Map();
        /**
         * @type {Map<number, LogicKeyEntry>}
         */
        this._logicKeyEntries = new Map();
    }

    /**
     * @param {ModPackage} pkg
     * @returns {void}
     */
    register(pkg) {
        if (this._frozen) {
            throw new Error("ModRegistry is frozen; register every mod before freeze()");
        }
        this._packages.push(pkg);
    }

    /**
     * Assigns each object type its positional objectTypeId (registration order across the loadout) and
     * validates the loadout; the registry is immutable afterward.
     * @returns {void}
     */
    freeze() {
        if (this._frozen) {
            throw new Error("ModRegistry.freeze() called twice");
        }
        this._frozen = true;

        this._assertUniqueModNames();
        this._assignObjectTypeIds();
        this._assignWireIds();
        this._collectModParts();
        this._collectPlayerSettings();
        this._collectNoiseChannels();
        this._collectBiomes();
        this._collectResourceTypes();
        this._collectLogicKeys();
        this._collectMarketListings();
        this._collectPlacementLimitBonuses();
        this._collectMetricsQueries();
        // Handed out as they are; only the biomes stay mutable, replaced in place by setBiomes.
        for (const list of [this._objectTypes, this._limitedObjectTypes, this._wireClasses, this._simMods, this._clientMods, this._textureAtlases, this._itemCategories, this._noiseChannels, this._resourceTypes, this._marketListings, this._placementLimitBonuses]) {
            Object.freeze(list);
        }
        this._fluidTypes = new FrozenSet(this._fluidTypes);
    }

    /**
     * Re-stamps this registry's positional objectTypeIds onto its object types. Loadouts share ObjectType
     * instances, so freezing another one over them leaves those numbers meaning the other loadout;
     * a world that outlives such a freeze takes its own back with this.
     * @returns {void}
     */
    claimTypeIds() {
        for (const [objectTypeId, type] of this._objectTypeById) {
            type._assignObjectTypeId(objectTypeId);
        }
    }

    /**
     * Rejects a loadout that lists the same mod twice.
     * @private
     * @returns {void}
     */
    _assertUniqueModNames() {
        const modNames = new Set();
        for (const pkg of this._packages) {
            const name = pkg.declaration.name;
            // One name is one mod: the same mod registered twice collides on everything it declares,
            // and reports it as whichever of those collisions is checked first.
            if (modNames.has(name)) {
                throw new Error(`Mod "${name}" is in this loadout twice`);
            }
            modNames.add(name);
        }
    }

    /**
     * Assigns each object type its positional objectTypeId, in loadout order.
     * @private
     * @returns {void}
     */
    _assignObjectTypeIds() {
        for (const pkg of this._packages) {
            for (const type of pkg.declaration.objectTypes) {
                if (this._objectTypeByName.has(type.name)) {
                    throw new Error(`Duplicate object type "${type.name}"`);
                }
                this._objectTypeByName.set(type.name, type);
                type._assignObjectTypeId(this._objectTypes.length);
                this._objectTypeById.set(this._objectTypes.length, type);
                this._objectTypes.push(type);
                if (type.initialPlacementLimit !== null) {
                    this._limitedObjectTypes.push(type);
                }
            }
        }
    }

    /**
     * Collects the loadout's wire classes, in loadout order.
     * @private
     * @returns {void}
     */
    _assignWireIds() {
        const wireClasses = new Set();
        for (const pkg of this._packages) {
            for (const cls of pkg.declaration.wireClasses) {
                if (wireClasses.has(cls)) {
                    throw new Error(`Duplicate wire class "${cls.name}"`);
                }
                wireClasses.add(cls);
                this._wireClasses.push(cls);
            }
        }
    }

    /**
     * Collects each package's sim and client parts, its atlases, items, and fluid types.
     * @private
     * @returns {void}
     */
    _collectModParts() {
        for (const pkg of this._packages) {
            if (pkg.sim !== null) {
                this._simMods.push(pkg.sim);
            }
            if (pkg.client !== null) {
                this._clientMods.push(pkg.client);
                for (const atlas of pkg.client.textureAtlases()) {
                    this._textureAtlases.push(atlas);
                }
            }
            for (const category of pkg.declaration.items) {
                for (const [itemTypeId, definition] of Object.entries(category.items)) {
                    this._items.register(Number(itemTypeId), definition);
                }
            }
            for (const fluidType of pkg.declaration.fluidTypes) {
                this._fluidTypes.add(fluidType);
            }
        }
        this._itemCategories = ItemCategory.merge(this._packages.flatMap(pkg => pkg.declaration.items));
    }

    /**
     * Collects the core player setting entries, then each mod's, then the setting every core and
     * mod keybinding stores its key in.
     * @private
     * @returns {void}
     */
    _collectPlayerSettings() {
        for (const entry of CORE_PLAYER_SETTING_ENTRIES) {
            this._playerSettingEntries.set(entry.key, entry);
        }
        for (const pkg of this._packages) {
            for (const entry of pkg.declaration.playerSettingEntries) {
                if (this._playerSettingEntries.has(entry.key)) {
                    throw new Error(`Duplicate player setting key ${entry.key}`);
                }
                this._playerSettingEntries.set(entry.key, entry);
            }
        }
        this._keybindingEntries = CORE_KEYBINDING_ENTRIES.concat(this._packages.flatMap(pkg => pkg.declaration.keybindingEntries));
        for (const entry of this._keybindingEntries) {
            if (this._playerSettingEntries.has(entry.playerSettingKey)) {
                throw new Error(`Duplicate player setting key ${entry.playerSettingKey}`);
            }
            this._playerSettingEntries.set(entry.playerSettingKey, new PlayerSettingEntry(entry.playerSettingKey, true, BINDABLE_KEYS.length));
            this._keybindingEntriesByPlayerSettingKey.set(entry.playerSettingKey, entry);
        }
    }

    /**
     * Assigns each noise channel its channelId, core channels first.
     * @private
     * @returns {void}
     */
    _collectNoiseChannels() {
        const channelNames = new Set();
        for (const channel of CORE_NOISE_CHANNELS) {
            channelNames.add(channel.name);
            channel._assignChannelId(this._noiseChannels.length);
            this._noiseChannels.push(channel);
        }
        for (const pkg of this._packages) {
            for (const channel of pkg.declaration.noiseChannels) {
                if (channelNames.has(channel.name)) {
                    throw new Error(`Duplicate noise channel "${channel.name}"`);
                }
                channelNames.add(channel.name);
                channel._assignChannelId(this._noiseChannels.length);
                this._noiseChannels.push(channel);
            }
        }
    }

    /**
     * Validates the declared biomes, then assigns each its biomeId.
     * @private
     * @returns {void}
     */
    _collectBiomes() {
        const declaredBiomes = this._packages.flatMap(pkg => pkg.declaration.biomes);
        this._validateBiomes(declaredBiomes);
        for (const biome of declaredBiomes) {
            biome._assignBiomeId(this._biomes.length);
            this._biomes.push(biome);
        }
    }

    /**
     * Validates each declared resource type, then assigns it its resourceTypeId.
     * @private
     * @returns {void}
     */
    _collectResourceTypes() {
        const names = new Set();
        for (const pkg of this._packages) {
            for (const resourceType of pkg.declaration.resourceTypes) {
                if (names.has(resourceType.name)) {
                    throw new Error(`Duplicate resource type "${resourceType.name}"`);
                }
                for (const range of resourceType.ranges) {
                    if (!this._noiseChannels.includes(range.channel)) {
                        throw new Error(`Resource type "${resourceType.name}" ranges over undeclared noise channel "${range.channel.name}"`);
                    }
                }
                names.add(resourceType.name);
                resourceType._assignResourceTypeId(this._resourceTypes.length);
                this._resourceTypes.push(resourceType);
            }
        }
    }

    /**
     * Collects the core logic keys, then each mod's.
     * @private
     * @returns {void}
     */
    _collectLogicKeys() {
        for (const [key, entry] of Object.entries(CORE_LOGIC_KEYS)) {
            this._logicKeyEntries.set(Number(key), entry);
        }
        for (const pkg of this._packages) {
            for (const [key, entry] of Object.entries(pkg.declaration.logicKeys)) {
                if (this._logicKeyEntries.has(Number(key))) {
                    throw new Error(`Duplicate logic key ${key}`);
                }
                this._logicKeyEntries.set(Number(key), entry);
            }
        }
    }

    /**
     * Collects the market listings, at most one per item type.
     * @private
     * @returns {void}
     */
    _collectMarketListings() {
        const listedItemTypeIds = new Set();
        for (const pkg of this._packages) {
            for (const entry of pkg.declaration.marketListings) {
                if (listedItemTypeIds.has(entry.itemTypeId)) {
                    throw new Error(`Duplicate market listing for item type ${entry.itemTypeId}`);
                }
                listedItemTypeIds.add(entry.itemTypeId);
                this._marketListings.push(entry);
            }
        }
    }

    /**
     * Assigns each placement limit bonus its bonusTypeId and resolves its object type.
     * @private
     * @returns {void}
     */
    _collectPlacementLimitBonuses() {
        const typeIdsByName = new Map(this._objectTypes.map(type => [type.name, type.objectTypeId]));
        const bonusNames = new Set();
        for (const pkg of this._packages) {
            for (const bonus of pkg.declaration.placementLimitBonuses) {
                if (bonusNames.has(bonus.name)) {
                    throw new Error(`Duplicate placement limit bonus "${bonus.name}"`);
                }
                const objectTypeId = typeIdsByName.get(bonus.objectTypeName);
                if (objectTypeId === undefined) {
                    throw new Error(`Placement limit bonus "${bonus.name}" names undeclared object type "${bonus.objectTypeName}"`);
                }
                bonusNames.add(bonus.name);
                bonus._assignTypeIds(this._placementLimitBonuses.length, objectTypeId);
                this._placementLimitBonuses.push(bonus);
            }
        }
    }

    /**
     * Collects the global metrics queries, at most one per metrics type.
     * @private
     * @returns {void}
     */
    _collectMetricsQueries() {
        for (const pkg of this._packages) {
            for (const entry of pkg.declaration.metricsGlobalQueries) {
                if (this._metricsGlobalQueries.has(entry.metricsType)) {
                    throw new Error(`Duplicate metrics global query for type ${entry.metricsType}`);
                }
                this._metricsGlobalQueries.set(entry.metricsType, entry);
            }
        }
    }

    /**
     * @private
     * @returns {void}
     */
    _assertFrozen() {
        if (!this._frozen) {
            throw new Error("ModRegistry not frozen; call freeze() after registering the loadout");
        }
    }

    /**
     * The loaded mods' display names, in registration order.
     * @returns {string[]}
     */
    get modNames() {
        this._assertFrozen();
        return this._packages.map(pkg => pkg.declaration.name);
    }

    /**
     * Every object type across the loadout, in objectTypeId order.
     * @returns {ObjectType[]}
     */
    get objectTypes() {
        this._assertFrozen();
        return this._objectTypes;
    }

    /**
     * The object types with a placement limit, in objectTypeId order; the order own-count syncs
     * are zipped against.
     * @returns {ObjectType[]}
     */
    get limitedObjectTypes() {
        this._assertFrozen();
        return this._limitedObjectTypes;
    }

    /**
     * A logic key's UI metadata; throws on an unknown key.
     * @param {number} key
     * @returns {LogicKeyEntry}
     */
    getLogicKeyEntryByKey(key) {
        this._assertFrozen();
        const entry = this._logicKeyEntries.get(key);
        if (entry === undefined) {
            throw new Error(`Unknown logic key ${key}`);
        }
        return entry;
    }

    /**
     * Whether a logic key is registered. For validating untrusted wire input before it reaches
     * the throwing accessors.
     * @param {number} key
     * @returns {boolean}
     */
    hasLogicKey(key) {
        this._assertFrozen();
        return this._logicKeyEntries.has(key);
    }

    /**
     * The player-visible name of a logic key; throws on an unknown key.
     * @param {number} key
     * @returns {string}
     */
    getLogicKeyNameByKey(key) {
        return this.getLogicKeyEntryByKey(key).name;
    }

    /**
     * The object type with the given objectTypeId; throws on an unknown id.
     * @param {number} objectTypeId
     * @returns {ObjectType}
     */
    getObjectTypeByTypeId(objectTypeId) {
        this._assertFrozen();
        const type = this._objectTypeById.get(objectTypeId);
        if (type === undefined) {
            throw new Error(`Unknown object objectTypeId ${objectTypeId}`);
        }
        return type;
    }

    /**
     * @param {string} name
     * @returns {boolean}
     */
    hasObjectTypeByName(name) {
        this._assertFrozen();
        return this._objectTypeByName.has(name);
    }

    /**
     * The object type with the given name; throws on an unknown name.
     * @param {string} name
     * @returns {ObjectType}
     */
    getObjectTypeByName(name) {
        this._assertFrozen();
        const type = this._objectTypeByName.get(name);
        if (type === undefined) {
            throw new Error(`Unknown object type "${name}"`);
        }
        return type;
    }

    /**
     * Wire classes contributed by all mods, in load order.
     * @returns {Function[]}
     */
    get wireClasses() {
        this._assertFrozen();
        return this._wireClasses;
    }

    /**
     * @returns {AbstractSimMod[]}
     */
    get simMods() {
        this._assertFrozen();
        return this._simMods;
    }

    /**
     * @returns {AbstractClientMod[]}
     */
    get clientMods() {
        this._assertFrozen();
        return this._clientMods;
    }

    /**
     * Every atlas the loadout's client parts ship, in registration order.
     * @returns {TextureAtlas[]}
     */
    get textureAtlases() {
        this._assertFrozen();
        return this._textureAtlases;
    }

    /**
     * The item types merged across all mods.
     * @returns {ItemRegistry}
     */
    get items() {
        this._assertFrozen();
        return this._items;
    }

    /**
     * Every item category across the loadout, merged and sorted by name.
     * @returns {ItemCategory[]}
     */
    get itemCategories() {
        this._assertFrozen();
        return this._itemCategories;
    }

    /**
     * Fluid payload numbers, merged across all mods.
     * @returns {FrozenSet<number>}
     */
    get fluidTypes() {
        this._assertFrozen();
        return this._fluidTypes;
    }

    /**
     * Every rebindable keyboard action, the engine's first then the loadout's.
     * @returns {KeybindingEntry[]}
     */
    get keybindingEntries() {
        this._assertFrozen();
        return this._keybindingEntries;
    }

    /**
     * @param {number} playerSettingKey
     * @returns {KeybindingEntry|null} null for a setting no keybinding stores its key in
     */
    getKeybindingEntryByPlayerSettingKeyOrNull(playerSettingKey) {
        this._assertFrozen();
        const found = this._keybindingEntriesByPlayerSettingKey.get(playerSettingKey);
        if (found === undefined) {
            return null;
        }
        return found;
    }

    /**
     * The player-setting entry for a key, or undefined for an unregistered key (a client write
     * to one is dropped).
     * @param {number} key
     * @returns {PlayerSettingEntry|null}
     */
    getPlayerSettingEntryByKeyOrNull(key) {
        this._assertFrozen();
        const found = this._playerSettingEntries.get(key);
        if (found === undefined) {
            return null;
        }
        return found;
    }

    /**
     * Every noise channel, the engine's first then the loadout's, in channelId order.
     * @returns {NoiseChannel[]}
     */
    get noiseChannels() {
        this._assertFrozen();
        return this._noiseChannels;
    }

    /**
     * Every biome across the loadout, in biomeId order.
     * @returns {Biome[]}
     */
    get biomes() {
        this._assertFrozen();
        return this._biomes;
    }

    /**
     * Every resource type across the loadout, in resourceTypeId order.
     * @returns {ResourceType[]}
     */
    get resourceTypes() {
        this._assertFrozen();
        return this._resourceTypes;
    }

    /**
     * Replaces the loadout's biome set and renumbers it, for a client tuning terrain live. The array
     * itself is mutated in place, so every holder of {@link biomes} (the Terrain, the ground layers)
     * sees the new set without being rebuilt. The invariants freeze checks apply here too.
     * @param {Biome[]} biomes in the order they are tested; the last must be unconditional
     * @returns {void}
     */
    setBiomes(biomes) {
        this._assertFrozen();
        this._validateBiomes(biomes);
        this._biomes.length = 0;
        for (const [index, biome] of biomes.entries()) {
            biome._renumber(index);
            this._biomes.push(biome);
        }
    }

    /**
     * @private
     * @param {Biome[]} biomes
     * @returns {void}
     * @throws {Error} on a duplicate name, an unknown channel, too many biomes, or a conditional last
     */
    _validateBiomes(biomes) {
        const names = new Set();
        for (const biome of biomes) {
            if (names.has(biome.name)) {
                throw new Error(`Duplicate biome "${biome.name}"`);
            }
            for (const range of biome.ranges) {
                if (!this._noiseChannels.includes(range.channel)) {
                    throw new Error(`Biome "${biome.name}" ranges over undeclared noise channel "${range.channel.name}"`);
                }
            }
            names.add(biome.name);
        }
        if (biomes.length > BIOME_LIMIT) {
            throw new Error(`${biomes.length} biomes declared; a terrain bake holds at most ${BIOME_LIMIT}`);
        }
        if (biomes.length > 0 && biomes[biomes.length - 1].ranges.length > 0) {
            throw new Error(`Last biome "${biomes[biomes.length - 1].name}" must be unconditional (no ranges)`);
        }
    }

    /**
     * Every item type listed on the market, merged across all mods.
     * @returns {MarketListingEntry[]}
     */
    get marketListings() {
        this._assertFrozen();
        return this._marketListings;
    }

    /**
     * Every placement limit bonus across the loadout, in bonusTypeId order.
     * @returns {PlacementLimitBonusType[]}
     */
    get placementLimitBonuses() {
        this._assertFrozen();
        return this._placementLimitBonuses;
    }

    /**
     * @param {number} bonusTypeId
     * @returns {PlacementLimitBonusType}
     */
    getPlacementLimitBonusByTypeId(bonusTypeId) {
        this._assertFrozen();
        const bonus = this._placementLimitBonuses[bonusTypeId];
        if (bonus === undefined) {
            throw new Error(`Unknown placement limit bonusTypeId ${bonusTypeId}`);
        }
        return bonus;
    }

    /**
     * The GLOBAL-query declaration for a metrics type, or undefined for a private type (a GLOBAL
     * query for one fails validation).
     * @param {number} metricsType
     * @returns {MetricsGlobalQueryEntry|null}
     */
    getMetricsGlobalQueryByTypeOrNull(metricsType) {
        this._assertFrozen();
        const found = this._metricsGlobalQueries.get(metricsType);
        if (found === undefined) {
            return null;
        }
        return found;
    }
}
