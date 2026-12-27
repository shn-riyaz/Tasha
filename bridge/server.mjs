/**
 * Connects Claude's voice call to the companion. Run: node bridge/server.mjs
 *   GET  /pet.html    the companion, for the desktop app; GET / is the preview of all her animations
 *   GET  /events      its live feed (server-sent events): {state} and {level}
 *   POST /control     her own buttons: mute, end, start (only from her page)
 *   POST /hook        Claude Code hooks, installed by hooks.mjs
 * From hooks it keeps event and tool names, file names, and Claude's one-line description of a command (describe.mjs).
 * They stay in memory on this PC, are shown only on her page, and are never written down or sent anywhere. Prompts,
 * replies, commands and file contents are dropped at once. Listens on this PC only.
 */
import http from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createConductor } from "./conductor.mjs";
import { changedFile, describe } from "./describe.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "..", "public");
const PORT = Number(process.env.COMPANION_PORT ?? 5189);
const APP = process.env.COMPANION_APP ?? "Claude";       // process whose sound to follow
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".png": "image/png" };

const AUTOSTOP = process.env.COMPANION_AUTOSTOP === "1";   // started by the key combination: stop when her window closes

const pages = new Set();
let meter = null, meterOk = false, levels = { mic: 0, speaker: 0 };
let watching = null;                                      // the session whose command waits for your OK
let full = null;                                          // a screen that some app fills completely
let call = { on: false, muted: false }, controls = null, byWindows = false, micOpen = false;
const send = (msg) => { for (const res of pages) res.write(`data: ${JSON.stringify(msg)}\n\n`); };
const conductor = createConductor(send);

function startMeter() {
  const ps = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "meter.ps1"), "-App", APP],
    { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  meter = ps;
  ps.stdin.on("error", () => { });
  let wasLevel = 0;
  createInterface({ input: ps.stdout }).on("line", (line) => {
    if (/^(muted|unmuted|nomic)$/.test(line.trim())) {
      byWindows = line.trim() === "muted";
      if (line.trim() === "nomic") send({ problem: "Couldn't find the microphone to mute." }); else setCall({ ...call, muted: byWindows });
      return;
    }
    const screen = /^full (none|(-?\d+) (-?\d+))$/.exec(line.trim());
    if (screen) { send({ full: full = screen[2] ? { x: Number(screen[2]), y: Number(screen[3]) } : null }); return; }
    if (line.trim() === "ran") { conductor.allowed(performance.now(), watching); return; }
    const m = /^([01]) ([\d.]+) ([\d.]+)$/.exec(line.trim());
    if (!m) return;
    if (!meterOk) { meterOk = true; send({ meter: true }); }
    levels = { mic: Number(m[2]), speaker: Number(m[3]) };
    if ((m[1] === "1") !== micOpen) { micOpen = m[1] === "1"; setTimeout(() => order("status"), 400); }     // a call may have begun or ended
    conductor.audio(m[1] === "1" && !call.muted, levels.mic, levels.speaker, performance.now());
    const level = Number(conductor.level(levels.mic, levels.speaker).toFixed(2));
    if (level || wasLevel) send({ level });
    wasLevel = level;
  });
  ps.stderr.on("data", (d) => process.stderr.write(`[meter] ${d}`));
  ps.on("exit", () => { meterOk = false; send({ meter: false }); setTimeout(startMeter, 3000); });
  process.on("exit", () => ps.kill());
}

