import test from "node:test";
import assert from "node:assert/strict";
import { changedFile, describe } from "./describe.mjs";
const words = (t, i) => { const d = describe(t, i); return `${d.verb} ${d.what}`; };

test("names the file, never the path", () => {
  assert.equal(words("Read", { file_path: "C:\\Users\\me\\secret-project\\stage.js" }), "reading stage.js");
  assert.equal(words("Edit", { file_path: "/home/me/app/main.py" }), "editing main.py");
});
test("commands are described, never shown", () => {
  const input = { command: "curl -H 'Authorization: Bearer sk-12345' https://x.test", description: "Fetch the report" };
  assert.equal(words("Bash", input), "running Fetch the report");
  assert.ok(!JSON.stringify(describe("Bash", input)).includes("sk-12345"));
  assert.equal(words("Bash", { command: "rm -rf build" }), "running a command");
});
test("recognises common commands", () => {
  for (const c of ["npm test", "npm run test -- --watch=false", "cd app && pytest -q", "node --test x.mjs", "cargo test"]) assert.equal(words("Bash", { command: c, description: "x" }), "running the tests", c);
  assert.equal(words("Bash", { command: "git add -A && git commit -m 'x' && git push" }), "pushing the code");
  assert.equal(words("PowerShell", { command: "npm install left-pad" }), "installing packages");
  assert.equal(words("Bash", { command: "cat latest.txt", description: "Show the latest log" }), "running Show the latest log");
});
test("web, helpers and unknown tools", () => {
  assert.equal(words("WebFetch", { url: "https://www.example.com/private?token=1" }), "reading example.com");
  assert.equal(words("mcp__Claude_Browser__computer", {}), "using the browser");
  assert.equal(words("mcp__x__y", null), "using a tool");
  assert.equal(words("Read", undefined), "reading a file");
});
test("long text is shortened, names can be left out", () => {
  assert.ok(describe("Bash", { description: "a very long description ".repeat(5) }).what.length <= 34);
  assert.equal(describe("Read", { file_path: "a/b.js" }).plain, "a file");
  assert.equal(changedFile("Write", { file_path: "a/b.js" }), "a/b.js"); assert.equal(changedFile("Read", { file_path: "a/b.js" }), null);
});
