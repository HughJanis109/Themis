"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("themisStorage", {
  readSessions() {
    return ipcRenderer.sendSync("themis:sessions:read");
  },
  saveSessions(value) {
    return ipcRenderer.sendSync("themis:sessions:save", value);
  }
});
