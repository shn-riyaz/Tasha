/**
 * Turns a Claude Code tool call into a few words for her speech bubble: { icon, verb, what, plain }.
 * `what` may hold a file name, a site name or Claude's own one-line description of a command. `plain` is the version
 * without names, for when they are hidden. The command itself, file contents and full paths never leave this function.
 */
const cut = (s, n = 34) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 2).trimEnd()}..` : s; };
const base = (p) => cut(String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "", 30);
const site = (u) => { try { return cut(new URL(u).hostname.replace(/^www\./, ""), 30); } catch { return ""; } };

// Checked in order against a command. The match decides the words; the command is not shown.
const COMMANDS = [
  [/\bgit\b.*\bpush\b/, "run", "pushing", "the code"],
  [/\bgit\b.*\bcommit\b/, "run", "saving", "a commit"],
  [/(^|[\s;&|])(pytest|jest|vitest|mocha|ctest|tox)\b|\b(npm|pnpm|yarn|bun|cargo|go|dotnet|mvn|gradle|deno)\s+(run\s+)?test\b|\bnode\s+--test\b|\b-m\s+(pytest|unittest)\b/, "test", "running", "the tests"],
  [/\b(npm|pnpm|yarn|bun)\s+(i|install|add|ci)\b|\bpip3?\s+install\b|\bcargo\s+add\b/, "run", "installing", "packages"],
  [/\b(npm|pnpm|yarn|bun)\s+run\s+build\b|\b(cargo|go|dotnet|cmake|make|tsc|vite)\b.*\bbuild\b|\btsc\b/, "run", "building", "the project"],
];

export function describe(tool = "", input = {}) {
  input = input && typeof input === "object" ? input : {};
  const say = (icon, verb, what, plain) => ({ icon, verb, what: what || plain, plain });
  const file = base(input.file_path ?? input.notebook_path ?? input.path);
  switch (tool) {
    case "Read": return say("read", "reading", file, "a file");
    case "Edit": case "MultiEdit": case "NotebookEdit": return say("edit", "editing", file, "a file");
    case "Write": return say("edit", "writing", file, "a file");
    case "Grep": case "Glob": case "LS": return say("search", "searching", "the code", "the code");
    case "WebSearch": return say("web", "searching", "the web", "the web");
    case "WebFetch": return say("web", "reading", site(input.url), "a web page");
    case "Agent": case "Task": return say("help", "asking", "a helper", "a helper");
    case "TodoWrite": return say("plan", "planning", "the steps", "the steps");
    case "ToolSearch": case "Skill": return say("search", "getting", "her tools", "her tools");
    case "Bash": case "PowerShell": {
      const known = COMMANDS.find(([re]) => re.test(String(input.command ?? "")));
      return known ? say(known[1], known[2], known[3], known[3]) : say("run", "running", cut(input.description), "a command");
    }
  }
  if (/plan/i.test(tool)) return say("plan", "planning", "the steps", "the steps");
  if (/chrome|browser/i.test(tool)) return say("web", "using", "the browser", "the browser");
  if (/search|find|query/i.test(tool)) return say("search", "searching", "for something", "for something");
  return say("tool", "using", "a tool", "a tool");
}

/** The file a tool call changes, for counting. Null for everything else. */
export const changedFile = (tool, input) => (/^(Edit|MultiEdit|NotebookEdit|Write)$/.test(tool) && (input?.file_path ?? input?.notebook_path)) || null;
