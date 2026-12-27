/**
 * What makes her a desktop pet: only she and her buttons take the mouse, she can be picked up, and in peek mode she
 * stays off the edge of the screen until there is something to see. `tasha` is the bridge from desktop/preload.cjs.
 */
const pet = window.tasha ?? { grab() { }, drop() { }, full() { }, solid() { }, menu() { }, on() { } };
const canvas = document.getElementById("stage"), ctx = canvas.getContext("2d", { willReadFrequently: true }), body = document.body;
const LINGER = 4000;                   // how long she stays after the last thing worth seeing
const NOTE = 12000;                    // a finished note deserves a longer look

let peek = false, held = false, pressed = null, solid = null, leaveTimer, awayTimer, call = { on: false }, ask = null, until = 0;

// ------------------------------------------------------------- mouse: see-through everywhere but on her
function touches(x, y) {
  if (document.elementFromPoint(x, y)?.closest("button")) return true;
  const r = canvas.getBoundingClientRect(), px = Math.floor((x - r.left) / r.width * canvas.width), py = Math.floor((y - r.top) / r.height * canvas.height);
  return px >= 0 && py >= 0 && px < canvas.width && py < canvas.height && ctx.getImageData(px, py, 1, 1).data[3] > 40;
}
function setSolid(on) { if (on !== solid) pet.solid(solid = on); }
addEventListener("mousemove", (e) => {
  if (held || pressed) return;
  const on = !body.classList.contains("away") && touches(e.clientX, e.clientY);
  setSolid(on);
  if (on) { body.classList.add("over"); clearTimeout(leaveTimer); leaveTimer = null; }
  else leaveTimer ??= setTimeout(leave, 500);
});
function leave() { leaveTimer = null; if (!held) { body.classList.remove("over"); setSolid(false); settle(); } }
document.addEventListener("mouseleave", () => { leaveTimer ??= setTimeout(leave, 500); });

// ------------------------------------------------------------- picking her up
addEventListener("mousedown", (e) => {
  if (e.button !== 0 || e.target.closest("button")) return;
  pressed = { x: e.screenX, y: e.screenY };
});
addEventListener("mousemove", (e) => {
  if (!pressed || held || peek || Math.hypot(e.screenX - pressed.x, e.screenY - pressed.y) < 5) return;
  held = true; pet.grab();
  window.companion?.act("stretch", 60000);                 // arms up while she dangles
});
addEventListener("mouseup", () => {
  if (pressed && !held) window.companion?.greet();         // only a click
  pressed = null;
  if (!held) return;
  held = false; window.companion?.act("chin", 1); pet.drop();
});
addEventListener("contextmenu", (e) => { e.preventDefault(); pet.menu(); });

// ------------------------------------------------------------- peeking
function settle() {
  clearTimeout(awayTimer);
  if (!peek) { body.classList.remove("away"); return; }
  const wait = until - Date.now();
  if (call.on || ask || wait > 0 || body.classList.contains("over") || held) {
    body.classList.remove("away");
    if (!call.on && !ask) awayTimer = setTimeout(settle, Math.max(300, wait));
  } else { body.classList.add("away"); setSolid(false); }
}
const stay = (ms) => { until = Math.max(until, Date.now() + ms); settle(); };
addEventListener("tasha", ({ detail: m }) => {
  if (m.call) { const was = call.on; call = m.call; if (was && !call.on) stay(LINGER); }
  if ("ask" in m) { if (ask && !m.ask) stay(LINGER); ask = m.ask; }
  if ("full" in m) pet.full(m.full);
  if (m.note) stay(NOTE);
  if (m.problem || m.state === "error") stay(LINGER);
  settle();
});

pet.on((what, value) => {
  if (what === "scale") document.documentElement.style.setProperty("--px", `${value}px`);
  if (what === "side") { document.documentElement.style.setProperty("--from", value === "left" ? 0 : 40); window.companion?.facing(value); }
  if (what === "peek") { peek = value; if (peek) stay(LINGER); else settle(); }
  if (what === "look") stay(6000);                         // called from the tray, or by starting her again
  if (what === "names") dispatchEvent(new Event("hide-names"));
  if (what === "landed") { body.classList.remove("drop"); void body.offsetWidth; body.classList.add("drop"); }
});
