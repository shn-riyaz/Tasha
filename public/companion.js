/**
 * Pixel companion for a Claude conversation: which state she is in, and why. stage.js draws it.
 *
 *   const c = createCompanion(canvas, { voice: true });
 *   c.handle(event)      one parsed line of `claude -p --output-format stream-json
 *                        --include-partial-messages --verbose`
 *   c.listen(true)       microphone open / closed
 *   c.speak(true)        speech playback started / ended (voice mode)
 *   c.level(0.6)         loudness 0-1 of whoever is talking; drives the mouth and the sound bars
 *   c.set("thinking")    any state directly
 *   c.doing(words)       what Claude is working on, shown in her bubble: { icon, verb, what, plain } or null
 *   c.asking(words)      what needs your OK; she gets more insistent until it is null
 *   c.note({ files, seconds })   a finished task; she holds the note up, then pins it to the wall. null takes it down
 *   c.hearing(true)      you are speaking while she works
 *   c.discreet(true)     leave names out of the bubbles
 *   c.greet()            someone clicked her: a wave and hearts; keep clicking for more
 *   c.react("dizzy")     one gesture at once, whatever she is doing; null ends it
 *   c.carried(speed)     how fast she is being dragged, so she can swing
 *   c.sip()              a sip of coffee now (she also takes one by herself every half minute or so)
 *   c.wear("plum")       change clothes; see OUTFITS
 */
import { createStage, POSES, W, H } from "./stage.js";

export const STATES = ["idle", "listening", "thinking", "talking", "working", "success",
  "error", "asking", "greeting", "sleeping", "reading", "explaining"]; // atlas row order

// One atlas per outfit, all with the same layout. tools/dress.py makes new ones.
// `poses` holds the extra gestures (tools/poses.py). An outfit without them still works, with fewer.
export const OUTFITS = {
  "rose-hoodie": { atlas: "companion-rose-hoodie.png", poses: "poses-rose-hoodie.png" },
  plum: { atlas: "companion.png" },
};

// seq: atlas frames in play order. ms: time per step. once: how long before returning to what was going on.
export const ANIMATIONS = {
  idle:       { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 0, 0, 0, 0, 1, 2, 1], ms: 170 },
  listening:  { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1], ms: 170 },
  thinking:   { seq: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 1, 1, 3, 3, 3, 3], ms: 260 },
  talking:    { seq: [0, 1, 2, 1, 3, 1, 0, 2, 3, 0], ms: 110, mouth: true },
  working:    { seq: [0, 1, 2, 1, 0, 2, 0, 1, 2, 0, 2, 1, 0, 1, 2, 3, 1], ms: 130 },
  success:    { seq: [0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3], ms: 190, once: 2300 },
  error:      { seq: [0, 0, 3, 3, 3, 2, 2, 1, 1, 1, 0, 0], ms: 230, once: 2800 },
  asking:     { seq: [0, 0, 2, 2, 0, 0, 0, 1, 1, 1, 3, 0, 0], ms: 240 },
  greeting:   { seq: [0, 1, 2, 1, 0, 1, 2, 1, 3, 3, 3, 3], ms: 150, once: 1800 },
  sleeping:   { seq: [0, 0, 1, 1, 2, 2, 3, 3], ms: 620 },
  reading:    { seq: [0, 0, 0, 1, 1, 1, 2, 2, 2, 3], ms: 240 },
  explaining: { seq: [0, 1, 2, 1, 3, 1, 0, 2, 3, 0], ms: 110, mouth: true },
};

const READ_TOOLS = /^(Read|Grep|Glob|LS|NotebookRead|WebFetch|WebSearch|ToolSearch)$|search|read|fetch|list|get/i;
// The coffee break: [frame, ms] of the extra atlas row. 0 hand on the mug, 1 holding it, 2 drinking.
/**
 * What she does with herself in each state. `rest` is the state's own pose and how long it lasts; in between she
 * picks one of `acts` at random, never the same twice in a row: [name, shortest ms, longest ms, weight].
 * A name is one of POSES, or "row:<state>" to borrow that state's pose. The face keeps talking or blinking throughout.
 */
