import {ResourceType, NoiseRange} from "@spup/sdk";
import {HUMIDITY, CORRUPTION} from "./terrain.js";
import {
    ITEM_TYPE_WATER,
    ITEM_TYPE_SOUL,
    ITEM_TYPE_IRON_ORE,
    ITEM_TYPE_COAL,
    ITEM_TYPE_SAND,
} from "./constants.js";

export const GraveyardResourceType = new ResourceType({
    name: "graveyard",
    label: "Graveyard",
    product: ITEM_TYPE_SOUL,
    ranges: [new NoiseRange(CORRUPTION, 0.7, 1)],
    weight: 1,
});
export const WaterResourceType = new ResourceType({
    name: "water",
    label: "Water",
    product: ITEM_TYPE_WATER,
    ranges: [new NoiseRange(HUMIDITY, 0.5, 1)],
    weight: 6,
});
export const OxideDepositResourceType = new ResourceType({
    name: "oxideDeposit",
    label: "Oxide Ore Deposit",
    product: ITEM_TYPE_IRON_ORE,
    weight: 5,
});
export const CoalDepositResourceType = new ResourceType({
    name: "coalDeposit",
    label: "Coal Deposit",
    product: ITEM_TYPE_COAL,
    weight: 3,
});
export const QuartzDepositResourceType = new ResourceType({
    name: "quartzDeposit",
    label: "Quartz Deposit",
    product: ITEM_TYPE_SAND,
    weight: 3,
});

export const RESOURCE_TYPES = [
    GraveyardResourceType,
    WaterResourceType,
    OxideDepositResourceType,
    CoalDepositResourceType,
    QuartzDepositResourceType,
];
