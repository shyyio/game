import {
    AbstractModDeclaration,
    ResourceType,
    ItemType,
    ItemCategory,
} from "@/sdk/common.js";

/**
 * A test-only fixture (not part of BaseGame's real content): a resource whose product is a fluid
 * of the fixture's own, for pipe-fluid-flow.spec.js.
 */

export const ITEM_TYPE_TEST_BRINE = 902;

export const TestBrineResourceType = new ResourceType({
    name: "testBrine",
    label: "Test Brine",
    product: ITEM_TYPE_TEST_BRINE,
});

export class BrineFixtureDeclaration extends AbstractModDeclaration {

    get name() {
        return "BrineFixture";
    }

    get resourceTypes() {
        return [TestBrineResourceType];
    }

    get items() {
        return [new ItemCategory("Brine", {
            [ITEM_TYPE_TEST_BRINE]: new ItemType("Test Brine", "BR"),
        })];
    }

    get fluidTypes() {
        return [ITEM_TYPE_TEST_BRINE];
    }
}
