// A straight segment this long or longer carries a chevron at its middle.
const MIDDLE_CHEVRON_MIN_TILES = 3;

/**
 * The cells of one belt line that carry a chevron: the tail always, the head unless it is beside
 * the tail, and the middle of every straight segment of three tiles or more unless it is beside an
 * end's chevron, an even segment taking the downstream of its two middle tiles. A loop has no ends.
 * @param {Direction[]} directions - each cell's facing, upstream first
 * @param {boolean} isLoop - the last cell is the parent of the first
 * @returns {number[]} cell indices, ascending
 */
export function getChevronCellIndices(directions, isLoop) {
    const count = directions.length;
    const indices = new Set();
    if (!isLoop) {
        indices.add(count - 1);
        if (count !== 2) {
            indices.add(0);
        }
    }
    // A loop's cells are walked from a segment's start, so no segment wraps.
    let offset = 0;
    if (isLoop) {
        while (directions[offset] === directions[(offset + count - 1) % count]) {
            offset += 1;
        }
    }
    let start = 0;
    for (let index = 1; index <= count; index += 1) {
        const isSegmentEnd = index === count || directions[(offset + index) % count] !== directions[(offset + start) % count];
        if (isSegmentEnd) {
            const length = index - start;
            const middle = (offset + start + Math.floor(length / 2)) % count;
            if (length >= MIDDLE_CHEVRON_MIN_TILES && !isBesideChevron(indices, middle)) {
                indices.add(middle);
            }
            start = index;
        }
    }
    return Array.from(indices).sort((a, b) => a - b);
}

/**
 * Whether a chevron already sits on a cell next to this one along the line.
 * @param {Set<number>} indices
 * @param {number} index
 * @returns {boolean}
 */
function isBesideChevron(indices, index) {
    return indices.has(index - 1) || indices.has(index + 1);
}
