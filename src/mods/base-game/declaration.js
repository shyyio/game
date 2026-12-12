import {AbstractModDeclaration, MarketListingEntry, ItemType, ItemAgeFrameEntry, ItemCategory} from "@spup/sdk";
import {ExtractorType, MACHINE_TYPES} from "./common/objectTypes.js";
import {RESOURCE_TYPES} from "./common/resourceTypes.js";
import {
    ITEM_TYPE_WATER,
    ITEM_TYPE_SOUL,
    ITEM_TYPE_CABBAGE_SEED,
    ITEM_TYPE_CABBAGE,
    ITEM_TYPE_MUSHROOM_SPORE,
    ITEM_TYPE_MUSHROOM,
    ITEM_TYPE_NUTRIENT_SLOP,
    ITEM_TYPE_CREATURE,
    ITEM_TYPE_ADRENOCHROME,
    ITEM_TYPE_BASIC_POTION_BASE,
    ITEM_TYPE_OVERLOAD_MIX,
    ITEM_TYPE_IRON_ORE,
    ITEM_TYPE_COAL,
    ITEM_TYPE_COKE,
    ITEM_TYPE_OXYGEN,
    ITEM_TYPE_RAW_STEEL,
    ITEM_TYPE_STEEL_PARTS,
    ITEM_TYPE_SAND,
    ITEM_TYPE_GLASS,
    ITEM_TYPE_EMPTY_SYRINGE,
    ITEM_TYPE_STIMPACK,
    ITEM_TYPE_WASTE,
    NPC_PRICE_CABBAGE_SEED,
    NPC_PRICE_MUSHROOM_SPORE,
} from "./common/constants.js";
import {NOISE_CHANNELS, BIOMES} from "./common/terrain.js";

// Raw steel leaves the furnace glowing and cools over seven ticks to the plain glyph color.
const RAW_STEEL_COOLING = [
    new ItemAgeFrameEntry(0xE02010, 0),
    new ItemAgeFrameEntry(0xF07818, 3),
    new ItemAgeFrameEntry(0xB89020, 5),
    new ItemAgeFrameEntry(0x840084, 7),
];

/**
 * The real game content: the whole production chain, from primary extraction through the
 * Biotech (food/adrenochrome/potion) and Industry (steel/glass) chains to the final Stimpack assembly.
 */
export class BaseGameDeclaration extends AbstractModDeclaration {

    /**
     * @returns {string}
     */
    get name() {
        return "BaseGame";
    }

    get objectTypes() {
        return [ExtractorType, ...MACHINE_TYPES];
    }

    get resourceTypes() {
        return RESOURCE_TYPES;
    }

    get items() {
        return [
            new ItemCategory("Agriculture", {
                [ITEM_TYPE_CABBAGE_SEED]: new ItemType("Cabbage Seed", "CS"),
                [ITEM_TYPE_CABBAGE]: new ItemType("Cabbage", "CB"),
                [ITEM_TYPE_MUSHROOM_SPORE]: new ItemType("Mushroom Spore", "MS"),
                [ITEM_TYPE_MUSHROOM]: new ItemType("Mushroom", "MU"),
                [ITEM_TYPE_NUTRIENT_SLOP]: new ItemType("Nutrient Slop", "NS"),
            }),
            new ItemCategory("Alchemy", {
                [ITEM_TYPE_SOUL]: new ItemType("Soul", "SL"),
                [ITEM_TYPE_CREATURE]: new ItemType("Creature", "CR"),
                [ITEM_TYPE_ADRENOCHROME]: new ItemType("Adrenochrome", "AD"),
                [ITEM_TYPE_BASIC_POTION_BASE]: new ItemType("Basic Potion Base", "PB"),
                [ITEM_TYPE_OVERLOAD_MIX]: new ItemType("Overload Mix", "OM"),
            }),
            new ItemCategory("Metallurgy", {
                [ITEM_TYPE_IRON_ORE]: new ItemType("Iron Ore", "FE"),
                [ITEM_TYPE_COAL]: new ItemType("Coal", "C"),
                [ITEM_TYPE_COKE]: new ItemType("Coke", "CK"),
                [ITEM_TYPE_RAW_STEEL]: new ItemType("Raw Steel", "ST", RAW_STEEL_COOLING),
                [ITEM_TYPE_STEEL_PARTS]: new ItemType("Steel Parts", "SP"),
            }),
            new ItemCategory("Power Up", {
                [ITEM_TYPE_STIMPACK]: new ItemType("Stimpack", "S+"),
            }),
            new ItemCategory("Miscellaneous", {
                [ITEM_TYPE_WATER]: new ItemType("Water", "W"),
                [ITEM_TYPE_OXYGEN]: new ItemType("Oxygen", "O2"),
                [ITEM_TYPE_SAND]: new ItemType("Sand", "SA"),
                [ITEM_TYPE_GLASS]: new ItemType("Glass", "GL"),
                [ITEM_TYPE_EMPTY_SYRINGE]: new ItemType("Empty Syringe", "ES"),
                [ITEM_TYPE_WASTE]: new ItemType("Waste", "X"),
            }),
        ];
    }

    get noiseChannels() {
        return NOISE_CHANNELS;
    }

    get biomes() {
        return BIOMES;
    }

    get marketListings() {
        return [
            new MarketListingEntry(ITEM_TYPE_CABBAGE_SEED, NPC_PRICE_CABBAGE_SEED),
            new MarketListingEntry(ITEM_TYPE_MUSHROOM_SPORE, NPC_PRICE_MUSHROOM_SPORE),
        ];
    }

    // Fill pipes, never render as a port item sprite.
    get fluidTypes() {
        return [
            ITEM_TYPE_WATER,
            ITEM_TYPE_OXYGEN,
            ITEM_TYPE_NUTRIENT_SLOP,
            ITEM_TYPE_BASIC_POTION_BASE,
            ITEM_TYPE_OVERLOAD_MIX,
        ];
    }
}
