/**
 * Everything you see: a quiet lo-fi study room at night, her movement, and one small cue per state.
 * companion.js decides the state; createStage(...).draw({...}) paints one 176x99 picture of it.
 *
 * Her sprite is not just pasted in. Each picture is put together from solid pieces that move by whole pixels:
 * body, then head, with two bands of hair tips that trail behind it. The seams between pieces never move, and
 * a piece only steps once it is well past the halfway point, so nothing shimmers or crawls through her face.
 * The lamp and the window light the two sides of her. One pose dissolves into the next
 * through a dither pattern; her head holds still for it, so only what really changes dissolves, never her face.
 * On the right half of the screen the whole picture is mirrored, so she faces the middle; words are turned back.
 * The room stays calm on purpose: only rain, steam, the lamp and a few city lights move.
 */
export const W = 176, H = 99;
const CELL = 64, TALL = 80, DESK = 72;                 // a sprite is 64x80; from row 72 down it lies on the desk
const WIDE = 80, OX = 8;                               // she is drawn 80 wide, as gestures reach 8 pixels past the sprite
const SX = 56, SY = 81 - DESK;                         // the desk's back edge is at y = 81
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const DISSOLVE = 260;                                  // ms from one pose to the next
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const rand = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const pop = (t, ms = 260) => { const k = clamp(t / ms) - 1; return 1 + 2 * k * k * k + k * k; };          // eases in with a tiny overshoot
const INK = "#2a1029", PAPER = "#f6e6d6", PEACH = "#e4bfa6", GOLD = "#f0c070", ROSE = "#d8577f", PLUM = "#584760", ICE = "#a9c4d8";

const TILTED = new Set(["success", "sleeping"]);       // atlas rows whose head is not in the common upright position
// The extra gestures, in the order of the poses sheet (tools/poses.py): 6 columns, 80x80 each.
export const POSES = ["present", "both", "heart", "shrug", "pinch", "clasp",
  "chin", "stretch", "yawn", "write", "tuck", "gaze",
  "folded", "pen", "cheek", "type", "cheer", "page",
  "headphones", "music", "cookie", "phone", "cat", "love",
  "startled", "lifted", "dizzy", "shy", "nap", "woke",
  "dance", "wand", "plane", "water", "slump", "please"];
// Drawn as one piece, as hands touch the head or the head is down: the whole of her leans and bounces instead.
const RIGID = new Set(["music", "love", "startled", "lifted", "dizzy", "shy", "nap", "woke", "dance", "slump"]);
const OWN_FACE = new Set(["stretch", "yawn", "cheer", "cheek", "cookie", ...RIGID]);        // these bring their own eyes and mouth
const BEATS = new Set(["present", "both", "shrug", "pinch"]);           // raised hands lift a pixel on stressed words
const PENCIL = [29, 61, 44, 75];                                       // the writing hand: x, y, x, y in the 80x80 pose

// Where things are in sprites/room.png
const PANES = [[0, 6, 13, 18], [0, 27, 13, 38], [20, 6, 18, 18], [20, 27, 18, 38]];                        // x, y, w, h
const CITY = [[5, 54], [9, 59], [25, 55], [30, 58], [34, 51]], MUG = { desk: [4, 68], held: [34, 50] }, LAMP = [163, 61];

const GLYPH = {
  "?": ["01110", "10001", "00010", "00100", "00000", "00100"], "!": ["1", "1", "1", "1", "0", "1"],
  z: ["1111", "0010", "0100", "1111"], tick: ["0000001", "0000011", "1000110", "1101100", "0111000", "0010000"],
  note: ["00111", "00101", "00100", "01100", "11100", "11000"], small: ["0010", "0011", "0010", "1110", "1110"],
  plane: ["000000011", "000001110", "001111110", "111111100", "000110000", "000010000"],
  star: ["00100", "11111", "01110", "01010"], heart: ["01010", "11111", "11111", "01110", "00100"], bulb: ["0011100", "0101110", "1011111", "1111111", "0111110", "0011100", "0000000", "0011100"],
  bars: ["0000011", "0000011", "0011011", "0011011", "1111011", "1111011", "1111111"], arrow: ["0001000", "0001100", "1111110", "1111111", "1111110", "0001100", "0001000"],
};

/** How far into a nod she is, 0 to 1. About every 3 to 5 seconds, at no fixed beat; roughly half are double nods. */
export function nod(t) {
  const turn = Math.floor(t / 4000), at = t - turn * 4000 - 900 - rand(turn + 2) * 1700;
  const one = (from, ms, depth) => (at > from && at < from + ms ? depth * Math.sin((at - from) / ms * Math.PI) ** 2 : 0);
  return one(0, 620, 1) + (rand(turn + 60) > 0.5 ? one(600, 520, 0.7) : 0);
}

// Dizzy is not drawn from the sheet: it is her own head, reeling in circles, with turning spirals for eyes. In ms.
const REEL = 2500, SHAKE = 3150, TURN = 270;           // reels until REEL, shakes it off until SHAKE; TURN is the pace
const reeling = (t) => clamp(t / 300) * (t < 1300 ? 1 : 1 - 0.55 * clamp((t - 1300) / (REEL - 1300)));     // how strongly
/** Her face while she reels, at sprite pixel x, y: a colour, or null to keep what is there. */
function dazed(x, y, t) {
  for (const [cx, way] of [[28, 1], [43, -1]]) {
    const dx = x - cx, dy = y - 34, r = Math.hypot(dx, dy);
    if (r > 4.6) continue;
    const arm = ((Math.atan2(dy, dx) * way / (Math.PI * 2) + r / 3.4 - t / 520) % 1 + 1) % 1;
    return r < 0.8 || arm < 0.42 ? [62, 26, 58] : [255, 246, 234];
  }
  if (x >= 32 && x <= 41 && y >= 41 && y <= 45) return y === 43 + Math.round(Math.sin(x * 1.25 + t / 110)) ? [150, 62, 84] : [254, 226, 200];
  if (y >= 32 && y <= 38 && x >= 23 && x <= 46) return [254, 226, 200];                  // no eyelids
  if ((y === 40 || y === 41) && ((x > 23 && x < 28) || (x > 42 && x < 46)) && (x + y) % 2) return [240, 160, 150];
  return null;
}
const NO_HEAD = new Uint8Array(WIDE * TALL);
const FOLDED = new Set(["idle", "listening", "talking"]);   // rows that differ only in the face

