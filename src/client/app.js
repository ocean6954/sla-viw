const app = document.getElementById("app");
const loading = document.getElementById("loading");

function showError(message, retryFn) {
  app.innerHTML = `
    <div class="error">
      ${message}
      ${retryFn ? `<button onclick="(${retryFn.toString()})()">Retry</button>` : ""}
    </div>
  `;
}

async function fetchJSON(url) {
  loading.style.display = "block";
  try {
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    loading.style.display = "none";
  }
}

function formatTimestamp(ts) {
  return new Date(Number(ts) * 1000).toLocaleString("ja-JP");
}

const GROUP_RULES = [
  { key: "report", prefix: "report_", label: "Report" },
  { key: "pj", prefix: "pj_", label: "Project" },
  { key: "notify", prefix: "notify", label: "Notify" },
  { key: "rss", prefix: "rss-", label: "RSS" },
  { key: "case", pattern: /^\d{4}_/, label: "Case" },
];

function getGroup(name) {
  for (const rule of GROUP_RULES) {
    if (rule.prefix && name.startsWith(rule.prefix)) return rule.key;
    if (rule.pattern && rule.pattern.test(name)) return rule.key;
  }
  return "other";
}

function getGroupLabel(key) {
  const rule = GROUP_RULES.find((r) => r.key === key);
  return rule ? rule.label : "Other";
}

let _allChannels = [];

async function showChannels(filterGroup) {
  if (_allChannels.length === 0) {
    try {
      _allChannels = await fetchJSON("/api/slack/channels");
    } catch (e) {
      showError(`チャンネル一覧の取得に失敗しました: ${e.message}`, showChannels);
      return;
    }
  }

  // グループ集計
  const groupCounts = {};
  _allChannels.forEach((ch) => {
    const g = getGroup(ch.name);
    groupCounts[g] = (groupCounts[g] || 0) + 1;
  });

  const filtered = filterGroup
    ? _allChannels.filter((ch) => getGroup(ch.name) === filterGroup)
    : _allChannels;

  // グループごとにソート
  const grouped = {};
  filtered.forEach((ch) => {
    const g = getGroup(ch.name);
    if (!grouped[g]) grouped[g] = [];
    grouped[g].push(ch);
  });

  const groupOrder = [...GROUP_RULES.map((r) => r.key), "other"];

  app.innerHTML = `
    <div class="filter-bar">
      <button class="filter-btn ${!filterGroup ? "active" : ""}" onclick="showChannels()">
        All (${_allChannels.length})
      </button>
      ${groupOrder.filter((k) => groupCounts[k]).map((k) => `
        <button class="filter-btn ${filterGroup === '${k}' ? 'active' : ''}"
          onclick="showChannels('${k}')">
          ${getGroupLabel(k)} (${groupCounts[k]})
        </button>
      `).join("")}
    </div>
    <ul class="channel-list">
      ${groupOrder.filter((k) => grouped[k]).map((k) => `
        <div class="group-header">${getGroupLabel(k)}</div>
        ${grouped[k].map((ch) => `
          <li onclick="showHistory('${ch.id}', '${ch.name}')">
            # ${ch.name}
            <span style="color:#616061; font-size:12px; margin-left:8px;">
              ${ch.num_members ?? "?"} members
            </span>
          </li>
        `).join("")}
      `).join("")}
    </ul>
  `;
}

function resolveUser(userId, users) {
  const u = users[userId];
  if (!u) return { name: userId ?? "bot", avatar: "" };
  return { name: u.displayName, avatar: u.avatar };
}