const ACTS = {
  talking: { rest: [900, 2200], first: 700, chain: 0.55, acts: [["present", 1500, 2800, 3], ["both", 1300, 2600, 3], ["row:explaining", 1300, 2400, 2],
    ["clasp", 1600, 3200, 2], ["pinch", 1200, 2200, 2], ["heart", 1500, 2600, 1], ["shrug", 900, 1500, 1]] },
  idle: { rest: [5000, 11000], first: 4000, chain: 0.15, acts: [["chin", 5000, 9000, 3], ["write", 5000, 9000, 3], ["gaze", 4000, 7000, 2],
    ["tuck", 1400, 2000, 2], ["stretch", 2200, 3000, 1], ["yawn", 1800, 2400, 1],
    ["song", 0, 0, 2], ["cat", 7000, 11000, 2], ["cookie", 5000, 7000, 2], ["phone", 5000, 8000, 2], ["water", 4500, 6000, 1.5],
    ["bubbles", 0, 0, 1.5], ["paperplane", 0, 0, 1.5], ["peek", 0, 0, 1.5], ["bored", 0, 0, 1], ["love", 1800, 2200, 0.5]] },
  listening: { rest: [6000, 12000], first: 5000, chain: 0, acts: [["cheek", 5000, 9000, 2], ["clasp", 4000, 8000, 2]] },
  thinking: { rest: [2500, 5000], first: 2500, chain: 0.5, acts: [["folded", 2500, 4500, 2], ["pen", 2500, 5000, 3], ["gaze", 2000, 3500, 1]] },
  working: { rest: [4000, 8000], first: 3000, chain: 0, acts: [["pen", 2000, 3800, 3], ["gaze", 1800, 3000, 1], ["tuck", 1300, 1800, 1], ["headphones", 6000, 11000, 2]] },
  asking: { rest: [4000, 7000], first: 5000, chain: 0, acts: [["please", 2600, 3600, 1]] },
  reading: { rest: [3000, 6000], first: 2500, chain: 0, acts: [["page", 750, 950, 1]] },
  success: { rest: [1200, 1200], first: 0, chain: 0, acts: [["cheer", 2600, 2600, 2], ["dance", 2600, 2600, 1]], chance: 0.6 },
};
// Gestures with several steps: [pose or null for her resting pose, ms, effect from stage.js].
export const ROUTINES = {
  song: [["headphones", 1400], ["music", 3600], ["dance", 4200], ["music", 2600], ["headphones", 900]],
  paperplane: [["plane", 1500], ["present", 1100, "fly"], [null, 1500, "fly"]],
  bubbles: [["wand", 6500]],
  peek: [[null, 3700]],
  bored: [["slump", 5200], ["phone", 6500]],
};
// How far she has sunk behind the taskbar, in her own pixels: [ms, pixels].
const DUCK = { peek: [[0, 0], [90, -3], [400, 80], [1000, 80], [1350, 37], [3050, 37], [3300, -5], [3450, 0]], enter: [[0, 80], [350, 80], [750, -6], [900, 2], [1000, 0]] };
const ducked = (keys, t) => {
  const i = keys.findIndex(([ms]) => ms > t); if (i < 1) return i ? 0 : keys[0][1];
  const [a, from] = keys[i - 1], [b, to] = keys[i], k = (t - a) / (b - a);
  return from + (to - from) * k * k * (3 - 2 * k);
};
// How the eyes behave in a pose: 1 half closed, 2 closed, 3 glancing aside. Others look at you and blink.
// What she does with her hands for a kind of work: [pose, prop].
const HANDS = { search: ["pinch", "glass"], edit: ["write"], plan: ["write"] };
const WORDS_MS = 900;           // shortest time a label stays, so quick steps can be read
const KNOCK_MS = 15000, NEAR_MS = 45000, CALM_MS = 240000;     // waiting for your OK: she knocks, comes closer, then lets it be
const NOTE_MS = 6000;           // how long she holds up the finished note
const EYES = { write: 1, type: 1, page: 1, gaze: 3, phone: 1, water: 1 };
const DOZE_MS = 480000;         // asleep this long, she gets up again for a while
const between = (a, b) => a + Math.random() * (b - a);
const SIP = [[0, 420], [1, 650], [2, 1500], [1, 600], [2, 1100], [1, 900], [0, 420]];
const SIP_MS = SIP.reduce((sum, [, ms]) => sum + ms, 0);
const SIP_FROM = new Set(["idle", "thinking", "working"]);   // she may start one here; anything you do ends it at once
const SIP_THROUGH = new Set([...SIP_FROM, "reading"]);      // work moving on in the background does not
const untilNextSip = () => 25000 + Math.random() * 30000;
const HOLD_MS = 420;            // shortest time a state shows, so quick events don't flicker

