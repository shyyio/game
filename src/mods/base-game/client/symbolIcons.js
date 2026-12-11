import {SymbolIconEntry, strokePolyline, strokeCircle, strokeZigzag} from "@spup/sdk/client";
import {
    RESOURCE_TYPES,
    ExtractorType,
    GreenhouseType,
    BlenderType,
    SpawningPoolType,
    TormentChamberType,
    BrewType,
    BakeType,
    BlastFurnaceType,
    FormingMachineType,
    DelicateAssemblyType,
    FillType,
    AirFilterType,
} from "../common/objectTypes.js";

/**
 * A resource is a source: the ground symbol, in a dashed body.
 * @param {CanvasRenderingContext2D} context
 * @param {number} size
 */
function drawGround(context, size) {
    const half = size / 2;
    strokePolyline(context, [0, -0.9, 0, 0], half);
    strokePolyline(context, [-0.8, 0, 0.8, 0], half);
    strokePolyline(context, [-0.5, 0.35, 0.5, 0.35], half);
    strokePolyline(context, [-0.2, 0.7, 0.2, 0.7], half);
}

/**
 * The icons inside the base game's symbols.
 * @returns {SymbolIconEntry[]}
 */
export function collectSymbolIcons() {
    const icons = RESOURCE_TYPES.map(type => new SymbolIconEntry(type, drawGround, true));
    // A pump: a circle with an upward triangle.
    icons.push(new SymbolIconEntry(ExtractorType, (context, size) => {
        const half = size / 2;
        strokeCircle(context, 0, 0, half * 0.85);
        strokePolyline(context, [-0.55, 0.45, 0, -0.75, 0.55, 0.45], half, true);
    }));
    // A sprout: a stem and two leaves.
    icons.push(new SymbolIconEntry(GreenhouseType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [0, 0.9, 0, -0.3], half);
        strokePolyline(context, [0, 0.1, -0.5, -0.1, -0.7, -0.6, -0.2, -0.5, 0, 0.1], half);
        strokePolyline(context, [0, -0.3, 0.4, -0.6, 0.7, -0.9, 0.3, -0.95, 0, -0.3], half);
        strokePolyline(context, [-0.8, 0.9, 0.8, 0.9], half);
    }));
    // A mixer: a circle with crossed blades.
    icons.push(new SymbolIconEntry(BlenderType, (context, size) => {
        const half = size / 2;
        strokeCircle(context, 0, 0, half * 0.85);
        strokePolyline(context, [-0.6, -0.6, 0.6, 0.6], half);
        strokePolyline(context, [0.6, -0.6, -0.6, 0.6], half);
    }));
    // A basin with ripples.
    icons.push(new SymbolIconEntry(SpawningPoolType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [-0.9, -0.2, -0.9, 0.8, 0.9, 0.8, 0.9, -0.2], half);
        strokeZigzag(context, {half, fromX: -0.7, toX: 0.7, y: 0.05, amplitude: 0.12, teeth: 4});
        strokeZigzag(context, {half, fromX: -0.7, toX: 0.7, y: 0.45, amplitude: 0.12, teeth: 4});
    }));
    // A lightning bolt.
    icons.push(new SymbolIconEntry(TormentChamberType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [0.2, -0.9, -0.4, 0.1, 0.1, 0.1, -0.2, 0.9, 0.5, -0.2, 0, -0.2, 0.3, -0.9], half, true);
    }));
    // A flask.
    icons.push(new SymbolIconEntry(BrewType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [-0.2, -0.9, -0.2, -0.3, -0.7, 0.8, 0.7, 0.8, 0.2, -0.3, 0.2, -0.9], half);
        strokePolyline(context, [-0.35, -0.9, 0.35, -0.9], half);
        strokePolyline(context, [-0.45, 0.3, 0.45, 0.3], half);
    }));
    // A heating element.
    icons.push(new SymbolIconEntry(BakeType, (context, size) => {
        const half = size / 2;
        context.strokeRect(-half * 0.9, -half * 0.7, half * 1.8, half * 1.4);
        strokeZigzag(context, {half, fromX: -0.7, toX: 0.7, y: 0, amplitude: 0.35, teeth: 3});
    }));
    // A flame.
    icons.push(new SymbolIconEntry(BlastFurnaceType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [
            0, -0.95, 0.35, -0.4, 0.55, -0.6, 0.7, 0.1, 0.55, 0.6, 0.2, 0.85, -0.2, 0.85, -0.55, 0.6,
            -0.7, 0.1, -0.5, -0.3, -0.3, -0.1, 0, -0.95,
        ], half);
        strokePolyline(context, [0, 0.0, 0.25, 0.45, 0, 0.75, -0.25, 0.45, 0, 0.0], half);
    }));
    // A press: a ram onto an anvil.
    icons.push(new SymbolIconEntry(FormingMachineType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [0, -0.95, 0, -0.2], half);
        strokePolyline(context, [-0.4, -0.2, 0.4, -0.2], half);
        strokePolyline(context, [-0.25, -0.5, 0, -0.2, 0.25, -0.5], half);
        strokePolyline(context, [-0.8, 0.2, 0.8, 0.2, 0.5, 0.5, 0.5, 0.9, -0.5, 0.9, -0.5, 0.5, -0.8, 0.2], half);
    }));
    // Crosshair: precision work.
    icons.push(new SymbolIconEntry(DelicateAssemblyType, (context, size) => {
        const half = size / 2;
        strokeCircle(context, 0, 0, half * 0.6);
        strokePolyline(context, [-0.95, 0, -0.3, 0], half);
        strokePolyline(context, [0.3, 0, 0.95, 0], half);
        strokePolyline(context, [0, -0.95, 0, -0.3], half);
        strokePolyline(context, [0, 0.3, 0, 0.95], half);
    }));
    // A syringe.
    icons.push(new SymbolIconEntry(FillType, (context, size) => {
        const half = size / 2;
        context.strokeRect(-half * 0.9, -half * 0.3, half * 1.3, half * 0.6);
        strokePolyline(context, [0.4, 0, 0.95, 0], half);
        strokePolyline(context, [-0.9, 0, -1.2, 0], half);
        strokePolyline(context, [-1.2, -0.3, -1.2, 0.3], half);
        strokePolyline(context, [-0.5, -0.3, -0.5, -0.1], half);
        strokePolyline(context, [-0.1, -0.3, -0.1, -0.1], half);
    }));
    // A filter: a funnel with a mesh.
    icons.push(new SymbolIconEntry(AirFilterType, (context, size) => {
        const half = size / 2;
        strokePolyline(context, [-0.9, -0.8, 0.9, -0.8, 0.15, 0.1, 0.15, 0.9, -0.15, 0.9, -0.15, 0.1, -0.9, -0.8], half);
        strokePolyline(context, [-0.5, -0.4, 0.5, -0.4], half);
    }));
    return icons;
}
