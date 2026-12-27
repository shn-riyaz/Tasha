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
 *   c.sip()              a sip of coffee now (she also takes one by herself every half minute or so)
 *   c.wear("plum")       change clothes; see OUTFITS
 */
import { createStage, W, H } from "./stage.js";

export const STATES = ["idle", "listening", "thinking", "talking", "working", "success",
  "error", "asking", "greeting", "sleeping", "reading", "explaining"]; // atlas row order

// One atlas per outfit, all with the same layout. tools/dress.py makes new ones.
export const OUTFITS = { "rose-hoodie": "companion-rose-hoodie.png", plum: "companion.png" };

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
const SIP = [[0, 420], [1, 650], [2, 1500], [1, 600], [2, 1100], [1, 900], [0, 420]];
const SIP_MS = SIP.reduce((sum, [, ms]) => sum + ms, 0);
const SIP_FROM = new Set(["idle", "thinking", "working"]);   // she may start one here; anything you do ends it at once
const SIP_THROUGH = new Set([...SIP_FROM, "reading"]);      // work moving on in the background does not
const untilNextSip = () => 25000 + Math.random() * 30000;
const HOLD_MS = 420;            // shortest time a state shows, so quick events don't flicker

export function createCompanion(canvas, { outfit = "rose-hoodie",
  scene = true, voice = false, sleepAfter = 90000, explainAfter = 5000, onState = () => {} } = {}) {
  canvas.width = W; canvas.height = H;
  canvas.style.imageRendering = "pixelated";
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const img = new Image();
  const stage = createStage(ctx, img, [...STATES, "sipping"]);
  let state = "idle", since = performance.now(), base = "idle", pending = null;
  let loud = 0, measured = -1e9, greeted = false, afterSpeech = null, speaking = false;
  let raf = 0, lastStep = -1, sipFrom = null, nextSip = performance.now() + untilNextSip();

  function show(next, now) {
    pending = null;
    if (next === state) { if (ANIMATIONS[next].once) since = now; return; }
    state = next; since = now; lastStep = -1;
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

  function frameAt(now) {
    const a = ANIMATIONS[state], t = now - since;
    if (reduce.matches) return 0;
    if (a.mouth && now - measured < 400) return loud < 0.08 ? 0 : loud < 0.35 ? 1 : loud < 0.65 ? 3 : 2;
    return a.seq[Math.floor(t / a.ms) % a.seq.length];
  }
  function sipFrame(now) {
    let left = now - sipFrom;
    for (const [frame, ms] of SIP) if ((left -= ms) < 0) return frame;
    return 0;
  }
  function draw(now) {
    if (sipFrom !== null) {
      stage.draw({ next: "sipping", frame: sipFrame(now), now, t: now - sipFrom, level: 0, blink: false, still: false, scene, laptop: state === "working" });
      return;
    }
    const a = ANIMATIONS[state], t = now - since, still = reduce.matches, heard = now - measured < 400;
    // Without a real voice level, talking poses get a made-up one so she still moves like speech.
    const level = heard ? loud : a.mouth ? 0.35 + 0.35 * Math.abs(Math.sin(now / 170) * Math.sin(now / 610)) : state === "listening" ? 0.35 : 0;
    // Talking poses keep their eyes open in the atlas, so they borrow idle's blink.
    stage.draw({ next: state, frame: frameAt(now), now, t, level, blink: Boolean(a.mouth) && t % 3100 > 2960, still, scene });
  }
  function tick(now) {
    const a = ANIMATIONS[state];
    if (a.once && now - since > a.once) show(base, now);
    else if (pending && now - since >= HOLD_MS) show(pending, now);
    else if (state === "talking" && now - since > explainAfter) show("explaining", now);
    else if (state === "idle" && now - since > sleepAfter) { base = "sleeping"; show("sleeping", now); }
    if (sipFrom !== null) {
      if (!SIP_THROUGH.has(state) || now - sipFrom > SIP_MS) { sipFrom = null; nextSip = now + untilNextSip(); }
    } else if (now > nextSip && SIP_FROM.has(state) && now - since > 1500 && !reduce.matches && atlasHasSip()) sipFrom = now;
    const step = Math.floor(now / 41);                       // about 24 fps; atlas frames change slower, set by ANIMATIONS
    if (step !== lastStep) { lastStep = step; draw(now); }
    raf = requestAnimationFrame(tick);
  }

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Companion: idle");
  function wear(name) {
    if (!OUTFITS[name]) throw new Error(`Unknown outfit: ${name}`);
    img.src = new URL(`./sprites/${OUTFITS[name]}`, import.meta.url).href;
  }
  img.onload = () => stage.refresh();
  wear(outfit);
  raf = requestAnimationFrame(tick);
  return {
    set, handle, speak, wear, sip,
    listen: (on) => set(on ? "listening" : "thinking"),
    level: (v) => { loud = Math.max(0, Math.min(1, v)); measured = performance.now(); },
    get state() { return state; },
    destroy: () => cancelAnimationFrame(raf),
  };
}
