const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mathStudyLog", {
  getState: () => ipcRenderer.invoke("desktop:state"),
  solve: (text) => ipcRenderer.invoke("desktop:solve", text),
  copy: (id) => ipcRenderer.invoke("desktop:copy", id),
  recalculateOcr: (id, text) => ipcRenderer.invoke("desktop:ocr-recalculate", id, text),
  startOcr: () => ipcRenderer.invoke("desktop:ocr-start"),
  copyOcrAnswer: (id) => ipcRenderer.invoke("desktop:ocr-copy-answer", id),
  copyOcr: (id, text) => ipcRenderer.invoke("desktop:ocr-copy", id, text),
  retryOcr: (id) => ipcRenderer.invoke("desktop:ocr-retry", id),
  cancelOcr: () => ipcRenderer.invoke("desktop:ocr-cancel"),
  setKeepInTray: (enabled) => ipcRenderer.invoke("desktop:keep-in-tray", enabled),
  setShortcutKey: (key) => ipcRenderer.invoke("desktop:shortcut-key", key),
  setOcrModel: (model) => ipcRenderer.invoke("desktop:ocr-model", model),
  copyHistory: (id) => ipcRenderer.invoke("desktop:history-copy", id),
  clearHistory: () => ipcRenderer.invoke("desktop:history-clear"),
  onState: (listener) => {
    ipcRenderer.on("desktop:state-changed", (_event, state) => listener(state));
  },
});
