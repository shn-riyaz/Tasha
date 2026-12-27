import test from "node:test";
import assert from "node:assert/strict";
import { change } from "./hooks.mjs";
const mine = { theme: "dark", hooks: { Stop: [{ matcher: "x", hooks: [{ type: "command", command: "echo hi" }] }], SessionStart: [{ hooks: [{ type: "command", command: "a" }] }] }, env: { A: "1" } };

test("installing keeps everything else, and twice is the same as once", () => {
  const one = change(mine, true); assert.equal(one.theme, "dark"); assert.deepEqual(one.env, { A: "1" });
  assert.deepEqual(one.hooks.Stop[0], mine.hooks.Stop[0]); assert.equal(one.hooks.Stop.length, 2); assert.deepEqual(one.hooks.SessionStart, mine.hooks.SessionStart);
  assert.deepEqual(change(one, true), one);
});
test("removing brings back exactly what was there", () => { assert.deepEqual(change(change(mine, true), false), mine); assert.deepEqual(change(change({ theme: "x" }, true), false), { theme: "x" }); });
