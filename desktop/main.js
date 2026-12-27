/**
 * Tasha on the desktop. Two views, switched from her right-click menu or the tray:
 *   pet    she sits on the taskbar, above your windows. Drag her anywhere along it; clicks beside her pass through.
 *   peek   she stays off the right edge of the screen and leans in for calls, questions and finished tasks.
 * She is the same page the server gives a browser (public/pet.html), so this file only looks after the window.
 */
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs"), net = require("node:net"), path = require("node:path");

const PORT = Number(process.env.COMPANION_PORT ?? 5189), URL_BASE = `http://localhost:${PORT}`;
const ROOT = path.join(__dirname, ".."), SAVED = path.join(__dirname, "view.json");
const WIDE = 136, HIGH = 87;                               // her part of the picture, in her own pixels
const SIZES = { Small: 2, Medium: 3, Large: 4 };

let win = null, tray = null, falling = null, dragging = null;
let saved = { view: "pet", size: "Medium", x: null };
try { saved = { ...saved, ...JSON.parse(fs.readFileSync(SAVED, "utf8")) }; } catch { /* first run */ }
if (!["pet", "peek"].includes(saved.view)) saved.view = "pet";
if (!SIZES[saved.size]) saved.size = "Medium";
const save = () => fs.writeFile(SAVED, JSON.stringify(saved), () => { });

if (!app.requestSingleInstanceLock()) app.quit();
else { app.on("second-instance", () => tell("look")); app.whenReady().then(start); }
const tell = (what, value) => { if (win && !win.isDestroyed()) win.webContents.send("tell", what, value); };

const listening = () => new Promise((done) => {
  const s = net.connect(PORT, "127.0.0.1"); s.once("connect", () => { s.destroy(); done(true); }); s.once("error", () => done(false));
});
async function ensureServer() {
  if (await listening()) return;
  spawn("node", [path.join(ROOT, "bridge", "server.mjs")], { cwd: ROOT, detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, COMPANION_AUTOSTOP: "1" } }).on("error", () => { }).unref();
  for (let i = 0; i < 40 && !(await listening()); i++) await new Promise((r) => setTimeout(r, 150));
}

/** One of her pixels must be a whole number of screen pixels, whatever the display scaling, or she turns blurry. */
function measure(display) {
  const px = Math.max(1, Math.round(SIZES[saved.size] * display.scaleFactor)) / display.scaleFactor;
  return { px, width: Math.ceil(WIDE * px), height: Math.round(HIGH * px) };
}
const displayNow = () => (saved.view === "pet" && saved.x !== null ? screen.getDisplayNearestPoint({ x: saved.x + 60, y: saved.y ?? 0 }) : screen.getPrimaryDisplay());
function place() {
  const display = displayNow(), area = display.workArea, { px, width, height } = measure(display);
  const right = area.x + area.width - width;
  const x = saved.view === "peek" ? right : Math.min(Math.max(saved.x ?? right - 40, area.x), right);
  win.setBounds({ x: Math.round(x), y: area.y + area.height - height, width, height });
  tell("scale", px);
}

async function start() {
  await ensureServer();
  win = new BrowserWindow({
    width: 420, height: 270, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    hasShadow: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, title: "Tasha",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, "floating");
  win.setIgnoreMouseEvents(true, { forward: true });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(`${URL_BASE}/`)) e.preventDefault(); });
  win.webContents.session.setPermissionRequestHandler((_, __, allow) => allow(false));
  win.webContents.on("did-fail-load", () => setTimeout(async () => { await ensureServer(); load(); }, 2000));
  win.on("page-title-updated", (e) => e.preventDefault());     // toggle.ps1 closes windows called "Companion", not this one
  win.on("closed", () => app.quit());
  screen.on("display-metrics-changed", place); screen.on("display-removed", place); screen.on("display-added", place);

  tray = new Tray(nativeImage.createFromPath(path.join(ROOT, "public", "icon.png")).resize({ width: 32, height: 32 }));
  tray.setToolTip("Tasha");
  tray.on("click", () => tell("look"));
  tray.on("right-click", () => tray.popUpContextMenu(menu()));
  load();
}
const load = () => win.loadURL(`${URL_BASE}/pet.html`).catch(() => { });

function menu() {
  const view = (name, label) => ({ label, type: "radio", checked: saved.view === name, click: () => { saved.view = name; save(); place(); tell("peek", name === "peek"); } });
  return Menu.buildFromTemplate([
    view("pet", "Sit on the taskbar"), view("peek", "Peek in when needed"),
    { label: "Back to her room, in a window", click: () => { fs.writeFileSync(SAVED, JSON.stringify({ ...saved, view: "window" })); shell.openExternal(URL_BASE); app.quit(); } },
    { type: "separator" },
    { label: "Size", submenu: Object.keys(SIZES).map((label) => ({ label, type: "radio", checked: saved.size === label, click: () => { saved.size = label; save(); place(); } })) },
    { label: "Show or hide file names", click: () => tell("names") },
    { type: "separator" },
    { label: "Close", click: () => app.quit() },
  ]);
}

ipcMain.on("ready", () => { place(); tell("peek", saved.view === "peek"); win.showInactive(); });
ipcMain.on("solid", (_, on) => win.setIgnoreMouseEvents(!on, { forward: true }));
ipcMain.on("menu", () => menu().popup({ window: win }));

// ---------------------------------------------------------------- picking her up and setting her down
ipcMain.on("grab", () => {
  if (saved.view === "peek") return;
  clearInterval(falling); clearInterval(dragging);
  const from = screen.getCursorScreenPoint(), [x, y] = win.getPosition(), { width, height } = win.getBounds();
  dragging = setInterval(() => {
    const p = screen.getCursorScreenPoint();
    win.setBounds({ x: x + p.x - from.x, y: y + p.y - from.y, width, height });        // setPosition drifts on scaled displays
  }, 16);
  setTimeout(() => clearInterval(dragging), 60000);        // in case the release is never seen
});
ipcMain.on("drop", () => {
  clearInterval(dragging); dragging = null;
  if (saved.view === "peek") return;
  const b = win.getBounds(), area = screen.getDisplayNearestPoint({ x: b.x + 60, y: b.y + (b.height >> 1) }).workArea;
  saved.x = b.x; saved.y = b.y;
  const floor = area.y + area.height - b.height, x = Math.min(Math.max(b.x, area.x), area.x + area.width - b.width);
  let y = Math.min(b.y, floor), speed = 0;
  falling = setInterval(() => {
    speed += 2.4; y = Math.min(floor, y + speed);
    win.setBounds({ x, y: Math.round(y), width: b.width, height: b.height });
    if (y >= floor) { clearInterval(falling); saved.x = x; saved.y = floor; save(); place(); tell("landed"); }
  }, 16);
});
