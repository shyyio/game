import {TILE_SIZE} from "@/client/constants.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {collectSymbolTextures} from "@/client/schematic/objectSymbols.js";
import {collectItemGlyphTextures} from "@/client/schematic/itemGlyphs.js";
import {collectHudGlyphTextures} from "@/client/schematic/hudGlyphs.js";
import {collectCircleButtonTextures} from "@/client/schematic/circleButtonTextures.js";
import {collectResourceIconTextures} from "@/client/schematic/resourceIconTextures.js";
import {WORKER} from "@/common/schematicPalette.js";

const WORKER_ANIMATION = "worker-walk";
const WORKER_FRAME_COUNT = 8;
const WORKER_LINE_WIDTH = 2.5;
const WORKER_HEAD_RADIUS = 5;
// Radians the legs and arms swing either side of plumb.
const WORKER_SWING = 0.5;

/**
 * Every texture the game draws: what each client mod draws, its resource icons, and the core's item
 * glyphs, walk cycle and a symbol for each object type no mod draws.
 * @param {ModRegistry} modRegistry
 * @returns {DrawnTextureEntry[]}
 */
export function collectDrawnTextures(modRegistry) {
    const entries = [];
    const iconsByType = new Map();
    for (const clientMod of modRegistry.clientMods) {
        for (const entry of clientMod.drawnTextures()) {
            entries.push(entry);
        }
        for (const icon of clientMod.symbolIcons()) {
            iconsByType.set(icon.type, icon);
        }
        for (const entry of collectResourceIconTextures(clientMod.resourceIcons())) {
            entries.push(entry);
        }
    }
    const drawnNames = new Set(entries.map(entry => entry.name));
    for (const type of modRegistry.objectTypes) {
        if (!drawnNames.has(type.textureName)) {
            let icon = null;
            if (iconsByType.has(type)) {
                icon = iconsByType.get(type);
            }
            for (const entry of collectSymbolTextures(modRegistry, type, icon)) {
                entries.push(entry);
            }
        }
    }
    for (const entry of collectItemGlyphTextures(modRegistry.items)) {
        entries.push(entry);
    }
    for (const entry of collectHudGlyphTextures()) {
        entries.push(entry);
    }
    for (const entry of collectCircleButtonTextures()) {
        entries.push(entry);
    }
    for (let frame = 0; frame < WORKER_FRAME_COUNT; frame += 1) {
        const phase = frame / WORKER_FRAME_COUNT;
        entries.push(new DrawnTextureEntry(
            `${WORKER_ANIMATION}/${frame}`,
            TILE_SIZE,
            TILE_SIZE,
            context => drawWorker(context, phase),
        ));
    }
    return entries;
}

/**
 * A stick figure mid-stride, its legs and arms swinging opposite ways.
 * @param {CanvasRenderingContext2D} context
 * @param {number} phase 0..1 through the walk cycle
 */
function drawWorker(context, phase) {
    const swing = WORKER_SWING * Math.sin(phase * 2 * Math.PI);
    const centerX = TILE_SIZE / 2;
    const headY = 14;
    const shoulderY = 24;
    const hipY = 38;
    const limb = 14;
    context.strokeStyle = WORKER.css;
    context.fillStyle = WORKER.css;
    context.lineWidth = WORKER_LINE_WIDTH;
    context.beginPath();
    context.arc(centerX, headY, WORKER_HEAD_RADIUS, 0, 2 * Math.PI);
    context.fill();
    context.beginPath();
    context.moveTo(centerX, headY);
    context.lineTo(centerX, hipY);
    for (const sign of [1, -1]) {
        context.moveTo(centerX, hipY);
        context.lineTo(centerX + sign * limb * Math.sin(swing), hipY + limb * Math.cos(swing));
        context.moveTo(centerX, shoulderY);
        context.lineTo(centerX - sign * limb * Math.sin(swing), shoulderY + limb * Math.cos(swing));
    }
    context.stroke();
}
