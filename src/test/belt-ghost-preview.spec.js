import {test} from "node:test";
import assert from "node:assert/strict";
import {Direction} from "@/common/constants.js";
import {NO_EID} from "@/sim/AbstractComponent.js";
import {ObjectsView, ObjectPreviewEntry, ObjectClientEntry} from "@/client/state/ObjectsState.js";
import {
    BeltType,
    BeltTunnelDownType,
    BeltTunnelUpType,
    BeltRampUp1Type,
    BeltElevated1Type,
    BeltRampDown1Type,
    SplitterType,
    isBeltType,
} from "@/mods/logistics/common/objectTypes.js";
import {getBeltIncomingByEntry, collectPreviewIncomings} from "@/mods/logistics/common/geometry.js";
import {placeObjectInCache} from "@/test/objectCacheFixture.js";
import {makeGameEngine} from "@/test/ecsSim.js";

const GHOST_TILE_X = 5;
const GHOST_TILE_Y = 5;
const RANDOM_ARRANGEMENT_COUNT = 10000;
const STANDING_TYPES = [
    BeltType,
    BeltElevated1Type,
    BeltRampUp1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
    SplitterType,
];
// Weighted toward the kinds that merge, so random runs bend often.
const RANDOM_STANDING_TYPES = [
    BeltType,
    BeltType,
    BeltElevated1Type,
    BeltElevated1Type,
    BeltRampUp1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    BeltTunnelUpType,
    SplitterType,
];
const DIRECTIONS = [Direction.UP, Direction.RIGHT, Direction.DOWN, Direction.LEFT];
const GHOST_TYPES = [
    BeltType,
    BeltElevated1Type,
    BeltRampUp1Type,
    BeltRampDown1Type,
    BeltTunnelDownType,
    SplitterType,
];

/**
 * One object an arrangement stands around the ghost tile, in placement order.
 */
class StandingEntry {

    constructor(type, tileX, tileY, direction) {
        this.type = type;
        this.tileX = tileX;
        this.tileY = tileY;
        this.direction = direction;
    }
}

/**
 * A deterministic generator, so a failing arrangement reproduces.
 */
class SeededRandom {

    constructor(seed) {
        this._state = seed;
    }

    nextInt(bound) {
        this._state = (this._state * 1103515245 + 12345) % 2147483648;
        // The low bits of this generator cycle quickly; the high ones do not.
        return Math.floor(this._state / 65536) % bound;
    }

    pick(values) {
        return values[this.nextInt(values.length)];
    }
}

/**
 * The way items enter a placed belt, as the sim's lane rebuild resolved it.
 */
function getSimIncoming(engine, eid) {
    return Direction.toWorld(engine.lanes.getParentEdgeByCellEid(eid), engine.Position.direction[eid]);
}

/**
 * The object cache a client holds over the sim's placed objects.
 */
function mirrorCache(engine, placed) {
    const cache = new ObjectsView(null);
    for (const {eid, entry} of placed) {
        placeObjectInCache(cache, {
            id: engine.placed.getObjectRefByEid(eid),
            type: entry.type,
            tileX: entry.tileX,
            tileY: entry.tileY,
            direction: entry.direction,
        });
    }
    return cache;
}

function describeArrangement(standing, ghosts) {
    const describe = entry => `${entry.type.name} at ${entry.tileX},${entry.tileY} facing ${entry.direction}`;
    return `${standing.map(describe).join("; ")} | ghosts ${ghosts.map(describe).join("; ")}`;
}

/**
 * Places the arrangement, checks the client's preview of placing the ghosts in order, each
 * replacing what stands on its layer, against what placing them does in the sim, then clears the
 * world. Returns whether the sim placed every ghost, so the check ran.
 */
function checkArrangement(engine, standing, ghosts) {
    const placed = [];
    for (const entry of standing) {
        const eid = engine.placed.spawn({objectTypeId: entry.type.objectTypeId, tileX: entry.tileX, tileY: entry.tileY, direction: entry.direction});
        // A refused spawn answers with the cell's standing occupant.
        if (eid !== NO_EID && !placed.some(other => other.eid === eid)) {
            placed.push({eid, entry});
        }
    }
    const cache = mirrorCache(engine, placed);
    const before = new Map();
    for (const {eid, entry} of placed) {
        if (isBeltType(entry.type)) {
            before.set(engine.placed.getObjectRefByEid(eid), getSimIncoming(engine, eid));
        }
    }

    const replacedIds = new Set();
    for (const ghost of ghosts) {
        const replaced = cache.getObjectAtOrNull(ghost.tileX, ghost.tileY, ghost.type.getFootprintAt(ghost.tileX, ghost.tileY, ghost.direction)[0].layer);
        if (replaced !== null) {
            replacedIds.add(replaced.id);
        }
    }
    cache.setPreview(ghosts.map((ghost, order) => new ObjectPreviewEntry(order, ghost.tileX, ghost.tileY, new ObjectClientEntry(ghost.type, ghost.direction))), Array.from(replacedIds));
    const preview = cache.getPreviewView();
    const predictedGhostIncomings = preview.getPlacedEntries().map(entry => {
        if (isBeltType(entry.data.type)) {
            return getBeltIncomingByEntry(preview, entry);
        }
        return null;
    });
    const predicted = collectPreviewIncomings(preview);

    for (const id of replacedIds) {
        engine.placed.despawn(engine.placed.getEidByObjectRefOrNull(id));
    }
    const ghostEids = [];
    for (const ghost of ghosts) {
        const eid = engine.placed.spawn({objectTypeId: ghost.type.objectTypeId, tileX: ghost.tileX, tileY: ghost.tileY, direction: ghost.direction});
        // A refused spawn answers with a standing or earlier ghost's eid.
        if (eid !== NO_EID && !ghostEids.includes(eid) && cache.get(engine.placed.getObjectRefByEid(eid)) === null) {
            ghostEids.push(eid);
        }
    }
    const isChecked = ghostEids.length === ghosts.length;
    if (isChecked) {
        const where = describeArrangement(standing, ghosts);
        for (const [index, eid] of ghostEids.entries()) {
            if (isBeltType(ghosts[index].type)) {
                assert.equal(predictedGhostIncomings[index], getSimIncoming(engine, eid), `ghost ${index} incoming: ${where}`);
            }
        }
        for (const [objectRef, incoming] of before) {
            const eid = engine.placed.getEidByObjectRefOrNull(objectRef);
            if (eid === null) {
                continue;
            }
            let expected = incoming;
            if (predicted.has(objectRef)) {
                expected = predicted.get(objectRef);
            }
            assert.equal(expected, getSimIncoming(engine, eid), `${cache.get(objectRef).data.type.name} at ${cache.get(objectRef).tileX},${cache.get(objectRef).tileY} incoming: ${where}`);
        }
    }
    for (const eid of ghostEids) {
        engine.placed.despawn(eid);
    }
    for (const entry of cache.values()) {
        const eid = engine.placed.getEidByObjectRefOrNull(entry.id);
        if (eid !== null) {
            engine.placed.despawn(eid);
        }
    }
    return isChecked;
}

