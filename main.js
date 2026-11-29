"use strict";

const path = require("node:path");
const { app, BrowserWindow, ipcMain, shell } = require("electron");
const { pathToFileURL } = require("node:url");
const { createSessionStore } = require("./session-store");

app.setName("Themis");
app.setAppUserModelId("com.themis.solana-investigation");
app.setPath("userData", path.join(app.getPath("appData"), "Themis"));

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  const entryPath = path.join(__dirname, "index.html");
  const entryUrl = new URL(pathToFileURL(entryPath).href);
  const sessionStore = createSessionStore(path.join(app.getPath("userData"), "Investigations"));

  ipcMain.on("themis:sessions:read", (event) => {
    if (!event.senderFrame || !isApplicationUrl(event.senderFrame.url)) {
      event.returnValue = { error: "Blocked session storage access from an untrusted page." };
      return;
    }
    try {
      event.returnValue = sessionStore.read();
    } catch (error) {
      console.error("Could not read saved investigations.", error);
      event.returnValue = { error: error.message };
    }
  });

  ipcMain.on("themis:sessions:save", (event, value) => {
    if (!event.senderFrame || !isApplicationUrl(event.senderFrame.url)) {
      event.returnValue = { error: "Blocked session storage access from an untrusted page." };
      return;
    }
    try {
      sessionStore.save(JSON.parse(value));
      event.returnValue = { ok: true };
    } catch (error) {
      console.error("Could not save investigations.", error);
      event.returnValue = { error: error.message };
    }
  });

  function isApplicationUrl(value) {
    try {
      const target = new URL(value);
      return target.protocol === "file:"
        && target.host === entryUrl.host
        && target.pathname.toLowerCase() === entryUrl.pathname.toLowerCase();
    } catch (error) {
      console.error("Blocked an invalid in-app navigation URL.", error);
      return false;
    }
  }

  function openSolscanExternally(value) {
    let target;
    try {
      target = new URL(value);
    } catch (error) {
      console.error("Blocked an invalid external URL.", error);
      return;
    }

    if (target.protocol !== "https:" || target.hostname !== "solscan.io") {
      console.warn("Blocked an external URL outside the Solscan domain.");
      return;
    }

    shell.openExternal(target.href).catch((error) => {
      console.error("Could not open the Solscan page.", error);
    });
  }

  function createWindow() {
    const window = new BrowserWindow({
      width: 1440,
      height: 920,
      minWidth: 960,
      minHeight: 640,
      show: false,
      title: "Themis",
      backgroundColor: "#0e1410",
      autoHideMenuBar: true,
      icon: path.join(__dirname, "assets", "themis.ico"),
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    window.once("ready-to-show", () => window.show());
    window.webContents.setWindowOpenHandler(({ url }) => {
      openSolscanExternally(url);
      return { action: "deny" };
    });
    window.webContents.on("will-navigate", (event, url) => {
      if (!isApplicationUrl(url)) event.preventDefault();
    });
    window.webContents.on("render-process-gone", (_event, details) => {
      console.error("The Themis interface process stopped unexpectedly.", details);
    });

    window.loadFile(entryPath).catch((error) => {
      console.error("Could not load Themis.", error);
      app.exit(1);
    });
  }

  app.on("second-instance", () => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  app.whenReady().then(createWindow).catch((error) => {
    console.error("Could not start Themis.", error);
    app.exit(1);
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
