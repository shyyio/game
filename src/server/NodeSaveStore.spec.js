import {test} from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import Database from "better-sqlite3";
import {NodeSaveStore} from "@/server/NodeSaveStore.js";
import {makeGame} from "@/test/ecsSim.js";
import {tempDir} from "@/test/tempDir.js";

test("a real table field is stored as a real, whole numbers included", async (t) => {
    const path = join(tempDir(t), "world.sqlite3");
    const store = new NodeSaveStore(path);
    const snapshot = (await makeGame()).serialize();
    const rows = [{distance: 12.3456789}, {distance: 5}];
    snapshot.tables = [{name: "Probe", fields: [{name: "distance", kind: "real"}], rows}];
    await store.save(snapshot);
    assert.deepEqual((await store.load()).tables[0].rows, rows);
    store.close();
    const db = new Database(path, {readonly: true});
    t.after(() => db.close());
    assert.deepEqual(db.prepare('SELECT DISTINCT typeof(distance) AS type FROM "Probe"').all(), [{type: "real"}]);
});
