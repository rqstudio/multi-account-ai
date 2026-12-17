"use strict";

const PRESETS = [
  { label: "Muse · Meta", url: "https://muse.ai" },
  { label: "ChatGPT (GPT)", url: "https://chatgpt.com" },
  { label: "Claude", url: "https://claude.ai" },
  { label: "Gemini", url: "https://gemini.google.com" },
  { label: "Google Flow", url: "https://labs.google/fx/tools/flow" },
  { label: "DeepSeek", url: "https://chat.deepseek.com" },
  { label: "Situs Kustom", url: "https://" }
];

let appState = null;
let activeTab = "accounts";
let selectedAccountId = null;
let selectedGroupId = null;
let selectedGroupMemberId = null;
let accountSearch = "";
let busySending = false;

const webviewHost = document.createElement("div");
webviewHost.className = "webview-host";
const mountedWebviews = new Map();

function t(key) {
  const lang = appState?.settings?.language === "en" ? "en" : "id";
  return (window.RQ_I18N[lang] && window.RQ_I18N[lang][key]) || key;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3400);
}

async function persist() {
  await window.rqApi.saveStore(appState);
}

function applyTheme() {
  const theme = ["light", "synthwave", "aurora", "lime"].includes(appState?.settings?.theme) ? appState.settings.theme : "dark";
  document.documentElement.setAttribute("data-theme", theme);
}

function openModal(html, onBind) {
  const backdrop = document.getElementById("modal-backdrop");
  const card = document.getElementById("modal-card");
  card.innerHTML = html;
  backdrop.classList.remove("hidden");
  if (typeof onBind === "function") onBind(card);
}

function closeModal() {
  const backdrop = document.getElementById("modal-backdrop");
  backdrop.classList.add("hidden");
  document.getElementById("modal-card").innerHTML = "";
}

function confirmModal(message, onConfirm) {
  openModal(
    `<h3>${escapeHtml(t("appName"))}</h3>
     <div class="item-sub" style="white-space:normal;font-size:13px;">${escapeHtml(message)}</div>
     <div class="modal-actions">
       <button class="btn" id="cfm-no" type="button">${escapeHtml(t("cancel"))}</button>
       <button class="btn danger" id="cfm-yes" type="button">${escapeHtml(t("delete"))}</button>
     </div>`,
    () => {
      document.getElementById("cfm-no").onclick = closeModal;
      document.getElementById("cfm-yes").onclick = async () => {
        closeModal();
        await onConfirm();
      };
    }
  );
}

function renderNav() {
  const map = {
    accounts: t("navAccounts"),
    groups: t("navGroups"),
    monitor: t("navMonitor"),
    sessions: t("navSessions"),
    proxies: t("navProxies"),
    settings: t("navSettings")
  };
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const tab = btn.dataset.tab;
    btn.textContent = map[tab] || tab;
    btn.classList.toggle("active", tab === activeTab);
  });
}

function renderSidebar() {
  const sidePanel = document.getElementById("side-panel");
  const sideTitle = document.getElementById("side-title");
  const sideAddBtn = document.getElementById("side-add-btn");
  const sideItems = document.getElementById("side-items");

  if (["proxies", "settings", "monitor", "sessions"].includes(activeTab)) {
    sidePanel.classList.add("hidden");
    return;
  }
  sidePanel.classList.remove("hidden");

  if (activeTab === "accounts") {
    sideTitle.textContent = t("navAccounts");
    sideAddBtn.textContent = t("addAccount");
    sideAddBtn.onclick = () => showAccountModal(null);

    const query = accountSearch.trim().toLowerCase();
    const visibleAccounts = [...appState.accounts]
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
      .filter((acct) => !query || [acct.name, acct.provider, acct.tag].join(" ").toLowerCase().includes(query));
    sideItems.innerHTML = `
      <input id="account-search" class="account-search" type="text" placeholder="Cari akun / tag…" value="${escapeHtml(accountSearch)}" />
      ${visibleAccounts.map((acct) => {
        const q = typeof acct.quotaRemaining === "number" ? acct.quotaRemaining : 100;
        return `
      <div class="item-card ${acct.id === selectedAccountId ? "active" : ""}" data-id="${escapeHtml(acct.id)}">
        <div class="item-title">${acct.pinned ? "📌 " : ""}${escapeHtml(acct.name)}${acct.tag ? ` <span class="pill">${escapeHtml(acct.tag)}</span>` : ""}</div>
        <div class="item-sub">${escapeHtml(acct.provider || "Web")} · Kuota ${q}% · ${escapeHtml(acct.proxy ? "Proxy" : "Direct")}${acct.timezone ? " · " + escapeHtml(acct.timezone) : ""}</div>
        <div class="quota-bar"><span style="width:${Math.max(0, Math.min(100, q))}%"></span></div>
        <button class="btn small pin-btn" data-pin="${escapeHtml(acct.id)}" type="button">${acct.pinned ? "Lepas Pin" : "Pin"}</button>
      </div>`;
      }).join("") || '<div class="item-sub">Tidak ada akun cocok.</div>'}`;
    const searchEl = document.getElementById("account-search");
    searchEl.oninput = () => { accountSearch = searchEl.value; renderSidebar(); const el = document.getElementById("account-search"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); };
    sideItems.querySelectorAll("[data-pin]").forEach((btn) => {
      btn.onclick = async (event) => {
        event.stopPropagation();
        const acct = appState.accounts.find((a) => a.id === btn.dataset.pin);
        if (acct) { acct.pinned = !acct.pinned; await persist(); renderAll(); }
      };
    });
    sideItems.querySelectorAll(".item-card").forEach((card) => {
      card.onclick = () => {
        selectedAccountId = card.dataset.id;
        renderAll();
      };
    });
  } else if (activeTab === "groups") {
    sideTitle.textContent = t("navGroups");
    sideAddBtn.textContent = t("addGroup");
    sideAddBtn.onclick = () => showGroupModal(null);

    sideItems.innerHTML = appState.groups
      .map(
        (grp) => `
      <div class="item-card ${grp.id === selectedGroupId ? "active" : ""}" data-id="${escapeHtml(grp.id)}">
        <div class="item-title">${escapeHtml(grp.name)}</div>
        <div class="item-sub">${(grp.memberIds || []).length} akun web</div>
      </div>`
      )
      .join("");

    sideItems.querySelectorAll(".item-card").forEach((card) => {
      card.onclick = () => {
        selectedGroupId = card.dataset.id;
        renderAll();
      };
    });
  }
}

