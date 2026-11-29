"use strict";

const fs = require("node:fs");
const path = require("node:path");

function sessionFolderName(session) {
  if (!session || typeof session.id !== "string" || !/^[A-Za-z0-9-]{1,80}$/.test(session.id)) {
    throw new Error("Investigation has an invalid ID.");
  }
  const slug = String(session.name || "investigation")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "investigation";
  return `${slug}--${session.id}`;
}

function createSessionStore(rootDirectory) {
  const root = path.resolve(rootDirectory);
  const indexPath = path.join(root, "index.json");

  function readIndex() {
    if (!fs.existsSync(indexPath)) return null;
    const index = JSON.parse(fs.readFileSync(indexPath, "utf8"));
    if (!index || index.version !== 1 || !Array.isArray(index.sessions)) {
      throw new Error("Saved investigation index is invalid.");
    }
    return index;
  }

  function read() {
    const index = readIndex();
    if (!index) return null;
    const sessions = index.sessions.map((summary) => {
      const folder = sessionFolderName(summary);
      const filePath = path.join(root, folder, "investigation.json");
      const session = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (!session || session.id !== summary.id || session.name !== summary.name) {
        throw new Error(`Saved investigation data is inconsistent for "${summary.name}".`);
      }
      return session;
    });
    return JSON.stringify({ activeSessionId: index.activeSessionId || "", sessions });
  }

  function save(value) {
    if (!value || !Array.isArray(value.sessions)) {
      throw new Error("Investigation data is invalid.");
    }
    const ids = new Set();
    const sessions = value.sessions.map((session) => {
      if (!session || typeof session.name !== "string" || !session.name.trim()) {
        throw new Error("Investigation name is required.");
      }
      const folder = sessionFolderName(session);
      if (ids.has(session.id)) throw new Error("Investigation IDs must be unique.");
      ids.add(session.id);
      return { session, folder };
    });
    const activeSessionId = typeof value.activeSessionId === "string" && ids.has(value.activeSessionId)
      ? value.activeSessionId
      : "";

    fs.mkdirSync(root, { recursive: true });
    const previousIndex = readIndex();
    sessions.forEach(({ session, folder }) => {
      const directory = path.join(root, folder);
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, "investigation.json"), JSON.stringify(session), "utf8");
    });

    const index = {
      version: 1,
      activeSessionId,
      sessions: sessions.map(({ session }) => ({
        id: session.id,
        name: session.name,
        createdAt: session.createdAt || "",
        updatedAt: session.updatedAt || ""
      }))
    };
    fs.writeFileSync(indexPath, JSON.stringify(index), "utf8");

    if (previousIndex) {
      const currentFolders = new Set(sessions.map(({ folder }) => folder));
      previousIndex.sessions.forEach((previousSession) => {
        const previousFolder = sessionFolderName(previousSession);
        if (!currentFolders.has(previousFolder)) {
          fs.rmSync(path.join(root, previousFolder), { recursive: true, force: true });
        }
      });
    }
    return true;
  }

  return { read, save };
}

module.exports = { createSessionStore };