function setCall(next) {
  conductor.call(next.on);
  if (next.on === call.on && next.muted === call.muted) return;
  call = next; send({ call });
}
const order = (what) => controls?.stdin.writable && controls.stdin.write(`${what}\n`);
/** call.ps1 presses the app's own Mute and End call buttons, and listens for Ctrl+Alt+M and Ctrl+Alt+E. */
function startControls() {
  const ps = controls = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "call.ps1")], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  ps.stdin.on("error", () => { });
  createInterface({ input: ps.stdout }).on("line", (line) => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.useWindows) {                                  // no mute button found: switch the app's microphone off in Windows
      if (!byWindows) console.log(`Mute: no button with a known name. Buttons near the call: ${[].concat(m.names).join(" | ")}`);
      meter?.stdin.write(byWindows ? "unmute\n" : "mute\n"); return;
    }
    if (m.error) send({ problem: m.error });
    if ("call" in m) { if (!m.call && byWindows) meter?.stdin.write("unmute\n"); setCall({ on: m.call, muted: m.call && (m.muted || byWindows) }); }
  });
  ps.stderr.on("data", (d) => process.stderr.write(`[call] ${d}`));
  ps.on("exit", () => setTimeout(startControls, 3000));
  process.on("exit", () => ps.kill());
}
setInterval(() => { if (call.on || micOpen) order("status"); }, 4000).unref();       // you may also mute or hang up in the app
function startCall() {
  spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "toggle.ps1")], { stdio: "ignore", windowsHide: true })
    .on("exit", () => order("status"));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (!HOSTS.has(req.headers.host)) { res.writeHead(403).end(); return; }

  if (req.method === "POST" && url.pathname === "/hook") {
    if (req.headers.origin) { res.writeHead(403).end(); return; }      // a web page, not Claude Code
    const chunks = [], port = req.socket.remotePort; let size = 0;
    for await (const c of req) { size += c.length; if (size <= 5e6) chunks.push(c); }
    res.writeHead(200, { "content-type": "application/json" }).end("{}");   // never influences Claude
    try {
      const e = JSON.parse(Buffer.concat(chunks));
      const name = e.hook_event_name === "Notification" ? (e.notification_type === "idle_prompt" ? "Idle" : "") : e.hook_event_name;
      if (!name) return;
      const tool = e.tool_name, call = /^(PreToolUse|PermissionRequest)$/.test(name);
      conductor.hook({ name, tool, sub: Boolean(e.agent_id), session: e.session_id, say: call ? describe(tool, e.tool_input) : null, file: changedFile(tool, e.tool_input) }, performance.now());
      if (name === "PermissionRequest" && /^(Bash|PowerShell)$/.test(tool)) { watching = e.session_id; meter?.stdin.write(`watch ${port}\n`); }
    } catch { /* oversized or not JSON: skip it */ }
    return;
  }
  if (req.method === "POST" && url.pathname === "/control") {
    let own = false; try { own = HOSTS.has(new URL(req.headers.origin).host); } catch { /* no origin: not her page */ }
    if (!own) { res.writeHead(403).end(); return; }
    const what = url.searchParams.get("do");
    if (what === "mute" || what === "end") order(what);
    else if (what === "start" && !call.on) startCall();
    else { res.writeHead(400).end(); return; }
    res.writeHead(204).end();
    return;
  }
  if (req.method !== "GET") { res.writeHead(405).end(); return; }
  if (url.pathname === "/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    res.write(`data: ${JSON.stringify({ meter: meterOk, state: conductor.state, call, full, ...conductor.now })}\n\n`);
    pages.add(res);
    req.on("close", () => {
      pages.delete(res);
      if (AUTOSTOP) setTimeout(() => { if (!pages.size) process.exit(); }, 10000);   // a reload reconnects sooner
    });
    return;
  }
  const file = path.join(PUBLIC, url.pathname === "/" ? "index.html" : path.normalize(decodeURIComponent(url.pathname)));
  const type = TYPES[path.extname(file)];
  if (!file.startsWith(PUBLIC + path.sep) || !type) { res.writeHead(404).end(); return; }
  try { const body = await readFile(file); res.writeHead(200, { "content-type": type, "cache-control": "no-cache" }).end(body); }
  catch { res.writeHead(404).end(); }
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is in use: she may already be running.` : e.message); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => { console.log(`Companion: http://localhost:${PORT}`); startMeter(); startControls(); });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit());
