/**
 * The icon an object type's symbol shows in its body, drawn centered on the origin within a
 * `size` box in the body's stroke color.
 */
export class SymbolIconEntry {

    /**
     * @param {ObjectType} type
     * @param {function(CanvasRenderingContext2D, number): void} draw
     */
    constructor(type, draw) {
        this.type = type;
        this.draw = draw;
    }
}
