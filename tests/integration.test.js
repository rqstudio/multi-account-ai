"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { loadStore, saveStore, getDefaultState } = require("../electron/crypto-store");
const { findVerifiedProxy } = require("../electron/proxy-intelligence");

// Fake OS safeStorage (AES-256-GCM) standing in for DPAPI/Keychain.
const key = crypto.randomBytes(32);
const fakeSafeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), enc]);
  },
  decryptString: (buf) => {
    const iv = buf.subarray(0, 12), tag = buf.subarray(12, 28), enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  }
};

function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), "maai-test-")); }

test("encrypted store roundtrip hides account data at rest", () => {
  const dir = tempDir();
  const state = getDefaultState();
  state.accounts.push({ id: "acct_2", name: "Secret Name", provider: "Gemini", url: "https://gemini.google.com", proxy: "http://1.2.3.4:8080" });
  saveStore(dir, state, fakeSafeStorage);
  const raw = fs.readFileSync(path.join(dir, "rqstudio-workspace.json"), "utf8");
  assert.equal(raw.includes("Secret Name"), false);
  assert.equal(raw.includes("1.2.3.4"), false);
  const loaded = loadStore(dir, fakeSafeStorage);
  assert.equal(loaded.accounts.length, 2);
  assert.equal(loaded.accounts[1].proxy, "http://1.2.3.4:8080");
});

test("legacy plaintext store migrates without losing accounts", () => {
  const dir = tempDir();
  const legacy = getDefaultState();
  legacy.accounts[0].name = "Legacy Account";
  fs.writeFileSync(path.join(dir, "rqstudio-workspace.json"), JSON.stringify(legacy), "utf8");
  const loaded = loadStore(dir, fakeSafeStorage);
  assert.equal(loaded.accounts[0].name, "Legacy Account");
  const raw = fs.readFileSync(path.join(dir, "rqstudio-workspace.json"), "utf8");
  assert.equal(raw.includes("Legacy Account"), false);
  assert.equal(loadStore(dir, fakeSafeStorage).accounts[0].name, "Legacy Account");
});

test("profile create, reload, delete keeps other profiles", () => {
  const dir = tempDir();
  let state = loadStore(dir, fakeSafeStorage);
  state.accounts.push({ id: "acct_a", name: "A", proxy: "http://10.0.0.1:8080" });
  state.accounts.push({ id: "acct_b", name: "B", proxy: "socks5://10.0.0.2:1080" });
  saveStore(dir, state, fakeSafeStorage);
  state = loadStore(dir, fakeSafeStorage);
  assert.equal(state.accounts.find(a => a.id === "acct_a").proxy, "http://10.0.0.1:8080");
  assert.equal(state.accounts.find(a => a.id === "acct_b").proxy, "socks5://10.0.0.2:1080");
  state.accounts = state.accounts.filter(a => a.id !== "acct_a");
  saveStore(dir, state, fakeSafeStorage);
  state = loadStore(dir, fakeSafeStorage);
  assert.equal(state.accounts.some(a => a.id === "acct_a"), false);
  assert.equal(state.accounts.some(a => a.id === "acct_b"), true);
});

test("auto proxy failure never falls back silently", async () => {
  const res = await findVerifiedProxy({
    candidates: ["http://1.1.1.1:8080"],
    countryCode: "US",
    testCandidate: async () => ({ countryCode: "DE", ip: "1.1.1.1", country: "Germany" })
  });
  assert.equal(res.ok, false);
  assert.match(res.error, /US/);
});

test("auto proxy network errors are skipped, then reported", async () => {
  const res = await findVerifiedProxy({
    candidates: ["http://1.1.1.1:8080", "http://2.2.2.2:8080"],
    countryCode: "JP",
    testCandidate: async () => { throw new Error("timeout"); }
  });
  assert.equal(res.ok, false);
  assert.equal(res.tried, 2);
});
