import {
    BELT_TUNNEL_UP,
    BELT_TUNNEL_DOWN,
    MAX_UNDERGROUND_LENGTH,
} from "./constants.js";

/**
 * Whether a belt type is a tunnel entrance or exit.
 * @param {number} type
 * @returns {boolean}
 */
export function isTunnelMouth(type) {
    return type === BELT_TUNNEL_UP || type === BELT_TUNNEL_DOWN;
}

/**
 * @param {{x: number, y: number, type: number, direction: Direction} tunnelParent}
 * @param {{x: number, y: number, type: number, direction: Direction} options}
 * @returns {Point[]}
 */
export function getUndergroundBeltsToCreate(tunnelParent, options) {
    if (tunnelParent === null || tunnelParent.direction !== options.direction
        || !isTunnelMouth(tunnelParent.type)
        || (tunnelParent.x !== options.x && tunnelParent.y !== options.y)) {
        throw new Error("Invalid tunnel parent for underground belt creation");
    }

    const x1 = tunnelParent.type === BELT_TUNNEL_UP ? options.x : tunnelParent.x;
    const y1 = tunnelParent.type === BELT_TUNNEL_UP ? options.y : tunnelParent.y;
    let x2 = tunnelParent.type === BELT_TUNNEL_UP ? tunnelParent.x : options.x;
    let y2 = tunnelParent.type === BELT_TUNNEL_UP ? tunnelParent.y : options.y;

    let dx = 0;
    if (x2 !== x1) {
        if (x2 < x1) {
            dx = -1;
        } else {
            dx = 1;
        }
    }
    let dy = 0;
    if (y2 !== y1) {
        if (y2 < y1) {
            dy = -1;
        } else {
            dy = 1;
        }
    }

    x2 -= dx;
    y2 -= dy;

    let x = x1;
    let y = y1;

    const undergrounds = [];
    while (x !== x2 || y !== y2) {
        x += dx;
        y += dy;
        undergrounds.push({x, y});
    }

    if (undergrounds.length > MAX_UNDERGROUND_LENGTH) {
        return [];
    }

    return undergrounds;
}
