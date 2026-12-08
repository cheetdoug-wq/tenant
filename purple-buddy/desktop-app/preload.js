const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("buddyBridge", {
  getArea: () => ipcRenderer.sendSync("area"),
  setPos: (x, y) => ipcRenderer.send("set-pos", x, y),
  setInteractive: (on, reason) => ipcRenderer.send("interactive", on, reason),
  loadSettings: () => ipcRenderer.invoke("load-settings"),
  saveSettings: (patch) => ipcRenderer.invoke("save-settings", patch),
  run: (action, payload) => ipcRenderer.invoke("run", action, payload),
  on: (channel, cb) => {
    if (!["settings", "toggle-ask", "do", "cursor", "relayout"].includes(channel)) return;
    ipcRenderer.on(channel, (_e, ...args) => cb(...args));
  },
});
