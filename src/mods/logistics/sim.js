import {AbstractSimMod, chunkKeyAt} from "@spup/sdk";
import {
    SetGateOpenMessage,
    LogicSnapshotRequestMessage,
    ConfigureLogicRulesMessage,
} from "./common/messages.js";
import {LogicSnapshotEvent} from "./common/events.js";
import {isGateType, isTerminalType} from "./common/objectTypes.js";
import {
    LOGIC_RULE_TABLE,
    LOGIC_CONDITION_TABLE,
    LOGIC_RULE_CAP,
    LOGIC_CONDITION_CAP,
    LOGIC_COMPARATOR_AT_LEAST,
    LOGIC_COMPARATOR_NOT,
    LOGIC_CONDITION_KIND_DEVICE,
    LOGIC_CONDITION_KIND_STORED,
} from "./common/constants.js";
import {LogicNetworkIndex} from "./sim/LogicNetworkIndex.js";
import {LogicRule, LogicRuleCache, LogicCondition} from "./sim/LogicRuleCache.js";

/**
 * Handles the Logistics mod's session messages; all tick logic lives in the behaviors.
 */
export class LogisticsSimMod extends AbstractSimMod {

    /**
     * No engine content; everything installs through the behaviors.
     * @param {GameEngine} engine
     * @returns {void}
     */
    init(engine) {
        this._engine = engine;
    }

    /**
     * @returns {object[]}
     */
    serializeTables() {
        return this._engine.resolve(LogicRuleCache).serializeTables();
    }

    /**
     * @param {Map<string, object>} tablesByName
     * @returns {void}
     */
    deserializeTables(tablesByName) {
        this._engine.resolve(LogicRuleCache).deserializeTables(
            tablesByName.get(LOGIC_RULE_TABLE),
            tablesByName.get(LOGIC_CONDITION_TABLE),
        );
    }

    /**
     * @param {AbstractMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @returns {boolean}
     */
    onSessionMessage(message, session, game) {
        if (message instanceof SetGateOpenMessage) {
            this._dispatchSetGateOpen(message, session, game);
            return true;
        }
        if (message instanceof LogicSnapshotRequestMessage) {
            this._publishLogicSnapshot(message, session, game);
            return true;
        }
        if (message instanceof ConfigureLogicRulesMessage) {
            this._configureRules(message, session, game);
            return true;
        }
        return false;
    }

    /**
     * Buffers a toggle for anyone with build rights on the gate's chunk.
     * @param {SetGateOpenMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @private
     */
    _dispatchSetGateOpen(message, session, game) {
        const engine = game.simEngine;
        const eid = engine.placed.getEidByObjectRefOrNull(message.objectRef);
        if (eid === null) {
            return;
        }
        const objectTypeId = engine.placed.getObjectTypeIdByEid(eid);
        const type = engine.placed.getObjectTypeByTypeId(objectTypeId);
        if (type === undefined || !isGateType(type)) {
            return;
        }
        const x = engine.Position.x[eid];
        const y = engine.Position.y[eid];
        // Mod messages bypass the core placement gate, so gates check build rights themselves.
        if (!engine.canBuildIn(session.playerRef, chunkKeyAt(x, y))) {
            // Correct the sender's optimistic flip with the authoritative state.
            game.bus.publishTo(session.sessionRef, engine.sync.getObjectFieldsEventByEid(engine.components.getComponentByName("Gate"), eid));
            return;
        }
        engine.placed.getBehaviorByTypeId(objectTypeId).requestOpen(engine, eid, message.isOpen);
    }

