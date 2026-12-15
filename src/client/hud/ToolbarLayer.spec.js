import {test} from "node:test";
import assert from "node:assert/strict";
import {favoriteCapacity, isSwipeUp, isSwipeDown, SWIPE_DISTANCE, getToolbarScale, getToolbarEntries, getToolbarSections, INSPECT_ENTRY, getToolSlotKeybindingOrNull, TOOL_SHORTCUT_COUNT, TOOLBAR_SCREEN_MARGIN} from "@/client/hud/ToolbarLayer.js";
import {KEYBINDING_TOOL_SLOTS} from "@/common/KeybindingEntry.js";

// The layer itself needs a renderer, but its layout math does not.
const MIN_FAVORITES = 5;
const MAX_FAVORITES_DESKTOP = 9;
const NARROW_SCREEN = 320;
const WIDE_SCREEN = 4000;
const MOBILE = true;
const DESKTOP = false;

test("touch input holds a fixed favorites count, however wide the screen", () => {
    assert.equal(favoriteCapacity(NARROW_SCREEN, MOBILE), MIN_FAVORITES);
    assert.equal(favoriteCapacity(WIDE_SCREEN, MOBILE), MIN_FAVORITES);
});

test("a screen too narrow to fit the minimum still gets the minimum", () => {
    assert.equal(favoriteCapacity(NARROW_SCREEN, DESKTOP), MIN_FAVORITES);
});

test("a very wide screen stops at the desktop cap", () => {
    assert.equal(favoriteCapacity(WIDE_SCREEN, DESKTOP), MAX_FAVORITES_DESKTOP);
});

test("favorites capacity grows with the screen, between the floor and the cap", () => {
    let previous = 0;
    for (let width = NARROW_SCREEN; width <= WIDE_SCREEN; width += 40) {
        const capacity = favoriteCapacity(width, DESKTOP);
        assert.ok(capacity >= previous, `capacity shrank at ${width}px`);
        assert.ok(capacity >= MIN_FAVORITES && capacity <= MAX_FAVORITES_DESKTOP);
        previous = capacity;
    }
    assert.equal(previous, MAX_FAVORITES_DESKTOP);
});

test("the first mod tools take a slot binding", () => {
    assert.equal(getToolSlotKeybindingOrNull(0), KEYBINDING_TOOL_SLOTS[0]);
    assert.equal(getToolSlotKeybindingOrNull(TOOL_SHORTCUT_COUNT - 1), KEYBINDING_TOOL_SLOTS.at(-1));
});

test("a tool past the slot range takes no binding", () => {
    assert.equal(getToolSlotKeybindingOrNull(TOOL_SHORTCUT_COUNT), null);
});

test("a tool missing from the order takes no binding", () => {
    // indexOf returns -1 for a tool that is not a mod tool.
    assert.equal(getToolSlotKeybindingOrNull(-1), null);
});

test("a toolbar that fits the screen keeps its size", () => {
    assert.equal(getToolbarScale({screenWidth: WIDE_SCREEN, screenHeight: WIDE_SCREEN, panelWidth: 500, drawerHeight: 400, isMobile: DESKTOP}), 1);
});

test("a toolbar wider than the screen shrinks to fit inside its margins", () => {
    const scale = getToolbarScale({screenWidth: NARROW_SCREEN, screenHeight: WIDE_SCREEN, panelWidth: 500, drawerHeight: 400, isMobile: DESKTOP});
    assert.equal(500 * scale, NARROW_SCREEN - TOOLBAR_SCREEN_MARGIN * 2);
});

test("an open drawer taller than the screen shrinks to fit inside its margins", () => {
    const scale = getToolbarScale({screenWidth: WIDE_SCREEN, screenHeight: NARROW_SCREEN, panelWidth: 500, drawerHeight: 400, isMobile: DESKTOP});
    assert.equal(400 * scale, NARROW_SCREEN - TOOLBAR_SCREEN_MARGIN * 2);
});

test("on touch the toolbar spans the full screen width", () => {
    const narrowPanel = getToolbarScale({screenWidth: NARROW_SCREEN, screenHeight: WIDE_SCREEN, panelWidth: 500, drawerHeight: 400, isMobile: MOBILE});
    const widePanel = getToolbarScale({screenWidth: NARROW_SCREEN, screenHeight: WIDE_SCREEN, panelWidth: 200, drawerHeight: 400, isMobile: MOBILE});
    assert.equal(500 * narrowPanel, NARROW_SCREEN);
    assert.equal(200 * widePanel, NARROW_SCREEN);
});

/**
 * A stand-in tool: the toolbar orders tools by id and groups them by section alone.
 * @param {number} id
 * @param {string} toolSection
 * @returns {object}
 */
function stubTool(id, toolSection = "Production") {
    return {id, toolSection};
}

test("with no stored order, Inspect leads, then the core tools, then the mod tools", () => {
    const eraser = stubTool(1);
    const belt = stubTool(2);
    assert.deepEqual(getToolbarEntries([eraser], [belt], []), [INSPECT_ENTRY, eraser, belt]);
});

test("a stored order places Inspect and core tools among the mod tools", () => {
    const eraser = stubTool(1);
    const belt = stubTool(2);
    const ids = [belt.id, INSPECT_ENTRY.id, eraser.id];
    assert.deepEqual(getToolbarEntries([eraser], [belt], ids), [belt, INSPECT_ENTRY, eraser]);
});

test("tools naming the same section share it, in the order the sections first appear", () => {
    const belt = stubTool(2, "Logistics");
    const kiln = stubTool(3, "Production");
    const gate = stubTool(4, "Logistics");
    const sections = getToolbarSections([belt, kiln, gate]);
    assert.deepEqual(sections.map(section => section.name), ["Logistics", "Production"]);
    assert.deepEqual(sections[0].entries, [belt, gate]);
});

test("a mostly upward drag past the swipe distance is a swipe up", () => {
    assert.equal(isSwipeUp(0, -SWIPE_DISTANCE), true);
    assert.equal(isSwipeUp(0, 1 - SWIPE_DISTANCE), false);
    assert.equal(isSwipeUp(SWIPE_DISTANCE * 2, -SWIPE_DISTANCE), false);
});

test("a mostly downward drag past the swipe distance is a swipe down", () => {
    assert.equal(isSwipeDown(0, SWIPE_DISTANCE), true);
    assert.equal(isSwipeDown(0, -SWIPE_DISTANCE), false);
    assert.equal(isSwipeDown(-SWIPE_DISTANCE * 2, SWIPE_DISTANCE), false);
});
