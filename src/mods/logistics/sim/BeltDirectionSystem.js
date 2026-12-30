import {AbstractSystem, Direction, LANE_LEVEL_SURFACE, chunkKeyAt, getPortOnEdgeOrNull, isPortConnecting, portAt} from "@spup/sdk";
import {getReversedBeltKind} from "../common/constants.js";
import {BeltType, getBeltTypeByKind, isBeltType} from "../common/objectTypes.js";

// A line has two ends, each joined at most once, after its own ports are met.
const MAX_TURNS_PER_LINE = 3;

/**
 * The edge crossed the other way.
 * @param {Vec} edge
 * @returns {Vec}
 */
function invertEdge(edge) {
    return {
        x: edge.x - Direction.dx(edge.direction),
        y: edge.y - Direction.dy(edge.direction),
        direction: Direction.invert(edge.direction),
    };
}

/**
 * Turns belt lines around as they meet ports and each other. A line runs whichever way the port at
 * one of its ends says; until it has one, its direction is provisional and either way will do.
 */
export class BeltDirectionSystem extends AbstractSystem {

    /**
     * @param {GameEngine} engine
     */
    constructor(engine) {
        super();
        this.engine = engine;
        /**
         * What spawned, and the belts whose end lost an object, since the last message was applied.
         * @type {Set<number>}
         */
        this._changedEids = new Set();
        this._isTurning = false;
    }

    onSpawn(eid, objectRef) {
        if (!this._isTurning) {
            this._changedEids.add(eid);
        }
    }

    onDespawn(eid, objectRef) {
        this._changedEids.delete(eid);
        if (this._isTurning) {
            return;
        }
        for (const beltEid of this._collectJoinedBeltEids(eid)) {
            this._changedEids.add(beltEid);
        }
    }

    onMessageApplied() {
        const settledEids = new Set();
        const changedEids = Array.from(this._changedEids);
        this._changedEids.clear();
        for (const changedEid of changedEids) {
            for (const beltEid of this._collectBeltEidsMeeting(changedEid)) {
                if (!settledEids.has(beltEid)) {
                    this._settleLine(beltEid);
                    for (const settledEid of this.engine.lanes.getRunEidsByCellEid(beltEid)) {
                        settledEids.add(settledEid);
                    }
                }
            }
        }
    }

    /**
     * The belts an object takes items from or hands them to.
     * @private
     * @param {number} eid
     * @returns {number[]}
     */
    _collectJoinedBeltEids(eid) {
        const {placed, ports} = this.engine;
        const type = placed.getObjectTypeByEid(eid);
        const position = this.engine.Position;
        const getPortEid = port => {
            const edge = portAt(port, position.x[eid], position.y[eid], position.direction[eid]);
            return ports.getPortEidAt(edge.x, edge.y, edge.direction);
        };
        return [
            ...type.inputPorts.flatMap(port => ports.getProducerEidsByPortEid(getPortEid(port))),
            ...type.outputPorts.flatMap(port => ports.getConsumerEidsByPortEid(getPortEid(port))),
        ].filter(joinedEid => isBeltType(placed.getObjectTypeByEid(joinedEid)));
    }

    /**
     * The belts a changed object may turn: itself, or those whose end points the wrong way at one of its ports.
     * @private
     * @param {number} eid
     * @returns {number[]}
     */
    _collectBeltEidsMeeting(eid) {
        const type = this.engine.placed.getObjectTypeByEid(eid);
        if (isBeltType(type)) {
            return [eid];
        }
        const position = this.engine.Position;
        const beltEids = [];
        for (const port of type.inputPorts) {
            const edge = invertEdge(portAt(port, position.x[eid], position.y[eid], position.direction[eid]));
            for (const consumerEid of this._getConsumerEidsAt(edge, LANE_LEVEL_SURFACE)) {
                beltEids.push(consumerEid);
            }
        }
        for (const port of type.outputPorts) {
            const edge = invertEdge(portAt(port, position.x[eid], position.y[eid], position.direction[eid]));
            for (const producerEid of this._getProducerEidsAt(edge, LANE_LEVEL_SURFACE)) {
                beltEids.push(producerEid);
            }
        }
        return beltEids.filter(beltEid => isBeltType(this.engine.placed.getObjectTypeByEid(beltEid)));
    }

    /**
     * Turns the line through a belt, or the lines it runs into, until they agree.
     * @private
     * @param {number} beltEid
     * @returns {void}
     */
    _settleLine(beltEid) {
        for (let turn = 0; turn < MAX_TURNS_PER_LINE; turn += 1) {
            const lineEids = this.engine.lanes.getRunEidsByCellEid(beltEid);
            const opposedEids = this._collectOpposedEids(lineEids);
            if (opposedEids.length === 0) {
                return;
            }
            if (this._canTurnLine(lineEids)) {
                this._turnLine(lineEids);
                continue;
            }
            const looseEid = opposedEids.find(opposedEid => isBeltType(this.engine.placed.getObjectTypeByEid(opposedEid))
                && this._canTurnLine(this.engine.lanes.getRunEidsByCellEid(opposedEid)));
            if (looseEid === undefined) {
                return;
            }
            this._turnLine(this.engine.lanes.getRunEidsByCellEid(looseEid));
        }
    }

