import {Direction} from "@/common/constants.js";
import {CreateObjectMessage} from "@/common/CoreMessages.js";
import {TraceType} from "@/mods/logistics/common/objectTypes.js";

/**
 * Lays one trace.
 * @param {GameEngine} engine
 * @param {number} tileX
 * @param {number} tileY
 * @returns {void}
 */
export function layTrace(engine, tileX, tileY) {
    engine.applyMessage(new CreateObjectMessage(TraceType.objectTypeId, tileX, tileY, Direction.UP));
}

/**
 * Joins placed devices on one logic network: a trace up from each device's pin to a bus row one
 * tile above the highest pin, and the bus spanning them all. Every tile on the way must be free.
 * @param {GameEngine} engine
 * @param {number[]} objectRefs
 * @returns {void}
 */
export function joinOnTraces(engine, objectRefs) {
    const pins = objectRefs.map(objectRef => getPinByObjectRef(engine, objectRef));
    let busTileY = Infinity;
    let fromTileX = Infinity;
    let toTileX = -Infinity;
    for (const pin of pins) {
        busTileY = Math.min(busTileY, pin.y - 1);
        fromTileX = Math.min(fromTileX, pin.x);
        toTileX = Math.max(toTileX, pin.x);
    }
    for (const pin of pins) {
        for (let tileY = busTileY + 1; tileY <= pin.y; tileY += 1) {
            layTrace(engine, pin.x, tileY);
        }
    }
    for (let tileX = fromTileX; tileX <= toTileX; tileX += 1) {
        layTrace(engine, tileX, busTileY);
    }
}

/**
 * The tile a placed device takes its signal from.
 * @param {GameEngine} engine
 * @param {number} objectRef
 * @returns {Point}
 */
function getPinByObjectRef(engine, objectRef) {
    const eid = engine.placed.getEidByObjectRefOrNull(objectRef);
    const type = engine.placed.getObjectTypeByTypeId(engine.placed.getObjectTypeIdByEid(eid));
    const position = engine.Position;
    return type.getSignalPinAt(position.x[eid], position.y[eid], position.direction[eid]);
}
