/**
 * The icon an object type's symbol shows in its body, drawn centered on the origin within a
 * `size` box in the body's stroke color.
 */
export class SymbolIconEntry {

    /**
     * @param {ObjectType} type
     * @param {function(CanvasRenderingContext2D, number): void} draw
     * @param {boolean} [isBodyDashed] - the type marks ground rather than standing on it
     */
    constructor(type, draw, isBodyDashed = false) {
        this.type = type;
        this.draw = draw;
        this.isBodyDashed = isBodyDashed;
    }
}
