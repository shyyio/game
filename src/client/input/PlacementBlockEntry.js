/**
 * What blocks a placement.
 */
export class PlacementBlockEntry {

    /**
     * @param {string} reason shown to the player
     * @param {Point[]|null} tiles the tiles that cause it, in the footprint or beyond; null when the
     *     placement is blocked as a whole
     */
    constructor(reason, tiles) {
        this.reason = reason;
        this.tiles = tiles;
    }
}
