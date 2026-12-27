/**
 * Connects the server's feed to the companion, and the call buttons to the server.
 */
import { createCompanion, OUTFITS } from "./companion.js";
const asked = new URLSearchParams(location.search).get("outfit"), outfit = asked in OUTFITS ? asked : "rose-hoodie";   // pet.html?outfit=plum
const c = window.companion = createCompanion(document.getElementById("stage"), { voice: true, outfit, scene: false, sleepAfter: 240000 });
const note = document.getElementById("note"), feed = new EventSource("/events");
const said = document.getElementById("said");
let greeted = false, waiting = null, finished = null, hidden = localStorage.getItem("hideNames") === "1", noteTimer;
c.discreet(hidden);
const button = Object.fromEntries(["mute", "end", "start"].map((id) => [id, document.getElementById(id)]));
let call = { on: false, muted: false }, busy = null;
function showCall() {
  button.mute.hidden = button.end.hidden = !call.on; button.start.hidden = call.on;
  button.mute.setAttribute("aria-pressed", call.muted); button.mute.firstChild.textContent = call.muted ? "Unmute" : "Mute";
  document.getElementById("muted").hidden = !(call.on && call.muted);
  for (const id in button) button[id].disabled = busy === id;
}
function say(text, ms = 4000) { note.textContent = text; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.textContent = ""; }, ms); }
let busyTimer;
function done() { busy = null; clearTimeout(busyTimer); showCall(); }
async function press(id) {
  if (busy || button[id].hidden) return;
  busy = id; showCall(); busyTimer = setTimeout(done, id === "start" ? 20000 : 5000);
  try { const res = await fetch(`/control?do=${id}`, { method: "POST" }); if (!res.ok) throw 0; } catch { say("That didn't work. Is her server running?"); done(); }
}
for (const id in button) button[id].onclick = () => press(id);
showCall();
function hideNames(on) {
  hidden = on; localStorage.setItem("hideNames", hidden ? "1" : "0"); c.discreet(hidden);
  say(hidden ? "Names are hidden." : "Names are shown.", 2500);
}
addEventListener("hide-names", () => hideNames(!hidden));
feed.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if ("meter" in m) note.textContent = m.meter ? "" : "Waiting for the sound meter...";
  dispatchEvent(new CustomEvent("tasha", { detail: m }));                                // pet.js follows along
  if (m.call) { call = m.call; done(); }
  if (m.problem) { say(m.problem); done(); }
  if ("hearing" in m) c.hearing(m.hearing);
  if ("doing" in m) c.doing(m.doing);
  if ("ask" in m) { c.asking(m.ask); waiting = m.ask; }
  if ("note" in m) { c.note(m.note); finished = m.note; }
  if (m.state) c.set(m.state);
  const status = waiting ? "needs your OK" : call.on && call.muted ? "mic muted" : finished ? "done" : "";
  dispatchEvent(new CustomEvent("tasha-status", { detail: status }));                    // shown on her tray icon
  said.textContent = waiting ? `Claude needs your OK for ${waiting.verb} ${hidden ? waiting.plain : waiting.what}` : "";
  if ("level" in m) c.level(m.level);
  if (!greeted) { greeted = true; c.set("greeting"); }
};
feed.onerror = () => { note.textContent = "Her server stopped. Trying again..."; };
