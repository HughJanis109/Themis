"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createSessionStore } = require("../session-store");

test("stores each investigation in a named folder and reloads its data", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "themis-session-store-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createSessionStore(root);
  const session = {
    id: "session-123",
    name: "Token launch review",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-02",
    data: { activities: [{ wallet: "wallet-address" }] }
  };

  assert.equal(store.read(), null);
  store.save({ activeSessionId: session.id, sessions: [session] });

  const folder = path.join(root, "token-launch-review--session-123");
  assert.equal(fs.existsSync(path.join(folder, "investigation.json")), true);
  assert.deepEqual(JSON.parse(store.read()), { activeSessionId: session.id, sessions: [session] });
});

test("renaming and deleting investigations updates their folders", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "themis-session-store-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createSessionStore(root);
  const session = { id: "session-123", name: "First name", data: {} };

  store.save({ sessions: [session] });
  store.save({ sessions: [{ ...session, name: "Renamed review" }] });

  assert.equal(fs.existsSync(path.join(root, "first-name--session-123")), false);
  assert.equal(fs.existsSync(path.join(root, "renamed-review--session-123", "investigation.json")), true);
  store.save({ sessions: [] });
  assert.equal(fs.existsSync(path.join(root, "renamed-review--session-123")), false);
  assert.deepEqual(JSON.parse(store.read()).sessions, []);
});

test("rejects unsafe investigation IDs without writing outside the store", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "themis-session-store-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = createSessionStore(root);

  assert.throws(() => store.save({ sessions: [{ id: "../escape", name: "Bad", data: {} }] }), /invalid ID/i);
  assert.equal(fs.existsSync(path.join(path.dirname(root), "escape")), false);
});
