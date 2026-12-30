import {AbstractModDeclaration, LogicKeyEntry, LogicKeyStateEntry} from "@spup/sdk";
import {KEYBINDING_BELT_LOWER, KEYBINDING_BELT_RAISE, LOGIC_KEY_OPEN} from "./common/constants.js";
import {
    BeltType,
    BeltTunnelDownType,
    BeltTunnelUpType,
    BeltUndergroundType,
    BeltRampUp1Type,
    BeltElevated1Type,
    BeltRampDown1Type,
    BeltBendLeftType,
    BeltBendRightType,
    BeltElevated1BendLeftType,
    BeltElevated1BendRightType,
    SplitterType,
    RoadType,
    HousingType,
    GateType,
    TraceType,
    LogicTerminalType,
} from "./common/objectTypes.js";
import {LogicSnapshotEvent} from "./common/events.js";
import {
    SetGateOpenMessage,
    LogicSnapshotRequestMessage,
    ConfigureLogicRulesMessage,
} from "./common/messages.js";

export class LogisticsDeclaration extends AbstractModDeclaration {

    /**
     * @returns {string}
     */
    get name() {
        return "Logistics";
    }

    get keybindingEntries() {
        return [KEYBINDING_BELT_RAISE, KEYBINDING_BELT_LOWER];
    }

    get objectTypes() {
        // The mouth/underground kinds append after the originals, keeping prior objectTypeIds stable.
        return [
            BeltType,
            SplitterType,
            RoadType,
            HousingType,
            BeltTunnelDownType,
            BeltTunnelUpType,
            BeltUndergroundType,
            GateType,
            TraceType,
            LogicTerminalType,
            BeltRampUp1Type,
            BeltElevated1Type,
            BeltRampDown1Type,
            BeltBendLeftType,
            BeltBendRightType,
            BeltElevated1BendLeftType,
            BeltElevated1BendRightType,
        ];
    }

    get wireClasses() {
        return [
            SetGateOpenMessage,
            LogicSnapshotEvent,
            LogicSnapshotRequestMessage,
            ConfigureLogicRulesMessage,
        ];
    }

    get logicKeys() {
        return {[LOGIC_KEY_OPEN]: new LogicKeyEntry("Open", [
            new LogicKeyStateEntry(1, "Open", "is open"),
            new LogicKeyStateEntry(0, "Close", "is closed"),
        ], "Gate state")};
    }
}