function getOrCreateWebview(acct) {
  let wv = mountedWebviews.get(acct.id);
  if (!wv) {
    wv = document.createElement("webview");
    wv.setAttribute("partition", `persist:acct_${acct.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`);
    wv.setAttribute("allowpopups", "true");
    wv.src = acct.url;
    wv.addEventListener("dom-ready", () => {
      if (acct.timezone) {
        const tz = JSON.stringify(acct.timezone);
        wv.executeJavaScript(`try{const O=Intl.DateTimeFormat;Intl.DateTimeFormat=function(l,o){return new O(l,Object.assign({},o,{timeZone:${tz}}))};Intl.DateTimeFormat.prototype=O.prototype;Intl.DateTimeFormat.supportedLocalesOf=O.supportedLocalesOf;}catch(e){}`).catch(() => {});
      }
    });
    wv.addEventListener("page-title-updated", (event) => {
      if (document.hidden && window.Notification && Notification.permission === "granted") {
        new Notification(acct.name, { body: event.title || "Ada aktivitas baru" });
      }
    });
    webviewHost.appendChild(wv);
    mountedWebviews.set(acct.id, wv);
  }
  return wv;
}

function smartSwitchAccount() {
  if (!appState.accounts || appState.accounts.length === 0) return;
  const sorted = [...appState.accounts].sort(
    (a, b) => (Number(b.quotaRemaining) || 0) - (Number(a.quotaRemaining) || 0)
  );
  selectedAccountId = sorted[0].id;
  renderAll();
  showToast(`Smart Switch → ${sorted[0].name} (${sorted[0].quotaRemaining ?? 100}%)`);
}

