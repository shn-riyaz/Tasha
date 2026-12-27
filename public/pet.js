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
  window.companion?.react("lifted", 60000);                // she puts up with it
  carry();
});
/** How fast her window moves decides how she swings; shaking her makes her dizzy. */
let shakes = 0, dropped = 0;
function carry() {
  let x = screenX, at = performance.now(), way = 0; shakes = 0;
  const step = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--px")) || 3;
  const timer = setInterval(() => {
    const now = performance.now(), speed = (screenX - x) / step / ((now - at) / 1000), turn = Math.abs(speed) > 150 ? Math.sign(speed) : 0;
    if (turn && way && turn !== way) shakes++;
    if (turn) way = turn;
    x = screenX; at = now; window.companion?.carried(held ? speed : 0);
    if (!held) clearInterval(timer);
  }, 50);
}
addEventListener("mouseup", () => {
  if (pressed && !held) window.companion?.greet();         // only a click
  pressed = null;
  if (!held) return;
  held = false; dropped = screenY; window.companion?.react("startled", 3000); pet.drop();
});
addEventListener("contextmenu", (e) => { e.preventDefault(); pet.menu(); });

addEventListener("tasha", ({ detail: m }) => { if ("full" in m) pet.full(m.full); });
addEventListener("tasha-status", ({ detail }) => pet.status(detail));

function landed() {
  if (shakes > 5 || screenY - dropped > 350) window.companion?.react("dizzy", 2800); else window.companion?.react(null);
  shakes = 0;
}

pet.on((what, value) => {
  if (what === "scale") document.documentElement.style.setProperty("--px", `${value}px`);
  if (what === "side") { document.documentElement.style.setProperty("--from", value === "left" ? 0 : 40); body.classList.toggle("flip", value === "left"); window.companion?.facing(value); }
  if (what === "greet") window.companion?.greet();         // her tray icon, or starting her again
  if (what === "names") dispatchEvent(new Event("hide-names"));
  if (what === "landed") { body.classList.remove("drop"); void body.offsetWidth; body.classList.add("drop"); landed(); }
});
