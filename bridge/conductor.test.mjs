import test from "node:test";
import assert from "node:assert/strict";
import { createConductor } from "./conductor.mjs";

function rig() {
  const seen = []; let now = 1000;
  const c = createConductor((m) => seen.push(m.state));
  return { seen, c, run(ms, open, mic, speaker) { for (let t = 0; t < ms; t += 50) { now += 50; c.audio(open, mic, speaker, now); } },
    hook(name, tool, sub) { c.hook({ name, tool, sub }, now); } };
}

test("a spoken exchange", () => {
  const r = rig();
  r.run(500, false, 0, 0); r.run(1000, true, 0.005, 0); r.run(2000, true, 0.3, 0); r.run(2000, true, 0.005, 0);
  r.run(3000, true, 0.005, 0.2); r.run(2000, true, 0.005, 0);
  assert.deepEqual(r.seen, ["idle", "listening", "greeting", "thinking", "talking", "listening"]);
});
test("short pauses while Claude speaks do not interrupt her", () => {
  const r = rig(); r.run(500, true, 0, 0); r.run(1000, true, 0, 0.2); r.run(600, true, 0, 0); r.run(1000, true, 0, 0.2);
  assert.equal(r.seen.filter((s) => s === "talking").length, 1);
});
test("tools, permission and a finished task", () => {
  const r = rig(); r.run(500, true, 0, 0); r.seen.length = 0;
  r.hook("UserPromptSubmit"); r.hook("PreToolUse", "Read"); r.hook("PostToolUse", "Read"); r.hook("PermissionRequest", "Bash");
  r.hook("PreToolUse", "Bash"); r.hook("PostToolUse", "Bash"); r.run(500, true, 0, 0.2); r.hook("Stop"); r.run(1500, true, 0, 0);
  assert.deepEqual(r.seen, ["thinking", "reading", "thinking", "asking", "working", "thinking", "talking", "listening", "success"]);
});
test("a failed tool shows the error, a subagent shows nothing", () => {
  const r = rig(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", "Bash"); r.hook("PreToolUse", "Read", true); r.hook("PostToolUseFailure", "Bash");
  assert.deepEqual(r.seen, ["thinking", "working", "thinking", "error"]);
});
test("app sounds outside a call are not speech", () => {
  const r = rig(); r.run(2000, false, 0, 0.5); assert.deepEqual(r.seen, ["idle"]);
});
test("steady background noise is not you speaking", () => {
  const r = rig(); r.run(500, true, 0.02, 0); r.run(20000, true, 0.028, 0); assert.ok(!r.seen.includes("thinking"));
});
test("she stops waiting if no reply comes", () => {
  const r = rig(); r.run(500, true, 0, 0); r.run(1000, true, 0.4, 0); r.run(23000, true, 0, 0);
  assert.equal(r.c.state, "listening"); assert.ok(r.seen.includes("thinking"));
});
