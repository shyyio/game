/**
 * The icon a resource patch shows at its centroid, drawn centered on the origin within a `size`
 * box in the body's stroke color.
 */
export class ResourceIconEntry {

    /**
     * @param {ResourceType} resourceType
     * @param {function(CanvasRenderingContext2D, number): void} draw
     */
    constructor(resourceType, draw) {
        this.resourceType = resourceType;
        this.draw = draw;
    }
}