function renderAccountsWorkspace(toolbar, body) {
  const acct = appState.accounts.find((a) => a.id === selectedAccountId) || appState.accounts[0] || null;
  if (acct && !selectedAccountId) selectedAccountId = acct.id;

  if (!acct) {
    toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("navAccounts"))}</span></div>`;
    body.innerHTML = `<div class="empty-state">${escapeHtml(t("noAccountSelected"))}</div>`;
    return;
  }

  toolbar.innerHTML = `
    <div class="toolbar-left">
      <span class="toolbar-title">${escapeHtml(acct.name)}</span>
      <span class="pill">${escapeHtml(acct.provider || "Web")}</span>
      <button class="pill pill-btn" id="btn-quota" type="button" title="Sisa kuota dicatat manual, klik untuk ubah sesuai akun">Kuota: ${escapeHtml(String(acct.quotaRemaining ?? 100))}% ✎</button>
      ${acct.proxy ? `<span class="pill">Proxy: ${escapeHtml(acct.proxy)}</span>` : ""}
    </div>
    <div class="toolbar-right">
      <button class="btn small" id="btn-wv-back" type="button">←</button><button class="btn small" id="btn-wv-forward" type="button">→</button><button class="btn small" id="btn-wv-home" type="button">Home</button><button class="btn small primary" id="btn-smart-switch" type="button">${escapeHtml(t("smartSwitch"))}</button>
      <button class="btn small" id="btn-wv-reload" type="button">${escapeHtml(t("reload"))}</button>
      <button class="btn small" id="btn-wv-cookies" type="button">${escapeHtml(t("cookies"))}</button>
      <button class="btn small" id="btn-wv-edit" type="button">${escapeHtml(t("edit"))}</button>
      <button class="btn small danger" id="btn-wv-clear" type="button">${escapeHtml(t("clearSession"))}</button>
      <button class="btn small danger" id="btn-wv-delete" type="button">${escapeHtml(t("delete"))}</button>
    </div>
  `;

  document.getElementById("btn-smart-switch").onclick = smartSwitchAccount;
  document.getElementById("btn-quota").onclick = () => showQuotaModal(acct);

  if (!window.rqApi.isDesktop) {
    body.innerHTML = `
      <div class="panel-scroll">
        <div class="card">
          <h3>${escapeHtml(acct.name)} (${escapeHtml(acct.provider || "Web")})</h3>
          <div class="item-sub" style="white-space:normal">${escapeHtml(acct.url)}</div>
          ${acct.resetNote ? `<div class="item-sub" style="white-space:normal">Limit/Reset: ${escapeHtml(acct.resetNote)}</div>` : ""}
          <div class="item-sub" style="white-space:normal">Mode Android: halaman web dibuka di browser perangkat. Grup AI collab dan Cadangan Terenkripsi (.rqai) berjalan langsung di aplikasi ini.</div>
          <div class="row">
            <button class="btn primary" id="btn-mobile-open-url" type="button">Buka Layanan</button>
          </div>
        </div>
      </div>`;
    document.getElementById("btn-mobile-open-url").onclick = () => window.rqApi.openExternal(acct.url);
    document.getElementById("btn-wv-reload").onclick = () => window.rqApi.openExternal(acct.url);
    document.getElementById("btn-wv-cookies").onclick = () => showToast("Impor cookie per-akun tersedia di versi Windows Desktop.");
    document.getElementById("btn-wv-edit").onclick = () => showAccountModal(acct);
    document.getElementById("btn-wv-clear").onclick = () => showToast("Sesi dibersihkan.");
    document.getElementById("btn-wv-delete").onclick = () => {
      confirmModal(t("confirmDelete"), async () => {
        appState.accounts = appState.accounts.filter((a) => a.id !== acct.id);
        selectedAccountId = appState.accounts[0]?.id || null;
        await persist();
        renderAll();
      });
    };
    return;
  }

  body.innerHTML = "";
  const quickBar = document.createElement("div");
  quickBar.className = "quick-prompts";
  ["Ringkas ini", "Jelaskan dengan sederhana", "Buat langkah-langkah", "Perbaiki tulisan saya"].forEach((label) => {
    const btn = document.createElement("button");
    btn.className = "btn small";
    btn.type = "button";
    btn.textContent = label;
    btn.onclick = async () => { await copyTextToClipboard(label + ": "); showToast("Prompt disalin, tempel Ctrl+V di kolom chat."); };
    quickBar.appendChild(btn);
  });
  body.appendChild(quickBar);
  body.appendChild(webviewHost);

  const activeWv = getOrCreateWebview(acct);
  mountedWebviews.forEach((el, id) => {
    el.classList.toggle("hidden", id !== acct.id);
  });

  document.getElementById("btn-wv-back").onclick = () => { try { if (activeWv.canGoBack()) activeWv.goBack(); } catch {} };
  document.getElementById("btn-wv-forward").onclick = () => { try { if (activeWv.canGoForward()) activeWv.goForward(); } catch {} };
  document.getElementById("btn-wv-home").onclick = () => { activeWv.src = acct.url; };
  document.getElementById("btn-wv-reload").onclick = () => {
    try {
      activeWv.reload();
    } catch {
      activeWv.src = acct.url;
    }
  };
  document.getElementById("btn-wv-cookies").onclick = () => showCookiesModal(acct, activeWv);
  document.getElementById("btn-wv-edit").onclick = () => showAccountModal(acct);
  document.getElementById("btn-wv-clear").onclick = () => {
    confirmModal(t("confirmClearSession"), async () => {
      await window.rqApi.clearAccountData(acct.id);
      activeWv.src = acct.url;
      showToast("Session cleared.");
    });
  };
  document.getElementById("btn-wv-delete").onclick = () => {
    confirmModal(t("confirmDelete"), async () => {
      appState.accounts = appState.accounts.filter((a) => a.id !== acct.id);
      const oldWv = mountedWebviews.get(acct.id);
      if (oldWv) {
        oldWv.remove();
        mountedWebviews.delete(acct.id);
      }
      selectedAccountId = appState.accounts[0]?.id || null;
      await persist();
      renderAll();
    });
  };
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch {}
    ta.remove();
    return true;
  }
}

function renderGroupWorkspace(toolbar, body) {
  const group = appState.groups.find((g) => g.id === selectedGroupId) || appState.groups[0] || null;
  if (group && !selectedGroupId) selectedGroupId = group.id;

  if (!group) {
    toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("navGroups"))}</span></div>`;
    body.innerHTML = `<div class="empty-state">${escapeHtml(t("noGroupSelected"))}</div>`;
    return;
  }

  if (!Array.isArray(group.history)) group.history = [];
  if (typeof group.task !== "string") group.task = group.sharedContext || "";
  const members = (group.memberIds || [])
    .map((id) => appState.accounts.find((a) => a.id === id))
    .filter(Boolean);
  if (!members.find((m) => m.id === selectedGroupMemberId)) {
    selectedGroupMemberId = members[0]?.id || null;
  }
  const active = members.find((m) => m.id === selectedGroupMemberId) || null;

  toolbar.innerHTML = `
    <div class="toolbar-left">
      <span class="toolbar-title">${escapeHtml(group.name)}</span>
      <span class="pill">${members.length} akun web</span>
      ${active ? `<span class="pill">${escapeHtml(active.name)} · Kuota ${escapeHtml(String(active.quotaRemaining ?? 100))}%</span>` : ""}
    </div>
    <div class="toolbar-right">
      <button class="btn small" id="btn-grp-export" type="button">${escapeHtml(t("exportMd"))}</button>
      <button class="btn small" id="btn-grp-clear" type="button">Bersihkan Catatan</button>
      <button class="btn small" id="btn-grp-edit" type="button">${escapeHtml(t("edit"))}</button>
      <button class="btn small danger" id="btn-grp-delete" type="button">${escapeHtml(t("delete"))}</button>
    </div>
  `;

  body.innerHTML = `
    <div class="group-collab">
      <div class="group-top">
        <div class="row" style="flex-wrap:wrap">
          ${members.length === 0
            ? `<div class="item-sub" style="white-space:normal">Belum ada anggota. Klik Ubah, lalu pilih akun web yang sudah masuk (bisa semua akun).</div>`
            : members.map((m) => `<button class="btn small ${m.id === selectedGroupMemberId ? "primary" : ""}" data-member="${escapeHtml(m.id)}" type="button">${escapeHtml(m.name)} · ${escapeHtml(m.provider || "Web")} · ${escapeHtml(String(m.quotaRemaining ?? 100))}%</button>`).join("")}
        </div>
        <div class="item-sub" style="white-space:normal">Grup collab akun web (Muse, Gemini, ChatGPT, dll.): tulis tugas bersama, salin, lalu tempel (Ctrl+V) di akun tujuan dan kirim. Akun web tidak bisa otomatis saling chat karena tidak ada API resmi, jadi serah-terima tugas dilakukan dengan tombol Teruskan, misalnya saat kuota akun pertama habis.</div>
        <textarea id="group-task" rows="3" placeholder="Tugas bersama / ringkasan serah-terima untuk akun berikutnya...">${escapeHtml(group.task)}</textarea>
        <div class="row" style="flex-wrap:wrap">
          <button class="btn small" id="btn-grp-save-task" type="button">Simpan Tugas</button>
          <button class="btn small" id="btn-grp-copy-task" type="button">Salin Tugas</button>
          <button class="btn small primary" id="btn-grp-handover" type="button">Teruskan ke Akun Berikutnya</button>
          <button class="btn small" id="btn-grp-note" type="button">Tambah Catatan Serah-Terima</button>
        </div>
        ${group.history.length ? `<div class="group-notes">${group.history.slice(-5).map((h) => `<div class="item-sub" style="white-space:normal">• ${escapeHtml(h.sender || "")}: ${escapeHtml(h.content)}</div>`).join("")}</div>` : ""}
      </div>
      <div class="group-webview" id="group-webview"></div>
    </div>
  `;

  const readTask = () => document.getElementById("group-task").value.trim();

  body.querySelectorAll("[data-member]").forEach((btn) => {
    btn.onclick = async () => {
      group.task = readTask();
      selectedGroupMemberId = btn.dataset.member;
      selectedAccountId = btn.dataset.member;
      await persist();
      renderGroupWorkspace(toolbar, body);
    };
  });
  document.getElementById("btn-grp-save-task").onclick = async () => {
    group.task = readTask();
    await persist();
    showToast("Tugas bersama tersimpan.");
  };
  document.getElementById("btn-grp-copy-task").onclick = async () => {
    group.task = readTask();
    await persist();
    await copyTextToClipboard(group.task);
    showToast("Tugas disalin. Tempel (Ctrl+V) di akun tujuan, lalu kirim.");
  };
  document.getElementById("btn-grp-handover").onclick = async () => {
    if (members.length === 0) { showToast("Tambahkan akun web ke grup ini dulu."); return; }
    group.task = readTask();
    const idx = Math.max(0, members.findIndex((m) => m.id === selectedGroupMemberId));
    const next = members[(idx + 1) % members.length];
    group.history.push({ sender: active ? active.name : "Grup", content: `Tugas diteruskan ke ${next.name}`, ts: Date.now() });
    selectedGroupMemberId = next.id;
    selectedAccountId = next.id;
    await persist();
    await copyTextToClipboard(group.task);
    renderGroupWorkspace(toolbar, body);
    showToast(`Beralih ke ${next.name}. Tugas sudah disalin, tempel (Ctrl+V) lalu kirim.`);
  };
  document.getElementById("btn-grp-note").onclick = async () => {
    const text = readTask();
    if (!text) return;
    group.task = text;
    group.history.push({ sender: active ? active.name : "Catatan", content: text, ts: Date.now() });
    await persist();
    renderGroupWorkspace(toolbar, body);
  };
  document.getElementById("btn-grp-clear").onclick = async () => {
    group.history = [];
    await persist();
    renderGroupWorkspace(toolbar, body);
  };
  document.getElementById("btn-grp-export").onclick = async () => {
    const md = `# ${group.name}\n\nAnggota: ${members.map((m) => `${m.name} (${m.provider || "Web"})`).join(", ")}\n\n## Tugas Bersama\n\n${group.task || "-"}\n\n## Catatan Serah-Terima\n\n` +
      group.history.map((h) => `- **${h.sender || ""}**: ${h.content}`).join("\n") + "\n";
    const res = await window.rqApi.exportMarkdown(group.name, md);
    if (res.ok) showToast(`Saved: ${res.filePath}`);
  };
  document.getElementById("btn-grp-edit").onclick = () => showGroupModal(group);
  document.getElementById("btn-grp-delete").onclick = () => {
    confirmModal(t("confirmDelete"), async () => {
      appState.groups = appState.groups.filter((g) => g.id !== group.id);
      selectedGroupId = appState.groups[0]?.id || null;
      await persist();
      renderAll();
    });
  };

  const host = document.getElementById("group-webview");
  if (active && window.rqApi.isDesktop) {
    host.appendChild(webviewHost);
    getOrCreateWebview(active);
    mountedWebviews.forEach((el, id) => {
      el.classList.toggle("hidden", id !== active.id);
    });
  } else if (active) {
    host.innerHTML = `<div class="empty-state"><button class="btn primary" id="btn-grp-open" type="button">Buka Layanan ${escapeHtml(active.name)}</button></div>`;
    document.getElementById("btn-grp-open").onclick = () => window.rqApi.openExternal(active.url);
  }
}

