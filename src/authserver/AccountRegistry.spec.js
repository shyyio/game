import {test} from "node:test";
import assert from "node:assert/strict";
import {NodeAccountStore} from "@/authserver/NodeAccountStore.js";
import {AccountRegistry} from "@/authserver/AccountRegistry.js";

test("getOrAdd is idempotent and allocates stable ids from 1", () => {
    const accounts = new AccountRegistry(new NodeAccountStore());
    const alice = accounts.getOrInsertByUsername("alice");
    const bob = accounts.getOrInsertByUsername("bob");
    assert.equal(alice.accountId, 1);
    assert.equal(bob.accountId, 2);
    assert.deepEqual(accounts.getOrInsertByUsername("alice"), alice);
});

test("invalid usernames are rejected", () => {
    const accounts = new AccountRegistry(new NodeAccountStore());
    assert.throws(() => accounts.getOrInsertByUsername(" alice"), RangeError, "leading space");
    assert.throws(() => accounts.getOrInsertByUsername("ab"), RangeError, "too short");
});

test("unknown ids break loudly", () => {
    const accounts = new AccountRegistry(new NodeAccountStore());
    assert.throws(() => accounts.getPlayerByRef(7), RangeError);
});

test("accounts persist across registries sharing a store", () => {
    const store = new NodeAccountStore();
    const alice = new AccountRegistry(store).getOrInsertByUsername("alice");
    const reopened = new AccountRegistry(store);
    assert.equal(reopened.getPlayerByRef(alice.accountId).username, "alice");
    assert.deepEqual(reopened.getOrInsertByUsername("alice"), alice);
});