export function createCompanion(canvas, { outfit = "rose-hoodie",
  scene = true, voice = false, sleepAfter = 90000, acting = true, onState = () => {} } = {}) {
  canvas.width = W; canvas.height = H;
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const img = new Image(), poses = new Image();
  const stage = createStage(ctx, img, [...STATES, "sipping"], poses);
  let state = "idle", since = performance.now(), base = "idle", pending = null;
  let loud = 0, measured = -1e9, greeted = false, afterSpeech = null, speaking = false;
  let side = "right";
  let raf = 0, lastStep = -1, sipFrom = null, nextSip = performance.now() + untilNextSip();
  let act = null, actAt = 0, reaction = null, pats = 0, patAt = -1e9, enterAt = null, lastAct = null, actUntil = 0, mouth = 0, mouthAt = 0, blinkAt = 2000, hasPoses = false;

  let working = null, wants = null, wantedAt = 0, wordsNow = null, wordsAt = -1e9, done = null, hideNames = false, hears = false;
  /** The label to show now. Each one stays long enough to read, so the shown one may lag behind the real one. */
  function words(now) {
    const next = state === "asking" ? wants : state === "working" || state === "reading" ? working : null;
    if (next !== wordsNow && (!next || !wordsNow || state === "asking" || now - wordsAt > WORDS_MS)) { wordsNow = next; wordsAt = now; }
    return wordsNow && hideNames ? { ...wordsNow, what: wordsNow.plain } : wordsNow;
  }
  function urgency(now) {
    if (state !== "asking" || !wants) return 0;
    const t = now - wantedAt;
    return t > CALM_MS ? 0 : t > NEAR_MS ? 2 : t > KNOCK_MS ? 1 : 0;
  }
  function show(next, now) {
    pending = null;
    if (next === state) { if (ANIMATIONS[next].once) since = now; return; }
    if (state === "sleeping" && now - since > 4000 && !["listening", "asking", "talking"].includes(next)) react("woke", 1700);
    state = next; since = now; lastStep = -1; act = null; actUntil = now + (ACTS[next]?.first ?? 0);
    canvas.setAttribute("aria-label", `Companion: ${state}`);
    onState(state);
  }
  /** Ask for a state. One-shot states (greeting, success, error) then fall back to the last lasting one. */
  function set(next) {
    if (!ANIMATIONS[next]) throw new Error(`Unknown companion state: ${next}`);
    const now = performance.now(), one = ANIMATIONS[state].once;
    if (!ANIMATIONS[next].once) base = next;
    if (next === state) { show(next, now); return; }
    // Let a one-shot finish over background work; anything the user is part of cuts in at once.
    if (one && !ANIMATIONS[next].once && !["listening", "asking", "talking"].includes(next)) return;
    if (["listening", "asking"].includes(next) || now - since >= HOLD_MS) show(next, now);
    else pending = next;
  }
  const talk = () => { if (state !== "explaining") set("talking"); };

  function handle(e) {
    if (!e || e.parent_tool_use_id) return;                  // a subagent's own chatter
    if (e.type === "system" && e.subtype === "init") {       // sent again on every turn
      if (!greeted) { greeted = true; set("greeting"); }
    } else if (e.type === "system" && e.subtype === "permission_denied") set("error");
    else if (e.type === "control_request" && e.request?.subtype === "can_use_tool") set("asking");
    else if (e.type === "control_response" || e.type === "control_cancel_request") set("thinking");
    else if (e.type === "stream_event") {
      const ev = e.event ?? {}, block = ev.content_block;
      if (ev.type === "message_start" && !speaking) set("thinking");
      else if (ev.type === "content_block_start" && block?.type === "thinking" && !speaking) set("thinking");
      else if (ev.type === "content_block_start" && /tool_use$/.test(block?.type) && !speaking) set(READ_TOOLS.test(block.name) ? "reading" : "working");
      else if (ev.delta?.type === "text_delta" && !voice) talk();
    } else if (e.type === "result") {
      const end = e.is_error ? "error" : "success";
      if (speaking) afterSpeech = end; else { base = "idle"; set(end); }
    }
  }
  function speak(on) {
    speaking = on;
    if (on) { talk(); return; }
    base = "idle"; set(afterSpeech ?? "idle"); afterSpeech = null;
  }

  const atlasHasSip = () => img.naturalHeight > STATES.length * 80;
  function sip() { if (SIP_FROM.has(state) && sipFrom === null && atlasHasSip()) sipFrom = performance.now(); }

  function perform(name, now, ms) { sipFrom = null; act = lastAct = name; actAt = now; actUntil = now + (ROUTINES[name]?.reduce((sum, step) => sum + step[1], 0) ?? ms); }
  /** Show one gesture at once, over whatever is going on. react(null) ends it. */
  function react(name, ms = 2000) { reaction = name && hasPoses ? { name, until: performance.now() + ms } : null; if (reaction) sipFrom = null; }
  /** Which step of a routine it is: { pose, effect, effectT }. */
  function stepOf(steps, t) {
    let from = 0, effectFrom = null;
    for (const [pose, ms, effect = null] of steps) {
      effectFrom = effect ? effectFrom ?? from : null;
      if (t < from + ms) return { pose, effect, effectT: effect ? t - effectFrom : 0 };
      from += ms;
    }
    return { pose: null, effect: null, effectT: 0 };
  }
  /** Move on to the next gesture when the current one has run its time. */
  function choreograph(now) {
    const plan = ACTS[state];
    if (!plan || !acting || now < actUntil) return;
    const can = plan.acts.filter(([name]) => (name !== lastAct || plan.acts.length === 1) && (name.startsWith("row:") || hasPoses));
    const rest = !can.length || (act !== null && Math.random() > plan.chain) || (act === null && plan.chance && Math.random() > plan.chance);
    if (rest) { act = null; actUntil = now + between(...plan.rest); return; }
    let pick = Math.random() * can.reduce((sum, a) => sum + a[3], 0);
    const [name, min, max] = can.find((a) => (pick -= a[3]) < 0) ?? can[0];
    perform(name, now, between(min, max));
  }
  /** The mouth follows the voice, but holds each shape long enough to read. */
  function mouthShape(now) {
    const heard = now - measured < 400;
    if (now - mouthAt > 95) {
      const a = ANIMATIONS.talking;
      const want = heard ? (loud < 0.08 ? 0 : loud < 0.35 ? 1 : loud < 0.65 ? 3 : 2) : a.seq[Math.floor((now - since) / a.ms) % a.seq.length];
      if (want !== mouth) { mouth = want; mouthAt = now; }
    }
    return mouth;
  }
  function blinking(now) {
    if (now > blinkAt + 130) blinkAt = now + (Math.random() < 0.18 ? 180 : between(2200, 5200));     // sometimes twice
    return now >= blinkAt;
  }
  function sipFrame(now) {
    let left = now - sipFrom;
    for (const [frame, ms] of SIP) if ((left -= ms) < 0) return frame;
    return 0;
  }
  function draw(now) {
    if (enterAt === null && img.complete && img.naturalWidth) enterAt = now;
    const rise = scene || reduce.matches ? 0 : ducked(DUCK.enter, now - (enterAt ?? now));
    if (reaction && now > reaction.until) reaction = null;
    if (reaction) {
      stage.draw({ next: state, frame: 0, row: "idle", pose: POSES.indexOf(reaction.name), eyes: null, words: words(now), note: done, now, t: now - since, level: 0, still: reduce.matches, scene, side });
      return;
    }
    if (sipFrom !== null) {
      stage.draw({ next: "sipping", frame: sipFrame(now), now, t: now - sipFrom, level: 0, still: false, scene, side, laptop: state === "working" });
      return;
    }
    const a = ANIMATIONS[state], t = now - since, still = reduce.matches;
    // Without a real voice level, talking gets a made-up one so she still moves like speech.
    const level = now - measured < 400 ? loud : a.mouth ? 0.35 + 0.35 * Math.abs(Math.sin(now / 170) * Math.sin(now / 610)) : state === "listening" ? 0.35 : 0;
    const look = { hears, note: done, words: words(now), level3: urgency(now), duck: rise, next: state, frame: still ? 0 : a.seq[Math.floor(t / a.ms) % a.seq.length], now, t, level, still, scene, side };
    if (state === "sleeping" && hasPoses) {              // she nods off by and by
      look.pose = POSES.indexOf(!acting || still || t > 3600 ? "nap" : t < 1700 ? "yawn" : "slump");
      stage.draw(look); return;
    }
    const hands = !still && hasPoses && (state === "working" || state === "reading") ? HANDS[look.words?.icon] : null;
    if (hands) {
      look.pose = POSES.indexOf(hands[0]); look.prop = hands[1] ?? null; look.laptop = state === "working" && hands[0] !== "write";
      look.eyes = blinking(now) ? 2 : hands[0] === "write" ? 1 : null;
    } else if (state === "success" && done && !still && hasPoses) { look.pose = POSES.indexOf("present"); look.eyes = blinking(now) ? 2 : null; look.mouth = null; }
    else if (!still) {
      if (a.mouth) { look.frame = 0; look.mouth = mouthShape(now); look.eyes = blinking(now) ? 2 : null; }
      if (state === "talking" && !act) look.row = "idle";     // the very face the gestures use, so nothing flickers
      if (act?.startsWith("row:")) { look.row = act.slice(4); look.frame = 0; }
      else if (act) {
        const step = ROUTINES[act] ? stepOf(ROUTINES[act], now - actAt) : { pose: act };
        look.effect = step.effect; look.effectT = step.effectT;
        look.pose = POSES.indexOf(step.pose);
        if (!step.pose) look.frame = 0;
        if (act === "peek" && !scene) look.duck = ducked(DUCK.peek, now - actAt);
        look.laptop = state === "working";
        look.eyes = blinking(now) ? 2 : EYES[step.pose] ?? (act === "peek" && now - actAt > 1700 && now - actAt < 2500 ? 3 : null);
      }
    }
    stage.draw(look);
  }
  function tick(now) {
    const a = ANIMATIONS[state];
    if (a.once && now - since > (state === "success" && done ? NOTE_MS : a.once)) show(base, now);
    else if (pending && now - since >= HOLD_MS) show(pending, now);
    else if (state === "idle" && now - since > sleepAfter) { base = "sleeping"; show("sleeping", now); }
    else if (state === "sleeping" && acting && sleepAfter < Infinity && now - since > DOZE_MS) { base = "idle"; show("idle", now); }
    choreograph(now);
    if (sipFrom !== null) {
      if (!SIP_THROUGH.has(state) || now - sipFrom > SIP_MS) { sipFrom = null; nextSip = now + untilNextSip(); }
    } else if (now > nextSip && SIP_FROM.has(state) && act === null && !working && now - since > 1500 && !reduce.matches && atlasHasSip()) sipFrom = now;
    const step = Math.floor(now / 41);                       // about 24 fps; atlas frames change slower, set by ANIMATIONS
    if (step !== lastStep) { lastStep = step; draw(now); }
    raf = requestAnimationFrame(tick);
  }

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Companion: idle");
  function wear(name) {
    if (!OUTFITS[name]) throw new Error(`Unknown outfit: ${name}`);
    const at = (file) => new URL(`./sprites/${file}`, import.meta.url).href;
    hasPoses = false; act = null;
    if (OUTFITS[name].poses) poses.src = at(OUTFITS[name].poses); else poses.removeAttribute?.("src");
    img.src = at(OUTFITS[name].atlas);
  }
  img.onload = () => stage.refresh();
  poses.onload = () => { hasPoses = true; stage.refresh(); };
  wear(outfit);
  raf = requestAnimationFrame(tick);
  return {
    set, handle, speak, wear, sip,
    doing(w) { working = w; },
    asking(w) { if (w && !wants) wantedAt = performance.now(); wants = w; },
    note(n) { done = n; },
    /** You are speaking while she works: small sound bars, and she carries on. */
    hearing(on) { hears = on; },
    discreet(on) { hideNames = on; },
    /** Which way she faces, and where her bubbles go: "right", or "left" for a mirrored picture. */
    facing(where) { side = where; },
    /** Someone clicked her: a wave and a few hearts, unless she is in the middle of something. */
    greet() {
      const now = performance.now();
      pats = now - patAt < 2500 ? pats + 1 : 1; patAt = now;
      if (state === "sleeping") { base = "idle"; set("idle"); return; }
      stage.hearts(now);
      if (["asking", "listening", "talking"].includes(state)) return;
      if (pats >= 6) { react("dizzy", 2600); pats = 0; }
      else if (pats >= 2) react("shy", 2000);
      else if (state === "idle") { if (hasPoses && Math.random() < 0.4) perform("love", now, 1900); else perform("row:greeting", now, 1500); }
    },
    react,
    carried: (speed) => stage.carried(speed),
    /** Try one gesture now: a name from POSES or ROUTINES, or "row:<state>". For the preview. */
    act: (name, ms = 3000) => perform(name, performance.now(), ms),
    listen: (on) => set(on ? "listening" : "thinking"),
    level: (v) => { loud = Math.max(0, Math.min(1, v)); measured = performance.now(); },
    get state() { return state; },
    destroy: () => cancelAnimationFrame(raf),
  };
}