function renderProxiesWorkspace(toolbar, body) {
  toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("navProxies"))}</span></div>`;
  const pools = Array.isArray(appState.proxyPools) ? appState.proxyPools : [];

  body.innerHTML = `
    <div class="panel-scroll">
      <div class="card proxy-guide">
        <h3>Proxy</h3>
        <div class="proxy-steps">
          <div><span class="step-number">1</span><span><b>Auto</b><small>Select a country, then run GeoIP verification for the account.</small></span></div>
          <div><span class="step-number">2</span><span><b>Manual</b><small>Enter an HTTP or SOCKS5 proxy in account settings.</small></span></div>
          <div><span class="step-number">3</span><span><b>Disable</b><small>Remove the proxy to return that account to Direct.</small></span></div>
        </div>
        <p class="item-sub">Public proxies are untrusted, can be slow or disconnect, and may trigger captcha or security checks. Do not use free proxies for important Google, Gemini, or other AI accounts. This is a Proxy Manager, not a VPN.</p>
      </div>
      <div class="card">
        <h3>${escapeHtml(t("proxyTesterTitle"))}</h3>
        <div class="item-sub" style="white-space:normal">${escapeHtml(t("proxyTesterHint"))}</div>
        <div class="row">
          <input type="text" id="proxy-test-input" style="flex:1;min-width:200px" placeholder="http://127.0.0.1:7890 or socks5://user:pass@host:port" />
          <button class="btn primary" id="proxy-test-btn" type="button">${escapeHtml(t("testProxy"))}</button>
        </div>
        <div id="proxy-test-result" class="item-sub"></div>
      </div>

      <div class="card">
        <div class="row" style="justify-content:space-between;">
          <h3>${escapeHtml(t("proxyPoolTitle"))}</h3>
          <button class="btn small primary" id="btn-add-pool" type="button">${escapeHtml(t("addPoolBtn"))}</button>
        </div>
        ${pools.length === 0
          ? `<div class="item-sub">Belum ada proxy pool.</div>`
          : pools.map((p) => `
            <div style="border-bottom:1px solid var(--border);padding-bottom:10px;display:flex;flex-direction:column;gap:6px;">
              <div class="row" style="justify-content:space-between;">
                <div class="item-title">${escapeHtml(p.name)} (${(p.nodes || []).length} node)</div>
                <button class="btn small danger" data-del-pool="${escapeHtml(p.id)}" type="button">${escapeHtml(t("delete"))}</button>
              </div>
              <div class="row">
                ${(p.nodes || []).map((n) => `<button class="btn small" data-fill-proxy="${escapeHtml(n)}" type="button">${escapeHtml(n)}</button>`).join("")}
              </div>
            </div>`).join("")}
      </div>

      <div class="card">
        <h3>${escapeHtml(t("navAccounts"))} — Proxy Status</h3>
        ${appState.accounts
          .map(
            (a) => `
          <div class="row" style="justify-content:space-between;border-bottom:1px solid var(--border);padding-bottom:8px;">
            <div>
              <div class="item-title">${escapeHtml(a.name)}</div>
              <div class="item-sub">${escapeHtml(a.proxy || "Direct (No Proxy)")}</div>
            </div>
            <span class="row">
              <select data-vpn-country="${escapeHtml(a.id)}" aria-label="Proxy country"><option value="US">US</option><option value="GB">UK</option><option value="SG">SG</option><option value="JP">JP</option></select><button class="btn small primary" data-vpn-acct="${escapeHtml(a.id)}" type="button">Auto</button>
              ${a.proxy ? `<button class="btn small danger" data-off-proxy="${escapeHtml(a.id)}" type="button">Disable</button>` : ""}
              <button class="btn small" data-edit-acct="${escapeHtml(a.id)}" type="button">Manual</button>
            </span>
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;

  document.getElementById("proxy-test-btn").onclick = async () => {
    const btn = document.getElementById("proxy-test-btn");
    const out = document.getElementById("proxy-test-result");
    const proxy = document.getElementById("proxy-test-input").value.trim();
    btn.disabled = true;
    btn.textContent = t("testing");
    const res = await window.rqApi.testProxy(proxy);
    btn.disabled = false;
    btn.textContent = t("testProxy");
    out.textContent = res.ok
      ? `OK · IP: ${res.ip} · ${res.latencyMs}ms`
      : `Failed: ${res.error}`;
  };

  body.querySelectorAll("[data-fill-proxy]").forEach((btn) => {
    btn.onclick = () => {
      document.getElementById("proxy-test-input").value = btn.dataset.fillProxy;
      document.getElementById("proxy-test-btn").click();
    };
  });

  body.querySelectorAll("[data-del-pool]").forEach((btn) => {
    btn.onclick = async () => {
      appState.proxyPools = pools.filter((p) => p.id !== btn.dataset.delPool);
      await persist();
      renderProxiesWorkspace(toolbar, body);
    };
  });

  document.getElementById("btn-add-pool").onclick = () => {
    openModal(
      `<h3>${escapeHtml(t("addPoolBtn"))}</h3>
       <div class="form-group">
         <label>Nama Pool</label>
         <input type="text" id="m-pool-name" placeholder="mis. Pool Singapura" />
       </div>
       <div class="form-group">
         <label>Daftar Node (satu URL per baris)</label>
         <textarea id="m-pool-nodes" rows="5" placeholder="http://127.0.0.1:7890&#10;socks5://127.0.0.1:10808"></textarea>
       </div>
       <div class="modal-actions">
         <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
         <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
       </div>`,
      () => {
        document.getElementById("m-cancel").onclick = closeModal;
        document.getElementById("m-save").onclick = async () => {
          const name = document.getElementById("m-pool-name").value.trim();
          const nodes = document.getElementById("m-pool-nodes").value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (!name || nodes.length === 0) return;
          if (!Array.isArray(appState.proxyPools)) appState.proxyPools = [];
          appState.proxyPools.push({ id: uid("pool"), name, nodes });
          await persist();
          closeModal();
          renderProxiesWorkspace(toolbar, body);
        };
      }
    );
  };

    body.querySelectorAll("[data-vpn-acct]").forEach((btn) => {
    btn.onclick = async () => {
      const acct = appState.accounts.find((a) => a.id === btn.dataset.vpnAcct);
      if (!acct) return;
      btn.disabled = true;
      btn.textContent = "Checking…";
      const countrySelect = body.querySelector(`[data-vpn-country="${CSS.escape(acct.id)}"]`);
      const countryCode = countrySelect?.value || "US";
      const res = await window.rqApi.installFreeVpn(acct.id, countryCode);
      if (res.ok) {
        acct.proxy = res.proxy;
        await persist();
        showToast(`Proxy ${res.countryCode} terverifikasi untuk ${acct.name}: ${res.ip} (${res.country || res.countryCode})`);
        renderAll();
      } else {
        btn.disabled = false;
        btn.textContent = "Auto";
        showToast(res.error || "Auto proxy failed.");
      }
    };
  });

body.querySelectorAll("[data-off-proxy]").forEach((btn) => {
    btn.onclick = async () => {
      const acct = appState.accounts.find((a) => a.id === btn.dataset.offProxy);
      if (!acct) return;
      acct.proxy = "";
      await window.rqApi.applyProxy(acct.id, "");
      await persist();
      renderProxiesWorkspace(toolbar, body);
      showToast(`Proxy dimatikan untuk ${acct.name}.`);
    };
  });

  body.querySelectorAll("[data-edit-acct]").forEach((btn) => {
    btn.onclick = () => {
      const acct = appState.accounts.find((a) => a.id === btn.dataset.editAcct);
      if (acct) showAccountModal(acct);
    };
  });
}

function renderMonitorWorkspace(toolbar, body) {
  toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">Monitor</span><span class="pill">${appState.accounts.length} akun</span></div>`;
  body.innerHTML = `<div class="panel-scroll"><div class="card"><h3>Status Akun</h3>
    ${appState.accounts.map((a) => `<div class="item-card"><div class="item-title">${a.pinned ? "📌 " : ""}${escapeHtml(a.name)} <span class="pill">${escapeHtml(a.provider || "Web")}</span></div>
      <div class="item-sub">Kuota ${a.quotaRemaining ?? 100}% · ${a.proxy ? "Proxy ACTIVE: " + escapeHtml(a.proxy) : "Direct"}${a.tag ? " · " + escapeHtml(a.tag) : ""}</div>
      <div class="quota-bar"><span style="width:${Math.max(0, Math.min(100, a.quotaRemaining ?? 100))}%"></span></div></div>`).join("") || '<div class="item-sub">Belum ada akun.</div>'}
  </div></div>`;
}

function renderSessionsWorkspace(toolbar, body) {
  toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">Sesi</span><span class="pill">Tab hangat & cookie login</span></div>
    <div class="toolbar-right"><button class="btn small danger" id="btn-free-ram" type="button">Bebaskan RAM</button></div>`;
  const warm = [...mountedWebviews.keys()];
  body.innerHTML = `<div class="panel-scroll">
    <div class="card"><h3>Tab Aktif di RAM <span class="pill">${warm.length} WebView terbuka</span></h3>
    <div class="item-sub" style="white-space:normal">Menutup tab RAM melepaskan memori WebView tanpa menghapus cookie login akun.</div>
    ${appState.accounts.map((a) => `<div class="item-card"><div class="item-title">${escapeHtml(a.name)}</div>
      <div class="item-sub">${warm.includes(a.id) ? "Warm di RAM" : "Tidur / belum dibuka"} · Cookie login tersimpan terpisah per akun</div></div>`).join("")}
    </div></div>`;
  document.getElementById("btn-free-ram").onclick = () => {
    mountedWebviews.forEach((wv, id) => { if (id !== selectedAccountId) { wv.remove(); mountedWebviews.delete(id); } });
    showToast("RAM dibebaskan, cookie login tetap aman.");
    renderAll();
  };
}

function renderSettingsWorkspace(toolbar, body) {
  toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("settingsTitle"))}</span></div>`;
  const s = appState.settings;

  body.innerHTML = `
    <div class="panel-scroll">
      <div class="card">
        <h3>${escapeHtml(t("settingsTitle"))}</h3>
        <div class="form-group">
          <label>${escapeHtml(t("languageLabel"))}</label>
          <select id="set-lang">
            <option value="id" ${s.language === "id" ? "selected" : ""}>Bahasa Indonesia</option>
            <option value="en" ${s.language === "en" ? "selected" : ""}>English</option>
          </select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t("themeLabel"))}</label>
          <select id="set-theme">
            <option value="dark" ${s.theme === "dark" ? "selected" : ""}>${escapeHtml(t("themeDark"))}</option>
            <option value="light" ${s.theme === "light" ? "selected" : ""}>${escapeHtml(t("themeLight"))}</option>
            <option value="synthwave" ${s.theme === "synthwave" ? "selected" : ""}>${escapeHtml(t("themeSynthwave"))}</option>
            <option value="aurora" ${s.theme === "aurora" ? "selected" : ""}>Aurora (Ungu)</option>
            <option value="lime" ${s.theme === "lime" ? "selected" : ""}>Obsidian Lime</option>
          </select>
        </div>
        <div class="form-group">
          <label>${escapeHtml(t("shortcutLabel"))}</label>
          <input type="text" id="set-shortcut" value="${escapeHtml(s.globalShortcut || "")}" />
        </div>
        <label class="checkbox-item">
          <input type="checkbox" id="set-tray" ${s.minimizeToTray ? "checked" : ""} />
          <span>${escapeHtml(t("trayLabel"))}</span>
        </label>
        <div class="row">
          <button class="btn primary" id="set-save-btn" type="button">${escapeHtml(t("save"))}</button>
        </div>
      </div>

      <div class="card">
        <h3>${escapeHtml(t("updaterTitle"))}</h3>
        <div class="form-group">
          <label>${escapeHtml(t("githubRepoLabel"))}</label>
          <input type="text" id="set-github-repo" value="${escapeHtml(s.githubRepo || "rqstudio/multi-account-ai")}" placeholder="rqstudio/multi-account-ai" />
        </div>
        <div class="row">
          <button class="btn primary" id="btn-check-update" type="button">${escapeHtml(t("checkUpdateBtn"))}</button>
          <button class="btn" id="btn-open-releases" type="button">${escapeHtml(t("openReleaseBtn"))}</button>
          <button class="btn primary hidden" id="btn-download-update" type="button">Unduh &amp; Install Versi Terbaru</button>
        </div>
        <div id="update-status-out" class="item-sub" style="white-space:normal"></div>
      </div>

      <div class="card">
        <h3>${escapeHtml(t("backupTitle"))}</h3>
        <div class="form-group">
          <input type="password" id="backup-pass" placeholder="${escapeHtml(t("passphrasePlaceholder"))}" />
        </div>
        <div class="row">
          <button class="btn primary" id="backup-export-btn" type="button">${escapeHtml(t("exportBackupBtn"))}</button>
          <button class="btn" id="backup-import-btn" type="button">${escapeHtml(t("importBackupBtn"))}</button>
        </div>
      </div>

      <div class="card">
        <h3>${escapeHtml(t("aboutTitle"))}</h3>
        <div class="item-title">Multi Account AI v1.5.0</div>
        <div class="item-sub" style="white-space:normal">${escapeHtml(t("aboutLicense"))}</div>
      </div>
    </div>
  `;

  document.getElementById("set-save-btn").onclick = async () => {
    appState.settings.language = document.getElementById("set-lang").value;
    appState.settings.theme = document.getElementById("set-theme").value;
    appState.settings.globalShortcut = document.getElementById("set-shortcut").value.trim();
    appState.settings.minimizeToTray = document.getElementById("set-tray").checked;
    appState.settings.githubRepo = document.getElementById("set-github-repo").value.trim() || "rqstudio/multi-account-ai";
    applyTheme();
    await persist();
    renderAll();
    showToast("Settings saved.");
  };

  document.getElementById("btn-check-update").onclick = async () => {
    const repo = document.getElementById("set-github-repo").value.trim() || "rqstudio/multi-account-ai";
    appState.settings.githubRepo = repo;
    await persist();
    const out = document.getElementById("update-status-out");
    out.textContent = "Memeriksa rilis terbaru di GitHub...";
    const res = await window.rqApi.checkGithubUpdate(repo);
    const dlBtn = document.getElementById("btn-download-update");
    if (res.ok && res.hasUpdate) {
      out.textContent = `Versi baru tersedia: v${res.latestVersion} (saat ini v${res.currentVersion}). Klik Unduh & Install, installer akan terunduh dari GitHub lalu berjalan otomatis.`;
      dlBtn.classList.remove("hidden");
      dlBtn.textContent = `Unduh & Install v${res.latestVersion}`;
    } else if (res.ok) {
      out.textContent = `Sudah versi terbaru: v${res.currentVersion}.`;
      dlBtn.classList.add("hidden");
    } else {
      out.textContent = `Gagal memeriksa pembaruan: ${res.error}`;
      dlBtn.classList.add("hidden");
    }
  };

  document.getElementById("btn-download-update").onclick = async () => {
    const repo = document.getElementById("set-github-repo").value.trim() || "rqstudio/multi-account-ai";
    const out = document.getElementById("update-status-out");
    const dlBtn = document.getElementById("btn-download-update");
    dlBtn.disabled = true;
    out.textContent = "Mengunduh installer versi terbaru dari GitHub... jangan tutup aplikasi.";
    const res = await window.rqApi.downloadUpdate(repo);
    if (res.ok) {
      out.textContent = `Installer v${res.latestVersion || ""} terunduh dan dibuka. Ikuti installer untuk memperbarui, aplikasi ini akan tertutup.`;
    } else {
      dlBtn.disabled = false;
      out.textContent = `Gagal memperbarui: ${res.error}`;
    }
  };

  document.getElementById("btn-open-releases").onclick = () => {
    const repo = document.getElementById("set-github-repo").value.trim() || "rqstudio/multi-account-ai";
    window.rqApi.openExternal(`https://github.com/${repo}/releases`);
  };

  document.getElementById("backup-export-btn").onclick = async () => {
    const pass = document.getElementById("backup-pass").value;
    const res = await window.rqApi.exportBackup(pass);
    if (res.ok) showToast(`Backup exported: ${res.filePath}`);
    else if (!res.canceled) showToast(`Error: ${res.error}`);
  };

  document.getElementById("backup-import-btn").onclick = async () => {
    const pass = document.getElementById("backup-pass").value;
    const res = await window.rqApi.importBackup(pass);
    if (res.ok && res.state) {
      appState = res.state;
      applyTheme();
      renderAll();
      showToast("Backup restored.");
    } else if (!res.canceled) {
      showToast(`Error: ${res.error}`);
    }
  };
}

function showQuotaModal(acct) {
  openModal(
    `<h3>Sisa Kuota — ${escapeHtml(acct.name)}</h3>
     <div class="item-sub" style="white-space:normal;line-height:1.6">Muse dan layanan web lain tidak menyediakan angka token/kuota asli ke aplikasi ini, jadi angka ini dicatat manual oleh Anda. Isi sesuai sisa kuota akun yang sedang dibuka, supaya Smart Switch dan Grup AI memilih akun yang benar.</div>
     <div class="form-group">
       <label>Sisa Kuota (%)</label>
       <input type="text" id="m-quota-only" value="${escapeHtml(String(acct.quotaRemaining ?? 100))}" placeholder="0 - 100" />
     </div>
     <div class="form-group">
       <label>Catatan Reset / Limit (opsional)</label>
       <input type="text" id="m-reset-only" value="${escapeHtml(acct.resetNote || "")}" placeholder="mis. Reset setiap jam 07:00 WIB" />
     </div>
     <div class="row">
       <button class="btn small" data-q="100" type="button">100%</button>
       <button class="btn small" data-q="75" type="button">75%</button>
       <button class="btn small" data-q="50" type="button">50%</button>
       <button class="btn small" data-q="25" type="button">25%</button>
       <button class="btn small danger" data-q="0" type="button">Habis (0%)</button>
     </div>
     <div class="modal-actions">
       <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
       <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
     </div>`,
    () => {
      document.querySelectorAll("[data-q]").forEach((btn) => {
        btn.onclick = () => { document.getElementById("m-quota-only").value = btn.dataset.q; };
      });
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-save").onclick = async () => {
        acct.quotaRemaining = Math.max(0, Math.min(100, Number(document.getElementById("m-quota-only").value) || 0));
        acct.resetNote = document.getElementById("m-reset-only").value.trim();
        await persist();
        closeModal();
        renderAll();
        showToast(`Kuota ${acct.name}: ${acct.quotaRemaining}%`);
      };
    }
  );
}