async function showHistory(channelId, channelName, oldest, latest) {
  let url = `/api/slack/channels/${channelId}/history`;
  const params = new URLSearchParams();
  if (oldest) params.set("oldest", oldest);
  if (latest) params.set("latest", latest);
  if (params.toString()) url += `?${params}`;

  let data;
  try {
    data = await fetchJSON(url);
  } catch (e) {
    showError(`履歴の取得に失敗しました: ${e.message}`, () => showHistory(channelId, channelName));
    return;
  }
  const users = data.users ?? {};
  window._currentChannelId = channelId;
  window._currentChannelName = channelName;
  window._currentUsers = users;
  window._currentData = data;

  const messages = data.messages.slice().reverse();

  app.innerHTML = `
    <button class="back-btn" onclick="showChannels()">← Back</button>
    <h2 style="color:#fff; margin-bottom:16px;"># ${channelName}</h2>
    <div style="display:flex; gap:12px; align-items:center; margin-bottom:12px; flex-wrap:wrap;">
      <label style="color:#616061; font-size:13px;">From
        <input type="date" id="date-oldest" value="${oldest || ""}" style="background:#2c2d30; color:#d1d2d3; border:1px solid #616061; padding:4px 8px; border-radius:4px;" />
      </label>
      <label style="color:#616061; font-size:13px;">To
        <input type="date" id="date-latest" value="${latest || ""}" style="background:#2c2d30; color:#d1d2d3; border:1px solid #616061; padding:4px 8px; border-radius:4px;" />
      </label>
      <button class="back-btn" onclick="applyDateFilter()" style="margin-bottom:0;">Filter</button>
      <button class="back-btn" onclick="downloadJSON()" style="margin-bottom:0;">Download JSON</button>
    </div>
    <div style="margin-bottom:16px;">
      <input type="text" id="search-input" placeholder="Search messages..."
        oninput="filterMessages()"
        style="width:100%; background:#2c2d30; color:#d1d2d3; border:1px solid #616061; padding:8px 12px; border-radius:4px; font-size:14px;" />
    </div>
    <div id="messages">
      ${renderMessages(messages, users)}
    </div>
  `;
}

function renderMessages(messages, users) {
  return messages.map((msg) => {
    const { name, avatar } = resolveUser(msg.user, users);
    const threadInfo = msg.reply_count
      ? `<div class="thread-badge" onclick="toggleThread(this, '${msg.thread_ts || msg.ts}')">${msg.reply_count} replies</div>`
      : "";
    return `
      <div class="message" data-ts="${msg.ts}" data-text="${(msg.text ?? "").replace(/"/g, "&quot;")}">
        <span class="user">
          ${avatar ? `<img src="${avatar}" alt="" />` : ""}
          ${name}
        </span>
        <span class="time">${formatTimestamp(msg.ts)}</span>
        <p style="margin-top:4px;">${msg.text ?? ""}</p>
        ${threadInfo}
      </div>
    `;
  }).join("");
}

function filterMessages() {
  const query = document.getElementById("search-input").value.toLowerCase();
  const messageEls = document.querySelectorAll("#messages > .message");
  messageEls.forEach((el) => {
    const text = (el.getAttribute("data-text") || "").toLowerCase();
    el.style.display = text.includes(query) ? "" : "none";
  });
}

function downloadJSON() {
  const data = window._currentData;
  if (!data) return;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${window._currentChannelName}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function applyDateFilter() {
  const oldest = document.getElementById("date-oldest").value || undefined;
  const latest = document.getElementById("date-latest").value || undefined;
  showHistory(window._currentChannelId, window._currentChannelName, oldest, latest);
}

async function toggleThread(badge, threadTs) {
  const messageEl = badge.closest(".message");
  const existing = messageEl.querySelector(".thread-panel");
  if (existing) {
    existing.remove();
    badge.style.fontWeight = "normal";
    return;
  }

  badge.textContent = "Loading...";
  try {
    const data = await fetchJSON(
      `/api/slack/channels/${window._currentChannelId}/threads/${threadTs}`
    );
    // スレッド内ユーザーもマージ
    const users = { ...window._currentUsers, ...data.users };

    const panel = document.createElement("div");
    panel.className = "thread-panel";
    panel.innerHTML = data.replies.map((msg) => {
      const { name, avatar } = resolveUser(msg.user, users);
      return `
        <div class="message">
          <span class="user">
            ${avatar ? `<img src="${avatar}" alt="" />` : ""}
            ${name}
          </span>
          <span class="time">${formatTimestamp(msg.ts)}</span>
          <p style="margin-top:4px;">${msg.text ?? ""}</p>
        </div>
      `;
    }).join("");

    messageEl.appendChild(panel);
    badge.textContent = `${data.replies.length} replies ▼`;
    badge.style.fontWeight = "bold";
  } catch (e) {
    badge.textContent = `Error: ${e.message}`;
  }
}

showChannels();
