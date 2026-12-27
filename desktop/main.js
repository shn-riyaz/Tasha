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
const WIDE = 136, HIGH = 87;                               // the part of the picture shown, in her own pixels
const HER = { left: 60, middle: 88, right: 127 };         // where she is in the whole picture, 176 wide
const FROM = { right: 40, left: 0 };                       // the first column shown, by the side her bubble is on
const SIZES = { Small: 2, Medium: 3, Large: 4 };

let win = null, tray = null, falling = null, dragging = null;
let saved = { view: "pet", size: "Medium", at: null, y: 0 };                 // at: the middle of her, on screen
let side = "right", hiddenFor = null;
try { saved = { ...saved, ...JSON.parse(fs.readFileSync(SAVED, "utf8")) }; } catch { /* first run */ }
if (!["pet", "peek"].includes(saved.view)) saved.view = "pet";
if (!SIZES[saved.size]) saved.size = "Medium";
const LOGIN = { path: process.execPath, args: [`"${__dirname}"`] };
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
const displayNow = () => (saved.view === "pet" && saved.at !== null ? screen.getDisplayNearestPoint({ x: Math.round(saved.at), y: Math.round(saved.y) }) : screen.getPrimaryDisplay());
/** Put her down at saved.at, fully on screen, with her bubble towards the middle of the screen. */
function place() {
  const display = displayNow(), area = display.workArea, { px, width, height } = measure(display), end = area.x + area.width;
  let x = end - width;
  side = "right";
  if (saved.view === "pet") {
    const at = Math.min(Math.max(saved.at ?? end - 60 * px, area.x + (HER.middle - HER.left) * px), end - (HER.right - HER.middle) * px);
    side = at > area.x + area.width / 2 ? "left" : "right";
    x = at - (HER.middle - FROM[side]) * px;
  }
  win.setBounds({ x: Math.round(x), y: area.y + area.height - height, width, height });
  tell("scale", px); tell("side", side);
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
    { label: "Start with Windows", type: "checkbox", checked: app.getLoginItemSettings(LOGIN).openAtLogin, click: (item) => app.setLoginItemSettings({ ...LOGIN, openAtLogin: item.checked }) },
    { type: "separator" },
    { label: "Close", click: () => app.quit() },
  ]);
}

ipcMain.on("ready", () => { place(); tell("peek", saved.view === "peek"); if (!hiddenFor) win.showInactive(); });
ipcMain.on("solid", (_, on) => win.setIgnoreMouseEvents(!on, { forward: true }));
ipcMain.on("menu", () => menu().popup({ window: win }));

/** Some app fills a whole screen. If it is hers, she steps out until it is over. */
ipcMain.on("full", (_, at) => {
  const there = at && screen.getDisplayNearestPoint(screen.screenToDipPoint(at)), mine = screen.getDisplayMatching(win.getBounds());
  hiddenFor = there && there.id === mine.id ? there.id : null;
  if (hiddenFor) win.hide(); else if (!win.isVisible()) win.showInactive();
});

// ---------------------------------------------------------------- picking her up and setting her down
let picked = 3;                                            // screen pixels per pixel of hers when she was picked up
ipcMain.on("grab", () => {
  if (saved.view === "peek") return;
  clearInterval(falling); clearInterval(dragging);
  picked = measure(screen.getDisplayMatching(win.getBounds())).px;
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
  const b = win.getBounds(), at = b.x + (HER.middle - FROM[side]) * picked;
  const area = screen.getDisplayNearestPoint({ x: Math.round(at), y: b.y + (b.height >> 1) }).workArea;
  const floor = area.y + area.height - b.height, x = b.x;
  let y = Math.min(b.y, floor), speed = 0;
  falling = setInterval(() => {
    speed += 2.4; y = Math.min(floor, y + speed);
    win.setBounds({ x, y: Math.round(y), width: b.width, height: b.height });
    if (y >= floor) { clearInterval(falling); saved.at = at; saved.y = floor; save(); place(); tell("landed"); }
  }, 16);
});