function showAccountModal(existing) {
  const isEdit = Boolean(existing);
  openModal(
    `
    <h3>${escapeHtml(isEdit ? t("edit") : t("addAccount"))}</h3>
    <div class="form-group">
      <label>${escapeHtml(t("providerPreset"))}</label>
      <select id="m-preset">
        ${PRESETS.map((p) => `<option value="${escapeHtml(p.label)}" data-url="${escapeHtml(p.url)}" ${existing?.provider === p.label ? "selected" : ""}>${escapeHtml(p.label)}</option>`).join("")}
      </select>
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("accountName"))}</label>
      <input type="text" id="m-name" value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Muse Kerja" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("targetUrl"))}</label>
      <input type="url" id="m-url" value="${escapeHtml(existing?.url || PRESETS[0].url)}" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("proxyUrl"))}</label>
      <input type="text" id="m-proxy" value="${escapeHtml(existing?.proxy || "")}" placeholder="http://127.0.0.1:7890" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("quotaRemaining"))}</label>
      <input type="text" id="m-quota" value="${escapeHtml(String(existing?.quotaRemaining ?? 100))}" placeholder="0 - 100" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("resetNote"))}</label>
      <input type="text" id="m-reset" value="${escapeHtml(existing?.resetNote || "")}" placeholder="mis. Reset setiap jam 07:00 WIB" />
    </div>
    <div class="form-group"><label>Tag</label><input type="text" id="m-tag" value="${escapeHtml(existing?.tag || "")}" placeholder="mis. Kerja / Pribadi" /></div>
    <div class="form-group"><label>Timezone akun</label><select id="m-timezone">
      ${["", "Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore", "Asia/Tokyo", "Europe/London", "America/New_York", "America/Los_Angeles"].map((tz) => `<option value="${tz}" ${existing?.timezone === tz ? "selected" : ""}>${tz || "Ikuti sistem"}</option>`).join("")}
    </select></div>
    <label class="check-row"><input type="checkbox" id="m-pinned" ${existing?.pinned ? "checked" : ""} /> Pin akun di atas</label>
    <div class="modal-actions">
      <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
      <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
    </div>
  `,
    () => {
      const presetEl = document.getElementById("m-preset");
      const urlEl = document.getElementById("m-url");
      presetEl.onchange = () => {
        const opt = presetEl.options[presetEl.selectedIndex];
        if (opt && opt.dataset.url) urlEl.value = opt.dataset.url;
      };
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-save").onclick = async () => {
        const name = document.getElementById("m-name").value.trim() || presetEl.value;
        const url = urlEl.value.trim();
        const proxy = document.getElementById("m-proxy").value.trim();
        const quotaVal = Math.max(0, Math.min(100, Number(document.getElementById("m-quota").value) || 0));
        const resetNote = document.getElementById("m-reset").value.trim();
        const tag = document.getElementById("m-tag").value.trim();
        const timezone = document.getElementById("m-timezone").value;
        const pinned = document.getElementById("m-pinned").checked;
        if (!url) return;

        if (isEdit) {
          existing.name = name;
          existing.provider = presetEl.value;
          existing.url = url;
          existing.proxy = proxy;
          existing.quotaRemaining = quotaVal;
          existing.resetNote = resetNote;
          existing.tag = tag;
          existing.timezone = timezone;
          existing.pinned = pinned;
          await window.rqApi.applyProxy(existing.id, proxy);
          const wv = mountedWebviews.get(existing.id);
          if (wv && wv.src !== url) wv.src = url;
        } else {
          const item = {
            id: uid("acct"),
            name,
            provider: presetEl.value,
            url,
            proxy,
            quotaRemaining: quotaVal,
            resetNote,
            tag,
            timezone,
            pinned,
            createdAt: Date.now()
          };
          appState.accounts.push(item);
          selectedAccountId = item.id;
          await window.rqApi.applyProxy(item.id, proxy);
        }
        await persist();
        closeModal();
        renderAll();
      };
    }
  );
}