    /**
     * What a line's two ends would connect to if it ran the other way.
     * @private
     * @param {number[]} lineEids - head first
     * @returns {number[]}
     */
    _collectOpposedEids(lineEids) {
        const headEid = lineEids[0];
        const tailEid = lineEids[lineEids.length - 1];
        return [
            ...this._getConsumerEidsAt(invertEdge(this.engine.lanes.getInputEdgeByCellEid(headEid)), this.engine.placed.getObjectTypeByEid(headEid).behavior.inLevel),
            ...this._getProducerEidsAt(invertEdge(this.engine.lanes.getOutputEdgeByCellEid(tailEid)), this.engine.placed.getObjectTypeByEid(tailEid).behavior.outLevel),
        ];
    }

    /**
     * Whether no port holds a line to its direction and every belt of it may stand turned around.
     * @private
     * @param {number[]} lineEids - head first
     * @returns {boolean}
     */
    _canTurnLine(lineEids) {
        const position = this.engine.Position;
        return !this._isLineConnected(lineEids)
            && lineEids.every(eid => this.engine.isPlacementAllowed(
                this._getReversedTypeByEid(eid),
                position.x[eid],
                position.y[eid],
                this._getReversedDirectionByEid(eid),
            ));
    }

    /**
     * @private
     * @param {number} eid - a belt
     * @returns {ObjectType}
     */
    _getReversedTypeByEid(eid) {
        return getBeltTypeByKind(getReversedBeltKind(this.engine.placed.getObjectTypeByEid(eid).beltKind));
    }

    /**
     * @private
     * @param {number} eid - a belt
     * @returns {Direction}
     */
    _getReversedDirectionByEid(eid) {
        return Direction.invert(this.engine.lanes.getInputEdgeByCellEid(eid).direction);
    }

    /**
     * Whether a port other than a belt's holds a line to its direction.
     * @private
     * @param {number[]} lineEids - head first
     * @returns {boolean}
     */
    _isLineConnected(lineEids) {
        const headEid = lineEids[0];
        const tailEid = lineEids[lineEids.length - 1];
        const endpointEids = [
            ...this._getProducerEidsAt(this.engine.lanes.getInputEdgeByCellEid(headEid), this.engine.placed.getObjectTypeByEid(headEid).behavior.inLevel),
            ...this._getConsumerEidsAt(this.engine.lanes.getOutputEdgeByCellEid(tailEid), this.engine.placed.getObjectTypeByEid(tailEid).behavior.outLevel),
        ];
        return endpointEids.some(eid => !isBeltType(this.engine.placed.getObjectTypeByEid(eid)));
    }

    /**
     * Turns every belt of a line around where it stands.
     * @private
     * @param {number[]} lineEids
     * @returns {void}
     */
    _turnLine(lineEids) {
        const {engine} = this;
        const position = engine.Position;
        this._isTurning = true;
        for (const eid of lineEids) {
            engine.ports.unbindEndpoints(eid, engine.placed.getObjectTypeByEid(eid), position.x[eid], position.y[eid], position.direction[eid]);
        }
        engine.lanes.removeCells(lineEids);
        for (const eid of lineEids) {
            engine.placed.replaceType(eid, this._getReversedTypeByEid(eid), this._getReversedDirectionByEid(eid));
        }
        engine.lanes.rebuildCells(lineEids);
        engine.ports.collectUnreferenced();
        for (const chunkKey of new Set(lineEids.map(eid => chunkKeyAt(position.x[eid], position.y[eid])))) {
            engine.notifyChunkChanged(chunkKey);
        }
        this._isTurning = false;
    }

    /**
     * The objects taking items over an edge at a level.
     * @private
     * @param {Vec} edge
     * @param {LaneLevel} level
     * @returns {number[]}
     */
    _getConsumerEidsAt(edge, level) {
        const portEid = this.engine.ports.getPortEidAtOrNull(edge.x, edge.y, edge.direction);
        if (portEid === null) {
            return [];
        }
        return this.engine.ports.getConsumerEidsByPortEid(portEid).filter(eid => {
            const type = this.engine.placed.getObjectTypeByEid(eid);
            if (isBeltType(type)) {
                return type.behavior.inLevel === level;
            }
            return level === LANE_LEVEL_SURFACE && this._isEdgePortConnecting(eid, type.inputPorts, edge);
        });
    }

    /**
     * The objects handing items over an edge at a level.
     * @private
     * @param {Vec} edge
     * @param {LaneLevel} level
     * @returns {number[]}
     */
    _getProducerEidsAt(edge, level) {
        const portEid = this.engine.ports.getPortEidAtOrNull(edge.x, edge.y, edge.direction);
        if (portEid === null) {
            return [];
        }
        return this.engine.ports.getProducerEidsByPortEid(portEid).filter(eid => {
            const type = this.engine.placed.getObjectTypeByEid(eid);
            if (isBeltType(type)) {
                return type.behavior.outLevel === level;
            }
            return level === LANE_LEVEL_SURFACE && this._isEdgePortConnecting(eid, type.outputPorts, edge);
        });
    }

    /**
     * Whether the port an object has on an edge connects to a belt's.
     * @private
     * @param {number} eid
     * @param {PortDefinition[]} ports
     * @param {Vec} edge
     * @returns {boolean}
     */
    _isEdgePortConnecting(eid, ports, edge) {
        const position = this.engine.Position;
        const port = getPortOnEdgeOrNull({
            ports,
            tileX: position.x[eid],
            tileY: position.y[eid],
            direction: position.direction[eid],
            edge,
        });
        return isPortConnecting(port, this.engine.placed.getObjectTypeByEid(eid), BeltType.inputPorts[0], BeltType);
    }
}
