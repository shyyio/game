import {test} from "node:test";
import assert from "node:assert/strict";
import {packPages} from "@/client/schematic/drawnAtlas.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";

const PAGE_SIZE = 100;
const PADDING = 3;

/**
 * @param {number} count
 * @param {number} width
 * @param {number} height
 * @returns {DrawnTextureEntry[]}
 */
function buildEntries(count, width, height) {
    return Array.from({length: count}, (_, index) => new DrawnTextureEntry(`entry/${index}`, width, height, () => {}));
}

test("entries that overflow a page continue on another", () => {
    const pages = packPages(buildEntries(5, 40, 40), PAGE_SIZE, PADDING);
    assert.deepEqual(pages.map(frames => frames.length), [4, 1]);
});

test("every frame lies inside its page", () => {
    const pages = packPages(buildEntries(20, 40, 30).concat(buildEntries(7, 25, 60)), PAGE_SIZE, PADDING);
    const frames = pages.flat();
    assert.equal(frames.length, 27);
    for (const frame of frames) {
        assert.ok(frame.x >= 0 && frame.x + frame.drawn.width <= PAGE_SIZE);
        assert.ok(frame.y >= 0 && frame.y + frame.drawn.height <= PAGE_SIZE);
    }
});

test("no two frames of a page overlap", () => {
    for (const frames of packPages(buildEntries(9, 30, 20).concat(buildEntries(9, 20, 45)), PAGE_SIZE, PADDING)) {
        for (const [index, a] of frames.entries()) {
            for (const b of frames.slice(index + 1)) {
                const isApart = a.x + a.drawn.width <= b.x || b.x + b.drawn.width <= a.x
                    || a.y + a.drawn.height <= b.y || b.y + b.drawn.height <= a.y;
                assert.ok(isApart);
            }
        }
    }
});