// A tiny 3x5 alphabet for her bubbles, one digit per row, bits left to right.
const FONT = Object.fromEntries(("A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 J11152 K55655 L44447 M57755 N65555 O25552 P65644 Q25563 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 Z71247 " +
  "055552 126227 261247 361216 455711 574616 634652 771222 825252 925316 .00002 ,00024 :02020 -00700 _00007 '22000 /11244 !22202 ?61202 (12221 )42224 +02720 &25253 %51245 #57575").split(" ").map((g) => [g[0], [...g.slice(1)].map(Number)]));
const ICONS = {
  read: ["1110111", "1001001", "1001001", "1001001", "1110111", "0001000"], edit: ["0000110", "0001111", "0010110", "0101100", "1011000", "1110000"],
  search: ["0111000", "1000100", "1000100", "0111000", "0000110", "0000011"], run: ["1000000", "0100000", "0010000", "0100000", "1001110", "0000000"],
  test: ["0011100", "0001000", "0010100", "0100010", "1111111", "0111110"], web: ["0011100", "0101010", "1111111", "1010101", "0101010", "0011100"],
  plan: ["1011111", "0000000", "1011110", "0000000", "1011111", "0000000"], help: ["0110110", "0110110", "0000000", "1111111", "1111111", "0000000"],
  tool: ["0101000", "0111000", "0011000", "0001100", "0000110", "0000011"],
};
/** Break words into lines of at most `max` letters; anything that does not fit in `lines` ends in two dots. */
export function wrap(text, max = 11, lines = 3) {
  const out = [""];
  for (let word of String(text).toUpperCase().split(" ")) {
    if ((out.at(-1) + " " + word).trim().length <= max) { out[out.length - 1] = (out.at(-1) + " " + word).trim(); continue; }
    if (out.at(-1)) out.push("");
    while (word.length > max) { const dot = word.lastIndexOf(".", max - 1), at = dot > 2 ? dot : max; out[out.length - 1] = word.slice(0, at); word = word.slice(at); out.push(""); }
    out[out.length - 1] = word;
  }
  return out.length <= lines ? out : [...out.slice(0, lines - 1), out[lines - 1].slice(0, max - 2) + ".."];
}

