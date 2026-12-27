// The only things her page may ask of the desktop app.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("tasha", {
  grab: () => ipcRenderer.send("grab"), drop: () => ipcRenderer.send("drop"), menu: () => ipcRenderer.send("menu"),
  status: (text) => ipcRenderer.send("status", String(text ?? "").slice(0, 60)),
  full: (at) => ipcRenderer.send("full", at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : null),
  solid: (on) => ipcRenderer.send("solid", on === true),
  on: (tell) => { ipcRenderer.on("tell", (_, what, value) => tell(what, value)); ipcRenderer.send("ready"); },
});
