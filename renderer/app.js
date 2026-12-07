"use strict";

const PRESETS = [
  { label: "Muse · Meta", url: "https://muse.ai" },
  { label: "ChatGPT · Dot", url: "https://chatgpt.com" },
  { label: "Hark", url: "https://hark.ai" },
  { label: "Cue", url: "https://cue.im" },
  { label: "Xiaodou", url: "https://www.doubao.com" },
  { label: "Claude", url: "https://claude.ai" },
  { label: "Gemini", url: "https://gemini.google.com" },
  { label: "DeepSeek", url: "https://chat.deepseek.com" },
  { label: "Situs Kustom", url: "https://" }
];

let appState = null;
let activeTab = "accounts";
let selectedAccountId = null;
let selectedAgentId = null;
let selectedGroupId = null;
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
  const theme = appState?.settings?.theme === "light" ? "light" : "dark";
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
    agents: t("navAgents"),
    groups: t("navGroups"),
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

  if (activeTab === "proxies" || activeTab === "settings") {
    sidePanel.classList.add("hidden");
    return;
  }
  sidePanel.classList.remove("hidden");

  if (activeTab === "accounts") {
    sideTitle.textContent = t("navAccounts");
    sideAddBtn.textContent = t("addAccount");
    sideAddBtn.onclick = () => showAccountModal(null);

    sideItems.innerHTML = appState.accounts
      .map((acct) => {
        const q = typeof acct.quotaRemaining === "number" ? `${acct.quotaRemaining}%` : "—";
        return `
      <div class="item-card ${acct.id === selectedAccountId ? "active" : ""}" data-id="${escapeHtml(acct.id)}">
        <div class="item-title">${escapeHtml(acct.name)}</div>
        <div class="item-sub">${escapeHtml(acct.provider || "Web")} · Kuota ${escapeHtml(q)} · ${escapeHtml(acct.proxy ? "Proxy" : "Direct")}</div>
      </div>`;
      })
      .join("");

    sideItems.querySelectorAll(".item-card").forEach((card) => {
      card.onclick = () => {
        selectedAccountId = card.dataset.id;
        renderAll();
      };
    });
  } else if (activeTab === "agents") {
    sideTitle.textContent = t("navAgents");
    sideAddBtn.textContent = t("addAgent");
    sideAddBtn.onclick = () => showAgentModal(null);

    sideItems.innerHTML = appState.agents
      .map(
        (ag) => `
      <div class="item-card ${ag.id === selectedAgentId ? "active" : ""}" data-id="${escapeHtml(ag.id)}">
        <div class="item-title">${escapeHtml(ag.name)}</div>
        <div class="item-sub">${escapeHtml(ag.model || "model")}</div>
      </div>`
      )
      .join("");

    sideItems.querySelectorAll(".item-card").forEach((card) => {
      card.onclick = () => {
        selectedAgentId = card.dataset.id;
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
        <div class="item-sub">${(grp.memberIds || []).length} AI · ${escapeHtml(grp.mode || "parallel")}</div>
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
      <span class="pill">Kuota: ${escapeHtml(String(acct.quotaRemaining ?? 100))}%</span>
      ${acct.proxy ? `<span class="pill">Proxy: ${escapeHtml(acct.proxy)}</span>` : ""}
    </div>
    <div class="toolbar-right">
      <button class="btn small primary" id="btn-smart-switch" type="button">${escapeHtml(t("smartSwitch"))}</button>
      <button class="btn small" id="btn-wv-reload" type="button">${escapeHtml(t("reload"))}</button>
      <button class="btn small" id="btn-wv-cookies" type="button">${escapeHtml(t("cookies"))}</button>
      <button class="btn small" id="btn-wv-edit" type="button">${escapeHtml(t("edit"))}</button>
      <button class="btn small danger" id="btn-wv-clear" type="button">${escapeHtml(t("clearSession"))}</button>
      <button class="btn small danger" id="btn-wv-delete" type="button">${escapeHtml(t("delete"))}</button>
    </div>
  `;

  document.getElementById("btn-smart-switch").onclick = smartSwitchAccount;

  if (!window.rqApi.isDesktop) {
    body.innerHTML = `
      <div class="panel-scroll">
        <div class="card">
          <h3>${escapeHtml(acct.name)} (${escapeHtml(acct.provider || "Web")})</h3>
          <div class="item-sub" style="white-space:normal">${escapeHtml(acct.url)}</div>
          ${acct.resetNote ? `<div class="item-sub" style="white-space:normal">Limit/Reset: ${escapeHtml(acct.resetNote)}</div>` : ""}
          <div class="item-sub" style="white-space:normal">Mode Android: halaman web dibuka di browser perangkat. Fitur Agen API, Grup Multi-AI (Paralel / Review / Estafet A2A), dan Cadangan Terenkripsi (.rqai) berjalan penuh langsung di aplikasi ini.</div>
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
  body.appendChild(webviewHost);

  const activeWv = getOrCreateWebview(acct);
  mountedWebviews.forEach((el, id) => {
    el.classList.toggle("hidden", id !== acct.id);
  });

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

function renderAgentWorkspace(toolbar, body) {
  const agent = appState.agents.find((a) => a.id === selectedAgentId) || appState.agents[0] || null;
  if (agent && !selectedAgentId) selectedAgentId = agent.id;

  if (!agent) {
    toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("navAgents"))}</span></div>`;
    body.innerHTML = `<div class="empty-state">${escapeHtml(t("noAgentSelected"))}</div>`;
    return;
  }

  if (!Array.isArray(agent.history)) agent.history = [];

  toolbar.innerHTML = `
    <div class="toolbar-left">
      <span class="toolbar-title">${escapeHtml(agent.name)}</span>
      <span class="pill">${escapeHtml(agent.model)}</span>
    </div>
    <div class="toolbar-right">
      <button class="btn small" id="btn-ag-export" type="button">${escapeHtml(t("exportMd"))}</button>
      <button class="btn small" id="btn-ag-clear" type="button">${escapeHtml(t("clearChat"))}</button>
      <button class="btn small" id="btn-ag-edit" type="button">${escapeHtml(t("edit"))}</button>
      <button class="btn small danger" id="btn-ag-delete" type="button">${escapeHtml(t("delete"))}</button>
    </div>
  `;

  body.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-messages" id="chat-messages">
        ${agent.history
          .map(
            (m) => `
          <div class="msg ${m.role === "user" ? "user" : m.error ? "error" : "assistant"}">
            <div class="msg-meta">${escapeHtml(m.sender || m.role)}${m.latencyMs ? ` · ${m.latencyMs}ms` : ""}</div>
            <div>${escapeHtml(m.content)}</div>
          </div>`
          )
          .join("")}
      </div>
      <div class="chat-composer">
        <div class="chat-composer-row">
          <textarea id="chat-input" placeholder="${escapeHtml(t("typeMessage"))}"></textarea>
          <button class="btn primary" id="chat-send-btn" type="button" ${busySending ? "disabled" : ""}>${escapeHtml(t("send"))}</button>
        </div>
      </div>
    </div>
  `;

  const listEl = document.getElementById("chat-messages");
  listEl.scrollTop = listEl.scrollHeight;

  const sendMessage = async () => {
    const input = document.getElementById("chat-input");
    const text = input.value.trim();
    if (!text || busySending) return;
    busySending = true;
    input.value = "";

    agent.history.push({ role: "user", sender: "You", content: text, ts: Date.now() });
    await persist();
    renderAgentWorkspace(toolbar, body);

    const apiMessages = [];
    if (agent.systemPrompt) {
      apiMessages.push({ role: "system", content: agent.systemPrompt });
    }
    for (const h of agent.history) {
      if (!h.error) apiMessages.push({ role: h.role, content: h.content });
    }

    const res = await window.rqApi.chatWithAgent(agent, apiMessages);
    agent.history.push(
      res.ok
        ? { role: "assistant", sender: agent.name, content: res.content, latencyMs: res.latencyMs, ts: Date.now() }
        : { role: "assistant", sender: agent.name, content: `Error: ${res.error}`, error: true, ts: Date.now() }
    );
    busySending = false;
    await persist();
    renderAgentWorkspace(toolbar, body);
  };

  document.getElementById("chat-send-btn").onclick = sendMessage;
  document.getElementById("chat-input").onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") sendMessage();
  };
  document.getElementById("btn-ag-clear").onclick = async () => {
    agent.history = [];
    await persist();
    renderAgentWorkspace(toolbar, body);
  };
  document.getElementById("btn-ag-export").onclick = async () => {
    const md = `# ${agent.name} (${agent.model})\n\n` +
      agent.history.map((m) => `### ${m.sender || m.role}\n\n${m.content}\n`).join("\n");
    const res = await window.rqApi.exportMarkdown(agent.name, md);
    if (res.ok) showToast(`Saved: ${res.filePath}`);
  };
  document.getElementById("btn-ag-edit").onclick = () => showAgentModal(agent);
  document.getElementById("btn-ag-delete").onclick = () => {
    confirmModal(t("confirmDelete"), async () => {
      appState.agents = appState.agents.filter((a) => a.id !== agent.id);
      selectedAgentId = appState.agents[0]?.id || null;
      await persist();
      renderAll();
    });
  };
}

function getGroupModeLabel(mode) {
  if (mode === "review") return t("groupModeReview");
  if (mode === "a2a") return t("groupModeA2A");
  return t("groupModeParallel");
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

  toolbar.innerHTML = `
    <div class="toolbar-left">
      <span class="toolbar-title">${escapeHtml(group.name)}</span>
      <span class="pill">${escapeHtml(getGroupModeLabel(group.mode))}</span>
    </div>
    <div class="toolbar-right">
      <button class="btn small" id="btn-grp-export" type="button">${escapeHtml(t("exportMd"))}</button>
      <button class="btn small" id="btn-grp-clear" type="button">${escapeHtml(t("clearChat"))}</button>
      <button class="btn small" id="btn-grp-edit" type="button">${escapeHtml(t("edit"))}</button>
      <button class="btn small danger" id="btn-grp-delete" type="button">${escapeHtml(t("delete"))}</button>
    </div>
  `;

  body.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-messages" id="group-messages">
        ${group.history
          .map(
            (m) => `
          <div class="msg ${m.role === "user" ? "user" : m.error ? "error" : "assistant"}">
            <div class="msg-meta">${escapeHtml(m.sender || m.role)}${m.latencyMs ? ` · ${m.latencyMs}ms` : ""}</div>
            <div>${escapeHtml(m.content)}</div>
          </div>`
          )
          .join("")}
      </div>
      <div class="chat-composer">
        <div class="item-sub" style="white-space:normal">${escapeHtml(t("groupHint"))}</div>
        <div class="chat-composer-row">
          <textarea id="group-input" placeholder="${escapeHtml(t("typeMessage"))}"></textarea>
          <button class="btn primary" id="group-send-btn" type="button" ${busySending ? "disabled" : ""}>${escapeHtml(t("send"))}</button>
        </div>
      </div>
    </div>
  `;

  const listEl = document.getElementById("group-messages");
  listEl.scrollTop = listEl.scrollHeight;

  const sendGroupMessage = async () => {
    const input = document.getElementById("group-input");
    const text = input.value.trim();
    if (!text || busySending) return;

    const allMembers = (group.memberIds || [])
      .map((id) => appState.agents.find((a) => a.id === id))
      .filter(Boolean);
    if (allMembers.length === 0) {
      showToast("Tambahkan minimal 1 agen API ke grup ini.");
      return;
    }

    const lower = text.toLowerCase();
    const forceAll = lower.includes("@semua") || lower.includes("@all");
    const mentioned = forceAll
      ? allMembers
      : allMembers.filter((ag) => lower.includes("@" + ag.name.toLowerCase()));
    const targets = mentioned.length > 0 ? mentioned : allMembers;

    busySending = true;
    input.value = "";
    group.history.push({ role: "user", sender: "You", content: text, ts: Date.now() });
    await persist();
    renderGroupWorkspace(toolbar, body);

    const buildTranscript = (ag) => {
      const msgs = [];
      const sysParts = [];
      if (group.sharedContext) sysParts.push(`Konteks bersama:\n${group.sharedContext}`);
      if (group.mode === "a2a") {
        const names = allMembers.map((m) => `@${m.name}`).join(", ");
        sysParts.push(`Mode Estafet A2A aktif. Anggota grup: ${names}. Jika ingin meneruskan tugas ke rekan lain, sebutkan @NamaAgen mereka dalam jawaban.`);
      }
      if (ag.systemPrompt) sysParts.push(ag.systemPrompt);
      if (sysParts.length > 0) msgs.push({ role: "system", content: sysParts.join("\n\n") });
      for (const h of group.history.slice(-18)) {
        if (h.error) continue;
        msgs.push({
          role: h.role === "user" ? "user" : "assistant",
          content: h.role === "user" ? h.content : `[${h.sender}]: ${h.content}`
        });
      }
      return msgs;
    };

    if (group.mode === "a2a") {
      // A2A Relay: start with first target, then follow @mentions up to 4 hops
      let currentAgent = targets[0];
      const maxHops = 4;
      for (let hop = 0; hop < maxHops && currentAgent; hop++) {
        const res = await window.rqApi.chatWithAgent(currentAgent, buildTranscript(currentAgent));
        const replyText = res.ok ? res.content : `Error: ${res.error}`;
        group.history.push(
          res.ok
            ? { role: "assistant", sender: currentAgent.name, content: replyText, latencyMs: res.latencyMs, ts: Date.now() }
            : { role: "assistant", sender: currentAgent.name, content: replyText, error: true, ts: Date.now() }
        );
        await persist();
        renderGroupWorkspace(toolbar, body);
        if (!res.ok) break;
        const nextAgent = allMembers.find(
          (m) => m.id !== currentAgent.id && replyText.toLowerCase().includes("@" + m.name.toLowerCase())
        );
        currentAgent = nextAgent || null;
      }
    } else if (group.mode === "review") {
      for (const ag of targets) {
        const res = await window.rqApi.chatWithAgent(ag, buildTranscript(ag));
        group.history.push(
          res.ok
            ? { role: "assistant", sender: ag.name, content: res.content, latencyMs: res.latencyMs, ts: Date.now() }
            : { role: "assistant", sender: ag.name, content: `Error: ${res.error}`, error: true, ts: Date.now() }
        );
        await persist();
        renderGroupWorkspace(toolbar, body);
      }
    } else {
      const results = await Promise.all(
        targets.map(async (ag) => ({
          ag,
          res: await window.rqApi.chatWithAgent(ag, buildTranscript(ag))
        }))
      );
      for (const { ag, res } of results) {
        group.history.push(
          res.ok
            ? { role: "assistant", sender: ag.name, content: res.content, latencyMs: res.latencyMs, ts: Date.now() }
            : { role: "assistant", sender: ag.name, content: `Error: ${res.error}`, error: true, ts: Date.now() }
        );
      }
      await persist();
    }

    busySending = false;
    renderGroupWorkspace(toolbar, body);
  };

  document.getElementById("group-send-btn").onclick = sendGroupMessage;
  document.getElementById("group-input").onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") sendGroupMessage();
  };
  document.getElementById("btn-grp-clear").onclick = async () => {
    group.history = [];
    await persist();
    renderGroupWorkspace(toolbar, body);
  };
  document.getElementById("btn-grp-export").onclick = async () => {
    const md = `# ${group.name}\n\n` +
      group.history.map((m) => `### ${m.sender || m.role}\n\n${m.content}\n`).join("\n");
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
}

function renderProxiesWorkspace(toolbar, body) {
  toolbar.innerHTML = `<div class="toolbar-left"><span class="toolbar-title">${escapeHtml(t("navProxies"))}</span></div>`;
  const pools = Array.isArray(appState.proxyPools) ? appState.proxyPools : [];

  body.innerHTML = `
    <div class="panel-scroll">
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
            <button class="btn small" data-edit-acct="${escapeHtml(a.id)}" type="button">${escapeHtml(t("edit"))}</button>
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

  body.querySelectorAll("[data-edit-acct]").forEach((btn) => {
    btn.onclick = () => {
      const acct = appState.accounts.find((a) => a.id === btn.dataset.editAcct);
      if (acct) showAccountModal(acct);
    };
  });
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
        <div class="item-title">Multi Account AI v1.0.0</div>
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
    if (res.ok) {
      out.textContent = `Versi saat ini: v${res.currentVersion} · Rilis terbaru: v${res.latestVersion || "?"} (${res.releaseUrl})`;
    } else {
      out.textContent = `Gagal memeriksa pembaruan: ${res.error}`;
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
        if (!url) return;

        if (isEdit) {
          existing.name = name;
          existing.provider = presetEl.value;
          existing.url = url;
          existing.proxy = proxy;
          existing.quotaRemaining = quotaVal;
          existing.resetNote = resetNote;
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

function showAgentModal(existing) {
  const isEdit = Boolean(existing);
  openModal(
    `
    <h3>${escapeHtml(isEdit ? t("edit") : t("addAgent"))}</h3>
    <div class="form-group">
      <label>${escapeHtml(t("agentName"))}</label>
      <input type="text" id="m-ag-name" value="${escapeHtml(existing?.name || "")}" placeholder="e.g. DeepSeek Coder" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("baseUrl"))}</label>
      <input type="url" id="m-ag-url" value="${escapeHtml(existing?.baseUrl || "https://api.openai.com/v1")}" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("apiKey"))}</label>
      <input type="password" id="m-ag-key" value="${escapeHtml(existing?.apiKey || "")}" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("modelName"))}</label>
      <input type="text" id="m-ag-model" value="${escapeHtml(existing?.model || "gpt-4o-mini")}" />
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("systemPrompt"))}</label>
      <textarea id="m-ag-sys" rows="3">${escapeHtml(existing?.systemPrompt || "")}</textarea>
    </div>
    <div class="modal-actions">
      <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
      <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
    </div>
  `,
    () => {
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-save").onclick = async () => {
        const name = document.getElementById("m-ag-name").value.trim();
        const baseUrl = document.getElementById("m-ag-url").value.trim();
        const apiKey = document.getElementById("m-ag-key").value.trim();
        const model = document.getElementById("m-ag-model").value.trim();
        const systemPrompt = document.getElementById("m-ag-sys").value.trim();
        if (!name || !baseUrl || !model) return;

        if (isEdit) {
          Object.assign(existing, { name, baseUrl, apiKey, model, systemPrompt });
        } else {
          const item = { id: uid("ag"), name, baseUrl, apiKey, model, systemPrompt, history: [] };
          appState.agents.push(item);
          selectedAgentId = item.id;
        }
        await persist();
        closeModal();
        renderAll();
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
      <input type="text" id="m-grp-name" value="${escapeHtml(existing?.name || "")}" placeholder="e.g. Tim Riset AI" />
    </div>
    <div class="form-group">
      <label>Mode</label>
      <select id="m-grp-mode">
        <option value="parallel" ${existing?.mode === "parallel" || !existing?.mode ? "selected" : ""}>${escapeHtml(t("groupModeParallel"))}</option>
        <option value="review" ${existing?.mode === "review" ? "selected" : ""}>${escapeHtml(t("groupModeReview"))}</option>
        <option value="a2a" ${existing?.mode === "a2a" ? "selected" : ""}>${escapeHtml(t("groupModeA2A"))}</option>
      </select>
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("groupMembers"))}</label>
      <div class="checkbox-list">
        ${appState.agents.length === 0
          ? `<div class="item-sub">${escapeHtml(t("noAgentSelected"))}</div>`
          : appState.agents
              .map(
                (ag) => `
            <label class="checkbox-item">
              <input type="checkbox" class="m-grp-member" value="${escapeHtml(ag.id)}" ${selectedIds.has(ag.id) ? "checked" : ""} />
              <span>${escapeHtml(ag.name)} (${escapeHtml(ag.model)})</span>
            </label>`
              )
              .join("")}
      </div>
    </div>
    <div class="form-group">
      <label>${escapeHtml(t("sharedContext"))}</label>
      <textarea id="m-grp-ctx" rows="3">${escapeHtml(existing?.sharedContext || "")}</textarea>
    </div>
    <div class="modal-actions">
      <button class="btn" id="m-cancel" type="button">${escapeHtml(t("cancel"))}</button>
      <button class="btn primary" id="m-save" type="button">${escapeHtml(t("save"))}</button>
    </div>
  `,
    () => {
      document.getElementById("m-cancel").onclick = closeModal;
      document.getElementById("m-save").onclick = async () => {
        const name = document.getElementById("m-grp-name").value.trim();
        const mode = document.getElementById("m-grp-mode").value;
        const sharedContext = document.getElementById("m-grp-ctx").value.trim();
        const memberIds = Array.from(document.querySelectorAll(".m-grp-member:checked")).map((c) => c.value);
        if (!name) return;

        if (isEdit) {
          Object.assign(existing, { name, mode, sharedContext, memberIds });
        } else {
          const item = { id: uid("grp"), name, mode, sharedContext, memberIds, history: [] };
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
  else if (activeTab === "agents") renderAgentWorkspace(toolbar, body);
  else if (activeTab === "groups") renderGroupWorkspace(toolbar, body);
  else if (activeTab === "proxies") renderProxiesWorkspace(toolbar, body);
  else if (activeTab === "settings") renderSettingsWorkspace(toolbar, body);
}

function renderAll() {
  renderNav();
  renderSidebar();
  renderWorkspace();
}

async function init() {
  appState = await window.rqApi.getStore();
  applyTheme();
  selectedAccountId = appState.accounts[0]?.id || null;
  selectedAgentId = appState.agents[0]?.id || null;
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