    /**
     * Replaces a terminal's rule list for anyone with build rights on its chunk; an over-cap or
     * malformed list is dropped whole.
     * @param {ConfigureLogicRulesMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @private
     */
    _configureRules(message, session, game) {
        const engine = game.simEngine;
        const eid = engine.placed.getEidByObjectRefOrNull(message.objectRef);
        if (eid === null) {
            return;
        }
        const type = engine.placed.getObjectTypeByTypeId(engine.placed.getObjectTypeIdByEid(eid));
        if (type === undefined || !isTerminalType(type)) {
            return;
        }
        // Mod messages bypass the core placement gate, so rules check build rights themselves.
        const x = engine.Position.x[eid];
        const y = engine.Position.y[eid];
        if (!engine.canBuildIn(session.playerRef, chunkKeyAt(x, y))) {
            return;
        }
        const ruleCount = message.actionDeviceIds.length;
        if (ruleCount > LOGIC_RULE_CAP) {
            return;
        }
        // Unregistered keys survive into the snapshot and blow up the panel's throwing lookups.
        const registry = engine.modRegistry;
        const rules = [];
        let conditionAt = 0;
        for (let i = 0; i < ruleCount; i += 1) {
            if (!registry.hasLogicKey(message.actionKeys[i])) {
                return;
            }
            const conditionCount = message.conditionCounts[i];
            if (conditionCount < 0 || conditionCount > LOGIC_CONDITION_CAP) {
                return;
            }
            const conditions = [];
            for (let c = conditionAt; c < conditionAt + conditionCount; c += 1) {
                if (message.condKinds[c] !== LOGIC_CONDITION_KIND_DEVICE
                    && message.condKinds[c] !== LOGIC_CONDITION_KIND_STORED) {
                    return;
                }
                if (message.condComparators[c] < LOGIC_COMPARATOR_AT_LEAST
                    || message.condComparators[c] > LOGIC_COMPARATOR_NOT) {
                    return;
                }
                // A stored condition leaves its key at 0; a device condition names a real one.
                if (message.condKinds[c] === LOGIC_CONDITION_KIND_DEVICE
                    && !registry.hasLogicKey(message.condKeys[c])) {
                    return;
                }
                conditions.push(new LogicCondition(
                    message.condKinds[c],
                    message.condDeviceIds[c],
                    message.condItemTypeIds[c],
                    message.condKeys[c],
                    message.condComparators[c],
                    message.condValues[c],
                ));
            }
            conditionAt += conditionCount;
            rules.push(new LogicRule(
                message.actionDeviceIds[i],
                message.actionKeys[i],
                message.actionValues[i],
                conditions,
            ));
        }
        engine.resolve(LogicRuleCache).setRules(message.objectRef, rules);
    }

    /**
     * Answers a terminal's network snapshot directly to the requesting session.
     * @param {LogicSnapshotRequestMessage} message
     * @param {AbstractSession} session
     * @param {Game} game
     * @private
     */
    _publishLogicSnapshot(message, session, game) {
        const engine = game.simEngine;
        const eid = engine.placed.getEidByObjectRefOrNull(message.objectRef);
        if (eid === null) {
            return;
        }
        const type = engine.placed.getObjectTypeByTypeId(engine.placed.getObjectTypeIdByEid(eid));
        if (type === undefined || !isTerminalType(type)) {
            return;
        }
        const terminals = engine.components.getComponentByName("LogicTerminal");
        const tier = terminals.store.tier[terminals.getRowByEid(eid)];
        const networks = engine.resolve(LogicNetworkIndex);
        const deviceObjectRefs = [];
        const deviceTypeIds = [];
        const deviceTileXs = [];
        const deviceTileYs = [];
        let linked = 0;
        const network = networks.getNetworkByObjectRefOrNull(message.objectRef);
        if (network !== null) {
            linked = 1;
            const position = engine.Position;
            for (const deviceId of network.deviceIds) {
                if (deviceId === message.objectRef) {
                    continue;
                }
                const deviceEid = engine.placed.getEidByObjectRefOrNull(deviceId);
                if (deviceEid === null) {
                    continue;
                }
                deviceObjectRefs.push(deviceId);
                deviceTypeIds.push(engine.placed.getObjectTypeIdByEid(deviceEid));
                deviceTileXs.push(position.x[deviceEid]);
                deviceTileYs.push(position.y[deviceEid]);
            }
        }
        const rules = engine.resolve(LogicRuleCache).getRulesByObjectRef(message.objectRef);
        const conditions = rules.flatMap(rule => rule.conditions);
        game.bus.publishTo(session.sessionRef, new LogicSnapshotEvent(
            message.objectRef, linked, tier, deviceObjectRefs, deviceTypeIds, deviceTileXs, deviceTileYs,
            rules.map(rule => rule.actionDeviceId),
            rules.map(rule => rule.actionKey),
            rules.map(rule => rule.actionValue),
            rules.map(rule => Number(rule.suspended)),
            rules.map(rule => rule.conditions.length),
            conditions.map(condition => condition.kind),
            conditions.map(condition => condition.deviceId),
            conditions.map(condition => condition.itemTypeId),
            conditions.map(condition => condition.key),
            conditions.map(condition => condition.comparator),
            conditions.map(condition => condition.value),
        ));
    }
}
