import {test} from "node:test";
import assert from "node:assert/strict";
import {COMPOSITE_ERASE, InkBoxEntry, InkRecorder} from "@/client/stamps/InkRecorder.js";

const RED = "#ff0000";
const BLUE = "#0000ff";
const TOLERANCE = 1e-6;

/**
 * @param {InkRecorder} recorder
 * @param {number} fromX
 * @param {number} toX
 */
function strokeLine(recorder, fromX, toX) {
    recorder.beginPath();
    recorder.moveTo(fromX, 0);
    recorder.lineTo(toX, 0);
    recorder.stroke();
}

/**
 * @param {InkBounds} actual
 * @param {number[]} expected left, top, right, bottom
 */
function assertBounds(actual, expected) {
    for (const [index, value] of [actual.left, actual.top, actual.right, actual.bottom].entries()) {
        assert.ok(Math.abs(value - expected[index]) < TOLERANCE, `${JSON.stringify(actual)} is not ${expected}`);
    }
}

test("marks in one color share a layer until the color changes", () => {
    const recorder = new InkRecorder();
    recorder.strokeStyle = RED;
    strokeLine(recorder, 0, 10);
    strokeLine(recorder, 20, 30);
    recorder.strokeStyle = BLUE;
    strokeLine(recorder, 0, 10);
    recorder.strokeStyle = RED;
    strokeLine(recorder, 0, 10);
    assert.deepEqual(recorder.layers.map(layer => [layer.color, layer.marks.length]), [[0xff0000, 2], [0x0000ff, 1], [0xff0000, 1]]);
});

test("a stroke's bounds take in half its line width", () => {
    const recorder = new InkRecorder();
    recorder.lineWidth = 4;
    strokeLine(recorder, 10, 20);
    assertBounds(recorder.layers[0].getBounds(), [8, -2, 22, 2]);
});

test("a mark records where its transform puts it", () => {
    const recorder = new InkRecorder();
    recorder.lineWidth = 2;
    recorder.translate(100, 50);
    recorder.rotate(Math.PI / 2);
    recorder.scale(2, 2);
    strokeLine(recorder, 0, 10);
    assertBounds(recorder.layers[0].getBounds(), [98, 48, 102, 72]);
});

test("restore brings back the transform and style", () => {
    const recorder = new InkRecorder();
    recorder.strokeStyle = RED;
    recorder.save();
    recorder.translate(100, 100);
    recorder.strokeStyle = BLUE;
    recorder.restore();
    strokeLine(recorder, 0, 10);
    assert.equal(recorder.layers[0].color, 0xff0000);
    assertBounds(recorder.layers[0].getBounds(), [-0.5, -0.5, 10.5, 0.5]);
});

test("an arc's bounds follow the way it turns", () => {
    const recorder = new InkRecorder();
    recorder.beginPath();
    recorder.arc(0, 0, 10, 0, Math.PI, true);
    recorder.fill();
    assertBounds(recorder.layers[0].getBounds(), [-10, -10, 10, 0]);
});

test("a large rect records as a box and a small one as a mark", () => {
    const recorder = new InkRecorder();
    recorder.fillRect(0, 0, 100, 100);
    recorder.fillRect(0, 0, 10, 10);
    assert.deepEqual(recorder.layers.map(layer => layer instanceof InkBoxEntry), [true, false]);
});

test("an erasing mark joins the layer it cuts without widening it", () => {
    const recorder = new InkRecorder();
    strokeLine(recorder, 0, 10);
    recorder.globalCompositeOperation = COMPOSITE_ERASE;
    strokeLine(recorder, -50, 50);
    assert.equal(recorder.layers.length, 1);
    assertBounds(recorder.layers[0].getBounds(), [-0.5, -0.5, 10.5, 0.5]);
});

test("a color with transparency is refused", () => {
    const recorder = new InkRecorder();
    recorder.strokeStyle = "rgba(0, 0, 0, 0.5)";
    assert.throws(() => strokeLine(recorder, 0, 10));
});
