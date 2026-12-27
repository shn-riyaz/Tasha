/**
 * Connects Tasha to Claude Code in all your projects, or disconnects her:
 *   node bridge/hooks.mjs install | remove
 * It adds her hooks to ~/.claude/settings.json and touches nothing else there. The file is first copied to
 * settings.json.before-tasha. Her hooks only tell her server on this PC what is going on; they can't change what
 * Claude does, and when she isn't running nobody is listening.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL_HOOK = `http://127.0.0.1:${process.env.COMPANION_PORT ?? 5189}/hook`;
const EVENTS = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "PermissionRequest", "PermissionDenied", "Notification", "SubagentStop", "Stop", "StopFailure"];
const ours = (h) => h?.type === "http" && /^http:\/\/127\.0\.0\.1:\d+\/hook$/.test(h.url ?? "");

/** The settings with her hooks added or taken out. Everyone else's hooks stay as they are. */
export function change(settings, install) {
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    const kept = groups.map((g) => (g.hooks?.some(ours) ? { ...g, hooks: g.hooks.filter((h) => !ours(h)) } : g)).filter((g) => !Array.isArray(g.hooks) || g.hooks.length);
    if (kept.length || !groups.length) hooks[event] = kept;
  }
  if (install) for (const event of EVENTS) (hooks[event] ??= []).push({ hooks: [{ type: "http", url: URL_HOOK, timeout: 2 }] });
  const { hooks: _, ...rest } = settings;
  return Object.keys(hooks).length ? { ...rest, hooks } : rest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const what = process.argv[2], file = process.env.CLAUDE_SETTINGS ?? path.join(os.homedir(), ".claude", "settings.json");
  if (what !== "install" && what !== "remove") { console.error("Use: node bridge/hooks.mjs install | remove"); process.exit(1); }
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "") : "{}";
  let before; try { before = JSON.parse(text); } catch { console.error(`${file} isn't valid JSON, so it was left alone.`); process.exit(1); }
  const after = change(before, what === "install");
  if (JSON.stringify(before) === JSON.stringify(after)) { console.log("Nothing to change."); process.exit(); }
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.before-tasha`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, `${JSON.stringify(after, null, 2)}\n`); fs.renameSync(`${file}.new`, file);
  console.log(what === "install" ? "Tasha now follows Claude Code in all your projects. Sessions already open may need a restart." : "Tasha's hooks are removed.");
}
