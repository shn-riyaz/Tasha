/**
 * Everything you see: a quiet lo-fi study room at night, her movement, and one small cue per state.
 * companion.js decides the state; createStage(...).draw({...}) paints one 176x99 picture of it.
 *
 * Her sprite is not just pasted in. Each picture is rebuilt pixel by pixel from the atlas frame with small
 * whole-pixel shifts: the head leans and nods, hair tips trail behind it, shoulders breathe, and the lamp and
 * the window light the two sides of her hair. Pose changes dissolve through a dither pattern.
 * The room stays calm on purpose: only rain, steam, the lamp and a few city lights move.
 */
export const W = 176, H = 99;
const CELL = 64, TALL = 80, DESK = 72;                 // a sprite is 64x80; from row 72 down it lies on the desk
const SX = 56, SY = 81 - DESK;                         // the desk's back edge is at y = 81
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rand = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const pop = (t, ms = 260) => { const k = clamp(t / ms) - 1; return 1 + 2 * k * k * k + k * k; };          // eases in with a tiny overshoot
const INK = "#2a1029", PAPER = "#f6e6d6", PEACH = "#e4bfa6", GOLD = "#f0c070", ROSE = "#d8577f", PLUM = "#584760", ICE = "#a9c4d8";

// Resting lean of the head, and the sides where an arm is in front of the hair (that side must not sway).
const LEAN = { listening: 0.6, thinking: -1.3, asking: 1.4, reading: -0.7, error: -1, success: 1, greeting: 0.7 };
const ARM_LEFT = new Set(["success", "sipping"]), ARM_RIGHT = new Set(["error", "asking", "greeting", "explaining"]);

// Where things are in sprites/room.png
const PANES = [[0, 6, 13, 18], [0, 27, 13, 38], [20, 6, 18, 18], [20, 27, 18, 38]];                        // x, y, w, h
const CITY = [[5, 54], [9, 59], [25, 55], [30, 58], [34, 51]], MUG = { desk: [4, 68], held: [34, 50] }, LAMP = [163, 61];

const GLYPH = {
  "?": ["01110", "10001", "00010", "00100", "00000", "00100"], "!": ["1", "1", "1", "1", "0", "1"],
  z: ["1111", "0010", "0100", "1111"], tick: ["0000001", "0000011", "1000110", "1101100", "0111000", "0010000"],
  heart: ["01010", "11111", "11111", "01110", "00100"], bulb: ["0011100", "0101110", "1011111", "1111111", "0111110", "0011100", "0000000", "0011100"],
  bars: ["0000011", "0000011", "0011011", "0011011", "1111011", "1111011", "1111111"], arrow: ["0001000", "0001100", "1111110", "1111111", "1111110", "0001100", "0001000"],
};

/** How far into a nod she is, 0 to 1. About every 3 to 5 seconds, at no fixed beat; roughly half are double nods. */
export function nod(t) {
  const turn = Math.floor(t / 4000), at = t - turn * 4000 - 900 - rand(turn + 2) * 1700;
  const one = (from, ms, depth) => (at > from && at < from + ms ? depth * Math.sin((at - from) / ms * Math.PI) ** 2 : 0);
  return one(0, 620, 1) + (rand(turn + 60) > 0.5 ? one(600, 520, 0.7) : 0);
}