function showCookiesModal(acct, wv) {
  openModal(
    `
    <h3>${escapeHtml(t("importCookiesTitle"))} — ${escapeHtml(acct.name)}</h3>
    <div class="item-sub" style="white-space:normal">${escapeHtml(t("importCookiesHint"))}</div>
    <textarea id="m-cookies" rows="8" placeholder='[{"name":"session","value":"...","domain":".muse.ai"}]'></textarea>
    <div class="modal-actions">
      <button class="btn" id="m-export-ck" type="button">${escapeHtml(t("exportBtn"))}</button>
      <button class="btn" id="m-cancel" type="button">${escapeHtml(t("close"))}</button>
      <button class="btn primary" id="m-import-ck" type="button">${escapeHtml(t("importBtn"))}</button>
    </div>
  `,
    () => {
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-import-ck").onclick = async () => {
        const raw = document.getElementById("m-cookies").value;
        const res = await window.rqApi.importCookies(acct.id, raw, acct.url);
        if (res.ok) {
          showToast(`Imported ${res.imported}/${res.total} cookies.`);
          closeModal();
          try {
            wv.reload();
          } catch {
            wv.src = acct.url;
          }
        } else {
          showToast(`Error: ${res.error}`);
        }
      };
      document.getElementById("m-export-ck").onclick = async () => {
        const res = await window.rqApi.exportCookies(acct.id);
        if (res.ok) {
          await navigator.clipboard.writeText(JSON.stringify(res.cookies, null, 2));
          showToast(`Copied ${res.cookies.length} cookies to clipboard.`);
        }
      };
    }
  );
}

