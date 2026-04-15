import {
  initAppTheme,
  toggleAppTheme,
  updateAppThemeButton
} from "./appTheme.js";
import {
  ACTIVE_CHAT_ID,
  THEME_PRESETS,
  applyPresetById,
  getCustomColors,
  getStoredPresetId,
  initChatTheme,
  presetSwatchColor,
  resetCustomColorsToDefault,
  setCustomColors,
  setStoredPresetId
} from "./chatTheme.js";
import { runWithThemeAnimation } from "./themeTransition.js";
import { initAuth, getCurrentUser, logout } from "./auth.js";

/** API base URL - empty means same origin (proxied via nginx in production) */
const API_BASE = "";

const layout = document.getElementById("layout");
const feed = document.getElementById("feed");
const feedSkeleton = document.getElementById("feed-skeleton");
const feedEmpty = document.getElementById("feed-empty");
const feedPane = document.getElementById("feed-pane");
const composer = document.getElementById("composer");
const messageInput = document.getElementById("message");
const lastMessage = document.getElementById("last-message");
const lastTime = document.getElementById("last-time");
const btnBack = document.getElementById("btn-back");
const chatGeneral = document.getElementById("chat-general");
const btnMyNode = document.getElementById("btn-my-node");
const dialogMyNode = document.getElementById("dialog-my-node");
const dialogMyNodeClose = document.getElementById("dialog-my-node-close");
const btnAppTheme = document.getElementById("btn-app-theme");
const btnChatTheme = document.getElementById("btn-chat-theme");
const dialogChatTheme = document.getElementById("dialog-chat-theme");
const dialogChatThemeClose = document.getElementById("dialog-chat-theme-close");
const themeGrid = document.getElementById("theme-grid");
const themeCustomPanel = document.getElementById("theme-custom-panel");
const themeCustomReset = document.getElementById("theme-custom-reset");

// Search elements
const searchInput = document.querySelector(".search");
const searchResults = document.getElementById("search-results");

/* Порог как в apps/web/src/layoutBreakpoint.ts (мобильный ≤904px) */
const mqMobile = window.matchMedia("(max-width: 904px)");

// Initialize auth first - will show registration if needed
const currentUser = initAuth();

// Update UI with user info if logged in
if (currentUser) {
  updateUserUI(currentUser);
}

initAppTheme();
updateAppThemeButton(btnAppTheme);
initChatTheme();
/* Переходы цветов :root только после первого кадра — без «проигрыша» при загрузке */
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.documentElement.classList.add("nodum-theme-ready");
  });
});

if (btnAppTheme) {
  btnAppTheme.addEventListener("click", () => {
    runWithThemeAnimation(() => {
      toggleAppTheme();
      updateAppThemeButton(btnAppTheme);
      applyPresetById(getStoredPresetId(ACTIVE_CHAT_ID));
    });
  });
}

function syncCustomColorInputs() {
  if (!themeCustomPanel) return;
  const colors = getCustomColors();
  themeCustomPanel.querySelectorAll("[data-custom-key]").forEach((el) => {
    const key = el.dataset.customKey;
    if (key && key in colors && "value" in el) {
      el.value = colors[key];
    }
  });
}

function setCustomPanelVisible(show) {
  if (!themeCustomPanel) return;
  themeCustomPanel.hidden = !show;
}

function renderThemeGrid() {
  if (!themeGrid) return;
  const current = getStoredPresetId(ACTIVE_CHAT_ID);
  themeGrid.innerHTML = "";
  for (const p of THEME_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "theme-preset" + (p.id === current ? " is-active" : "");
    btn.dataset.preset = p.id;
    const ring = document.createElement("span");
    ring.className = "theme-preset__ring";
    ring.style.background = presetSwatchColor(p);
    const name = document.createElement("span");
    name.className = "theme-preset__name";
    name.textContent = p.name;
    btn.appendChild(ring);
    btn.appendChild(name);
    btn.addEventListener("click", () => {
      runWithThemeAnimation(() => {
        setStoredPresetId(ACTIVE_CHAT_ID, p.id);
        applyPresetById(p.id);
        themeGrid.querySelectorAll(".theme-preset").forEach((el) => {
          el.classList.toggle("is-active", el.dataset.preset === p.id);
        });
        setCustomPanelVisible(p.id === "custom");
        syncCustomColorInputs();
        if (p.id !== "custom") {
          dialogChatTheme?.close();
        }
      });
    });
    themeGrid.appendChild(btn);
  }
  setCustomPanelVisible(current === "custom");
  syncCustomColorInputs();
}

if (themeCustomPanel) {
  themeCustomPanel.addEventListener("input", (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.dataset.customKey) return;
    const key = t.dataset.customKey;
    setCustomColors({ [key]: t.value });
    /* Без View Transition: при перетаскивании цвета иначе сотни переходов */
    applyPresetById("custom");
  });
}

