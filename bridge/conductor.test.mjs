import test from "node:test";
import assert from "node:assert/strict";
import { createConductor } from "./conductor.mjs";

function rig() {
  const seen = []; let now = 1000;
  const c = createConductor((m) => m.state && seen.push(m.state));
  return { seen, c, run(ms, open, mic, speaker) { for (let t = 0; t < ms; t += 50) { now += 50; c.audio(open, mic, speaker, now); } },
    hook(name, tool, sub) { c.hook({ name, tool, sub }, now); }, allowed() { c.allowed(now); } };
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
  r.hook("UserPromptSubmit"); r.hook("PreToolUse", "Read"); r.hook("PostToolUse", "Read");
  r.hook("PreToolUse", "Bash"); r.hook("PermissionRequest", "Bash"); r.run(1000, true, 0, 0); r.allowed(); r.hook("PostToolUse", "Bash"); r.run(500, true, 0, 0.2); r.hook("Stop"); r.run(1500, true, 0, 0);
  assert.deepEqual(r.seen, ["thinking", "reading", "thinking", "working", "asking", "working", "thinking", "talking", "listening", "success"]);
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

const SAY = { icon: "run", verb: "running", what: "Rebuild", plain: "a command" };
function talk() {
  const out = []; let now = 1000; const c = createConductor((m) => out.push(m));
  return { out, c, wait(ms) { for (let t = 0; t < ms; t += 50) { now += 50; c.audio(false, 0, 0, now); } }, hook(name, o = {}) { c.hook({ name, ...o }, now); }, allowed() { c.allowed(now); },
    states: () => out.filter((m) => m.state).map((m) => m.state), last: (k) => out.filter((m) => k in m).at(-1)?.[k] };
}
test("asks until the command is allowed, then shows the work", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Bash", say: SAY }); r.hook("PermissionRequest", { tool: "Bash", say: SAY });
  r.wait(2000); assert.equal(r.c.state, "asking"); assert.equal(r.last("ask").what, "Rebuild");
  r.allowed(); assert.equal(r.c.state, "working"); assert.equal(r.last("ask"), null); assert.equal(r.last("doing").what, "Rebuild");
});
test("a refusal ends the question", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Bash", say: SAY }); r.hook("PermissionRequest", { tool: "Bash", say: SAY }); r.wait(5000);
  r.hook("Stop"); r.wait(300); assert.equal(r.last("ask"), null); assert.notEqual(r.c.state, "asking"); assert.ok(!r.states().includes("success"));
});
test("a request settled at once never bothers you", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PermissionRequest", { tool: "Edit", say: SAY }); r.wait(400); r.hook("PostToolUse", { tool: "Edit" }); r.wait(2000);
  assert.ok(!r.states().includes("asking")); assert.ok(!r.out.some((m) => m.ask));
});
test("a helper's question reaches you, its work does not end it", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Agent", say: SAY }); r.hook("PermissionRequest", { tool: "Write", sub: true, say: SAY }); r.wait(1500);
  assert.equal(r.c.state, "asking"); r.hook("PostToolUse", { tool: "Read" }); assert.equal(r.last("ask")?.what, "Rebuild");
  r.hook("PostToolUse", { tool: "Write", sub: true }); assert.equal(r.last("ask"), null);
});
test("the idle notice does not hide an open question", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PermissionRequest", { tool: "Bash", say: SAY }); r.wait(1500); r.hook("Idle"); assert.equal(r.c.state, "asking");
});
test("the note counts changed files once and the time taken", () => {
  const r = talk(); r.hook("UserPromptSubmit"); for (const file of ["a", "b", "a"]) { r.hook("PreToolUse", { tool: "Edit", say: SAY }); r.wait(2000); r.hook("PostToolUse", { tool: "Edit", file }); }
  r.hook("Stop"); r.wait(200); assert.deepEqual(r.last("note"), { files: 2, seconds: 6 }); r.hook("UserPromptSubmit"); assert.equal(r.last("note"), null);
});
test("a quick question leaves no note", () => { const r = talk(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Read", say: SAY }); r.wait(2000); r.hook("PostToolUse", { tool: "Read" }); r.hook("Stop"); r.wait(200); assert.ok(!r.last("note")); });
test("another tool running alongside does not hide the question", () => {
  const r = talk(); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Bash", say: SAY }); r.hook("PermissionRequest", { tool: "Bash", say: SAY });
  r.hook("PreToolUse", { tool: "Read", say: SAY }); r.hook("PostToolUse", { tool: "Read" }); r.wait(1500); assert.equal(r.c.state, "asking");
});
test("another session in the folder does not answer for this one", () => {
  const r = talk(); r.hook("UserPromptSubmit", { session: "a" }); r.hook("PermissionRequest", { tool: "Bash", say: SAY, session: "a" }); r.wait(3000);
  for (const name of ["UserPromptSubmit", "PreToolUse", "PostToolUse", "Stop", "SessionEnd"]) r.hook(name, { tool: "Bash", session: "b" });
  assert.equal(r.c.state, "asking"); r.hook("PostToolUse", { tool: "Bash", session: "a" }); assert.notEqual(r.c.state, "asking");
});

/** Like talk(), with an open microphone. */
function inCall() { const r = talk(); let at = 1e6; return { ...r, noise(ms, mic) { for (let t = 0; t < ms; t += 50) { at += 50; r.c.audio(true, mic, 0, at); } }, hook(name, o = {}) { r.c.hook({ name, ...o }, at); } }; }
test("a cough or typing does not take her off her work, but shows she hears", () => {
  const r = inCall(); r.noise(1000, 0.005); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Bash", say: SAY }); r.noise(500, 0.005); r.out.length = 0;
  r.noise(700, 0.08); assert.equal(r.c.state, "working"); assert.equal(r.last("hearing"), true); r.noise(1000, 0.005); assert.equal(r.last("hearing"), false); assert.deepEqual(r.states(), []);
});
test("clear speech does turn her to you, and then she goes back to work", () => {
  const r = inCall(); r.noise(1000, 0.005); r.hook("UserPromptSubmit"); r.hook("PreToolUse", { tool: "Bash", say: SAY }); r.noise(500, 0.005); r.out.length = 0;
  r.noise(2500, 0.2); assert.equal(r.c.state, "listening"); r.noise(1000, 0.005); assert.equal(r.c.state, "working");
});
test("one session finishing leaves the other at work", () => {
  const r = talk(); for (const session of ["a", "b"]) { r.hook("UserPromptSubmit", { session }); r.hook("PreToolUse", { tool: "Bash", say: { ...SAY, what: session }, session }); }
  r.wait(500); assert.equal(r.last("doing").what, "b"); r.hook("Stop", { session: "b" }); r.wait(200); assert.equal(r.c.state, "working"); assert.equal(r.last("doing").what, "a"); assert.ok(r.states().includes("success"));
});
test("questions from two sessions are asked one after the other", () => {
  const r = talk(); r.hook("PermissionRequest", { tool: "Bash", say: { ...SAY, what: "a" }, session: "a" }); r.wait(500); r.hook("PermissionRequest", { tool: "Bash", say: { ...SAY, what: "b" }, session: "b" }); r.wait(1500);
  assert.equal(r.last("ask").what, "a"); r.hook("PostToolUse", { tool: "Bash", session: "a" }); assert.equal(r.last("ask").what, "b"); r.hook("Stop", { session: "b" }); assert.equal(r.last("ask"), null);
});
test("a session that was interrupted is forgotten in the end", () => { const r = talk(); r.hook("UserPromptSubmit"); r.wait(1000); assert.equal(r.c.state, "thinking"); r.wait(181000); assert.equal(r.c.state, "idle"); });
test("a session that is only thinking does not cover one that is working", () => {
  const r = talk(); r.hook("UserPromptSubmit", { session: "a" }); r.hook("PreToolUse", { tool: "Bash", say: SAY, session: "a" }); r.hook("UserPromptSubmit", { session: "b" }); r.wait(300); assert.equal(r.c.state, "working");
});