function showGroupModal(existing) {
  const isEdit = Boolean(existing);
  const selectedIds = new Set(existing?.memberIds || []);
  openModal(
    `
    <h3>${escapeHtml(isEdit ? t("edit") : t("addGroup"))}</h3>
    <div class="form-group">
      <label>${escapeHtml(t("groupName"))}</label>
      <input type="text" id="m-grp-name" value="${escapeHtml(existing?.name || "")}" placeholder="mis. Tim Muse + Gemini" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("groupMembers"))}</label>
      <div class="row">
        <button class="btn small" id="m-grp-all" type="button">Pilih Semua Akun</button>
        <button class="btn small" id="m-grp-none" type="button">Kosongkan</button>
      </div>
      <div class="checkbox-list">
        ${appState.accounts.length === 0
          ? `<div class="item-sub">Belum ada akun web. Tambahkan akun di menu Akun Web dulu, lalu login di sana.</div>`
          : appState.accounts
              .map(
                (acct) => `
            <label class="checkbox-item">
              <input type="checkbox" class="m-grp-member" value="${escapeHtml(acct.id)}" ${selectedIds.has(acct.id) ? "checked" : ""} />
              <span>${escapeHtml(acct.name)} (${escapeHtml(acct.provider || "Web")} · Kuota ${escapeHtml(String(acct.quotaRemaining ?? 100))}%)</span>
            </label>`
              )
              .join("")}
      </div>
    </div>
    <div class="form-group">
      <label>Tugas Bersama / Konteks Awal</label>
      <textarea id="m-grp-ctx" rows="3">${escapeHtml(existing?.task || existing?.sharedContext || "")}</textarea>
    </div>
    <div class="modal-actions">
      <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
      <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
    </div>
  `,
    () => {
      document.getElementById("m-grp-all").onclick = () => {
        document.querySelectorAll(".m-grp-member").forEach((c) => { c.checked = true; });
      };
      document.getElementById("m-grp-none").onclick = () => {
        document.querySelectorAll(".m-grp-member").forEach((c) => { c.checked = false; });
      };
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-save").onclick = async () => {
        const name = document.getElementById("m-grp-name").value.trim();
        const task = document.getElementById("m-grp-ctx").value.trim();
        const memberIds = Array.from(document.querySelectorAll(".m-grp-member:checked")).map((c) => c.value);
        if (!name) return;

        if (isEdit) {
          Object.assign(existing, { name, task, sharedContext: task, memberIds });
        } else {
          const item = { id: uid("grp"), name, task, sharedContext: task, memberIds, history: [] };
          appState.groups.push(item);
          selectedGroupId = item.id;
        }
        await persist();
        closeModal();
        renderAll();
      };
    }
  );
}

