import {MAX_VIEWPORT_SCALE, TILE_SIZE} from "@/client/constants.js";
import {DrawnTextureEntry, DrawnTextureGroupEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {collectSymbolArt, createToolIconTextureEntry, getToolIconTextureName} from "@/client/schematic/objectSymbols.js";
import {collectItemGlyphTextures} from "@/client/schematic/itemGlyphs.js";
import {collectHudGlyphTextures} from "@/client/schematic/hudGlyphs.js";
import {collectCircleButtonTextures} from "@/client/schematic/circleButtonTextures.js";
import {UI_SCALE_MAX} from "@/client/hud/UiScale.js";
import {collectResourceIconArt, collectResourceMarkerTextures} from "@/client/schematic/resourceIconTextures.js";
import {WORKER} from "@/common/schematicPalette.js";

// Glyphs shown at half their size need this many texture pixels per drawn pixel to stay sharp.
const MIN_HUD_RESOLUTION = 2;
// Markers show far smaller than they are drawn.
const RESOURCE_MARKER_CLOSEST_SCALE = 0.5;
const WORKER_ANIMATION = "worker-walk";
const WORKER_FRAME_COUNT = 8;
const WORKER_LINE_WIDTH = 2.5;
const WORKER_HEAD_RADIUS = 5;
// Radians the legs and arms swing either side of plumb.
const WORKER_SWING = 0.5;

/**
 * The art the world's ground and objects draw with: what each client mod draws, its resource icons,
 * and a symbol for each object type no mod draws.
 * @param {ModRegistry} modRegistry
 * @returns {DrawnTextureEntry[]}
 */
export function collectWorldArt(modRegistry) {
    const entries = modRegistry.clientMods.flatMap(clientMod => clientMod.objectArt());
    const iconsByType = new Map(modRegistry.clientMods.flatMap(clientMod => clientMod.symbolIcons()).map(icon => [icon.type, icon]));
    const drawnNames = new Set(entries.map(entry => entry.name));
    for (const type of modRegistry.objectTypes) {
        if (!drawnNames.has(type.textureName)) {
            let icon = null;
            if (iconsByType.has(type)) {
                icon = iconsByType.get(type);
            }
            for (const entry of collectSymbolArt(modRegistry, type, icon)) {
                entries.push(entry);
            }
        }
    }
    for (const clientMod of modRegistry.clientMods) {
        for (const entry of collectResourceIconArt(clientMod.resourceIcons())) {
            entries.push(entry);
        }
    }
    return entries;
}

/**
 * Every texture a sprite draws: the items and workers in the world, what the HUD shows, and the map's
 * resource markers.
 * @param {ModRegistry} modRegistry
 * @param {DrawnTextureEntry[]} worldArt
 * @returns {DrawnTextureGroupEntry[]}
 */
export function collectDrawnTextures(modRegistry, worldArt) {
    const resourceIcons = modRegistry.clientMods.flatMap(clientMod => clientMod.resourceIcons());
    return [
        new DrawnTextureGroupEntry([...collectItemGlyphTextures(modRegistry.items), ...collectWorkerTextures()], MAX_VIEWPORT_SCALE),
        new DrawnTextureGroupEntry(collectHudTextures(modRegistry, worldArt), Math.max(UI_SCALE_MAX, MIN_HUD_RESOLUTION / window.devicePixelRatio)),
        new DrawnTextureGroupEntry(collectResourceMarkerTextures(resourceIcons), RESOURCE_MARKER_CLOSEST_SCALE),
    ];
}

/**
 * What each client mod draws, the tool icons, the art of each object type without one, and the HUD's
 * glyphs.
 * @param {ModRegistry} modRegistry
 * @param {DrawnTextureEntry[]} worldArt
 * @returns {DrawnTextureEntry[]}
 */
function collectHudTextures(modRegistry, worldArt) {
    const modTextures = modRegistry.clientMods.flatMap(clientMod => clientMod.drawnTextures());
    const toolIcons = modRegistry.clientMods.flatMap(clientMod => clientMod.symbolIcons()).map(icon => createToolIconTextureEntry(icon));
    const iconNames = new Set([...modTextures, ...toolIcons].map(entry => entry.name));
    const iconlessArtNames = new Set(modRegistry.objectTypes
        .filter(type => !iconNames.has(getToolIconTextureName(type)))
        .map(type => type.textureName));
    return [
        ...modTextures,
        ...toolIcons,
        ...worldArt.filter(entry => iconlessArtNames.has(entry.name)),
        ...collectHudGlyphTextures(),
        ...collectCircleButtonTextures(),
    ];
}

/**
 * @returns {DrawnTextureEntry[]} the walk cycle's frames
 */
function collectWorkerTextures() {
    return Array.from({length: WORKER_FRAME_COUNT}, (_, frame) => new DrawnTextureEntry(
        `${WORKER_ANIMATION}/${frame}`,
        TILE_SIZE,
        TILE_SIZE,
        context => drawWorker(context, frame / WORKER_FRAME_COUNT),
    ));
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