if (themeCustomReset) {
  themeCustomReset.addEventListener("click", () => {
    runWithThemeAnimation(() => {
      resetCustomColorsToDefault();
      applyPresetById("custom");
      syncCustomColorInputs();
    });
  });
}

if (btnChatTheme && dialogChatTheme) {
  btnChatTheme.addEventListener("click", () => {
    renderThemeGrid();
    dialogChatTheme.showModal();
  });
}
if (dialogChatThemeClose && dialogChatTheme) {
  dialogChatThemeClose.addEventListener("click", () => dialogChatTheme.close());
}
if (dialogChatTheme) {
  dialogChatTheme.addEventListener("click", (e) => {
    if (e.target === dialogChatTheme) dialogChatTheme.close();
  });
}

if (btnMyNode && dialogMyNode) {
  btnMyNode.addEventListener("click", () => dialogMyNode.showModal());
}
if (dialogMyNodeClose && dialogMyNode) {
  dialogMyNodeClose.addEventListener("click", () => dialogMyNode.close());
}
if (dialogMyNode) {
  dialogMyNode.addEventListener("click", (e) => {
    if (e.target === dialogMyNode) dialogMyNode.close();
  });
}

// Update UI with user information
function updateUserUI(user) {
  if (!user) return;
  
  // Update button text
  if (btnMyNode) {
    btnMyNode.textContent = user.firstName || "Моя Нода";
  }

  // Update "My Node" dialog with user info
  const nodeSections = dialogMyNode?.querySelector(".node-sections");
  if (nodeSections) {
    // Add user profile section at the top
    const existingProfile = nodeSections.querySelector(".node-user-profile");
    if (existingProfile) {
      existingProfile.remove();
    }

    const profileSection = document.createElement("li");
    profileSection.className = "node-user-profile";
    profileSection.style.cssText = `
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 16px;
      background: var(--node-map-bg, rgba(13,20,33,0.6));
      border-radius: 16px;
      margin-bottom: 16px;
    `;

    const avatar = user.avatar
      ? `<img src="${user.avatar}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;">`
      : `<div style="width:56px;height:56px;border-radius:50%;background:var(--accent,#34d399);display:flex;align-items:center;justify-content:center;font-size:24px;color:#0b1220;font-weight:600;">${user.firstName[0]}</div>`;

    profileSection.innerHTML = `
      ${avatar}
      <div style="flex:1;min-width:0;">
        <div style="font-weight:600;font-size:16px;color:var(--text-primary,#f1f5f9);">${user.firstName} ${user.lastName || ""}</div>
        <div style="font-size:14px;color:var(--accent,#34d399);margin-top:2px;">@${user.username}</div>
        <div style="font-size:12px;color:var(--text-tertiary,#64748b);margin-top:4px;">${user.phone}</div>
      </div>
      <button id="btn-logout" style="padding:8px 16px;border-radius:10px;border:1px solid rgba(255,100,100,0.3);background:rgba(255,100,100,0.1);color:#ff6464;cursor:pointer;font-size:13px;font-weight:500;">Выйти</button>
    `;

    nodeSections.insertBefore(profileSection, nodeSections.firstChild);

    // Add logout handler
    document.getElementById("btn-logout")?.addEventListener("click", () => {
      logout();
    });
  }
}

function setMobileView(view) {
  if (!mqMobile.matches) return;
  layout.dataset.view = view;
}

function openDialog() {
  setMobileView("dialog");
}

function openSidebar() {
  setMobileView("sidebar");
}

chatGeneral.addEventListener("click", () => {
  openDialog();
});

chatGeneral.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    openDialog();
  }
});

btnBack.addEventListener("click", () => {
  openSidebar();
});

mqMobile.addEventListener("change", () => {
  if (mqMobile.matches) {
    layout.dataset.view = layout.dataset.view || "sidebar";
  } else {
    layout.removeAttribute("data-view");
  }
});

if (mqMobile.matches) {
  layout.dataset.view = layout.dataset.view || "sidebar";
}

/** @param {'loading' | 'empty' | 'messages'} state */
function setFeedState(state) {
  const loading = state === "loading";
  const empty = state === "empty";
  const messages = state === "messages";
  feedSkeleton.hidden = !loading;
  feed.hidden = !messages;
  feedEmpty.hidden = !empty;
  if (feedPane) feedPane.dataset.state = state;
}

/** @param {{ id: string, text: string, createdAt: string, role: 'me' | 'assistant' }} item */
function mapApiToUi(item) {
  return {
    id: item.id,
    text: item.text,
    createdAt: item.createdAt,
    role: item.sender === "user" ? "me" : "assistant"
  };
}

