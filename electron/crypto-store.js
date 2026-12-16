"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PBKDF2_ITERATIONS = 120000;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const IV_LENGTH = 12;

function getDefaultState() {
  return {
    version: 2,
    settings: {
      language: "id",
      theme: "dark",
      globalShortcut: "CommandOrControl+Shift+M",
      minimizeToTray: true,
      githubRepo: "rqstudio/multi-account-ai"
    },
    accounts: [
      {
        id: "acct_muse_1",
        name: "Muse Utama",
        provider: "Muse · Meta",
        url: "https://muse.ai",
        proxy: "",
        quotaRemaining: 100,
        quotaLabel: "100%",
        resetNote: "",
        notes: "",
        createdAt: Date.now()
      }
    ],
    agents: [],
    groups: [],
    proxyPools: [
      {
        id: "pool_local_clash",
        name: "Clash / v2rayNG Lokal",
        nodes: ["http://127.0.0.1:7890", "socks5://127.0.0.1:10808"]
      }
    ]
  };
}

function storeFilePath(userDataDir) {
  return path.join(userDataDir, "rqstudio-workspace.json");
}

function canEncrypt(safeStorage) {
  try {
    return Boolean(safeStorage && safeStorage.isEncryptionAvailable && safeStorage.isEncryptionAvailable());
  } catch { return false; }
}

function loadStore(userDataDir, safeStorage) {
  const filePath = storeFilePath(userDataDir);
  if (!fs.existsSync(filePath)) {
    const initial = getDefaultState();
    saveStore(userDataDir, initial, safeStorage);
    return initial;
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && parsed.format === "rqstudio-maai-store" && parsed.encrypted === true) {
      if (!canEncrypt(safeStorage)) return getDefaultState();
      const decrypted = safeStorage.decryptString(Buffer.from(parsed.data, "base64"));
      const state = JSON.parse(decrypted);
      return { ...getDefaultState(), ...state, settings: { ...getDefaultState().settings, ...(state.settings || {}) } };
    }
    // Legacy plaintext store: load it, then migrate to encrypted format
    // without dropping accounts or settings.
    const migrated = {
      ...getDefaultState(),
      ...parsed,
      settings: { ...getDefaultState().settings, ...(parsed.settings || {}) }
    };
    if (canEncrypt(safeStorage)) saveStore(userDataDir, migrated, safeStorage);
    return migrated;
  } catch {
    return getDefaultState();
  }
}

function saveStore(userDataDir, data, safeStorage) {
  fs.mkdirSync(userDataDir, { recursive: true });
  const filePath = storeFilePath(userDataDir);
  const tempPath = filePath + ".tmp";
  let content;
  if (canEncrypt(safeStorage)) {
    const encrypted = safeStorage.encryptString(JSON.stringify(data));
    content = JSON.stringify({
      format: "rqstudio-maai-store",
      version: 1,
      encrypted: true,
      data: Buffer.from(encrypted).toString("base64")
    }, null, 2);
  } else {
    // OS encryption unavailable (e.g. some Linux setups): keep the app
    // working with the legacy format instead of losing user data.
    content = JSON.stringify(data, null, 2);
  }
  fs.writeFileSync(tempPath, content, "utf8");
  fs.renameSync(tempPath, filePath);
}

function encryptBackup(payloadObj, passphrase) {
  if (!passphrase || passphrase.length < 4) {
    throw new Error("Passphrase must be at least 4 characters.");
  }
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = crypto.pbkdf2Sync(passphrase, salt, PBKDF2_ITERATIONS, KEY_LENGTH, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);

  const plaintext = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return JSON.stringify(
    {
      format: "rqstudio-maai-backup",
      version: 1,
      kdf: "pbkdf2-sha256",
      iterations: PBKDF2_ITERATIONS,
      cipher: "aes-256-gcm",
      salt: salt.toString("base64"),
      iv: iv.toString("base64"),
      tag: authTag.toString("base64"),
      data: encrypted.toString("base64")
    },
    null,
    2
  );
}

function decryptBackup(fileContent, passphrase) {
  if (!passphrase || passphrase.length < 4) {
    throw new Error("Passphrase must be at least 4 characters.");
  }
  let envelope;
  try {
    envelope = JSON.parse(fileContent);
  } catch {
    throw new Error("Invalid backup file format.");
  }
  if (envelope.format !== "rqstudio-maai-backup") {
    throw new Error("Unsupported backup file header.");
  }
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const encrypted = Buffer.from(envelope.data, "base64");
  const iterations = Number(envelope.iterations) || PBKDF2_ITERATIONS;

  const key = crypto.pbkdf2Sync(passphrase, salt, iterations, KEY_LENGTH, "sha256");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8"));
}

module.exports = {
  getDefaultState,
  loadStore,
  saveStore,
  encryptBackup,
  decryptBackup
};
