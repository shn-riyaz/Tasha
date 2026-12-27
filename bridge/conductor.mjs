/**
 * Decides what the companion does. Two inputs:
 *   audio(open, mic, speaker, now)  loudness of the Claude app: microphone open?, mic level, speaker level (0-1)
 *   hook(event, now)                a Claude Code hook event: { name, tool, sub }
 * One output: emit({ state }) on every change, one-shots (greeting, success, error) after the lasting state.
 * It has no timers and takes the clock as an argument, so it can be tested without sound or waiting.
 */
const READ = /^(Read|Grep|Glob|LS|WebFetch|WebSearch|ToolSearch)$|search|read|fetch|list|get/i;
const SPEAKER_ON = 0.01;      // the app is silent between words, so any real signal is the voice
const SPEECH_GAP = 900;       // pauses between sentences are still the same speech
const USER_PAUSE = 1100;      // this much quiet after you spoke means it's Claude's turn
const USER_MIN = 250;         // shorter sounds are clicks and coughs
const REPLY_WAIT = 20000;     // stop looking thoughtful if no reply comes
const CALL_GAP = 120000;      // app sounds count as speech only during, or just after, a call

export function createConductor(emit) {
  let open = false, lastOpen = -Infinity, lastVoice = -Infinity, speaking = false, floor = 0.02;
  let loudMs = 0, lastLoud = -Infinity, last = 0, userSpoke = false, waitingSince = null;
  let work = null, usedTools = false, celebrate = false, shown = null;

  const oneShot = (state) => emit({ state });
  function update(now) {
    const userLoud = open && now - lastLoud < 300 && loudMs >= USER_MIN;
    const next = speaking ? "talking"
      : userLoud ? "listening"
      : work ? work
      : waitingSince !== null ? "thinking"
      : open ? "listening" : "idle";
    if (next !== shown) emit({ state: shown = next });
    if (celebrate && !speaking && !work) { celebrate = false; oneShot("success"); }
  }

  return {
    audio(isOpen, mic, speaker, now) {
      const dt = Math.min(200, now - last); last = now;
      const started = isOpen && !open && now - lastOpen > CALL_GAP;
      open = isOpen;
      if (open) lastOpen = now;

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
    hook({ name, tool = "", sub = false }, now) {
      if (sub) return;                                   // a subagent's own work
      let failed = false;
      if (name === "UserPromptSubmit") { work = "thinking"; usedTools = false; celebrate = false; waitingSince = null; }
      else if (name === "PreToolUse") { work = READ.test(tool) ? "reading" : "working"; usedTools = true; }
      else if (name === "PostToolUse") work = "thinking";
      else if (name === "PermissionRequest") work = "asking";
      else if (name === "PostToolUseFailure" || name === "PermissionDenied") { work = "thinking"; failed = true; }
      else if (name === "StopFailure") { work = null; failed = true; }
      else if (name === "Stop") { work = null; waitingSince = null; celebrate = usedTools; }
      else if (name === "Idle" || name === "SessionEnd") { work = null; celebrate = false; }
      update(now);
      if (failed) oneShot("error");
    },
    /** Loudness to animate: her voice while she talks, yours while she listens. */
    level: (mic, speaker) => Math.min(1, speaking ? speaker * 1.8 : Math.max(0, mic - floor) * 2.5),
    get state() { return shown ?? "idle"; },
  };
}
