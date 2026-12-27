/**
 * Decides what the companion does. Two inputs:
 *   audio(open, mic, speaker, now)  loudness of the Claude app: microphone open?, mic level, speaker level (0-1)
 *   hook(event, now)                a Claude Code hook event: { name, tool, sub, say, file }; say is from describe.mjs
 *   call(on)                        a voice call is running, even if its microphone is muted
 *   allowed(now)                    a command that was waiting for permission has started
 * Outputs, through emit:
 *   { state }                       on every change; one-shots (greeting, success, error) after the lasting state
 *   { doing } { ask }               what Claude is doing, or needs your OK for: a describe() result, or null
 *   { hearing }                     you are speaking while Claude works: a cue, without dropping the work
 *   { note }                        when a task ends: { files, seconds }; null when the next one starts
 * It has no timers and takes the clock as an argument, so it can be tested without sound or waiting.
 */
const READ = /^(Read|Grep|Glob|LS|WebFetch|WebSearch|ToolSearch)$|search|read|fetch|list|get/i;
const SPEAKER_ON = 0.01;      // the app is silent between words, so any real signal is the voice
const SPEECH_GAP = 900;       // pauses between sentences are still the same speech
const USER_PAUSE = 1100;      // this much quiet after you spoke means it's Claude's turn
const USER_MIN = 250;         // shorter sounds are clicks and coughs
const USER_SURE = 1500;       // while Claude works, only this much clear speech turns her to you
const REPLY_WAIT = 20000;     // stop looking thoughtful if no reply comes
const ASK_AFTER = 900;        // a request settled faster than this never needed you
const FORGET_THINKING = 180000, FORGET_WORK = 1800000;       // a session that was interrupted never says so
const CALL_GAP = 120000;      // app sounds count as speech only during, or just after, a call

export function createConductor(emit) {
  let open = false, inCall = false, lastOpen = -Infinity, lastVoice = -Infinity, speaking = false, floor = 0.02;
  let loudMs = 0, lastLoud = -Infinity, last = 0, userSpoke = false, waitingSince = null;
  let celebrate = false, shown = null, doing = null, asked = null, note = null, hearing = false;
  const sessions = new Map();     // every Claude session at work: id -> { work, say, usedTools, startedAt, files, at }
  const asks = new Map();         // questions waiting for you: session and helper -> { at, tool, say }

  const kindOf = (tool) => (READ.test(tool) ? "reading" : "working");
  const same = (a, b) => a === b || (a && b && a.verb === b.verb && a.what === b.what);
  const rank = (one) => (one.work === "thinking" ? 0 : 1);
  /** The session to show: one that is really doing something before one that is thinking, then the latest. */
  function busiest(now) {
    let best = null;
    for (const [id, one] of sessions) {
      if (one.work && now - one.at > (one.work === "thinking" ? FORGET_THINKING : FORGET_WORK)) { sessions.delete(id); continue; }
      if (one.work && (!best || rank(one) > rank(best) || (rank(one) === rank(best) && one.at >= best.at))) best = one;
    }
    return best;
  }
  const waitingAsk = (now) => [...asks.values()].filter((a) => now - a.at >= ASK_AFTER).sort((a, b) => a.at - b.at)[0] ?? null;
  const oneShot = (state) => emit({ state });
  function update(now) {
    const busy = busiest(now), question = waitingAsk(now), work = busy?.work ?? null;
    if (!same(question?.say ?? null, asked)) emit({ ask: asked = question?.say ?? null });
    const words = work === "reading" || work === "working" ? busy.say : null;
    if (!same(words, doing)) emit({ doing: doing = words });
    const voice = open && !speaking && now - lastLoud < 300 ? loudMs : 0;
    const userLoud = voice >= (work || question ? USER_SURE : USER_MIN), cue = Boolean(work) && voice >= USER_MIN && !userLoud;
    if (cue !== hearing) emit({ hearing: hearing = cue });
    const next = speaking ? "talking"
      : userLoud ? "listening"
      : question ? "asking"
      : work ? work
      : waitingSince !== null ? "thinking"
      : open ? "listening" : "idle";
    if (next !== shown) emit({ state: shown = next });
    if (celebrate && !speaking) { celebrate = false; if (note) emit({ note }); oneShot("success"); }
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
    hook({ name, tool = "", sub = false, say = null, file = null, session = "" }, now) {
      const key = `${session}/${sub}`, ask = asks.get(key);
      // A question for you counts wherever it comes from; otherwise a subagent's own work is not shown.
      if (name === "PermissionRequest") { asks.set(key, { at: now, tool, session, say: say ?? { icon: "tool", verb: "using", what: "a tool", plain: "a tool" } }); update(now); return; }
      const refused = name === "Stop" && Boolean(asks.get(`${session}/false`));               // you said no: nothing to cheer about
      if (ask) {
        const itself = /^(PostToolUse|PostToolUseFailure|PermissionDenied)$/.test(name) && tool === ask.tool;
        const movedOn = name === "PreToolUse" && now - ask.at > 1500;                         // sooner than that, it runs alongside
        if (itself || movedOn || /^(Stop|StopFailure|SubagentStop|UserPromptSubmit)$/.test(name)) asks.delete(key);
      }
      let me = sessions.get(session);
      if (sub) { if (me) { me.at = now; if (file && name === "PostToolUse") me.files.add(file); } update(now); return; }
      if (name === "Idle" && ask) return;
      if (!me) sessions.set(session, me = { work: null, say: null, usedTools: false, startedAt: null, files: new Set(), at: now });
      me.at = now;
      let failed = false;
      if (name === "UserPromptSubmit") {
        Object.assign(me, { work: "thinking", usedTools: false, startedAt: now, files: new Set() }); celebrate = false; waitingSince = null;
        if (note) emit({ note: note = null });
      }
      else if (name === "PreToolUse") Object.assign(me, { work: kindOf(tool), say, usedTools: true });
      else if (name === "PostToolUse") { me.work = "thinking"; if (file) me.files.add(file); }
      else if (name === "PostToolUseFailure" || name === "PermissionDenied") { me.work = "thinking"; failed = true; }
      else if (name === "StopFailure") { sessions.delete(session); failed = true; }
      else if (name === "Stop") {
        const seconds = me.startedAt === null ? 0 : Math.round((now - me.startedAt) / 1000);
        waitingSince = null; sessions.delete(session);
        if (me.usedTools && !refused) { celebrate = true; note = me.files.size || seconds >= 30 ? { files: me.files.size, seconds } : null; }
      }
      else if (name === "Idle" || name === "SessionEnd") { sessions.delete(session); if (name === "SessionEnd") { asks.delete(`${session}/false`); asks.delete(`${session}/true`); } }
      update(now);
      if (failed) oneShot("error");
    },
    call(on) { inCall = on; },
    /** Its shell has started, so you said yes: back to showing the work. */
    allowed(now, session = null) { for (const [key, a] of asks) if ((session === null || a.session === session) && /^(Bash|PowerShell)$/.test(a.tool)) { asks.delete(key); break; } update(now); },
    /** For a page that has just opened. */
    get now() { return { doing, ask: asked, note: celebrate ? null : note }; },
    /** Loudness to animate: her voice while she talks, yours while she listens. */
    level: (mic, speaker) => Math.min(1, speaking ? speaker * 1.8 : Math.max(0, mic - floor) * 2.5),
    get state() { return shown ?? "idle"; },
  };
}
