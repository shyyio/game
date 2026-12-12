import {TILE_SIZE} from "@/client/constants.js";
import {DrawnTextureEntry} from "@/client/schematic/DrawnTextureEntry.js";
import {getIconLineWidth} from "@/client/schematic/objectSymbols.js";
import {RESOURCE_PATCH} from "@/common/schematicPalette.js";
import {RESOURCE_ICON_TILES} from "@/common/ResourcePatchIndex.js";

// The side of a patch icon's texture, in world pixels.
const RESOURCE_ICON_SIZE = RESOURCE_ICON_TILES * TILE_SIZE;
// How far a map marker's white halo reaches past its icon, in world pixels.
const MARKER_HALO = 10;
// The side of a map marker's texture: its icon and the halo round it.
export const RESOURCE_MARKER_SIZE = RESOURCE_ICON_SIZE + 2 * MARKER_HALO;
// The halo is the icon stamped this many times round a circle.
const MARKER_HALO_STAMPS = 16;
const MARKER_HALO_COLOR = "#ffffff";

/**
 * @param {ResourceType} resourceType
 * @returns {string}
 */
export function getResourceIconTextureName(resourceType) {
    return `resource/${resourceType.name}`;
}

/**
 * @param {ResourceType} resourceType
 * @returns {string}
 */
export function getResourceMarkerTextureName(resourceType) {
    return `resource/${resourceType.name}/marker`;
}

/**
 * Per resource icon, a texture of the icon and one of its map marker.
 * @param {ResourceIconEntry[]} icons
 * @returns {DrawnTextureEntry[]}
 */
export function collectResourceIconTextures(icons) {
    const entries = [];
    for (const icon of icons) {
        entries.push(new DrawnTextureEntry(
            getResourceIconTextureName(icon.resourceType),
            RESOURCE_ICON_SIZE,
            RESOURCE_ICON_SIZE,
            context => drawResourceIcon(context, icon),
        ));
        entries.push(new DrawnTextureEntry(
            getResourceMarkerTextureName(icon.resourceType),
            RESOURCE_MARKER_SIZE,
            RESOURCE_MARKER_SIZE,
            context => drawResourceMarker(context, icon),
        ));
    }
    return entries;
}

/**
 * The icon over a white halo, so it reads on any map.
 * @param {CanvasRenderingContext2D} context
 * @param {ResourceIconEntry} icon
 */
function drawResourceMarker(context, icon) {
    const resolution = context.getTransform().a;
    const iconCanvas = new OffscreenCanvas(Math.ceil(RESOURCE_ICON_SIZE * resolution), Math.ceil(RESOURCE_ICON_SIZE * resolution));
    const iconContext = iconCanvas.getContext("2d");
    iconContext.lineCap = context.lineCap;
    iconContext.lineJoin = context.lineJoin;
    iconContext.scale(resolution, resolution);
    drawResourceIcon(iconContext, icon);
    const markerCanvas = new OffscreenCanvas(Math.ceil(RESOURCE_MARKER_SIZE * resolution), Math.ceil(RESOURCE_MARKER_SIZE * resolution));
    const markerContext = markerCanvas.getContext("2d");
    markerContext.scale(resolution, resolution);
    for (let stamp = 0; stamp < MARKER_HALO_STAMPS; stamp++) {
        const angle = stamp / MARKER_HALO_STAMPS * 2 * Math.PI;
        markerContext.drawImage(iconCanvas, MARKER_HALO * (1 + Math.cos(angle)), MARKER_HALO * (1 + Math.sin(angle)), RESOURCE_ICON_SIZE, RESOURCE_ICON_SIZE);
    }
    markerContext.globalCompositeOperation = "source-in";
    markerContext.fillStyle = MARKER_HALO_COLOR;
    markerContext.fillRect(0, 0, RESOURCE_MARKER_SIZE, RESOURCE_MARKER_SIZE);
    markerContext.globalCompositeOperation = "source-over";
    markerContext.drawImage(iconCanvas, MARKER_HALO, MARKER_HALO, RESOURCE_ICON_SIZE, RESOURCE_ICON_SIZE);
    context.drawImage(markerCanvas, 0, 0, RESOURCE_MARKER_SIZE, RESOURCE_MARKER_SIZE);
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {ResourceIconEntry} icon
 */
function drawResourceIcon(context, icon) {
    context.translate(RESOURCE_ICON_SIZE / 2, RESOURCE_ICON_SIZE / 2);
    context.strokeStyle = RESOURCE_PATCH.css;
    context.fillStyle = RESOURCE_PATCH.css;
    context.lineWidth = getIconLineWidth(RESOURCE_ICON_SIZE);
    icon.draw(context, RESOURCE_ICON_SIZE);
}