export function createStage(ctx, atlas, states, poses = null) {
  const mug = new Image();
  mug.src = new URL("./sprites/mug.png", import.meta.url).href;
  const room = new Image();
  room.src = new URL("./sprites/room.png", import.meta.url).href;
  let pixels = null, extra = null, extraWide = 0;     // the atlas and the poses sheet, readable
  const masks = new Map();                             // which pixels of a picture are her head
  const cell = new Uint8ClampedArray(WIDE * TALL * 4), before = new Uint8ClampedArray(WIDE * TALL * 4);
  const heads = { now: null, before: null };           // where her upright head is in both pictures, or null
  const layer = document.createElement("canvas"); layer.width = WIDE; layer.height = TALL;
  const lctx = layer.getContext("2d"), image = lctx.createImageData(WIDE, TALL);
  const body = { x: 0, vx: 0, y: 0, vy: 0, sway: 0, vSway: 0 };
  const step = { x: 0, y: 0, sway: 0, tip: 0, breath: 0, beat: 0, pencil: 0 };             // the same in whole pixels
  let inRoom = true, flipped = false, heartsAt = -1e9, say = null, sayAt = 0, paper = null, paperAt = 0, urgency = 0, amber = 0;
  let poseName = "", poseAt = 0, swing = 0, vSwing = 0, tow = 0;     // the gesture shown, and how she dangles when carried
  let last = 0, state = null, picture = "", holding = false, changed = -1e9, loud = 0, dark = 0;

  const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(0, Math.round(w)), Math.max(0, Math.round(h))); };
  const glyph = (n, x, y, c, s = 1) => GLYPH[n].forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === "1") px(Math.round(x) + i * s, Math.round(y) + j * s, s, s, c); });
  /** A sign with a right way round (a letter, a music note), kept readable when the picture is mirrored. */
  const sign = (n, x, y, c) => { ctx.save(); if (flipped) unflip(Math.round(x), GLYPH[n][0].length); glyph(n, x, y, c); ctx.restore(); };
  const unflip = (x, w) => { ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); };       // turn back what is drawn from x to x + w
  const write = (text, x, y, c) => [...text].forEach((ch, i) => (FONT[ch] ?? (ch === " " ? [] : FONT["-"])).forEach((bits, j) => { for (let b = 0; b < 3; b++) if (bits & (4 >> b)) px(x + i * 4 + b, y + j, 1, 1, c); }));
  /** A bubble with an icon, a verb and what it is about. It grows upwards from `bottom`, and types itself out. */
  const bubble = (x, bottom, { icon, verb, what }, t, colour = ROSE) => {
    const lines = wrap(what), head = verb.toUpperCase(), w = Math.max(head.length * 4 + 9, ...lines.map((l) => l.length * 4 - 1)) + 6, h = 9 + lines.length * 6 + 4;
    ctx.save();
    if (!card(x, bottom - h, w, h, pop(t))) { ctx.restore(); return; }
    ICONS[icon]?.forEach((r, j) => { for (let i = 0; i < 7; i++) if (r[i] === "1") px(x + 3 + i, bottom - h + 3 + j, 1, 1, colour); });
    write(head, x + 13, bottom - h + 3, colour);
    let left = Math.max(0, Math.floor((t - 160) / 16));
    lines.forEach((l, i) => { write(l.slice(0, left), x + 3, bottom - h + 11 + i * 6, INK); left = Math.max(0, left - l.length); });
    ctx.restore();
  };
  const star = (x, y, r, c) => { r = Math.round(r); px(x, y - r, 1, r * 2 + 1, c); px(x - r, y, r * 2 + 1, 1, c); };
  const card = (x, y, w, h, k) => {                    // a small speech bubble; true once there is room for content
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (cw < 5 || ch < 5) return false;
    y += h - ch;
    px(x + 1, y - 1, cw - 2, ch + 2, INK); px(x - 1, y + 1, cw + 2, ch - 2, INK); px(x, y, cw, ch, INK);
    px(x + 1, y, cw - 2, ch, PAPER); px(x, y + 1, cw, ch - 2, PAPER);
    px(x - 2, y + ch - 3, 2, 2, PAPER);
    if (flipped) unflip(x, w);                         // the bubble is mirrored, what is written in it is not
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
      if (!holding) for (let i = 0; i < 5; i++) {                                             // steam
        const p = (s / 4 + i / 5) % 1;
        ctx.globalAlpha = 0.3 * Math.sin(p * Math.PI); px(SX + MUG.desk[0] + Math.sin(p * 5 + s * 0.6 + i) * 1.8, SY + MUG.desk[1] - p * 13, 1, 2, PAPER);
      }
      ctx.globalAlpha = 1;
    }
    amber += ((state === "asking" ? 1 : 0) - amber) * (still ? 1 : clamp(dt * 3));
    if (amber > 0.02) {                                // the lamp calls you: slowly at first, then more insistently
      const beat = still ? 0.6 : 0.5 + 0.5 * Math.sin(now / [520, 300, 190][urgency]), a = amber * (0.10 + 0.07 * urgency) * (0.35 + beat);
      ctx.fillStyle = `rgba(255,170,60,${a})`; ctx.fillRect(0, 0, W, H);
      const halo = ctx.createRadialGradient(LAMP[0], LAMP[1], 3, LAMP[0], LAMP[1], 80);
      halo.addColorStop(0, `rgba(255,190,80,${a * 2.6})`); halo.addColorStop(1, "rgba(255,170,60,0)"); ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    }
    const glow = ctx.createRadialGradient(LAMP[0], LAMP[1], 2, LAMP[0], LAMP[1], 46), a = (1 - dark) * (0.1 + (still ? 0 : 0.025 * Math.sin(now / 1700)));
    glow.addColorStop(0, `rgba(255,190,130,${a})`); glow.addColorStop(1, "rgba(255,190,130,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  }

  // -------------------------------------------------------------- her
  function move(dt, now, t, still) {
    if (still) { Object.assign(body, { x: 0, y: 0, sway: 0 }); return; }
    const spring = (at, v, to, k, d) => { v += ((to - at) * k - v * d) * dt; return [at + v * dt, v]; };
    let x = Math.sin(now / 2300) * 0.9 + Math.sin(now / 5100) * 0.6, y = 0;
    if (state === "talking" || state === "explaining") {               // sways with the phrase, dips on its stresses
      x = Math.sin(now / 900) * 0.9 + Math.sin(now / 2300) * 0.9;
      y = Math.sin(now / 1450) > 0.86 ? 1.8 : loud > 0.5 ? -1 : 0;
    } else if (state === "listening") y = nod(t) * 4;
    else if (state === "sleeping") y = 1 + Math.sin(now / 1500) * 1.4;
    else if (state === "sipping") { x = 0; y = 0; }
    else if (poseName === "cookie") { x = 0; y = now % 1700 < 1150 && Math.sin(now / 75) > 0 ? 1.6 : 0; }        // chewing, then a pause
    else if (poseName === "headphones") y = Math.sin(now / 260) > 0.2 ? 1.5 : 0;                                  // nodding along
    else if (state === "success") y = -Math.abs(Math.sin(t / 170)) * 2.6 * Math.exp(-t / 1000);
    else if (state === "error") x = t < 700 ? Math.sin(t / 55) * 1.8 : -0.6;
    else if (state === "working") { x = Math.sin(now / 2900) * 1.1; y = Math.sin(now / 1700) > 0.8 ? 1 : 0; }
    [body.x, body.vx] = spring(body.x, body.vx, x, 80, 13);
    [body.y, body.vy] = spring(body.y, body.vy, y, 190, 16);
    const wind = Math.sin(now / 1450) * 0.9 + Math.sin(now / 610) * 0.25;
    [body.sway, body.vSway] = spring(body.sway, body.vSway, wind - body.vx * 0.16, 60, 7);        // hair lags the head
    body.sway = clamp(body.sway, -2, 2);
  }
  /** Turn smooth motion into whole pixels. A value must pass well beyond the middle before the piece steps. */
  function settle(now, still) {
    const snap = (key, v) => { if (Math.abs(v - step[key]) > 0.72) step[key] = Math.round(v); };
    snap("x", clamp(body.x, -2, 2)); snap("y", body.y); snap("sway", body.sway * 0.55); snap("tip", body.sway);
    step.beat = !still && loud > 0.3 && Math.sin(now / 240) + 0.5 * Math.sin(now / 610) > 0.35 ? 1 : 0;
    if (state === "asking") step.beat = !still && urgency > 0 && [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0][Math.floor(now / 110) % 12] ? 1 : 0;       // knock, knock, knock
    step.pencil = [0, 1, 1, 0, -1, 0, 0, 0][Math.floor(now / 130) % 8] * (Math.sin(now / 1700) > -0.6 ? 1 : 0);   // with pauses to think
    step.breath = still || state === "sipping" ? 0 : Math.sin(now / 1100) > 0.15 ? 1 : 0;
  }
  /** Which pixels belong to the head: hair and face, but not a hand held in front of the hair. */
  function headMask(key, at, source, upright) {
    if (masks.has(key)) return masks.get(key);
    const mask = new Uint8Array(WIDE * TALL);
    for (let y = 0; y < 52; y++) for (let x = OX; x < OX + CELL; x++) {
      const sx = x - OX, side = Math.abs(sx - 31) > 14;
      if (y >= 48 && !side) continue;
      const face = sx >= 20 && sx <= 51 && y >= 26 && y < 48;
      let same = true;
      if (upright && !face) {
        const a = at(x, y), b = (y * atlas.naturalWidth + sx) * 4;
        const seen = a >= 0 && source[a + 3] > 0;
        same = seen && pixels[b + 3] > 0 && Math.abs(source[a] - pixels[b]) + Math.abs(source[a + 1] - pixels[b + 1]) + Math.abs(source[a + 2] - pixels[b + 2]) < 130;
      }
      mask[y * WIDE + x] = same ? 1 : 0;
    }
    masks.set(key, mask);
    return mask;
  }
  function shade({ frame, row, pose, eyes, mouth, laptop, daze }) {
    const aw = atlas.naturalWidth, own = pose >= 0 && extra, source = own ? extra : pixels, work = states.indexOf("working");
    const at = own
      ? (x, y) => (x < 0 || x >= WIDE || y < 0 || y >= TALL ? -1 : ((Math.floor(pose / 6) * TALL + y) * extraWide + (pose % 6) * WIDE + x) * 4)
      : (x, y) => (x < OX || x >= OX + CELL || y < 0 || y >= TALL ? -1 : ((row * TALL + y) * aw + frame * CELL + x - OX) * 4);
    const upright = own ? !OWN_FACE.has(POSES[pose]) : !TILTED.has(states[row]);
    const rigid = own && RIGID.has(POSES[pose]), worn = own && POSES[pose] === "headphones", purr = own && POSES[pose] === "cat";
    const mask = rigid ? NO_HEAD : headMask(own ? `p${pose}` : `${row}/${frame}`, at, source, upright && !worn);
    heads.now = upright && !worn ? mask : null;
    const isHead = (x, y) => x >= 0 && x < WIDE && y >= 0 && y < TALL && mask[y * WIDE + x];
    // Swapped-in eyes and mouths come from the idle and talking rows; they never cover a hand.
    const name = own ? POSES[pose] : "", beats = BEATS.has(name) || (!own && states[row] === "asking") ? step.beat : 0, writes = name === "write" ? step.pencil : 0;
    const patch = (sx, y) => {
      if (!upright) return -1;
      const col = eyes !== null && y >= 28 && y < 41 && sx >= 21 && sx < 50 ? [0, eyes] : mouth !== null && y >= 41 && y < 48 && sx >= 29 && sx < 45 ? [states.indexOf("talking"), mouth] : null;
      if (!col) return !own && states[row] === "explaining" && y >= 28 && y < 48 && sx >= 21 && sx < 51 ? (y * aw + sx) * 4 : -1;   // same face as at rest
      const s = at(sx + OX, y), b = (y * aw + sx) * 4;
      if (own && Math.abs(source[s] - pixels[b]) + Math.abs(source[s + 1] - pixels[b + 1]) + Math.abs(source[s + 2] - pixels[b + 2]) > 230) return -1;
      return ((col[0] * TALL + y) * aw + col[1] * CELL + sx) * 4;
    };
    const copy = (o, from, s) => { cell[o] = from[s]; cell[o + 1] = from[s + 1]; cell[o + 2] = from[s + 2]; cell[o + 3] = from[s + 3]; };
    cell.fill(0);
    for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {                          // body and arms
      const reach = beats && y >= 40 && y < 61 && (x < 25 || x > 56);
      const sy = rigid ? (y < 66 ? y + step.breath : y) : reach ? y + 1 : purr && x > 45 && y > 58 && y < 73 ? y + step.breath : y >= 50 && y < 65 ? y + step.breath : y, neck = y >= 44 && y < 50 && Math.abs(x - OX - 31) < 11;
      if (isHead(x, sy) && !neck) continue;
      const s = at(writes && x >= PENCIL[0] && x < PENCIL[2] && y >= PENCIL[1] && y < PENCIL[3] ? x - writes : x, sy);
      if (s >= 0 && source[s + 3]) copy((y * WIDE + x) * 4, source, s);
      if (laptop && sy >= 63 && x - OX >= 40.5 - (sy - 63) / 3 && x - OX < CELL) {            // it stays open while she drinks
        const l = ((work * TALL + sy) * aw + CELL + x - OX) * 4;
        if (pixels[l + 3]) copy((y * WIDE + x) * 4, pixels, l);
      }
    }
    for (let y = 0; y < 60; y++) for (let x = 0; x < WIDE; x++) {                            // head, in front
      const sy = y - step.y, side = Math.abs(x - step.x - OX - 31) > 15;
      const sx = x - step.x - (side && sy >= 44 ? step.tip : side && sy >= 36 ? step.sway : 0);
      if (!isHead(sx, sy)) continue;
      const p = patch(sx - OX, sy);
      let s = at(sx, sy);
      if (name === "cheek" && eyes === 2 && sy >= 29 && sy < 41 && sx >= 27 && sx < 58) s += (Math.floor(8 / 6) - Math.floor(pose / 6)) * TALL * extraWide * 4 + (8 % 6 - pose % 6) * WIDE * 4;   // blink: the yawn has this tilt too
      if (p >= 0 && pixels[p + 3]) copy((y * WIDE + x) * 4, pixels, p);
      else if (s >= 0 && source[s + 3]) copy((y * WIDE + x) * 4, source, s);
      const c = daze >= 0 && daze < REEL ? dazed(sx - OX, sy, daze) : null;
      if (c) for (let i = 0; i < 3; i++) cell[(y * WIDE + x) * 4 + i] = c[i];
    }
    // Lamp light on her right, the cool window on her left
    for (let y = 1; y < TALL; y++) for (let x = 1; x < WIDE - 1; x++) {
      const o = (y * WIDE + x) * 4;
      if (!cell[o + 3]) continue;
      const warm = !cell[o + 4 + 3] || (x > OX + 34 && !cell[o - WIDE * 4 + 3]), cool = !warm && (!cell[o - 4 + 3] || !cell[o - WIDE * 4 + 3]);
      if (!warm && !cool) continue;
      const k = warm ? 0.5 * (1 - dark) + 0.08 : 0.3, c = warm ? [236, 160, 118] : [138, 130, 178];
      for (let i = 0; i < 3; i++) cell[o + i] += (c[i] - cell[o + i]) * k;
    }
  }
  function paintHer(look, scene) {
    shade(look);
    const k = look.dissolve, out = image.data;
    if (k >= 1) out.set(cell);
    else for (let i = 0; i < WIDE * TALL; i++) {
      const x = i % WIDE, y = (i / WIDE) | 0, h = (y - step.y) * WIDE + x - step.x;
      const solid = heads.now?.[h] && heads.before?.[h];       // the same head in both pictures: no dissolving
      const from = !solid && BAYER[(y & 3) * 4 + (x & 3)] > k ? before : cell, o = i * 4;
      out[o] = from[o]; out[o + 1] = from[o + 1]; out[o + 2] = from[o + 2]; out[o + 3] = from[o + 3];
    }
    lctx.putImageData(image, 0, 0);
    const hop = !scene && state === "asking" && urgency > 0 ? -Math.round(Math.abs(Math.sin(look.now / 170)) * (urgency === 2 ? 8 : 3)) : 0;    // on the desktop she hops instead
    if (!scene && mug.naturalWidth && !holding) ctx.drawImage(mug, SX - 1, SY + 69);
    if (scene) {
      ctx.fillStyle = "rgba(42,16,41,0.35)"; ctx.fillRect(SX + 10, SY + 76, 44, 3);          // her shadow on the desk
      if (mug.naturalWidth && !holding) ctx.drawImage(mug, SX - 1, SY + 69);
    }
    if (scene && state === "asking" && urgency === 2) {         // right up against the glass
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(layer, 0, 0, WIDE, TALL, -14, -16, WIDE * 2, TALL * 2);
    } else {
      if (look.daze >= 0 && !look.still) { ctx.save(); ctx.translate(SX, SY); orbit(look.daze, false); ctx.restore(); }
      stand(look, hop, scene);
    }
    if (look.prop === "glass") {                       // a magnifying glass in the pinched hand, sweeping a little
      const now = look.now, gx = SX + 53 + (Math.sin(now / 420) > 0 ? 1 : 0), gy = SY + 38 + (Math.sin(now / 610) > 0.3 ? 1 : 0);
      for (let i = 0; i < 6; i++) px(gx + 3 + (i >> 1), gy + 5 + i, 2, 1, "#8a5a3c");
      ctx.globalAlpha = 0.35; for (let j = -5; j <= 5; j++) { const w = Math.floor(Math.sqrt(27 - j * j)); if (w >= 0) px(gx - w, gy + j, w * 2 + 1, 1, "#cfe6f2"); } ctx.globalAlpha = 1;
      for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; px(gx + Math.cos(a) * 5.4, gy + Math.sin(a) * 5.4, 1, 1, GOLD); }
      px(gx - 2, gy - 3, 2, 1, PAPER); px(gx - 3, gy - 2, 1, 2, PAPER);
    }
  }

  /** Put her on screen, leaning by whole pixels: from the hips when she dances, from the top when she is carried. */
  function stand({ now, still, duck = 0 }, hop, scene) {
    const t = now - poseAt, wave = (ms) => Math.sin(now / ms);
    let lean = 0, lift = 0;
    if (!still) switch (poseName) {
      case "dance": lean = 5 * wave(250); lift = -Math.abs(Math.cos(now / 250)) * 3; break;
      case "music": lean = 3 * wave(480); break;
      case "dizzy": lean = t < REEL ? 3.4 * Math.cos(t / TURN - 0.8) * reeling(t) : 0; break;
      case "shy": lean = 1.4 * wave(60) * (now % 900 < 500 ? 1 : 0); break;
      case "startled": lift = -9 * Math.exp(-t / 220) * Math.abs(Math.cos(t / 90)); lean = t < 700 ? wave(35) : 0; break;
      case "love": lift = -Math.abs(Math.sin(t / 220)) * 3 * Math.exp(-t / 900); break;
      case "cheer": lift = -Math.abs(Math.sin(t / 170)) * 4; break;
      case "please": lift = Math.sin(t / 210) > 0.5 ? 1 : 0; break;
    }
    const top = SY + hop + Math.round(lift) + (scene ? 0 : Math.round(duck));
    if (Math.abs(lean) < 0.5 && Math.abs(swing) < 0.5) { ctx.drawImage(layer, SX - OX, top); return; }
    const shift = (y) => Math.round(lean * (1 - y / TALL) + swing * (y / TALL) ** 1.4);
    for (let y = 0; y < TALL;) {
      const d = shift(y); let end = y + 1;
      while (end < TALL && shift(end) === d) end++;
      ctx.drawImage(layer, 0, y, WIDE, end - y, SX - OX + d, top + y, WIDE, end - y);
      y = end;
    }
  }

  // What goes with a gesture. Same coordinates as FX.
  const ring = (x, y, r, c) => { for (let i = 0; i < r * 8; i++) { const a = i / (r * 8) * Math.PI * 2; px(x + Math.cos(a) * r, y + Math.sin(a) * r, 1, 1, c); } };
  const notes = (t, n = 3, ms = 2600) => {
    for (let i = 0; i < n; i++) {
      const p = t / ms + i / n; if (p < 1 && t < 400) continue;
      const k = p % 1, id = Math.floor(p) * n + i, away = i % 2 ? 66 : -6;
      if (k < 0.92) sign(rand(id) > 0.5 ? "note" : "small", away + Math.sin(k * 9 + i) * 3, 38 - k * 38, [ROSE, GOLD, PAPER][id % 3]);
    }
  };
  const rising = (x, y, t, ms, name, c, height = 22) => { const p = (t % ms) / (ms * 0.7); if (p < 1) glyph(name, x + Math.sin(p * 7) * 2, y - p * height, c); };
  /** Stars circling her head: the far half is drawn before her, the near half after. They fly off when she shakes her head. */
  const orbit = (t, near) => {
    const away = clamp((t - REEL) / 380); if (away >= 1) return;
    for (let i = 0; i < 4; i++) for (let tail = 2; tail >= 0; tail--) {
      const a = t / 300 + i * Math.PI / 2 - tail * 0.2, wide = (29 + away * 22) * clamp(t / 260), x = 31 + step.x + Math.cos(a) * wide, y = 7 + Math.sin(a) * 7 - away * 8;
      if (Math.sin(a) > 0 !== near) continue;
      if (tail) px(x, y, 1, 1, tail === 1 ? GOLD : "#b98a55"); else glyph("star", x - 2, y - 2, i % 2 ? PAPER : GOLD);
    }
  };
  const WITH = {
    headphones: (t) => notes(t, 2), music: (t) => notes(t), dance: (t) => { notes(t, 5, 2000); },
    cookie(t) { for (let i = 0; i < 3; i++) { const p = ((t + i * 230) % 1700) / 600; if (p < 1 && t > 300) px(30 + i * 5 + rand(Math.floor(t / 1700) + i) * 3, 64 + p * p * 12, 1, 1, i % 2 ? "#6b3d22" : "#c98f4a"); } },
    phone(t) {                                         // little likes float off the screen
      const n = Math.floor(t / 1900); rising(62 + rand(n) * 5, 56, t, 1900, "heart", n % 2 ? ROSE : "#f08ab4", 26);
    },
    cat(t) { rising(60, 54, t + 700, 2600, "heart", "#f08ab4", 20); },
    love(t) { for (let i = 0; i < 3; i++) if (t > i * 420) rising(9 - i * 3, 34, t - i * 420, 1500, "heart", i % 2 ? "#f08ab4" : ROSE, 34); },
    startled(t) {
      if (t < 1100) for (let i = -2; i <= 2; i++) { const a = -Math.PI / 2 + i * 0.42, d = 33 + Math.min(3, t / 60); for (let q = 0; q < 4; q++) px(31 + Math.cos(a) * (d + q), 32 + Math.sin(a) * (d + q), 1, 1, GOLD); }
    },
    dizzy: (t) => orbit(t, true),
    shy(t) { for (let i = 0; i < 2; i++) { const p = (t / 1100 + i / 2) % 1; px((i ? 48 : 12) + Math.sin(p * 6) * 2, 0 - p * 8, 3 - p * 2, 3 - p * 2, "#f3c6cf"); } },
    nap(t, now) { for (let i = 0; i < 3; i++) { const p = (now / 5600 + i / 3) % 1; if (p < 0.9) sign("z", 46 + p * 22 + Math.sin(p * 7) * 2, 24 - p * 26, i % 2 ? ICE : PAPER); } },
    wand(t) {
      for (let i = 0; i < 5; i++) {
        const at = t - 500 - i * 620; if (at < 0) continue;
        const p = (at % 3100) / 3100, id = i + 9 * Math.floor(at / 3100), r = 2 + Math.floor(rand(id) * 3) + (p < 0.08 ? -1 : 0);
        const x = 45 + (6 + p * (30 + rand(id + 3) * 34)) * Math.min(1, p * 5) + Math.sin(p * 9 + i) * 2, y = 44 - p * (24 + rand(id + 5) * 26);
        if (p > 0.95) { for (let q = 0; q < 6; q++) px(x + Math.cos(q) * (r + 2), y + Math.sin(q) * (r + 2), 1, 1, PAPER); continue; }
        ctx.globalAlpha = 0.25; px(x - r + 1, y - r + 1, r * 2 - 1, r * 2 - 1, "#cfe6f2"); ctx.globalAlpha = 1;
        ring(x, y, r, i % 2 ? "#cfe6f2" : "#e9c4dd"); px(x - r / 2, y - r / 2, 1, 1, "#ffffff");
      }
    },
    water(t) {
      if (t > 350) for (let i = 0; i < 4; i++) { const p = (t / 420 + i / 4) % 1; px(45 + p * 6, 66 + p * p * 6, 1, 2, "#8fc7ea"); }
      if (t > 2200) { const p = ((t - 2200) % 1500) / 900; if (p < 1) star(58, 52 - p * 3, Math.sin(p * Math.PI) * 2, GOLD); }
    },
    slump(t) { const p = (t % 3200) / 900; if (p < 1) for (let i = 0; i < 3; i++) px(60 + p * 9 + i * 3, 58 - i * (i % 2) * 2 - p * 2, 2, 2, PAPER); },     // a sigh
    please(t) { [[14, 26, 0], [50, 24, 450]].forEach(([x, y, d]) => { const p = ((t + d) % 1500) / 900; if (p < 1) star(x, y, Math.sin(p * Math.PI) * 2, GOLD); }); },
    /** The paper plane, once it has left her hand: a loop, then over her head and away. */
    fly(t) {
      const p = t / 2600; if (p >= 1) return;
      const mix = (a, b, k) => a + (b - a) * k;
      let x, y, left = true;
      if (p < 0.3) { const a = p / 0.3 * Math.PI; x = -4 - Math.sin(a) * 9; y = mix(32, -5, (1 - Math.cos(a)) / 2); left = a < Math.PI / 2; }
      else { const k = (p - 0.3) / 0.7; x = mix(-4, 124, k); y = -5 + Math.sin(k * 5) * 6 + k * k * 24; left = false; }
      GLYPH.plane.forEach((r, j) => { for (let i = 0; i < 9; i++) if (r[i] === "1") px(x + (left ? i : 8 - i), y + j, 1, 1, j > 3 ? "#c9b8b0" : PAPER); });
    },
  };

  /** The finished note: she holds it up first, then it stays on the wall until the next task. */
  function pinned(t) {
    const mins = paper.seconds / 60, time = paper.seconds < 60 ? `${paper.seconds} SEC` : mins < 60 ? `${Math.round(mins)} MIN` : `${Math.floor(mins / 60)}H ${Math.round(mins % 60)}M`;
    const lines = [paper.files ? `${paper.files} FILE${paper.files === 1 ? "" : "S"}` : "ALL DONE", time], w = 37, h = 26, x = 69, k = pop(t, 320);
    const y = 22 - (1 - Math.min(1, k)) * 14;
    if (k < 0.15) return;
    if (flipped) unflip(x, w);
    px(x + 1, y + 1, w, h, "rgba(20,8,30,0.45)"); px(x, y, w, h, "#f3dfa8"); px(x, y + h - 1, w, 1, "#d8bd7c"); px(x + 17, y - 1, 3, 3, ROSE); px(x + 17, y - 1, 1, 1, PAPER);
    glyph("tick", x + 3, y + 3, "#3f8f66"); write("DONE", x + 13, y + 4, "#3f8f66"); lines.forEach((l, i) => write(l, x + 3, y + 12 + i * 6, INK));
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
    working(t, now) {                                  // what she is doing; a few lines of code if that is unknown
      if (say) return bubble(66, 47, say, now - sayAt);
      if (!card(66, 24, 19, 17, pop(t))) return;
      const typed = now / 110, first = Math.floor(typed / 14);
      for (let r = 0; r < 5; r++) { const n = first - 4 + r, len = 4 + rand(n * 3) * 8; px(68 + Math.floor(rand(n) * 3) * 2, 26 + r * 3, r === 4 ? Math.min(len, typed % 14) : len, 1, rand(n * 7) > 0.6 ? ROSE : PLUM); }
    },
    reading(t, now) { if (say) bubble(66, 47, say, now - sayAt); },
    asking(t, now) {
      if (say) {
        const near = urgency === 2 && inRoom;
        bubble(near ? 63 : 66, near ? 40 : 38, { icon: say.icon, verb: "your ok?", what: say.icon === "run" && say.what !== say.plain ? say.what : `${say.verb} ${say.what}` }, now - sayAt, "#c4561f");
        if (step.beat) for (let i = 0; i < 3; i++) { const a = -0.9 + i * 0.7, d = near ? 16 : 9; const hx = near ? 57 : 60, hy = near ? 79 : 45; for (let q = 0; q < 3; q++) px(hx + Math.cos(a) * (d + q), hy + Math.sin(a) * (d + q), 1, 1, PAPER); }
        return;
      }
      if (card(66, 24, 11, 12, pop(t))) glyph("?", 69, 27, ROSE); },
    success(t) {
      if (paper) return;
      ctx.save(); if (card(66, 24, 13, 12, pop(t))) glyph("tick", 69, 27, "#3f8f66"); ctx.restore();
      [[-6, 12, 0], [-12, 24, 500]].forEach(([x, y, d]) => { const p = (t - d) / 900; if (p > 0 && p < 1) star(x, y, Math.sin(p * Math.PI) * 2, GOLD); });
    },
    error(t, now) {
      ctx.save(); if (card(66, 24, 7, 12, pop(t))) glyph("!", 69, 27, ROSE); ctx.restore();
      const y = 13 + ((now / 160) % 10); px(5, y, 1, 1, ICE); px(4, y + 1, 3, 2, ICE);
    },
    greeting(t) { [[68, 32, 200], [73, 24, 600]].forEach(([x, y, d]) => { const p = (t - d) / 900; if (p > 0 && p < 1) star(x, y - p * 4, Math.sin(p * Math.PI) * 2, GOLD); }); },
    sleeping(t, now) {
      if (poseName) return;                            // the nap has its own
      for (let i = 0; i < 2; i++) { const p = (now / 5200 + i / 2) % 1; ctx.globalAlpha = 0.8 * Math.sin(p * Math.PI); sign("z", 60 + p * 12 + Math.sin(p * 7) * 1.5, 18 - p * 18, PAPER); }
      ctx.globalAlpha = 1;
    },
  };

  return {
    hearts(now) { heartsAt = now; },
    /** She is being carried: how fast, in her own pixels a second. 0 lets her swing out. */
    carried(speed) { tow = flipped ? -speed : speed; },
    refresh() { pixels = null; },                      // the atlas image has changed
    /**
     * next: state. frame: atlas frame. pose: index into POSES, or -1 for the state's own atlas row; row: another
     * state's atlas row to borrow. eyes: 1 half closed, 2 closed, 3 glancing aside. mouth: 0 to 3.
     * scene: false leaves out the room, for use over another page.
     */
    draw({ next, frame, now, t, level, still, scene, side = "right", pose = -1, row = next, eyes = null, mouth = null, laptop = false, words = null, level3 = 0, hears = false, prop = null, note = null, duck = 0, effect = null, effectT = 0 }) {
      const read = (img) => {
        const cv = document.createElement("canvas"); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        const g = cv.getContext("2d"); g.drawImage(img, 0, 0); return g.getImageData(0, 0, cv.width, cv.height).data;
      };
      if (!pixels) {
        if (!atlas.complete || !atlas.naturalWidth) return;
        pixels = read(atlas); masks.clear();
        extra = poses?.complete && poses.naturalWidth ? read(poses) : null; extraWide = poses?.naturalWidth ?? 0;
      }
      const name = pose >= 0 && extra ? POSES[pose] : "";
      if (name !== poseName) { poseName = name; poseAt = now; }
      const daze = name === "dizzy" ? now - poseAt : -1;
      if (daze >= 0) { pose = -1; row = "idle"; frame = 0; mouth = null; eyes = daze < SHAKE ? 2 : null; }
      const shown = pose >= 0 && extra ? `p${pose}` : FOLDED.has(row) ? "folded" : row === "sipping" ? `sip${frame}` : row;
      if (shown !== picture) { if (picture) { before.set(image.data); heads.before = heads.now; changed = now; } picture = shown; }
      if (words?.verb !== say?.verb || words?.what !== say?.what) { say = words; sayAt = now; }
      if (note !== paper) { paper = note; paperAt = now; }
      urgency = level3; inRoom = scene; flipped = side === "left";
      state = next; holding = row === "sipping" && frame > 0;
      const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
      loud += (level - loud) * (level > loud ? 0.3 : 0.1);
      for (let i = 0; i < 3; i++) move(dt / 3, now, t, still);
      if (poseName !== "lifted" || still) swing = vSwing = 0;
      else for (let i = 0; i < 3; i++) { vSwing += ((clamp(-tow * 0.05, -16, 16) - swing) * 70 - vSwing * 3.2) * dt / 3; swing += vSwing * dt / 3; }
      const dissolve = still ? 1 : clamp((now - changed) / DISSOLVE);
      if (dissolve >= 1) settle(now, still);                                                 // hold still while dissolving
      if (daze >= 0 && !still) {                       // the head goes round, the hair follows late
        const turn = daze / TURN, k = reeling(daze), shaking = daze >= REEL && daze < SHAKE ? [2, 0, -2, 0][Math.floor(daze / 45) % 4] : 0;
        step.x = daze < REEL ? Math.round(Math.cos(turn) * 4 * k) : shaking; step.y = daze < REEL ? Math.round((1 + Math.sin(turn) * 2) * k) : 0;
        step.sway = daze < REEL ? Math.round(Math.sin(turn) * 1.6 * k) : -Math.sign(shaking); step.tip = daze < REEL ? Math.round(Math.sin(turn - 0.4) * 2.4 * k) : -shaking;
      }
      if (state === "listening" && body.y > 2) eyes = 2;                                // eyes close as she nods
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      if (flipped) ctx.setTransform(-1, 0, 0, 1, W, 0);
      if (scene && room.naturalWidth) paintRoom(now, dt, still);
      paintHer({ frame, row: states.indexOf(row), pose, eyes, mouth, laptop, dissolve, prop, now, still, duck, daze }, scene);
      if (scene && dark > 0.01) { ctx.globalAlpha = dark * 0.5; px(0, 0, W, H, "#160a22"); ctx.globalAlpha = 1; }   // lights out
      if (!still && now - heartsAt < 1500) for (let i = 0; i < 4; i++) {
        const p = (now - heartsAt - i * 170) / 1000;
        if (p > 0 && p < 1) { ctx.globalAlpha = Math.min(1, (1 - p) * 2.5); glyph("heart", SX + 6 + i * 14 + Math.sin(p * 6 + i) * 2, SY + 10 - p * 16 - (i % 2) * 4, i % 2 ? ROSE : "#f08ab4"); ctx.globalAlpha = 1; }
      }
      ctx.save(); ctx.translate(SX, SY);
      if (hears && !still && ["working", "reading", "thinking"].includes(state)) for (let i = 0; i < 4; i++) {        // she hears you, on the side away from the bubble
        const h = 1 + Math.round((0.15 + loud) * 5 * Math.abs(Math.sin(now / 150 + i * 1.3))); px(-13 + i * 3, 28 - h, 1, h * 2 + 1, PAPER);
      }
      if (!still && poseName) WITH[poseName]?.(now - poseAt, now);
      if (!still && effect) WITH[effect]?.(effectT, now);
      if (!still) FX[state]?.(t, now);
      else if (say && FX[state]) FX[state](1e6, sayAt + 1e6);                                // words still appear, without motion
      if (paper && !["asking", "working", "reading", "explaining", "thinking"].includes(state)) pinned(now - paperAt);
      ctx.restore();
    },
  };
}
