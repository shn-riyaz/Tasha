// The only things her page may ask of the desktop app.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("tasha", {
  grab: () => ipcRenderer.send("grab"), drop: () => ipcRenderer.send("drop"), menu: () => ipcRenderer.send("menu"),
  solid: (on) => ipcRenderer.send("solid", on === true),
  on: (tell) => { ipcRenderer.on("tell", (_, what, value) => tell(what, value)); ipcRenderer.send("ready"); },
});