test("a belt ghost previews every orthogonal arrangement of belts the way placing it rebends them", async () => {
    const engine = await makeGameEngine();
    const states = [null, Direction.UP, Direction.RIGHT, Direction.DOWN, Direction.LEFT];
    for (let code = 0; code < states.length ** 4; code += 1) {
        for (const ghostDirection of DIRECTIONS) {
            const standing = [];
            for (let side = 0; side < 4; side += 1) {
                const direction = states[Math.floor(code / states.length ** side) % states.length];
                if (direction !== null) {
                    standing.push(new StandingEntry(BeltType, GHOST_TILE_X + Direction.dx(side), GHOST_TILE_Y + Direction.dy(side), direction));
                }
            }
            checkArrangement(engine, standing, [new StandingEntry(BeltType, GHOST_TILE_X, GHOST_TILE_Y, ghostDirection)]);
        }
    }
});

test("a belt ghost previews any one object of every kind and facing around it the way placing it rebends it", async () => {
    const engine = await makeGameEngine();
    for (const type of STANDING_TYPES) {
        for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
            for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
                for (const direction of DIRECTIONS) {
                    for (const ghostType of GHOST_TYPES) {
                        for (const ghostDirection of DIRECTIONS) {
                            checkArrangement(
                                engine,
                                [new StandingEntry(type, GHOST_TILE_X + offsetX, GHOST_TILE_Y + offsetY, direction)],
                                [new StandingEntry(ghostType, GHOST_TILE_X, GHOST_TILE_Y, ghostDirection)],
                            );
                        }
                    }
                }
            }
        }
    }
});

test("a belt ghost previews random mixed arrangements the way placing it rebends them", async () => {
    const engine = await makeGameEngine();
    const random = new SeededRandom(7);
    let checkedCount = 0;
    for (let i = 0; i < RANDOM_ARRANGEMENT_COUNT; i += 1) {
        const standing = [];
        const count = 1 + random.nextInt(6);
        for (let j = 0; j < count; j += 1) {
            standing.push(new StandingEntry(
                random.pick(RANDOM_STANDING_TYPES),
                GHOST_TILE_X - 1 + random.nextInt(3),
                GHOST_TILE_Y - 1 + random.nextInt(3),
                random.nextInt(4),
            ));
        }
        if (checkArrangement(engine, standing, [new StandingEntry(random.pick(GHOST_TYPES), GHOST_TILE_X, GHOST_TILE_Y, random.nextInt(4))])) {
            checkedCount += 1;
        }
    }
    assert.ok(checkedCount > RANDOM_ARRANGEMENT_COUNT / 2, `only ${checkedCount} arrangements placed every ghost`);
});

test("a pasted blueprint previews random arrangements the way placing it rebends its belts and the placed ones", async () => {
    const engine = await makeGameEngine();
    const random = new SeededRandom(11);
    let checkedCount = 0;
    for (let i = 0; i < RANDOM_ARRANGEMENT_COUNT; i += 1) {
        const standing = [];
        const standingCount = 1 + random.nextInt(6);
        for (let j = 0; j < standingCount; j += 1) {
            standing.push(new StandingEntry(
                random.pick(RANDOM_STANDING_TYPES),
                GHOST_TILE_X - 1 + random.nextInt(4),
                GHOST_TILE_Y - 1 + random.nextInt(4),
                random.nextInt(4),
            ));
        }
        const ghosts = [];
        const ghostCount = 2 + random.nextInt(3);
        for (let j = 0; j < ghostCount; j += 1) {
            ghosts.push(new StandingEntry(
                random.pick(GHOST_TYPES),
                GHOST_TILE_X + random.nextInt(2),
                GHOST_TILE_Y + random.nextInt(2),
                random.nextInt(4),
            ));
        }
        if (checkArrangement(engine, standing, ghosts)) {
            checkedCount += 1;
        }
    }
    assert.ok(checkedCount > RANDOM_ARRANGEMENT_COUNT / 5, `only ${checkedCount} arrangements placed every ghost`);
});
