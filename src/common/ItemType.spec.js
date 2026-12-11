import {test} from "node:test";
import assert from "node:assert/strict";
import {ItemType, ItemAgeFrameEntry} from "@/common/ItemType.js";

const GLOW = 0xE02010;
const WARM = 0xF07818;
const COOL = 0x840084;

test("an item type is drawn by a texture named for it, carrying its code", () => {
    const type = new ItemType("Coal", "C");

    assert.equal(type.code, "C");
    assert.equal(type.textureName, "item/Coal");
});

test("an item type with no age frames shows one texture whatever its age", () => {
    const type = new ItemType("Coal", "C");

    assert.equal(type.getTextureByAge(0), "item/Coal");
    assert.equal(type.getTextureByAge(400), "item/Coal");
});

test("an aging item type shows the frame its age has reached", () => {
    const type = new ItemType("Raw Steel", "RS", [
        new ItemAgeFrameEntry(GLOW, 0),
        new ItemAgeFrameEntry(WARM, 1),
        new ItemAgeFrameEntry(COOL, 3),
    ]);

    assert.equal(type.getTextureByAge(0), "item/Raw Steel/0");
    assert.equal(type.getTextureByAge(1), "item/Raw Steel/1");
    assert.equal(type.getTextureByAge(2), "item/Raw Steel/1");
    assert.equal(type.getTextureByAge(3), "item/Raw Steel/2");
});

// An item from a save written before items carried a birth tick reads as born on tick 0, so it is
// simply very old: the last frame.
test("an aging item type shows its last frame for an item older than every frame", () => {
    const type = new ItemType("Raw Steel", "RS", [
        new ItemAgeFrameEntry(GLOW, 0),
        new ItemAgeFrameEntry(COOL, 5),
    ]);

    assert.equal(type.getTextureByAge(4000), "item/Raw Steel/1");
});

test("an aging item type reports when an age has reached its last frame", () => {
    const type = new ItemType("Raw Steel", "RS", [
        new ItemAgeFrameEntry(GLOW, 0),
        new ItemAgeFrameEntry(COOL, 5),
    ]);

    assert.equal(type.isFullyAged(4), false);
    assert.equal(type.isFullyAged(5), true);
    assert.equal(type.isFullyAged(900), true);
});
