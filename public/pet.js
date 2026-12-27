/**
 * What makes her a desktop pet: only she and her buttons take the mouse, she can be picked up, and a click gets a wave.
 * `tasha` is the bridge from desktop/preload.cjs.
 */
const pet = window.tasha ?? { grab() { }, drop() { }, full() { }, status() { }, solid() { }, menu() { }, on() { } };
const canvas = document.getElementById("stage"), ctx = canvas.getContext("2d", { willReadFrequently: true }), body = document.body;

let held = false, pressed = null, solid = null, leaveTimer;

// ------------------------------------------------------------- mouse: see-through everywhere but on her
function touches(x, y) {
  if (document.elementFromPoint(x, y)?.closest("button")) return true;
  const r = canvas.getBoundingClientRect(), px = Math.floor((x - r.left) / r.width * canvas.width), py = Math.floor((y - r.top) / r.height * canvas.height);
  return px >= 0 && py >= 0 && px < canvas.width && py < canvas.height && ctx.getImageData(px, py, 1, 1).data[3] > 40;
}
function setSolid(on) { if (on !== solid) pet.solid(solid = on); }
addEventListener("mousemove", (e) => {
  if (held || pressed) return;
  const on = touches(e.clientX, e.clientY);
  setSolid(on);
  if (on) { body.classList.add("over"); clearTimeout(leaveTimer); leaveTimer = null; }
  else leaveTimer ??= setTimeout(leave, 500);
});
function leave() { leaveTimer = null; if (!held) { body.classList.remove("over"); setSolid(false); } }
document.addEventListener("mouseleave", () => { leaveTimer ??= setTimeout(leave, 500); });

// ------------------------------------------------------------- picking her up
addEventListener("mousedown", (e) => {
  if (e.button !== 0 || e.target.closest("button")) return;
  pressed = { x: e.screenX, y: e.screenY };
});
addEventListener("mousemove", (e) => {
  if (!pressed || held || Math.hypot(e.screenX - pressed.x, e.screenY - pressed.y) < 5) return;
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

addEventListener("tasha", ({ detail: m }) => { if ("full" in m) pet.full(m.full); });
addEventListener("tasha-status", ({ detail }) => pet.status(detail));

pet.on((what, value) => {
  if (what === "scale") document.documentElement.style.setProperty("--px", `${value}px`);
  if (what === "side") { document.documentElement.style.setProperty("--from", value === "left" ? 0 : 40); window.companion?.facing(value); }
  if (what === "greet") window.companion?.greet();         // her tray icon, or starting her again
  if (what === "names") dispatchEvent(new Event("hide-names"));
  if (what === "landed") { body.classList.remove("drop"); void body.offsetWidth; body.classList.add("drop"); }
});
