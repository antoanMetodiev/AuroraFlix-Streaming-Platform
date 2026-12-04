/**
 * The friends/notifications data is pushed over the WebSocket only. The
 * 5 s / 25 s / 30 s backstop polls were removed on 2026-12-04 (one signed-in
 * tab was ~40% of all Worker traffic); this keeps them from coming back.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("friends data is push-only", () => {
  for (const file of ["./use-friends.ts", "../components/friends/notifications-bell.tsx"]) {
    it(`${file} has no timers`, () => {
      const code = read(file).replace(/\/\/.*$/gm, "");
      assert.doesNotMatch(code, /setInterval|setTimeout/);
    });
  }

  it("a reconnected socket tells the subscribers to re-read", () => {
    assert.match(read("./friends-events.ts"), /"socket_reconnected"/);
    assert.match(read("./use-friend-request-socket.ts"), /if \(everOpened\) callbackRef\.current\("socket_reconnected"\)/);
  });
});
