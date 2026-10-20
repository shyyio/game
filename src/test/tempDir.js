import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

/**
 * A fresh directory removed when the test ends.
 * @param {object} t
 * @returns {string}
 */
export function tempDir(t) {
    const dir = mkdtempSync(join(tmpdir(), "spup-"));
    t.after(() => rmSync(dir, {recursive: true, force: true}));
    return dir;
}
