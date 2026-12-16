"use strict";

// Cross-platform adapter: uses native Electron IPC (window.rqApi) on Windows Desktop,
// and falls back seamlessly to Web Crypto + localStorage + fetch on Android (Capacitor) / Web.
(function initPlatformAdapter() {
  if (window.rqApi) {
    return;
  }

  const STORAGE_KEY = "rqstudio_maai_state_v2";
  const PBKDF2_ITERATIONS = 120000;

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

  function bytesToBase64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveAesKey(passphrase, salt, iterations) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptBackupWeb(payloadObj, passphrase) {
    if (!passphrase || passphrase.length < 4) {
      throw new Error("Passphrase must be at least 4 characters.");
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
    const plaintext = new TextEncoder().encode(JSON.stringify(payloadObj));
    const cipherBuf = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, plaintext)
    );
    const dataBytes = cipherBuf.slice(0, cipherBuf.length - 16);
    const tagBytes = cipherBuf.slice(cipherBuf.length - 16);

    return JSON.stringify(
      {
        format: "rqstudio-maai-backup",
        version: 1,
        kdf: "pbkdf2-sha256",
        iterations: PBKDF2_ITERATIONS,
        cipher: "aes-256-gcm",
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        tag: bytesToBase64(tagBytes),
        data: bytesToBase64(dataBytes)
      },
      null,
      2
    );
  }

  async function decryptBackupWeb(fileContent, passphrase) {
    if (!passphrase || passphrase.length < 4) {
      throw new Error("Passphrase must be at least 4 characters.");
    }
    const env = JSON.parse(fileContent);
    if (env.format !== "rqstudio-maai-backup") {
      throw new Error("Unsupported backup file header.");
    }
    const salt = base64ToBytes(env.salt);
    const iv = base64ToBytes(env.iv);
    const tag = base64ToBytes(env.tag);
    const data = base64ToBytes(env.data);
    const combined = new Uint8Array(data.length + tag.length);
    combined.set(data, 0);
    combined.set(tag, data.length);

    const key = await deriveAesKey(passphrase, salt, Number(env.iterations) || PBKDF2_ITERATIONS);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, combined);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pickTextFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = accept || ".rqai,.json";
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve(null);
        reader.readAsText(file);
      };
      input.click();
    });
  }

  window.rqApi = {
    isDesktop: false,

    async getStore() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return getDefaultState();
        const parsed = JSON.parse(raw);
        return {
          ...getDefaultState(),
          ...parsed,
          settings: { ...getDefaultState().settings, ...(parsed.settings || {}) }
        };
      } catch {
        return getDefaultState();
      }
    },

    async saveStore(state) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async applyProxy() {
      return { ok: true, mode: "mobile-direct" };
    },

    async clearAccountData() {
      return { ok: true };
    },

    async importCookies() {
      return { ok: false, error: "Per-account cookie injection is only available on Windows Desktop." };
    },

    async exportCookies() {
      return { ok: false, error: "Per-account cookie export is only available on Windows Desktop." };
    },

    async testProxy(proxy) {
      if (proxy && proxy.trim()) {
        return { ok: false, error: "Per-account HTTP/SOCKS5 proxy routing requires the Windows Desktop app." };
      }
      const start = Date.now();
      try {
        const res = await fetch("https://api.ipify.org?format=json");
        const json = await res.json();
        return { ok: true, ip: json.ip || "Unknown", latencyMs: Date.now() - start };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async chatWithAgent(agent, messages) {
      const start = Date.now();
      try {
        const base = String(agent.baseUrl || "").replace(/\/+$/, "");
        if (!base) throw new Error("Base URL is required.");
        const endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
        const headers = { "Content-Type": "application/json" };
        if (agent.apiKey) headers.Authorization = `Bearer ${agent.apiKey}`;
        const res = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            model: agent.model || "gpt-4o-mini",
            messages,
            temperature: typeof agent.temperature === "number" ? agent.temperature : 0.7
          })
        });
        const raw = await res.text();
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
        const data = JSON.parse(raw);
        return {
          ok: true,
          content: String(data?.choices?.[0]?.message?.content ?? ""),
          latencyMs: Date.now() - start,
          usage: data.usage || null
        };
      } catch (err) {
        return { ok: false, error: err.message, latencyMs: Date.now() - start };
      }
    },

    async exportBackup(passphrase) {
      try {
        const state = await this.getStore();
        const encrypted = await encryptBackupWeb(state, passphrase);
        const filename = `multi-account-ai-backup-${new Date().toISOString().slice(0, 10)}.rqai`;
        triggerDownload(filename, encrypted, "application/json");
        return { ok: true, filePath: filename };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async importBackup(passphrase) {
      try {
        const content = await pickTextFile(".rqai,.json");
        if (!content) return { ok: false, canceled: true };
        const restored = await decryptBackupWeb(content, passphrase);
        await this.saveStore(restored);
        return { ok: true, state: restored };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async exportMarkdown(title, markdown) {
      const safeName = String(title || "chat").replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase();
      const filename = `${safeName}.md`;
      triggerDownload(filename, String(markdown || ""), "text/markdown;charset=utf-8");
      return { ok: true, filePath: filename };
    },

    async checkGithubUpdate(repo) {
      try {
        const cleanRepo = String(repo || "rqstudio/multi-account-ai").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
        const res = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
          headers: { Accept: "application/vnd.github+json" }
        });
        if (res.status === 404) throw new Error("Belum ada rilis resmi di GitHub.");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const latestVersion = String(data.tag_name || "").replace(/^v/i, "");
        return {
          ok: true,
          currentVersion: "1.3.1",
          hasUpdate: latestVersion !== "1.3.1",
          latestVersion,
          releaseUrl: data.html_url || `https://github.com/${cleanRepo}/releases`,
          notes: String(data.body || "").slice(0, 500)
        };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async installFreeVpn() {
      return { ok: false, error: "Plugin VPN gratis hanya tersedia di aplikasi Windows. Di Android, isi proxy manual." };
    },

    async downloadUpdate(repo) {
      const cleanRepo = String(repo || "rqstudio/multi-account-ai").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
      window.open(`https://github.com/${cleanRepo}/releases/latest`, "_blank", "noopener,noreferrer");
      return { ok: true };
    },

    async openExternal(url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return { ok: true };
    },

    async getAppInfo() {
      return { name: "Multi Account AI", version: "1.3.1", author: "RAHMAD QURAISY (RQSTUDIO)", email: "rqstudio11@gmail.com", license: "MIT" };
    }
  };
})();
