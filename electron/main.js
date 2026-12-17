"use strict";

const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  dialog,
  shell,
  Tray,
  Menu,
  globalShortcut,
  nativeImage,
  safeStorage
} = require("electron");
const fs = require("fs");
const path = require("path");
const { findVerifiedProxy, parseProxyList, readGeoIp, normalizeCountryCode } = require("./proxy-intelligence");
const {
  loadStore,
  saveStore,
  encryptBackup,
  decryptBackup
} = require("./crypto-store");

let mainWindow = null;
let tray = null;
let isQuitting = false;
let currentShortcut = null;

function getPartitionName(accountId) {
  const safeId = String(accountId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `persist:acct_${safeId}`;
}

function getIconPath() {
  const pngPath = path.join(__dirname, "..", "assets", "icon.png");
  return fs.existsSync(pngPath) ? pngPath : undefined;
}

function createWindow() {
  const store = loadStore(app.getPath("userData"), safeStorage);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 720,
    minHeight: 540,
    title: "Multi Account AI",
    icon: getIconPath(),
    backgroundColor: store.settings.theme === "light" ? "#eef4ff" : store.settings.theme === "synthwave" ? "#262335" : "#0b1120",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") shell.openExternal(parsed.toString());
    } catch { /* ignore invalid URLs */ }
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));

  mainWindow.on("close", (event) => {
    const latest = loadStore(app.getPath("userData"), safeStorage);
    if (!isQuitting && latest.settings.minimizeToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  applyAllAccountProxies(store.accounts || []);
  registerToggleShortcut(store.settings.globalShortcut);
}

function createTray() {
  const iconPath = getIconPath();
  const img = iconPath ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip("Multi Account AI — RQSTUDIO");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show / Hide",
      click: () => toggleMainWindow()
    },
    { type: "separator" },
    {
      label: "Quit",
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on("double-click", () => toggleMainWindow());
}

function toggleMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function registerToggleShortcut(shortcut) {
  if (currentShortcut) {
    try {
      globalShortcut.unregister(currentShortcut);
    } catch {
      // Ignore unregister failures
    }
    currentShortcut = null;
  }
  const trimmed = String(shortcut || "").trim();
  if (!trimmed) return { ok: true, shortcut: "" };
  try {
    const ok = globalShortcut.register(trimmed, () => toggleMainWindow());
    if (ok) {
      currentShortcut = trimmed;
      return { ok: true, shortcut: trimmed };
    }
    return { ok: false, error: "Shortcut already in use or invalid." };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function applyAccountProxy(accountId, proxyUrl) {
  const ses = session.fromPartition(getPartitionName(accountId));
  const clean = String(proxyUrl || "").trim();
  if (!clean) {
    await ses.setProxy({ mode: "direct" });
    return { ok: true, mode: "direct" };
  }
  let parsedProxy;
  try { parsedProxy = new URL(clean); } catch { throw new Error("Format proxy tidak valid. Contoh: http://host:port atau socks5://host:port"); }
  if (!["http:", "https:", "socks5:"].includes(parsedProxy.protocol) || !parsedProxy.hostname || !parsedProxy.port) {
    throw new Error("Proxy harus http://, https://, atau socks5:// dengan host dan port.");
  }
  if (parsedProxy.username || parsedProxy.password) {
    throw new Error("Proxy dengan autentikasi belum didukung.");
  }
  await ses.setProxy({
    proxyRules: clean,
    proxyBypassRules: "localhost,127.0.0.1,<local>"
  });
  return { ok: true, mode: "fixed", proxy: clean };
}

function applyAllAccountProxies(accounts) {
  for (const acct of accounts) {
    if (acct && acct.id) {
      applyAccountProxy(acct.id, acct.proxy || "").catch(() => {});
    }
  }
}

function parseCookiesInput(rawText, defaultUrl) {
  const text = String(rawText || "").trim();
  if (!text) return [];
  const parsedUrl = new URL(defaultUrl || "https://example.com");

  // 1. JSON array format (EditThisCookie / Cookie-Editor)
  if (text.startsWith("[") || text.startsWith("{")) {
    const json = JSON.parse(text);
    const list = Array.isArray(json) ? json : json.cookies || [json];
    return list
      .filter((c) => c && c.name && c.value !== undefined)
      .map((c) => {
        const domain = String(c.domain || parsedUrl.hostname).replace(/^\./, "");
        const protocol = c.secure === false ? "http" : "https";
        return {
          url: `${protocol}://${domain}${c.path || "/"}`,
          name: String(c.name),
          value: String(c.value),
          domain: c.domain || undefined,
          path: c.path || "/",
          secure: Boolean(c.secure ?? true),
          httpOnly: Boolean(c.httpOnly ?? false),
          expirationDate: c.expirationDate ? Number(c.expirationDate) : undefined
        };
      });
  }

  // 2. Netscape cookies.txt format (tab-separated 7 columns)
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  const netscapeCookies = [];
  for (const line of lines) {
    const parts = line.split("\t");
    if (parts.length >= 7) {
      const domain = parts[0].replace(/^\./, "");
      const secure = parts[3].toUpperCase() === "TRUE";
      const expiry = Number(parts[4]);
      netscapeCookies.push({
        url: `${secure ? "https" : "http"}://${domain}${parts[2] || "/"}`,
        name: parts[5],
        value: parts.slice(6).join("\t"),
        domain: parts[0],
        path: parts[2] || "/",
        secure,
        expirationDate: expiry > 0 ? expiry : undefined
      });
    }
  }
  if (netscapeCookies.length > 0) {
    return netscapeCookies;
  }

  // 3. Raw Cookie header format: name1=val1; name2=val2
  const cleanedHeader = text.replace(/^cookie\s*:\s*/i, "");
  return cleanedHeader
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => pair.includes("="))
    .map((pair) => {
      const idx = pair.indexOf("=");
      const name = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      return {
        url: parsedUrl.origin + "/",
        name,
        value,
        path: "/",
        secure: parsedUrl.protocol === "https:"
      };
    });
}

function setupIpcHandlers() {
  ipcMain.handle("store:get", () => {
    return loadStore(app.getPath("userData"), safeStorage);
  });

  ipcMain.handle("store:save", (_event, nextState) => {
    if (!nextState || typeof nextState !== "object" || !Array.isArray(nextState.accounts)) {
      return { ok: false, error: "Invalid state." };
    }
    saveStore(app.getPath("userData"), nextState, safeStorage);
    if (nextState && nextState.settings) {
      registerToggleShortcut(nextState.settings.globalShortcut);
    }
    return { ok: true };
  });

  ipcMain.handle("session:apply-proxy", async (_event, { accountId, proxy }) => {
    try {
      return await applyAccountProxy(accountId, proxy);
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("session:clear-data", async (_event, { accountId }) => {
    try {
      const ses = session.fromPartition(getPartitionName(accountId));
      await ses.clearStorageData();
      await ses.clearCache();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("session:import-cookies", async (_event, { accountId, rawCookies, targetUrl }) => {
    try {
      const cookies = parseCookiesInput(rawCookies, targetUrl);
      if (cookies.length === 0) {
        return { ok: false, error: "No valid cookies found in input." };
      }
      const ses = session.fromPartition(getPartitionName(accountId));
      let imported = 0;
      for (const cookie of cookies) {
        try {
          await ses.cookies.set(cookie);
          imported += 1;
        } catch {
          // Skip malformed or restricted cookies
        }
      }
      return { ok: true, imported, total: cookies.length };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("session:export-cookies", async (_event, { accountId }) => {
    try {
      const ses = session.fromPartition(getPartitionName(accountId));
      const cookies = await ses.cookies.get({});
      return { ok: true, cookies };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("proxy:test", async (_event, { proxy }) => {
    const start = Date.now();
    const testPartition = `temp_proxy_test_${Date.now()}`;
    const ses = session.fromPartition(testPartition, { cache: false });
    try {
      const clean = String(proxy || "").trim();
      if (clean) {
        await ses.setProxy({ proxyRules: clean });
      } else {
        await ses.setProxy({ mode: "direct" });
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await ses.fetch("https://api.ipify.org?format=json", {
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        return {
          ok: true,
          ip: json.ip || "Unknown",
          latencyMs: Date.now() - start
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      return {
        ok: false,
        error: err.name === "AbortError" ? "Connection timed out (10s)." : err.message
      };
    }
  });

  ipcMain.handle("vpn:install-free", async (_event, { accountId, countryCode = "US" }) => {
    const account = loadStore(app.getPath("userData"), safeStorage).accounts?.find((item) => item.id === accountId);
    if (!account) return { ok: false, error: "Account not found." };
    let targetCountry;
    try { targetCountry = normalizeCountryCode(countryCode); }
    catch { return { ok: false, error: "Choose a supported country." }; }
    const sources = [
      "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=5000&country=" + encodeURIComponent(targetCountry) + "&ssl=all&anonymity=all",
      "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt",
      "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt",
      "https://raw.githubusercontent.com/mmpx12/proxy-list/master/https.txt"
    ];
    let candidates = [];
    for (const src of sources) {
      try {
        const res = await fetch(src, { headers: { "User-Agent": "Multi-Account-AI-RQSTUDIO" }, signal: AbortSignal.timeout(12000) });
        if (res.ok) candidates.push(...parseProxyList(await res.text()));
      } catch { /* continue to the next public source */ }
    }
    candidates = [...new Set(candidates)].sort(() => Math.random() - 0.5);
    if (!candidates.length) return { ok: false, error: "Sumber proxy publik tidak mengembalikan kandidat yang valid." };

    const result = await findVerifiedProxy({
      candidates,
      countryCode,
      maxCandidates: 60,
      concurrency: 6,
      testCandidate: async (proxy) => {
        const probe = session.fromPartition("temp_geoip_probe_" + Math.random().toString(36).slice(2, 10), { cache: false });
        try {
          await probe.closeAllConnections();
          await probe.setProxy({ proxyRules: proxy, proxyBypassRules: "localhost,127.0.0.1,<local>" });
          const response = await probe.fetch("https://ipwho.is/", { signal: AbortSignal.timeout(4000) });
          if (!response.ok) return null;
          const geo = readGeoIp(await response.json());
          return geo;
        } finally {
          await probe.closeAllConnections().catch(() => {});
        }
      }
    });
    if (!result.ok) return { ...result, error: result.error + " Tidak ada fallback Direct otomatis." };

    try {
      await applyAccountProxy(accountId, result.proxy);
      const accountSession = session.fromPartition(getPartitionName(accountId));
      const verifyResponse = await accountSession.fetch("https://ipwho.is/", { signal: AbortSignal.timeout(9000) });
      if (!verifyResponse.ok) throw new Error("Verifikasi akhir GeoIP gagal.");
      const verified = readGeoIp(await verifyResponse.json());
      if (!verified || verified.countryCode !== targetCountry) {
        throw new Error("IP pada sesi akun tidak sesuai negara target. Proxy dibatalkan.");
      }
      return { ok: true, proxy: result.proxy, ip: verified.ip, countryCode: verified.countryCode, country: verified.country, tried: result.tried };
    } catch (err) {
      await applyAccountProxy(accountId, account.proxy || "").catch(() => {});
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("agent:chat", async (_event, { agent, messages }) => {
    const start = Date.now();
    try {
      const base = String(agent.baseUrl || "").replace(/\/+$/, "");
      if (!base) throw new Error("Base URL is required.");
      const endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
      const headers = { "Content-Type": "application/json" };
      if (agent.apiKey) {
        headers.Authorization = `Bearer ${agent.apiKey}`;
      }

      const payload = {
        model: agent.model || "gpt-4o-mini",
        messages,
        temperature: typeof agent.temperature === "number" ? agent.temperature : 0.7
      };

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });

      const raw = await res.text();
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${raw.slice(0, 300)}`);
      }
      const data = JSON.parse(raw);
      const reply = data?.choices?.[0]?.message?.content ?? "";
      return {
        ok: true,
        content: String(reply),
        latencyMs: Date.now() - start,
        usage: data.usage || null
      };
    } catch (err) {
      return {
        ok: false,
        error: err.message,
        latencyMs: Date.now() - start
      };
    }
  });

  ipcMain.handle("backup:export", async (_event, { passphrase }) => {
    try {
      const state = loadStore(app.getPath("userData"), safeStorage);
      const encrypted = encryptBackup(state, passphrase);
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: "Export Encrypted Backup",
        defaultPath: `multi-account-ai-backup-${new Date().toISOString().slice(0, 10)}.rqai`,
        filters: [{ name: "Multi Account AI Backup", extensions: ["rqai"] }]
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      fs.writeFileSync(filePath, encrypted, "utf8");
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("backup:import", async (_event, { passphrase }) => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title: "Import Encrypted Backup",
        properties: ["openFile"],
        filters: [{ name: "Multi Account AI Backup", extensions: ["rqai", "json"] }]
      });
      if (canceled || !filePaths || filePaths.length === 0) {
        return { ok: false, canceled: true };
      }
      const raw = fs.readFileSync(filePaths[0], "utf8");
      const restored = decryptBackup(raw, passphrase);
      saveStore(app.getPath("userData"), restored, safeStorage);
      applyAllAccountProxies(restored.accounts || []);
      return { ok: true, state: restored };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("chat:export-markdown", async (_event, { title, markdown }) => {
    try {
      const safeName = String(title || "chat").replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase();
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: "Export Chat to Markdown",
        defaultPath: `${safeName}.md`,
        filters: [{ name: "Markdown", extensions: ["md"] }]
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      fs.writeFileSync(filePath, String(markdown || ""), "utf8");
      return { ok: true, filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("app:open-external", async (_event, url) => {
    try {
      const parsed = new URL(String(url));
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        await shell.openExternal(parsed.toString());
        return { ok: true };
      }
      return { ok: false, error: "Unsupported protocol." };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  async function fetchLatestRelease(repo) {
    const cleanRepo = String(repo || "rqstudio/multi-account-ai")
      .trim()
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/\/+$/, "");
    const res = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Multi-Account-AI-RQSTUDIO"
      }
    });
    if (res.status === 404) {
      throw new Error("Belum ada rilis resmi di GitHub. Jalankan workflow dengan Publish Release, atau unduh dari tab Actions.");
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exe = assets.find((a) => /\.exe$/i.test(a.name || "")) || null;
    const apk = assets.find((a) => /\.apk$/i.test(a.name || "")) || null;
    const latestVersion = String(data.tag_name || "").replace(/^v/i, "");
    const cmp = (a, b) => {
      const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
      const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
      }
      return 0;
    };
    return {
      cleanRepo,
      data,
      currentVersion: app.getVersion(),
      latestVersion,
      hasUpdate: cmp(latestVersion, app.getVersion()) > 0,
      releaseUrl: data.html_url || `https://github.com/${cleanRepo}/releases`,
      assetName: exe ? exe.name : null,
      assetUrl: exe ? exe.browser_download_url : null,
      assetSize: exe ? exe.size : null,
      apkUrl: apk ? apk.browser_download_url : null,
      notes: String(data.body || "").slice(0, 500)
    };
  }

  ipcMain.handle("app:check-update", async (_event, { repo }) => {
    try {
      const r = await fetchLatestRelease(repo);
      return { ok: true, ...r, data: undefined };
    } catch (err) {
      return { ok: false, error: err.message, currentVersion: app.getVersion() };
    }
  });

  ipcMain.handle("app:download-update", async (_event, { repo }) => {
    try {
      const r = await fetchLatestRelease(repo);
      if (!r.hasUpdate) return { ok: false, error: `Sudah versi terbaru (v${r.currentVersion}).` };
      if (!r.assetUrl) return { ok: false, error: "File installer .exe tidak ditemukan di rilis terbaru." };
      const res = await fetch(r.assetUrl, {
        headers: { "User-Agent": "Multi-Account-AI-RQSTUDIO" },
        redirect: "follow"
      });
      if (!res.ok || !res.body) throw new Error(`Gagal mengunduh installer: HTTP ${res.status}`);
      const filePath = path.join(app.getPath("temp"), r.assetName || `Multi-Account-AI-Setup-${r.latestVersion}-x64.exe`);
      const { Readable } = require("stream");
      const { pipeline } = require("stream/promises");
      await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(filePath));
      const openErr = await shell.openPath(filePath);
      if (openErr) throw new Error(openErr);
      setTimeout(() => { isQuitting = true; app.quit(); }, 1500);
      return { ok: true, filePath, latestVersion: r.latestVersion };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle("app:get-info", () => ({
    name: app.getName(),
    version: app.getVersion(),
    author: "RAHMAD QURAISY (RQSTUDIO)",
    email: "rqstudio11@gmail.com",
    license: "MIT"
  }));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on("web-contents-created", (_event, contents) => {
    if (contents.getType() !== "webview") return;
    // Prevent WebRTC from leaking the real IP outside the account proxy.
    try { contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp"); } catch { /* older Electron */ }
    contents.setWindowOpenHandler(({ url }) => {
      // Keep everything inside the app: popup/login windows load in the
      // same account webview (same partition, cookies, and proxy)
      // instead of opening the user's external Windows browser.
      try {
        const parsed = new URL(url);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          contents.loadURL(parsed.toString()).catch(() => {});
        }
      } catch { /* ignore invalid URLs */ }
      return { action: "deny" };
    });
    contents.on("will-navigate", (event, url) => {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:" && parsed.protocol !== "about:") event.preventDefault();
      } catch { event.preventDefault(); }
    });
  });

  app.whenReady().then(() => {
    setupIpcHandlers();
    createWindow();
    createTray();
  });

  app.on("before-quit", () => {
    isQuitting = true;
  });

  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