function renderMessages(items) {
  feed.innerHTML = "";
  for (const item of items) {
    const li = document.createElement("li");
    li.className = "message";
    if (item.role === "me") {
      li.classList.add("self");
    } else {
      li.classList.add("message--assistant");
    }

    const body = document.createElement("div");
    body.className = "message-body";
    body.textContent = item.text;
    li.appendChild(body);

    const time = document.createElement("time");
    time.dateTime = item.createdAt;
    time.textContent = new Date(item.createdAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });
    li.appendChild(time);

    feed.appendChild(li);
  }
  feed.scrollTop = feed.scrollHeight;
}

function updateSidebarPreview(latest) {
  if (!latest) {
    lastMessage.textContent = "Нет сообщений";
    lastTime.textContent = "—";
    return;
  }
  const preview =
    latest.text.length > 42 ? `${latest.text.slice(0, 40)}…` : latest.text;
  lastMessage.textContent = preview;
  lastTime.textContent = new Date(latest.createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });
}

async function loadMessages() {
  setFeedState("loading");
  feedEmpty.querySelector(".feed-empty-title").textContent = "Нет сообщений";
  feedEmpty.querySelector(".feed-empty-hint").textContent =
    "Напишите первое сообщение ниже";

  const url = `${API_BASE}/api/v1/messages`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const apiItems = data.items ?? [];

    // Map API items to UI format
    const items = apiItems.map(mapApiToUi);

    if (items.length === 0) {
      setFeedState("empty");
      updateSidebarPreview(null);
      return;
    }

    renderMessages(items);
    setFeedState("messages");

    const latest = items[items.length - 1];
    updateSidebarPreview(latest);
  } catch (err) {
    console.error("Failed to load messages:", err);
    setFeedState("empty");
    updateSidebarPreview(null);
    // Show error hint
    feedEmpty.querySelector(".feed-empty-title").textContent = "Ошибка загрузки";
    feedEmpty.querySelector(".feed-empty-hint").textContent = 
      "Не удалось загрузить сообщения. Проверьте соединение.";
  }
}

composer.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text) return;

  // Get current user for sender identification
  const user = getCurrentUser();
  if (!user) {
    alert("Необходимо авторизоваться");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId: "general", text, senderId: user.id })
    });
    if (!res.ok) {
      const err = await res.text().catch(() => res.status);
      console.error("POST /messages", res.status, err);
      alert(`Не удалось отправить (${res.status}). Попробуйте позже.`);
      return;
    }
  } catch (e) {
    console.error(e);
    alert("Нет связи с сервером. Проверьте подключение к интернету.");
    return;
  }

  messageInput.value = "";
  await loadMessages();
  if (mqMobile.matches) openDialog();
});

// User search functionality
let searchTimeout = null;

if (searchInput) {
  searchInput.addEventListener("input", (e) => {
    const query = e.target.value.trim();
    
    // Clear previous timeout
    if (searchTimeout) {
      clearTimeout(searchTimeout);
    }
    
    if (query.length < 3) {
      hideSearchResults();
      return;
    }
    
    // Debounce search
    searchTimeout = setTimeout(() => {
      searchUsers(query);
    }, 300);
  });
  
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideSearchResults();
      searchInput.value = "";
    }
  });
}

async function searchUsers(query) {
  try {
    const res = await fetch(`${API_BASE}/api/v1/users/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    renderSearchResults(data.users || []);
  } catch (err) {
    console.error("Search failed:", err);
    hideSearchResults();
  }
}

function renderSearchResults(users) {
  if (!searchResults) return;
  
  if (users.length === 0) {
    searchResults.innerHTML = `
      <div class="search-empty">
        <span>Ничего не найдено</span>
      </div>
    `;
    searchResults.hidden = false;
    return;
  }
  
  searchResults.innerHTML = users.map(user => `
    <div class="search-result-item" data-user-id="${user.id}">
      <div class="search-result-avatar">
        ${user.avatar 
          ? `<img src="${user.avatar}" alt="">`
          : `<span>${user.firstName[0]}</span>`
        }
      </div>
      <div class="search-result-info">
        <div class="search-result-name">${user.firstName} ${user.lastName || ''}</div>
        <div class="search-result-username">@${user.username}</div>
      </div>
    </div>
  `).join('');
  
  searchResults.hidden = false;
  
  // Add click handlers
  searchResults.querySelectorAll('.search-result-item').forEach(item => {
    item.addEventListener('click', () => {
      const userId = item.dataset.userId;
      startChat(userId);
    });
  });
}

function hideSearchResults() {
  if (searchResults) {
    searchResults.hidden = true;
    searchResults.innerHTML = '';
  }
}

function startChat(userId) {
  // For now, just hide search and show placeholder
  hideSearchResults();
  if (searchInput) searchInput.value = '';
  
  // TODO: Implement chat opening with selected user
  console.log('Starting chat with user:', userId);
}

// Close search results when clicking outside
document.addEventListener('click', (e) => {
  if (!searchInput?.contains(e.target) && !searchResults?.contains(e.target)) {
    hideSearchResults();
  }
});

// Load messages on startup
loadMessages().catch(() => {});
