/**
 * lib/admin-tools — the admin's on/off switch for admin tools on the site.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminToolsEnabled, rememberAdmin, rememberedAdmin, setAdminToolsEnabled, subscribeAdminTools, type KeyValueStore } from "./admin-tools.ts";

function memory(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

describe("admin tools switch", () => {
  it("is on by default, and remembers off / on", () => {
    const store = memory();
    assert.equal(adminToolsEnabled(store), true);
    setAdminToolsEnabled(false, store);
    assert.equal(adminToolsEnabled(store), false);
    setAdminToolsEnabled(true, store);
    assert.equal(adminToolsEnabled(store), true);
  });

  it("tells subscribers when it changes", () => {
    const store = memory();
    let calls = 0;
    const off = subscribeAdminTools(() => calls++);
    setAdminToolsEnabled(false, store);
    off();
    setAdminToolsEnabled(true, store);
    assert.equal(calls, 1);
  });

  it("is on without storage (server render, blocked storage)", () => {
    assert.equal(adminToolsEnabled(null), true);
  });
});

describe("remembered admin", () => {
  it("only for the same user, and forgotten when the server says no", () => {
    const store = memory();
    assert.equal(rememberedAdmin("user_a", store), false);
    rememberAdmin("user_a", true, store);
    assert.equal(rememberedAdmin("user_a", store), true);
    assert.equal(rememberedAdmin("user_b", store), false);
    assert.equal(rememberedAdmin(undefined, store), false);
    rememberAdmin("user_b", false, store);
    assert.equal(rememberedAdmin("user_a", store), true, "another account's no doesn't forget user_a");
    rememberAdmin("user_a", false, store);
    assert.equal(rememberedAdmin("user_a", store), false);
  });
});
