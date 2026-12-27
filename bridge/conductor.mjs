/**
 * Decides what the companion does. Two inputs:
 *   audio(open, mic, speaker, now)  loudness of the Claude app: microphone open?, mic level, speaker level (0-1)
 *   hook(event, now)                a Claude Code hook event: { name, tool, sub, say, file }; say is from describe.mjs
 *   call(on)                        a voice call is running, even if its microphone is muted
 *   allowed(now)                    a command that was waiting for permission has started
 * Outputs, through emit:
 *   { state }                       on every change; one-shots (greeting, success, error) after the lasting state
 *   { doing } { ask }               what Claude is doing, or needs your OK for: a describe() result, or null
 *   { note }                        when a task ends: { files, seconds }; null when the next one starts
 * It has no timers and takes the clock as an argument, so it can be tested without sound or waiting.
 */
const READ = /^(Read|Grep|Glob|LS|WebFetch|WebSearch|ToolSearch)$|search|read|fetch|list|get/i;
const SPEAKER_ON = 0.01;      // the app is silent between words, so any real signal is the voice
const SPEECH_GAP = 900;       // pauses between sentences are still the same speech
const USER_PAUSE = 1100;      // this much quiet after you spoke means it's Claude's turn
const USER_MIN = 250;         // shorter sounds are clicks and coughs
const REPLY_WAIT = 20000;     // stop looking thoughtful if no reply comes
const ASK_AFTER = 900;        // a request settled faster than this never needed you
const CALL_GAP = 120000;      // app sounds count as speech only during, or just after, a call

export function createConductor(emit) {
  let open = false, inCall = false, lastOpen = -Infinity, lastVoice = -Infinity, speaking = false, floor = 0.02;
  let loudMs = 0, lastLoud = -Infinity, last = 0, userSpoke = false, waitingSince = null;
  let work = null, usedTools = false, celebrate = false, shown = null;
  let ask = null, doing = null, asked = null, startedAt = null, note = null;
  const files = new Set();
  let say = null;

  const kindOf = (tool) => (READ.test(tool) ? "reading" : "working");
  const same = (a, b) => a === b || (a && b && a.verb === b.verb && a.what === b.what);
  function tell(now) {
    const waiting = ask && now - ask.at >= ASK_AFTER ? ask.say : null;
    if (!same(waiting, asked)) emit({ ask: asked = waiting });
    const busy = work === "reading" || work === "working" ? say : null;
    if (!same(busy, doing)) emit({ doing: doing = busy });
  }
  const oneShot = (state) => emit({ state });
  function update(now) {
    const userLoud = open && now - lastLoud < 300 && loudMs >= USER_MIN;
    tell(now);
    const next = speaking ? "talking"
      : userLoud ? "listening"
      : ask && now - ask.at >= ASK_AFTER ? "asking"
      : work ? work
      : waitingSince !== null ? "thinking"
      : open ? "listening" : "idle";
    if (next !== shown) emit({ state: shown = next });
    if (celebrate && !speaking && !work) { celebrate = false; if (note) emit({ note }); oneShot("success"); }
  }

  return {
    audio(isOpen, mic, speaker, now) {
      const dt = Math.min(200, now - last); last = now;
      const started = isOpen && !open && now - lastOpen > CALL_GAP;
      open = isOpen;
      if (open || inCall) lastOpen = now;

      if (speaker > SPEAKER_ON && now - lastOpen < CALL_GAP) lastVoice = now;
      speaking = now - lastVoice < SPEECH_GAP;

      // Background noise sets the bar: it falls quickly and rises slowly, so speech stands out.
      if (open) floor += (mic - floor) * (mic < floor ? 0.2 : 0.002);
      const loud = open && !speaking && mic > Math.max(0.03, floor * 3);
      if (loud) { loudMs += dt; lastLoud = now; } else if (now - lastLoud > 300) { if (loudMs >= USER_MIN) userSpoke = true; loudMs = 0; }
      if (speaking || loud) waitingSince = null;
      if (speaking) userSpoke = false;
      if (userSpoke && now - lastLoud > USER_PAUSE) { userSpoke = false; waitingSince = now; }
      if (waitingSince !== null && now - waitingSince > REPLY_WAIT) waitingSince = null;

      update(now);
      if (started) oneShot("greeting");
    },
    hook({ name, tool = "", sub = false, say: words = null, file = null, session = "" }, now) {
      // A question for you counts wherever it comes from; otherwise a subagent's own work is not shown.
      if (name === "PermissionRequest") { ask = { at: now, tool, sub, session, say: words ?? { icon: "tool", verb: "using", what: "a tool", plain: "a tool" } }; update(now); return; }
      const refused = name === "Stop" && ask?.session === session;                             // you said no: nothing to cheer about
      if (ask && ask.sub === sub && ask.session === session) {
        const itself = /^(PostToolUse|PostToolUseFailure|PermissionDenied)$/.test(name) && tool === ask.tool;
        const movedOn = name === "PreToolUse" && now - ask.at > 1500;                         // sooner than that, it runs alongside
        if (itself || movedOn || /^(Stop|StopFailure|SubagentStop)$/.test(name)) ask = null;
      }
      if (sub) { if (file && name === "PostToolUse") files.add(file); update(now); return; }
      let failed = false;
      if (name === "UserPromptSubmit") {
        work = "thinking"; usedTools = false; celebrate = false; waitingSince = null; if (ask?.session === session) ask = null; startedAt = now; files.clear();
        if (note) emit({ note: note = null });
      }
      else if (name === "PreToolUse") { work = kindOf(tool); say = words; usedTools = true; }
      else if (name === "PostToolUse") { work = "thinking"; if (file) files.add(file); }
      else if (name === "PostToolUseFailure" || name === "PermissionDenied") { work = "thinking"; failed = true; }
      else if (name === "StopFailure") { work = null; failed = true; }
      else if (name === "Stop") {
        work = null; waitingSince = null; celebrate = usedTools && !refused;
        const seconds = startedAt === null ? 0 : Math.round((now - startedAt) / 1000);
        note = celebrate && (files.size || seconds >= 30) ? { files: files.size, seconds } : null;
      }
      else if (name === "Idle" || name === "SessionEnd") { if (ask && (name === "Idle" || ask.session !== session)) return; work = null; celebrate = false; ask = null; }
      update(now);
      if (failed) oneShot("error");
    },
    call(on) { inCall = on; },
    /** Its shell has started, so you said yes: back to showing the work. */
    allowed(now) { if (ask) { ask = null; update(now); } },
    /** For a page that has just opened. */
    get now() { return { doing, ask: asked, note: celebrate ? null : note }; },
    /** Loudness to animate: her voice while she talks, yours while she listens. */
    level: (mic, speaker) => Math.min(1, speaking ? speaker * 1.8 : Math.max(0, mic - floor) * 2.5),
    get state() { return shown ?? "idle"; },
  };
}
