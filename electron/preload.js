"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("rqApi", {
  isDesktop: true,
  getStore: () => ipcRenderer.invoke("store:get"),
  saveStore: (state) => ipcRenderer.invoke("store:save", state),

  applyProxy: (accountId, proxy) =>
    ipcRenderer.invoke("session:apply-proxy", { accountId, proxy }),
  clearAccountData: (accountId) =>
    ipcRenderer.invoke("session:clear-data", { accountId }),
  importCookies: (accountId, rawCookies, targetUrl) =>
    ipcRenderer.invoke("session:import-cookies", { accountId, rawCookies, targetUrl }),
  exportCookies: (accountId) =>
    ipcRenderer.invoke("session:export-cookies", { accountId }),

  testProxy: (proxy) => ipcRenderer.invoke("proxy:test", { proxy }),
  installFreeVpn: (accountId, countryCode = "US") => ipcRenderer.invoke("vpn:install-free", { accountId, countryCode }),
  chatWithAgent: (agent, messages) =>
    ipcRenderer.invoke("agent:chat", { agent, messages }),

  exportBackup: (passphrase) =>
    ipcRenderer.invoke("backup:export", { passphrase }),
  importBackup: (passphrase) =>
    ipcRenderer.invoke("backup:import", { passphrase }),
  exportMarkdown: (title, markdown) =>
    ipcRenderer.invoke("chat:export-markdown", { title, markdown }),

  checkGithubUpdate: (repo) => ipcRenderer.invoke("app:check-update", { repo }),
  downloadUpdate: (repo) => ipcRenderer.invoke("app:download-update", { repo }),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  getAppInfo: () => ipcRenderer.invoke("app:get-info")
});
