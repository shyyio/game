// Stroke primitives for symbol icons, which draw centered on the origin within a `size` box.

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number[]} points flat x, y pairs in units of the box half-size
 * @param {number} half
 * @param {boolean} [isClosed]
 */
export function strokePolyline(context, points, half, isClosed = false) {
    context.beginPath();
    context.moveTo(points[0] * half, points[1] * half);
    for (let index = 2; index < points.length; index += 2) {
        context.lineTo(points[index] * half, points[index + 1] * half);
    }
    if (isClosed) {
        context.closePath();
    }
    context.stroke();
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 */
export function strokeCircle(context, x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.stroke();
}

/**
 * A zigzag between two points on a line, like a resistor; positions in units of the box half-size.
 * @param {CanvasRenderingContext2D} context
 * @param {Object} zigzag
 * @param {number} zigzag.half
 * @param {number} zigzag.fromX
 * @param {number} zigzag.toX
 * @param {number} zigzag.y
 * @param {number} zigzag.amplitude
 * @param {number} zigzag.teeth
 */
export function strokeZigzag(context, {
    half,
    fromX,
    toX,
    y,
    amplitude,
    teeth,
}) {
    const points = [fromX, y];
    const step = (toX - fromX) / (teeth * 2);
    for (let tooth = 0; tooth < teeth * 2; tooth += 1) {
        let sign = 1;
        if (tooth % 2 === 0) {
            sign = -1;
        }
        points.push(fromX + step * (tooth + 0.5), y + sign * amplitude);
    }
    points.push(toX, y);
    strokePolyline(context, points, half);
}
