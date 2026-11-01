// Before editing, read CLAUDE.md at the repo root, especially "Client".
import test from "node:test";
import assert from "node:assert/strict";
import { defaultLayout, panelPosition, setPanelPosition } from "./public/js/layout.js";

test("initial panel positions fit common viewport sizes independently", () => {
  assert.deepEqual(defaultLayout(1600, 800), { cloudsRight: true, handLeft: true });
  assert.deepEqual(defaultLayout(1280, 720), { cloudsRight: true, handLeft: false });
  assert.deepEqual(defaultLayout(1024, 720), { cloudsRight: false, handLeft: true });
  assert.deepEqual(defaultLayout(1600, 600), { cloudsRight: false, handLeft: true });
  assert.deepEqual(defaultLayout(390, 844), { cloudsRight: false, handLeft: false });
});

test("a manual choice survives viewport changes in the current tab", () => {
  const values = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(panelPosition("clouds", true), true);
  setPanelPosition("clouds", false);
  assert.equal(panelPosition("clouds", true), false);
  delete globalThis.sessionStorage;
});
