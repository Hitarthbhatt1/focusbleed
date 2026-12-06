(() => {
  "use strict";

  const STORAGE_KEYS = {
    SESSIONS: "focusbleed_sessions_v1",
    SETTINGS: "focusbleed_settings_v1",
    ACTIVE: "focusbleed_active_v1"
  };

  const state = {
    settings: {
      taxMinutes: 15,
      autoTabDetect: false
    },
    active: {
      taskName: "",
      targetMinutes: 25,
      elapsedSeconds: 0,
      status: "idle", // "idle" | "running" | "paused"
      startedAt: null,
      leaks: []
    },
    sessions: [],
    clearConfirmArmed: false
  };

  let tickInterval = null;
  let toastTimeout = null;
  let clearArmTimeout = null;

  const els = {
    taxMinutesInput: document.getElementById("taxMinutesInput"),
    autoTabDetectToggle: document.getElementById("autoTabDetectToggle"),
    sessionStatusBadge: document.getElementById("sessionStatusBadge"),
    taskNameInput: document.getElementById("taskNameInput"),
    presetBtns: Array.from(document.querySelectorAll(".preset-btn")),
    timerDisplay: document.getElementById("timerDisplay"),
    timerProgressBar: document.getElementById("timerProgressBar"),
    liveElapsed: document.getElementById("liveElapsed"),
    liveSwitches: document.getElementById("liveSwitches"),
    liveTax: document.getElementById("liveTax"),
    liveNet: document.getElementById("liveNet"),
    startPauseBtn: document.getElementById("startPauseBtn"),
    completeSessionBtn: document.getElementById("completeSessionBtn"),
    resetSessionBtn: document.getElementById("resetSessionBtn"),
    leakDurationSelect: document.getElementById("leakDurationSelect"),
    leakNoteInput: document.getElementById("leakNoteInput"),
    leakBtns: Array.from(document.querySelectorAll(".leak-btn")),
    activeLeaksCount: document.getElementById("activeLeaksCount"),
    activeLeaksList: document.getElementById("activeLeaksList"),
    kpiBlocks: document.getElementById("kpiBlocks"),
    kpiGross: document.getElementById("kpiGross"),
    kpiBleed: document.getElementById("kpiBleed"),
    kpiNet: document.getElementById("kpiNet"),
    kpiEfficiency: document.getElementById("kpiEfficiency"),
    breakdownContainer: document.getElementById("breakdownContainer"),
    historyTableBody: document.getElementById("historyTableBody"),
    loadDemoBtn: document.getElementById("loadDemoBtn"),
    exportCsvBtn: document.getElementById("exportCsvBtn"),
    clearAllBtn: document.getElementById("clearAllBtn"),
    toastBanner: document.getElementById("toastBanner")
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message) {
    els.toastBanner.textContent = message;
    els.toastBanner.classList.add("visible");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      els.toastBanner.classList.remove("visible");
    }, 2800);
  }

  function formatDurationMinutes(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes));
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function computeMetrics(grossMinutes, leaks, taxPerSwitch) {
    const switches = leaks.length;
    const directBleed = leaks.reduce((sum, item) => sum + Number(item.minutes || 0), 0);
    const taxPenalty = switches * taxPerSwitch;
    const totalBleed = directBleed + taxPenalty;
    const netDeepWork = Math.max(0, grossMinutes - totalBleed);
    const efficiency = grossMinutes > 0
      ? Math.round((netDeepWork / grossMinutes) * 100)
      : 100;

    return {
      grossMinutes,
      switches,
      directBleed,
      taxPenalty,
      totalBleed,
      netDeepWork,
      efficiency
    };
  }

  function loadFromStorage() {
    try {
      const savedSettings = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || "null");
      if (savedSettings && typeof savedSettings === "object") {
        const parsedTax = Number(savedSettings.taxMinutes);
        if (Number.isFinite(parsedTax) && parsedTax >= 1 && parsedTax <= 45) {
          state.settings.taxMinutes = parsedTax;
        }
        state.settings.autoTabDetect = Boolean(savedSettings.autoTabDetect);
      }

      const savedSessions = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSIONS) || "[]");
      if (Array.isArray(savedSessions)) {
        state.sessions = savedSessions;
      }

      const savedActive = JSON.parse(localStorage.getItem(STORAGE_KEYS.ACTIVE) || "null");
      if (savedActive && typeof savedActive === "object") {
        state.active.taskName = typeof savedActive.taskName === "string" ? savedActive.taskName : "";
        state.active.targetMinutes = Number(savedActive.targetMinutes) || 25;
        state.active.elapsedSeconds = Math.max(0, Number(savedActive.elapsedSeconds) || 0);
        state.active.leaks = Array.isArray(savedActive.leaks) ? savedActive.leaks : [];
        state.active.startedAt = savedActive.startedAt || null;
        // Resume paused if browser closed mid-session so time doesn't jump unexpectedly
        state.active.status = savedActive.status === "running" ? "paused" : (savedActive.status || "idle");
      }
    } catch (_) {
      // Fall back cleanly if localStorage is unavailable or malformed
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    } catch (_) {}
  }

  function saveActive() {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE, JSON.stringify(state.active));
    } catch (_) {}
  }

  function saveSessions() {
    try {
      localStorage.setItem(STORAGE_KEYS.SESSIONS, JSON.stringify(state.sessions));
    } catch (_) {}
  }

  function startTicker() {
    stopTicker();
    tickInterval = setInterval(() => {
      if (state.active.status !== "running") return;
      state.active.elapsedSeconds += 1;
      saveActive();
      renderActiveSession();

      const targetSeconds = state.active.targetMinutes * 60;
      if (state.active.elapsedSeconds === targetSeconds) {
        showToast("Target block reached! Complete & save or keep extending.");
      }
    }, 1000);
  }

  function stopTicker() {
    if (tickInterval !== null) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  }

  function toggleStartPause() {
    if (state.active.status === "idle" || state.active.status === "paused") {
      if (!state.active.startedAt) {
        state.active.startedAt = new Date().toISOString();
      }
      state.active.status = "running";
      startTicker();
    } else if (state.active.status === "running") {
      state.active.status = "paused";
      stopTicker();
    }
    saveActive();
    renderActiveSession();
  }

  function logInterruption(category, customMinutes = null, customNote = null) {
    const minutes = customMinutes !== null
      ? Number(customMinutes)
      : Number(els.leakDurationSelect.value) || 3;
    const rawNote = customNote !== null ? customNote : els.leakNoteInput.value.trim();

    if (state.active.status === "idle") {
      state.active.startedAt = new Date().toISOString();
      state.active.status = "paused";
    }

    state.active.leaks.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category,
      minutes,
      note: rawNote,
      loggedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });

    if (customNote === null) {
      els.leakNoteInput.value = "";
    }

    saveActive();
    renderActiveSession();
    showToast(`Logged ${category} (+${minutes}m leak, +${state.settings.taxMinutes}m tax)`);
  }

  function completeAndSaveSession() {
    const elapsedMins = Math.max(1, Math.round(state.active.elapsedSeconds / 60));
    const metrics = computeMetrics(elapsedMins, state.active.leaks, state.settings.taxMinutes);
    const taskTitle = state.active.taskName.trim() || "Untitled Focus Block";

    const record = {
      id: `${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      taskName: taskTitle,
      targetMinutes: state.active.targetMinutes,
      grossMinutes: metrics.grossMinutes,
      switches: metrics.switches,
      directBleed: metrics.directBleed,
      taxPenalty: metrics.taxPenalty,
      totalBleed: metrics.totalBleed,
      netDeepWork: metrics.netDeepWork,
      efficiency: metrics.efficiency,
      leaks: [...state.active.leaks]
    };

    state.sessions.unshift(record);
    saveSessions();
    resetActiveSession(false);
    renderAnalytics();
    showToast(`Saved "${taskTitle}" (${formatDurationMinutes(metrics.netDeepWork)} net deep work)`);
  }

  function resetActiveSession(notify = true) {
    stopTicker();
    state.active = {
      taskName: "",
      targetMinutes: state.active.targetMinutes,
      elapsedSeconds: 0,
      status: "idle",
      startedAt: null,
      leaks: []
    };
    els.taskNameInput.value = "";
    saveActive();
    renderActiveSession();
    if (notify) {
      showToast("Active session discarded.");
    }
  }

  function renderActiveSession() {
    const { status, targetMinutes, elapsedSeconds, leaks } = state.active;
    const targetSeconds = targetMinutes * 60;
    const remaining = targetSeconds - elapsedSeconds;

    if (remaining >= 0) {
      els.timerDisplay.textContent = formatClock(remaining);
    } else {
      els.timerDisplay.textContent = `+${formatClock(Math.abs(remaining))}`;
    }

    const pct = targetSeconds > 0 ? Math.min(100, (elapsedSeconds / targetSeconds) * 100) : 0;
    els.timerProgressBar.style.width = `${pct.toFixed(1)}%`;

    els.sessionStatusBadge.className = "badge";
    if (status === "running") {
      els.sessionStatusBadge.classList.add("badge-running");
      els.sessionStatusBadge.textContent = "Focusing";
      els.startPauseBtn.textContent = "Pause Block";
    } else if (status === "paused") {
      els.sessionStatusBadge.classList.add("badge-paused");
      els.sessionStatusBadge.textContent = "Paused";
      els.startPauseBtn.textContent = "Resume Block";
    } else {
      els.sessionStatusBadge.classList.add("badge-idle");
      els.sessionStatusBadge.textContent = "Ready";
      els.startPauseBtn.textContent = "Start Focus Block";
    }

    const hasProgress = elapsedSeconds > 0 || leaks.length > 0;
    els.completeSessionBtn.disabled = !hasProgress;
    els.resetSessionBtn.disabled = !hasProgress;

    els.presetBtns.forEach((btn) => {
      const btnMins = Number(btn.dataset.minutes);
      btn.classList.toggle("active", btnMins === targetMinutes);
    });

    const elapsedMins = Math.floor(elapsedSeconds / 60);
    const live = computeMetrics(elapsedMins, leaks, state.settings.taxMinutes);
    els.liveElapsed.textContent = formatDurationMinutes(elapsedMins);
    els.liveSwitches.textContent = String(live.switches);
    els.liveTax.textContent = formatDurationMinutes(live.totalBleed);
    els.liveNet.textContent = formatDurationMinutes(live.netDeepWork);

    els.activeLeaksCount.textContent = `${leaks.length} logged`;
    if (leaks.length === 0) {
      els.activeLeaksList.innerHTML = `<li class="empty-state">No interruptions logged in this block yet.</li>`;
    } else {
      els.activeLeaksList.innerHTML = leaks
        .map((item) => {
          const notePart = item.note ? ` &mdash; ${escapeHtml(item.note)}` : "";
          return `
            <li>
              <span><strong>${escapeHtml(item.category)}</strong>${notePart}</span>
              <span class="text-danger">+${Number(item.minutes)}m (${escapeHtml(item.loggedAt)})</span>
            </li>
          `;
        })
        .join("");
    }
  }

  function renderAnalytics() {
    const sessions = state.sessions;
    const totalBlocks = sessions.length;
    const totalGross = sessions.reduce((s, r) => s + Number(r.grossMinutes || 0), 0);
    const totalBleed = sessions.reduce((s, r) => s + Number(r.totalBleed || 0), 0);
    const totalNet = sessions.reduce((s, r) => s + Number(r.netDeepWork || 0), 0);
    const avgEfficiency = totalGross > 0 ? Math.round((totalNet / totalGross) * 100) : 100;

    els.kpiBlocks.textContent = String(totalBlocks);
    els.kpiGross.textContent = formatDurationMinutes(totalGross);
    els.kpiBleed.textContent = formatDurationMinutes(totalBleed);
    els.kpiNet.textContent = formatDurationMinutes(totalNet);
    els.kpiEfficiency.textContent = `${avgEfficiency}%`;

    // Category breakdown across all saved sessions
    const categoryTotals = new Map();
    sessions.forEach((session) => {
      const sessionLeaks = Array.isArray(session.leaks) ? session.leaks : [];
      sessionLeaks.forEach((leak) => {
        const cat = leak.category || "Other";
        const cost = Number(leak.minutes || 0) + state.settings.taxMinutes;
        categoryTotals.set(cat, (categoryTotals.get(cat) || 0) + cost);
      });
    });

    if (categoryTotals.size === 0) {
      els.breakdownContainer.innerHTML = `<p class="empty-state">No recorded leaks across saved blocks yet.</p>`;
    } else {
      const sorted = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]);
      const maxVal = sorted[0][1] || 1;
      els.breakdownContainer.innerHTML = sorted
        .map(([cat, mins]) => {
          const widthPct = Math.max(6, Math.round((mins / maxVal) * 100));
          return `
            <div class="breakdown-row">
              <div class="breakdown-meta">
                <span>${escapeHtml(cat)}</span>
                <strong class="text-danger">${formatDurationMinutes(mins)} lost</strong>
              </div>
              <div class="breakdown-bar-track">
                <div class="breakdown-bar-fill" style="width: ${widthPct}%"></div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Session history table
    if (sessions.length === 0) {
      els.historyTableBody.innerHTML = `<tr><td colspan="8" class="empty-cell">No completed focus blocks yet.</td></tr>`;
    } else {
      els.historyTableBody.innerHTML = sessions
        .map((row) => {
          const effClass = row.efficiency >= 75 ? "text-success" : (row.efficiency < 50 ? "text-danger" : "");
          return `
            <tr>
              <td>${escapeHtml(row.date)}</td>
              <td class="task-col" title="${escapeHtml(row.taskName)}">${escapeHtml(row.taskName)}</td>
              <td>${formatDurationMinutes(row.grossMinutes)}</td>
              <td>${Number(row.switches)}</td>
              <td class="text-danger">${formatDurationMinutes(row.totalBleed)} (${row.directBleed}m + ${row.taxPenalty}m)</td>
              <td class="text-success">${formatDurationMinutes(row.netDeepWork)}</td>
              <td class="${effClass}"><strong>${Number(row.efficiency)}%</strong></td>
              <td>
                <button type="button" class="delete-row-btn" data-delete-id="${escapeHtml(row.id)}" title="Delete session" aria-label="Delete session">&times;</button>
              </td>
            </tr>
          `;
        })
        .join("");
    }
  }

  function exportSessionsCsv() {
    if (state.sessions.length === 0) {
      showToast("No saved sessions to export.");
      return;
    }

    const headers = [
      "Date",
      "Task",
      "Target Minutes",
      "Gross Minutes",
      "Context Switches",
      "Direct Distraction Minutes",
      "Attention Tax Minutes",
      "Total Bleed Minutes",
      "Net Deep Work Minutes",
      "Efficiency Percent"
    ];

    const escapeCsvField = (value) => {
      const str = String(value ?? "");
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = state.sessions.map((s) => [
      s.date,
      s.taskName,
      s.targetMinutes,
      s.grossMinutes,
      s.switches,
      s.directBleed,
      s.taxPenalty,
      s.totalBleed,
      s.netDeepWork,
      s.efficiency
    ].map(escapeCsvField).join(","));

    const csvContent = [headers.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `focusbleed-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("Exported FocusBleed CSV log.");
  }

  function loadDemoSessions() {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    const demoData = [
      {
        id: `demo-1-${Date.now()}`,
        date: today,
        taskName: "Implement CSV parser & schema validator",
        targetMinutes: 60,
        grossMinutes: 60,
        switches: 1,
        directBleed: 3,
        taxPenalty: state.settings.taxMinutes,
        totalBleed: 3 + state.settings.taxMinutes,
        netDeepWork: Math.max(0, 60 - (3 + state.settings.taxMinutes)),
        efficiency: Math.round((Math.max(0, 60 - (3 + state.settings.taxMinutes)) / 60) * 100),
        leaks: [{ id: "d1", category: "Chat / Email", minutes: 3, note: "Urgent Slack ping", loggedAt: "10:22" }]
      },
      {
        id: `demo-2-${Date.now()}`,
        date: today,
        taskName: "Write SQL indexing notes & benchmark queries",
        targetMinutes: 45,
        grossMinutes: 45,
        switches: 0,
        directBleed: 0,
        taxPenalty: 0,
        totalBleed: 0,
        netDeepWork: 45,
        efficiency: 100,
        leaks: []
      },
      {
        id: `demo-3-${Date.now()}`,
        date: yesterday,
        taskName: "Debug authentication token refresh flow",
        targetMinutes: 60,
        grossMinutes: 60,
        switches: 2,
        directBleed: 8,
        taxPenalty: state.settings.taxMinutes * 2,
        totalBleed: 8 + state.settings.taxMinutes * 2,
        netDeepWork: Math.max(0, 60 - (8 + state.settings.taxMinutes * 2)),
        efficiency: Math.round((Math.max(0, 60 - (8 + state.settings.taxMinutes * 2)) / 60) * 100),
        leaks: [
          { id: "d2", category: "Tab Drift", minutes: 5, note: "Checked release notes feed", loggedAt: "15:10" },
          { id: "d3", category: "Phone / Alerts", minutes: 3, note: "Delivery call", loggedAt: "15:41" }
        ]
      }
    ];

    state.sessions = [...demoData, ...state.sessions];
    saveSessions();
    renderAnalytics();
    showToast("Loaded 3 sample focus sessions.");
  }

  function bindEvents() {
    els.taxMinutesInput.addEventListener("change", () => {
      const val = Math.min(45, Math.max(1, Math.round(Number(els.taxMinutesInput.value) || 15)));
      els.taxMinutesInput.value = String(val);
      state.settings.taxMinutes = val;
      saveSettings();
      renderActiveSession();
      renderAnalytics();
    });

    els.autoTabDetectToggle.addEventListener("change", () => {
      state.settings.autoTabDetect = els.autoTabDetectToggle.checked;
      saveSettings();
      showToast(state.settings.autoTabDetect ? "Auto tab-switch detection enabled." : "Auto tab-switch detection disabled.");
    });

    els.taskNameInput.addEventListener("input", () => {
      state.active.taskName = els.taskNameInput.value;
      saveActive();
    });

    els.presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mins = Number(btn.dataset.minutes) || 25;
        state.active.targetMinutes = mins;
        saveActive();
        renderActiveSession();
      });
    });

    els.startPauseBtn.addEventListener("click", toggleStartPause);
    els.completeSessionBtn.addEventListener("click", completeAndSaveSession);
    els.resetSessionBtn.addEventListener("click", () => resetActiveSession(true));

    els.leakBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        logInterruption(btn.dataset.category || "Other");
      });
    });

    els.loadDemoBtn.addEventListener("click", loadDemoSessions);
    els.exportCsvBtn.addEventListener("click", exportSessionsCsv);

    els.clearAllBtn.addEventListener("click", () => {
      if (!state.clearConfirmArmed) {
        state.clearConfirmArmed = true;
        els.clearAllBtn.textContent = "Confirm Clear?";
        clearTimeout(clearArmTimeout);
        clearArmTimeout = setTimeout(() => {
          state.clearConfirmArmed = false;
          els.clearAllBtn.textContent = "Clear All";
        }, 3500);
        return;
      }

      state.clearConfirmArmed = false;
      els.clearAllBtn.textContent = "Clear All";
      state.sessions = [];
      saveSessions();
      renderAnalytics();
      showToast("All saved session logs cleared.");
    });

    els.historyTableBody.addEventListener("click", (event) => {
      const target = event.target.closest("[data-delete-id]");
      if (!target) return;
      const deleteId = target.getAttribute("data-delete-id");
      state.sessions = state.sessions.filter((item) => item.id !== deleteId);
      saveSessions();
      renderAnalytics();
      showToast("Session deleted.");
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && state.settings.autoTabDetect && state.active.status === "running") {
        logInterruption("Tab Drift", 1, "Auto-detected tab switch");
      }
    });

    document.addEventListener("keydown", (event) => {
      const activeTag = document.activeElement ? document.activeElement.tagName : "";
      if (activeTag === "INPUT" || activeTag === "SELECT" || activeTag === "TEXTAREA") {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        toggleStartPause();
      } else if (event.key === "i" || event.key === "I") {
        event.preventDefault();
        logInterruption("Other");
      }
    });
  }

  function init() {
    loadFromStorage();
    els.taxMinutesInput.value = String(state.settings.taxMinutes);
    els.autoTabDetectToggle.checked = state.settings.autoTabDetect;
    els.taskNameInput.value = state.active.taskName;
    bindEvents();
    renderActiveSession();
    renderAnalytics();
  }

  init();
})();