function renderWorkspace() {
  const toolbar = document.getElementById("workspace-toolbar");
  const body = document.getElementById("workspace-body");
  if (activeTab === "accounts") renderAccountsWorkspace(toolbar, body);
  else if (activeTab === "groups") renderGroupWorkspace(toolbar, body);
  else if (activeTab === "monitor") renderMonitorWorkspace(toolbar, body);
  else if (activeTab === "sessions") renderSessionsWorkspace(toolbar, body);
  else if (activeTab === "proxies") renderProxiesWorkspace(toolbar, body);
  else if (activeTab === "settings") renderSettingsWorkspace(toolbar, body);
}

function renderAll() {
  renderNav();
  renderSidebar();
  renderWorkspace();
}

function applyResponsiveZoom() {
  const w = window.innerWidth || 1320;
  const zoom = Math.max(0.68, Math.min(1.3, w / 1320));
  document.body.style.zoom = String(zoom);
}

async function init() {
  applyResponsiveZoom();
  window.addEventListener("resize", applyResponsiveZoom);
  appState = await window.rqApi.getStore();
  if (!Array.isArray(appState.accounts)) appState.accounts = [];
  if (!Array.isArray(appState.groups)) appState.groups = [];
  applyTheme();
  selectedAccountId = appState.accounts[0]?.id || null;
  selectedGroupId = appState.groups[0]?.id || null;

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      renderAll();
    };
  });

  document.getElementById("modal-backdrop").onclick = (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  };

  renderAll();
}

init();
