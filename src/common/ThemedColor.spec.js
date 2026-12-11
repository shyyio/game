import {test} from "node:test";
import assert from "node:assert/strict";
import {ThemedColor, THEME_DEFAULT, THEME_HIGH_CONTRAST, setActiveThemeId} from "@/common/ThemedColor.js";

test("a themed color takes the active theme's value", () => {
    const color = new ThemedColor([0x008400, 0x005000]);

    setActiveThemeId(THEME_HIGH_CONTRAST);
    const highContrast = color.color;
    setActiveThemeId(THEME_DEFAULT);

    assert.equal(highContrast, 0x005000);
    assert.equal(color.color, 0x008400);
});

test("a themed color reads as a css hex string", () => {
    setActiveThemeId(THEME_DEFAULT);

    assert.equal(new ThemedColor([0x0000c8, 0x000000]).css, "#0000c8");
});

test("a themed color needs one color per theme", () => {
    assert.throws(() => new ThemedColor([0x008400]));
});

test("a themed color names its value in any theme", () => {
    assert.equal(new ThemedColor([0x008400, 0x005000]).getColorByThemeId(THEME_HIGH_CONTRAST), 0x005000);
});
