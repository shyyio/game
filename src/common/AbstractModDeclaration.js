import {NotImplementedError} from "@/common/error.js";

/**
 * The pure-data part of a mod, shared by sim and client: the object types it adds, the classes it
 * sends over the wire, and its texture contributions. Bespoke behavior lives in the optional sim
 * part (AbstractSimMod) and client part (AbstractClientMod), bundled by a ModPackage.
 */
export class AbstractModDeclaration {

    /**
     * The mod's display name.
     * @abstract
     * @returns {string}
     */
    get name() {
        throw new NotImplementedError();
    }

    /**
     * The placeable object types this mod adds; registration order across the loadout assigns
     * each its objectTypeId at ModRegistry.freeze().
     * @returns {ObjectType[]}
     */
    get objectTypes() {
        return [];
    }

    /**
     * Message/event classes this mod sends over the wire (each with a static wireFields map).
     * @returns {Function[]}
     */
    get wireClasses() {
        return [];
    }

    /**
     * Item categories with their item types; same-name categories merge across the loadout
     * and item types must be unique across it.
     * @returns {ItemCategory[]}
     */
    get items() {
        return [];
    }

    /**
     * Payload numbers that are fluids: a fluid resting in a rendered port draws no item sprite.
     * @returns {number[]}
     */
    get fluidTypes() {
        return [];
    }

    /**
     * Per-key player-setting configs this mod adds; keys must be unique across the loadout.
     * @returns {PlayerSettingEntry[]}
     */
    get playerSettingEntries() {
        return [];
    }

    /**
     * Rebindable keyboard actions this mod adds; each registers a client-writable player setting
     * under its own key, unique across the loadout.
     * @returns {KeybindingEntry[]}
     */
    get keybindingEntries() {
        return [];
    }

    /**
     * Terrain noise channels this mod samples; registration order across the loadout assigns each
     * its channelId at ModRegistry.freeze(). Names must be unique across the loadout.
     * @returns {NoiseChannel[]}
     */
    get noiseChannels() {
        return [];
    }

    /**
     * Terrain biomes this mod adds, tested in registration order (first match wins); the loadout's
     * last biome must be unconditional. Names must be unique across the loadout.
     * @returns {Biome[]}
     */
    get biomes() {
        return [];
    }

    /**
     * Resources whose patches this mod scatters over the terrain, tested in registration order
     * (first match wins). Names must be unique across the loadout.
     * @returns {ResourceType[]}
     */
    get resourceTypes() {
        return [];
    }

    /**
     * Item types this mod adds to the market's tradable catalog; item types must be unique across
     * the loadout.
     * @returns {MarketListingEntry[]}
     */
    get marketListings() {
        return [];
    }

    /**
     * Ways this mod raises a player's placement limits; registration order across the loadout
     * assigns each its bonusTypeId at ModRegistry.freeze(). Names must be unique across the loadout.
     * @returns {PlacementLimitBonusType[]}
     */
    get placementLimitBonuses() {
        return [];
    }

    /**
     * Logic key -> its UI metadata for this mod's device behaviors; keys must be unique across the
     * loadout.
     * @returns {Object.<number, LogicKeyEntry>}
     */
    get logicKeys() {
        return {};
    }

    /**
     * Metrics types this mod opens to GLOBAL-scope queries; metrics types must be unique across
     * the loadout.
     * @returns {MetricsGlobalQueryEntry[]}
     */
    get metricsGlobalQueries() {
        return [];
    }
}