export function createStage(ctx, atlas, states) {
  const mug = new Image();
  mug.src = new URL("./sprites/mug.png", import.meta.url).href;
  const room = new Image();
  room.src = new URL("./sprites/room.png", import.meta.url).href;
  let pixels = null;                                   // the atlas, readable
  const cell = new Uint8ClampedArray(CELL * TALL * 4), before = new Uint8ClampedArray(CELL * TALL * 4);
  const layer = document.createElement("canvas"); layer.width = CELL; layer.height = TALL;
  const lctx = layer.getContext("2d"), image = lctx.createImageData(CELL, TALL);
  const body = { y: 0, vy: 0, lean: 0, vLean: 0, sway: 0, vSway: 0 };
  let last = 0, state = null, pose = 0, changed = -1e9, loud = 0, dark = 0;

  const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(0, Math.round(w)), Math.max(0, Math.round(h))); };
  const glyph = (n, x, y, c, s = 1) => GLYPH[n].forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "1") px(Math.round(x) + i * s, Math.round(y) + j * s, s, s, c); });
  const star = (x, y, r, c) => { r = Math.round(r); px(x, y - r, 1, r * 2 + 1, c); px(x - r, y, r * 2 + 1, 1, c); };
  const card = (x, y, w, h, k) => {                    // a small speech bubble; true once there is room for content
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (cw < 5 || ch < 5) return false;
    y += h - ch;
    px(x + 1, y - 1, cw - 2, ch + 2, INK); px(x - 1, y + 1, cw + 2, ch - 2, INK); px(x, y, cw, ch, INK);
    px(x + 1, y, cw - 2, ch, PAPER); px(x, y + 1, cw, ch - 2, PAPER);
    px(x - 2, y + ch - 3, 2, 2, PAPER);
    return k > 0.9;
  };

  function paintRoom(now, dt, still) {
    ctx.drawImage(room, 0, 0);
    dark += ((state === "sleeping" ? 1 : 0) - dark) * (still ? 1 : clamp(dt * 1.6));
    if (!still) {
      const s = now / 1000;
      PANES.forEach(([x, y, w, h], p) => {
        for (let i = 0; i < Math.round(w * h / 60); i++) {
          const n = i + p * 20, at = (rand(n) * h + s * (26 + rand(n + 7) * 14)) % (h + 4), len = 2 + Math.floor(rand(n + 3) * 2);
          const top = Math.max(0, at - len), end = Math.min(h, at);
          ctx.globalAlpha = 0.28; px(x + Math.floor(rand(n + 11 + Math.floor((rand(n) * h + s * 30) / (h + 4))) * w), y + top, 1, end - top, "#b9b4d8");
        }
      });
      CITY.forEach(([x, y], i) => { ctx.globalAlpha = 0.25 + 0.25 * Math.sin(s * 0.7 + i * 2.3); px(x, y, 1, 1, GOLD); });
      if (state !== "sipping" || pose === 0) for (let i = 0; i < 5; i++) {                    // steam
        const p = (s / 4 + i / 5) % 1;
        ctx.globalAlpha = 0.3 * Math.sin(p * Math.PI); px(SX + MUG.desk[0] + Math.sin(p * 5 + s * 0.6 + i) * 1.8, SY + MUG.desk[1] - p * 13, 1, 2, PAPER);
      }
      ctx.globalAlpha = 1;
    }
    const glow = ctx.createRadialGradient(LAMP[0], LAMP[1], 2, LAMP[0], LAMP[1], 46), a = (1 - dark) * (0.1 + (still ? 0 : 0.025 * Math.sin(now / 1700)));
    glow.addColorStop(0, `rgba(255,190,130,${a})`); glow.addColorStop(1, "rgba(255,190,130,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  }

  function move(dt, now, t, still) {
    if (still) { Object.assign(body, { y: 0, lean: 0, sway: 0 }); return; }
    const spring = (at, v, to, k, d) => { v += ((to - at) * k - v * d) * dt; return [at + v * dt, v]; };
    const speaking = state === "talking" || state === "explaining";
    let lean = LEAN[state] ?? 0, y = 0;
    if (speaking) { lean += Math.sin(now / 620) * 0.9 + Math.sin(now / 1330) * 0.7; y = -loud * 1.3; }
    else if (state === "listening") { y = nod(t) * 4; lean += Math.sin(now / 2600) * 0.6; }
    else if (state === "sleeping") { y = 1 + Math.sin(now / 1500) * 1.4; lean = 1 + Math.sin(now / 3000); }
    else if (state === "sipping") { y = pose === 2 ? -0.8 : 0; lean = pose === 2 ? 0.7 : 0; }
    else if (state === "success") y = -Math.abs(Math.sin(t / 190)) * 1.6 * Math.exp(-t / 1100);
    else if (state === "error") lean += t < 700 ? Math.sin(t / 55) * 1.2 * (1 - t / 700) : 0;   // a quick shake
    else if (state === "working") y = Math.sin(now / 330) > 0.6 ? 0.8 : 0;
    else lean += Math.sin(now / 2300) * 0.9;
    [body.y, body.vy] = spring(body.y, body.vy, y, 190, 15);
    [body.lean, body.vLean] = spring(body.lean, body.vLean, lean, 70, 11);
    const wind = Math.sin(now / 1250) * 0.8 + Math.sin(now / 480) * 0.35;
    [body.sway, body.vSway] = spring(body.sway, body.vSway, wind - body.vLean * 0.28, 60, 6);   // hair lags the head
    body.sway = clamp(body.sway, -2.4, 2.4);
  }
  function shade(frame, row, blink, now, still, laptop) {
    const work = states.indexOf("working");
    const breath = still || state === "sipping" ? 0 : Math.sin(now / 1100) > 0.15 ? 1 : 0, aw = atlas.naturalWidth;
    const nodding = state === "listening" && body.y > 0.5, drop = Math.round(body.y);
    const left = !ARM_LEFT.has(state), right = !ARM_RIGHT.has(state), screen = state === "working";
    for (let y = 0; y < TALL; y++) for (let x = 0; x < CELL; x++) {
      const hand = (!right && state !== "error" && x >= 47 && y >= 43) || (state === "success" && x < 21 && y >= 35);
      const chin = nodding && Math.abs(x - 31) < 17 && y >= 40;                            // the chin passes in front of the neck
      const head = hand ? 0 : chin ? (y < 48 + drop ? 1 : 0) : y < 47 ? 1 : y < 53 ? (53 - y) / 6 : 0;
      let dx = body.lean * head * clamp((52 - y) / 44), dy = body.y * head;
      const off = x - 31, side = clamp((Math.abs(off) - 13) / 9);
      if (side && (off < 0 ? left : right) && y > 28 && y < 54) dx += body.sway * side * clamp((y - 28) / 17);
      if (nodding && body.y > 1.4 && y > 30 && y < 48 + drop && x > 20 && x < 51) dy += 1;   // face tips down a little further
      if (y >= 50 && y < 66) dy -= breath;               // shoulders rise; arms stay on the desk
      const sx = Math.round(x - dx), sy = Math.min(TALL - 1, Math.round(y - dy)), o = (y * CELL + x) * 4;
      if (sx < 0 || sx >= CELL || sy < 0) { cell[o + 3] = 0; continue; }
      const eyes = blink && sy >= 28 && sy < 41 && sx >= 21 && sx < 50;
      let s = (((eyes ? 0 : row) * TALL + sy) * aw + (eyes ? 2 : frame) * CELL + sx) * 4;
      if (laptop && sy >= 63 && sx >= 40.5 - (sy - 63) / 3) {                               // it stays open while she drinks
        const at = ((work * TALL + sy) * aw + CELL + sx) * 4;
        if (pixels[at + 3]) s = at;
      }
      cell[o] = pixels[s]; cell[o + 1] = pixels[s + 1]; cell[o + 2] = pixels[s + 2]; cell[o + 3] = pixels[s + 3];
      if (screen && cell[o + 3] && cell[o] > 190 && y > 34) { cell[o] -= 7; cell[o + 2] += 7; }
    }
    // Lamp light on her right, the cool window on her left
    for (let y = 1; y < TALL; y++) for (let x = 1; x < CELL - 1; x++) {
      const o = (y * CELL + x) * 4;
      if (!cell[o + 3]) continue;
      const warm = !cell[o + 4 + 3] || (x > 34 && !cell[o - CELL * 4 + 3]), cool = !warm && (!cell[o - 4 + 3] || !cell[o - CELL * 4 + 3]);
      if (!warm && !cool) continue;
      const k = warm ? 0.5 * (1 - dark) + 0.08 : 0.3, c = warm ? [236, 160, 118] : [138, 130, 178];
      for (let i = 0; i < 3; i++) cell[o + i] += (c[i] - cell[o + i]) * k;
    }
  }
  function paintHer(frame, row, blink, now, still, scene, laptop) {
    shade(frame, row, blink, now, still, laptop);
    const k = still ? 1 : (now - changed) / 200;       // old pose to new pose through the dither
    const out = image.data;
    for (let i = 0; i < CELL * TALL; i++) {
      const from = k < 1 && bayer(i % CELL, (i / CELL) | 0) > k ? before : cell, o = i * 4;
      out[o] = from[o]; out[o + 1] = from[o + 1]; out[o + 2] = from[o + 2]; out[o + 3] = from[o + 3];
    }
    lctx.putImageData(image, 0, 0);
    if (scene) { ctx.fillStyle = "rgba(42,16,41,0.35)"; ctx.fillRect(SX + 10, SY + 76, 44, 3); }   // her shadow on the desk
    if (scene && mug.naturalWidth && (state !== "sipping" || pose === 0)) ctx.drawImage(mug, SX - 1, SY + 69);
    ctx.drawImage(layer, SX, SY);
    if (state === "sipping" && pose === 1) for (let i = 0; i < 3; i++) {                     // steam follows the cup
      const p = (now / 2600 + i / 3) % 1;
      ctx.globalAlpha = 0.35 * Math.sin(p * Math.PI); px(SX + MUG.held[0] + i + Math.sin(p * 5 + i) * 1.6, SY + MUG.held[1] - p * 9, 1, 2, PAPER); ctx.globalAlpha = 1;
    }
  }

  // One small cue per state, placed relative to her sprite: x 0-63 is her, right of 66 is free wall.
  const FX = {
    listening(t, now) {
      for (let i = 0; i < 4; i++) { const h = 1 + Math.round((0.1 + loud) * 5 * Math.abs(Math.sin(now / 150 + i * 1.3))); px(-13 + i * 3, 28 - h, 1, h * 2 + 1, PAPER); }
    },
    talking(t, now) {
      for (let i = 0; i < 4; i++) { const h = 1 + Math.round(loud * 5 * Math.abs(Math.sin(now / 130 + i * 1.5))); px(66 + i * 3, 34 - h, 1, h * 2 + 1, PAPER); }
    },
    thinking(t, now) {
      if (card(65, 24, 17, 9, pop(t))) for (let i = 0; i < 3; i++) px(68 + i * 5, 27.5 - Math.max(0, Math.sin(now / 260 - i * 0.9)) * 1.5, 2, 2, PLUM);
    },
    explaining(t) {
      const icon = ["bulb", "bars", "arrow"][Math.floor(t / 3500) % 3];
      if (card(66, 23, 13, 13, pop(t))) glyph(icon, 69, icon === "bulb" ? 25 : 26, icon === "bulb" ? "#cf8f35" : ROSE);
    },
    working(t, now) {                                  // a few lines of code above the laptop
      if (!card(66, 24, 19, 17, pop(t))) return;
      const typed = now / 110, first = Math.floor(typed / 14);
      for (let r = 0; r < 5; r++) { const n = first - 4 + r, len = 4 + rand(n * 3) * 8; px(68 + Math.floor(rand(n) * 3) * 2, 26 + r * 3, r === 4 ? Math.min(len, typed % 14) : len, 1, rand(n * 7) > 0.6 ? ROSE : PLUM); }
    },
    reading() { },                                     // the book is enough
    asking(t) { if (card(66, 24, 11, 12, pop(t))) glyph("?", 69, 27, ROSE); },
    success(t) {
      if (card(66, 24, 13, 12, pop(t))) glyph("tick", 69, 27, "#3f8f66");
      [[-6, 12, 0], [-12, 24, 500]].forEach(([x, y, d]) => { const p = (t - d) / 900; if (p > 0 && p < 1) star(x, y, Math.sin(p * Math.PI) * 2, GOLD); });
    },
    error(t, now) {
      if (card(66, 24, 7, 12, pop(t))) glyph("!", 69, 27, ROSE);
      const y = 13 + ((now / 160) % 10); px(5, y, 1, 1, ICE); px(4, y + 1, 3, 2, ICE);
    },
    greeting(t) { [[68, 32, 200], [73, 24, 600]].forEach(([x, y, d]) => { const p = (t - d) / 900; if (p > 0 && p < 1) star(x, y - p * 4, Math.sin(p * Math.PI) * 2, GOLD); }); },
    sleeping(t, now) {
      for (let i = 0; i < 2; i++) { const p = (now / 5200 + i / 2) % 1; ctx.globalAlpha = 0.8 * Math.sin(p * Math.PI); glyph("z", 60 + p * 12 + Math.sin(p * 7) * 1.5, 18 - p * 18, PAPER); }
      ctx.globalAlpha = 1;
    },
  };

  return {
    refresh() { pixels = null; },                      // the atlas image has changed
    /** scene: false leaves out the room, for use over another page. */
    draw({ next, frame, now, t, level, blink, still, scene, laptop = false }) {
      if (!pixels) {
        if (!atlas.complete || !atlas.naturalWidth) return;
        const cv = document.createElement("canvas"); cv.width = atlas.naturalWidth; cv.height = atlas.naturalHeight;
        const g = cv.getContext("2d"); g.drawImage(atlas, 0, 0); pixels = g.getImageData(0, 0, cv.width, cv.height).data;
      }
      if (next !== state) {
        if (state) { before.set(cell); body.vy += next === "sleeping" || next === "sipping" || state === "sipping" ? 5 : 20; changed = now; }     // a small dip, then settle
        state = next;
      } else if (state === "sipping" && frame !== pose) { before.set(cell); changed = now; }   // blend from one pose to the next
      pose = frame;
      const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
      loud += (level - loud) * (level > loud ? 0.55 : 0.18);
      for (let i = 0; i < 3; i++) move(dt / 3, now, t, still);
      ctx.clearRect(0, 0, W, H);
      if (scene && room.naturalWidth) paintRoom(now, dt, still);
      paintHer(frame, states.indexOf(state), blink || (state === "listening" && body.y > 2), now, still, scene, laptop);   // eyes close as she nods
      if (scene && dark > 0.01) { ctx.globalAlpha = dark * 0.5; px(0, 0, W, H, "#160a22"); ctx.globalAlpha = 1; }   // lights out
      if (!still) { ctx.save(); ctx.translate(SX, SY); FX[state]?.(t, now); ctx.restore(); }
    },
  };
}
