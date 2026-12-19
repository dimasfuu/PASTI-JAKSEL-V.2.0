(function (global) {
  "use strict";

  var STORAGE_KEY = "pasti_jaksel_state_v1";
  var AUTH_KEY = "pasti_jaksel_auth_v1";
  var CHANNEL_NAME = "pasti_jaksel_sync_v1";

  var SERVICES = {
    A: {
      key: "A",
      name: "Perpustakaan Digital",
      shortName: "Perpustakaan Digital",
      desc: "Akses publikasi, tabel statistik, dan koleksi digital BPS secara terpadu."
    },
    B: {
      key: "B",
      name: "Konsultasi Statistik",
      shortName: "Konsultasi Statistik",
      desc: "Layanan konsultasi data, metodologi, dan analisis statistik bersama petugas."
    },
    C: {
      key: "C",
      name: "Rekomendasi Kegiatan Statistik",
      shortName: "Rekomendasi Statistik",
      desc: "Pengajuan dan pendampingan rekomendasi kegiatan statistik (Romantik BPS)."
    }
  };

  function getTodayKey(dateObj) {
    var d = dateObj || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function getQueueCycleKey(dateObj) {
    var d = dateObj ? new Date(dateObj.getTime()) : new Date();
    if (d.getHours() >= 17) {
      return getTodayKey(d) + "_1700";
    }
    d.setDate(d.getDate() - 1);
    return getTodayKey(d) + "_1700";
  }

  function createDefaultState() {
    return {
      date: getTodayKey(),
      cycleKey: getQueueCycleKey(),
      counters: { A: 0, B: 0, C: 0 },
      queue: [],
      currentTicketId: null,
      lastRecallAt: 0,
      loketName: "LOKET 1",
      loketSubtitle: "Pelayanan Statistik Terpadu",
      officerName: "Siti Rahmawati, S.ST. & Budi Santoso, S.ST.",
      officerRole: "Petugas Pelayanan Statistik Terpadu",
      todayOfficers: [],
      externalBaseUrl: "",
      promo: {
        mode: "slideshow",
        url: "",
        fileName: "",
        muted: true
      },
      printer: {
        paperWidth: "80mm",
        autoPrint: false
      },
      runningText:
        "Jam Pelayanan Operasional PST BPS Jakarta Selatan: Senin - Kamis 08.00 - 15.30 WIB, Jumat 08.00 - 16.00 WIB (Istirahat 12.00 - 13.00 WIB) • Antrian otomatis direset setiap hari pukul 17.00 WIB • Layanan Perpustakaan Digital, Konsultasi Statistik, dan Rekomendasi Kegiatan Statistik GRATIS & Bebas Pungutan."
    };
  }

  function mergeWithDefaults(raw) {
    var def = createDefaultState();
    if (!raw || typeof raw !== "object") return def;
    var merged = Object.assign({}, def, raw);
    merged.counters = Object.assign({}, def.counters, raw.counters || {});
    merged.promo = Object.assign({}, def.promo, raw.promo || {});
    merged.printer = Object.assign({}, def.printer, raw.printer || {});
    if (!Array.isArray(merged.queue)) merged.queue = [];
    if (!Array.isArray(merged.todayOfficers)) merged.todayOfficers = [];

    var legacyRunningText =
      "Selamat datang di PASTI JAKSEL - Pelayanan Anjungan Statistik Terpadu BPS Kota Administrasi Jakarta Selatan. Tersedia layanan Perpustakaan Digital, Konsultasi Statistik, dan Rekomendasi Kegiatan Statistik (Romantik). Semua layanan GRATIS dan bebas pungutan.";
    if (!merged.runningText || merged.runningText === legacyRunningText) {
      merged.runningText = def.runningText;
    }

    var currentCycle = getQueueCycleKey();
    var today = getTodayKey();
    if (merged.cycleKey !== currentCycle) {
      merged.date = today;
      merged.cycleKey = currentCycle;
      merged.counters = { A: 0, B: 0, C: 0 };
      merged.queue = [];
      merged.currentTicketId = null;
      merged.lastRecallAt = 0;
    }
    return merged;
  }

  function loadState() {
    try {
      var text = localStorage.getItem(STORAGE_KEY);
      if (!text) {
        var initial = createDefaultState();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
        return initial;
      }
      var parsed = JSON.parse(text);
      var normalized = mergeWithDefaults(parsed);
      if (parsed && parsed.cycleKey !== normalized.cycleKey) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch (e) {
      return createDefaultState();
    }
  }

  var channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
  var listeners = [];

  function notifyListeners(eventInfo) {
    var state = loadState();
    listeners.forEach(function (fn) {
      try {
        fn(state, eventInfo || { type: "STATE_SYNC" });
      } catch (err) {
        console.error("Subscriber error:", err);
      }
    });
  }

  function pushStateToServer(state) {
    if (typeof fetch !== "function" || !global.location || global.location.protocol === "file:") return;
    fetch("/api/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: state })
    }).catch(function () {});
  }

  function syncFromServer() {
    if (typeof fetch !== "function" || !global.location || global.location.protocol === "file:") {
      return Promise.resolve(loadState());
    }
    return fetch("/api/state")
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        if (data && data.state) {
          var normalized = mergeWithDefaults(data.state);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
          notifyListeners({ type: "SERVER_SYNC", ts: Date.now() });
          return normalized;
        }
        var currentLocal = loadState();
        pushStateToServer(currentLocal);
        return currentLocal;
      })
      .catch(function () {
        return loadState();
      });
  }

  function saveState(state, eventType, payload) {
    var normalized = mergeWithDefaults(state);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch (e) {
      console.error("Gagal menyimpan state ke localStorage:", e);
    }
    pushStateToServer(normalized);

    var msg = { type: eventType || "STATE_SYNC", payload: payload || null, ts: Date.now() };
    if (channel) {
      try {
        channel.postMessage(msg);
      } catch (err) {
        // Ignore channel post errors
      }
    }
    notifyListeners(msg);
    return normalized;
  }

  function broadcast(type, payload) {
    var msg = { type: type, payload: payload || null, ts: Date.now() };
    if (channel) {
      try {
        channel.postMessage(msg);
      } catch (err) {
        // Ignore
      }
    }
    return msg;
  }

  if (channel) {
    channel.addEventListener("message", function (ev) {
      var data = ev.data || { type: "STATE_SYNC" };
      notifyListeners(data);
    });
  }

  global.addEventListener("storage", function (ev) {
    if (ev.key === STORAGE_KEY) {
      notifyListeners({ type: "STORAGE_SYNC", ts: Date.now() });
    }
  });

  function formatTicketCode(serviceKey, num) {
    return serviceKey + "-" + String(num).padStart(3, "0");
  }

  function completeActiveTicketInState(state, targetStatus) {
    if (!state.currentTicketId) return;
    var now = Date.now();
    state.queue.forEach(function (t) {
      if (t.id === state.currentTicketId && t.status === "serving") {
        t.status = targetStatus || "completed";
        t.completedAt = now;
        t.durationSec = t.calledAt ? Math.max(0, Math.floor((now - t.calledAt) / 1000)) : 0;
      }
    });
    state.currentTicketId = null;
  }

  function issueTicket(serviceKey) {
    if (!SERVICES[serviceKey]) {
      throw new Error("Layanan tidak dikenal: " + serviceKey);
    }
    var state = loadState();
    var nextNum = (state.counters[serviceKey] || 0) + 1;
    state.counters[serviceKey] = nextNum;

    var waitingAhead = state.queue.filter(function (t) {
      return t.status === "waiting";
    }).length;

    var code = formatTicketCode(serviceKey, nextNum);
    var now = Date.now();
    var ticket = {
      id: code + "-" + now,
      code: code,
      service: serviceKey,
      serviceName: SERVICES[serviceKey].name,
      createdAt: now,
      calledAt: null,
      completedAt: null,
      status: "waiting",
      durationSec: 0
    };

    state.queue.push(ticket);
    var updated = saveState(state, "TICKET_ISSUED", { ticket: ticket });
    return {
      ticket: ticket,
      waitingAhead: waitingAhead,
      state: updated
    };
  }

  function callNext(serviceFilter) {
    var filter = serviceFilter || "ALL";
    var state = loadState();
    var nextTicket = state.queue.find(function (t) {
      if (t.status !== "waiting") return false;
      return filter === "ALL" ? true : t.service === filter;
    });
    if (!nextTicket) {
      return { called: null, state: state };
    }

    completeActiveTicketInState(state, "completed");

    var now = Date.now();
    nextTicket.status = "serving";
    nextTicket.calledAt = now;
    state.currentTicketId = nextTicket.id;
    state.lastRecallAt = now;

    var updated = saveState(state, "TICKET_CALLED", { ticket: nextTicket });
    return { called: nextTicket, state: updated };
  }

  function callSpecific(ticketId) {
    var state = loadState();
    var target = state.queue.find(function (t) {
      return t.id === ticketId && t.status === "waiting";
    });
    if (!target) {
      return { called: null, state: state };
    }

    completeActiveTicketInState(state, "completed");

    var now = Date.now();
    target.status = "serving";
    target.calledAt = now;
    state.currentTicketId = target.id;
    state.lastRecallAt = now;

    var updated = saveState(state, "TICKET_CALLED", { ticket: target });
    return { called: target, state: updated };
  }

  function recallCurrent() {
    var state = loadState();
    var current = getCurrentTicket(state);
    if (!current) return { recalled: null, state: state };
    state.lastRecallAt = Date.now();
    var updated = saveState(state, "TICKET_RECALLED", { ticket: current });
    return { recalled: current, state: updated };
  }

  function completeCurrent() {
    var state = loadState();
    if (!state.currentTicketId) return { completed: null, state: state };
    var current = getCurrentTicket(state);
    completeActiveTicketInState(state, "completed");
    var updated = saveState(state, "TICKET_COMPLETED", { ticket: current });
    return { completed: current, state: updated };
  }

  function skipCurrent() {
    var state = loadState();
    if (!state.currentTicketId) return { skipped: null, state: state };
    var current = getCurrentTicket(state);
    completeActiveTicketInState(state, "skipped");
    var updated = saveState(state, "TICKET_SKIPPED", { ticket: current });
    return { skipped: current, state: updated };
  }

  function updateSettings(partial) {
    var state = loadState();
    if (partial.officerName !== undefined) state.officerName = String(partial.officerName).trim() || "Petugas Pelayanan";
    if (partial.officerRole !== undefined) state.officerRole = String(partial.officerRole).trim() || "Petugas Pelayanan Statistik Terpadu";
    if (partial.loketName !== undefined) state.loketName = String(partial.loketName).trim() || "LOKET 1";
    if (partial.runningText !== undefined) state.runningText = String(partial.runningText).trim();
    if (partial.externalBaseUrl !== undefined) state.externalBaseUrl = String(partial.externalBaseUrl).trim().replace(/\/+$/, "");
    if (partial.promo) {
      state.promo = Object.assign({}, state.promo, partial.promo);
    }
    if (partial.printer) {
      state.printer = Object.assign({}, state.printer, partial.printer);
    }
    return saveState(state, "SETTINGS_UPDATED", partial);
  }

  function resetDailyQueue() {
    var state = loadState();
    state.date = getTodayKey();
    state.cycleKey = getQueueCycleKey();
    state.counters = { A: 0, B: 0, C: 0 };
    state.queue = [];
    state.currentTicketId = null;
    state.lastRecallAt = 0;
    return saveState(state, "QUEUE_RESET", null);
  }

  function getCurrentTicket(state) {
    var st = state || loadState();
    if (!st.currentTicketId) return null;
    return st.queue.find(function (t) {
      return t.id === st.currentTicketId;
    }) || null;
  }

  function getWaitingStats(state) {
    var st = state || loadState();
    var counts = { A: 0, B: 0, C: 0, total: 0 };
    st.queue.forEach(function (t) {
      if (t.status === "waiting") {
        counts[t.service] = (counts[t.service] || 0) + 1;
        counts.total += 1;
      }
    });
    return counts;
  }

  function getNextCodePreview(state, serviceKey) {
    var st = state || loadState();
    var nextNum = (st.counters[serviceKey] || 0) + 1;
    return formatTicketCode(serviceKey, nextNum);
  }

  function getExternalVisitorUrl(ticketCode, state) {
    var st = state || loadState();
    var base = (st.externalBaseUrl || "").trim().replace(/\/+$/, "");
    if (!base && global.location && global.location.origin && global.location.origin !== "null") {
      base = global.location.origin;
    }
    if (!base) base = "http://localhost:8080";
    var url = base + "/visitor.html";
    if (ticketCode) {
      url += "?ticket=" + encodeURIComponent(ticketCode);
    }
    return url;
  }

  function subscribe(fn) {
    if (typeof fn !== "function") return function () {};
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (item) {
        return item !== fn;
      });
    };
  }

  // IndexedDB helper for persistent local promo video storage
  var MEDIA_DB_NAME = "pasti_jaksel_media_db";
  var MEDIA_STORE = "videos";
  var PROMO_KEY = "promo_video";

  function openMediaDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error("IndexedDB tidak didukung di browser ini."));
        return;
      }
      var req = global.indexedDB.open(MEDIA_DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          db.createObjectStore(MEDIA_STORE);
        }
      };
      req.onsuccess = function (ev) {
        resolve(ev.target.result);
      };
      req.onerror = function () {
        reject(req.error || new Error("Gagal membuka IndexedDB"));
      };
    });
  }

  function savePromoVideo(file) {
    return openMediaDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(MEDIA_STORE, "readwrite");
        var store = tx.objectStore(MEDIA_STORE);
        var req = store.put(file, PROMO_KEY);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function getPromoVideo() {
    return openMediaDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(MEDIA_STORE, "readonly");
        var store = tx.objectStore(MEDIA_STORE);
        var req = store.get(PROMO_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () {
      return null;
    });
  }

  function clearPromoVideo() {
    return openMediaDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(MEDIA_STORE, "readwrite");
        var store = tx.objectStore(MEDIA_STORE);
        var req = store.delete(PROMO_KEY);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  // REST API client for SQLite backend
  function apiFetch(url, options) {
    return fetch(url, options).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          throw new Error((data && data.error) || "Terjadi kesalahan server (" + res.status + ")");
        }
        return data;
      });
    });
  }

  var PastiAPI = {
    getServerInfo: function () {
      return apiFetch("/api/server-info");
    },
    getState: function () {
      return apiFetch("/api/state");
    },
    saveState: function (state) {
      return apiFetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: state })
      });
    },
    getGuestbook: function (query) {
      var qs = query ? "?q=" + encodeURIComponent(query) : "";
      return apiFetch("/api/guestbook" + qs);
    },
    submitGuestbook: function (payload) {
      return apiFetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    deleteGuestbook: function (id) {
      return apiFetch("/api/guestbook/" + encodeURIComponent(id), {
        method: "DELETE"
      });
    },
    getIndicators: function (activeOnly) {
      var qs = activeOnly ? "?active=1" : "";
      return apiFetch("/api/indicators" + qs);
    },
    createIndicator: function (payload) {
      return apiFetch("/api/indicators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    updateIndicator: function (id, payload) {
      return apiFetch("/api/indicators/" + encodeURIComponent(id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    deleteIndicator: function (id) {
      return apiFetch("/api/indicators/" + encodeURIComponent(id), {
        method: "DELETE"
      });
    },
    getRatings: function () {
      return apiFetch("/api/ratings");
    },
    getRatingsFiltered: function (opts) {
      var o = opts || {};
      var parts = [];
      if (o.from) parts.push("from=" + encodeURIComponent(o.from));
      if (o.to) parts.push("to=" + encodeURIComponent(o.to));
      if (o.q) parts.push("q=" + encodeURIComponent(o.q));
      if (o.page) parts.push("page=" + encodeURIComponent(o.page));
      if (o.pageSize) parts.push("pageSize=" + encodeURIComponent(o.pageSize));
      return apiFetch("/api/ratings" + (parts.length ? "?" + parts.join("&") : ""));
    },
    submitRating: function (payload) {
      return apiFetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    login: function (username, password) {
      return apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username, password: password })
      });
    },
    getDemoAccounts: function () {
      return apiFetch("/api/auth/demo-accounts");
    },
    getDashboardStats: function () {
      return apiFetch("/api/dashboard/stats");
    },
    getOfficers: function () {
      return apiFetch("/api/officers");
    },
    createOfficer: function (payload) {
      return apiFetch("/api/officers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    updateOfficer: function (id, payload) {
      return apiFetch("/api/officers/" + encodeURIComponent(id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    deleteOfficer: function (id) {
      return apiFetch("/api/officers/" + encodeURIComponent(id), {
        method: "DELETE"
      });
    },
    getSchedule: function (monthStr) {
      var qs = monthStr ? "?month=" + encodeURIComponent(monthStr) : "";
      return apiFetch("/api/schedule" + qs);
    },
    saveScheduleDate: function (dateStr, payload) {
      return apiFetch("/api/schedule/" + encodeURIComponent(dateStr), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    replaceTodayOfficer: function (payload) {
      return apiFetch("/api/schedule/replace-today", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    importScheduleXlsx: function (filename, contentBase64) {
      return apiFetch("/api/schedule/import-xlsx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: filename, contentBase64: contentBase64 })
      });
    },
    getWaReminders: function (dateStr) {
      var qs = dateStr ? "?date=" + encodeURIComponent(dateStr) : "";
      return apiFetch("/api/wa-reminders" + qs);
    },
    saveWaReminderConfig: function (payload) {
      return apiFetch("/api/wa-reminders/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    sendWaReminder: function (payload) {
      return apiFetch("/api/wa-reminders/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    },
    getMonthlyBestOfficers: function (monthStr) {
      var qs = monthStr ? "?month=" + encodeURIComponent(monthStr) : "";
      return apiFetch("/api/ratings/monthly-recap" + qs);
    },
    getWaBotStatus: function (dateStr) {
      var qs = dateStr ? "?date=" + encodeURIComponent(dateStr) : "";
      return apiFetch("/api/wa-bot/status" + qs);
    },
    runWaBotAutomation: function (payload) {
      return apiFetch("/api/wa-bot/run-automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload || {})
      });
    },
    sendWaBotWebhookSim: function (payload) {
      return apiFetch("/api/wa-bot/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload || {})
      });
    }
  };

  // Multi-role Auth Helper (supports admin, operator, and multi-role accounts)
  var FALLBACK_USERS = {
    admin: { username: "admin", password: "admin123", full_name: "Drs. Hendra Wijaya, M.Si.", roles: ["admin"] },
    operator1: { username: "operator1", password: "operator123", full_name: "Siti Rahmawati, S.ST.", roles: ["operator"] },
    operator2: { username: "operator2", password: "operator123", full_name: "Budi Santoso, S.ST.", roles: ["operator"] },
    supervisor: { username: "supervisor", password: "bpsjaksel", full_name: "Rina Kusuma, M.Stat.", roles: ["admin", "operator"] },
    petugas: { username: "petugas", password: "bpsjaksel", full_name: "Ahmad Fauzi, S.ST.", roles: ["admin", "operator"] }
  };

  function saveSession(userObj) {
    var roles = Array.isArray(userObj.roles) && userObj.roles.length ? userObj.roles : ["operator"];
    var session = {
      id: userObj.id || 0,
      username: userObj.username,
      full_name: userObj.full_name || userObj.username,
      nip: userObj.nip || "",
      email: userObj.email || "",
      roles: roles,
      activeRole: userObj.activeRole || roles[0],
      loggedInAt: Date.now()
    };
    try {
      sessionStorage.setItem(AUTH_KEY, JSON.stringify(session));
      localStorage.setItem(AUTH_KEY, JSON.stringify(session));
    } catch (e) {}
    return session;
  }

  function login(username, password) {
    var u = String(username || "").trim().toLowerCase();
    var p = String(password || "").trim();
    var found = FALLBACK_USERS[u];
    if (found && found.password === p) {
      return { ok: true, session: saveSession(found) };
    }
    return { ok: false, message: "Username atau kata sandi salah." };
  }

  function loginAsync(username, password) {
    var u = String(username || "").trim().toLowerCase();
    var p = String(password || "").trim();
    if (typeof fetch !== "function" || !global.location || global.location.protocol === "file:") {
      return Promise.resolve(login(u, p));
    }
    return PastiAPI.login(u, p)
      .then(function (data) {
        if (data && data.ok && data.user) {
          return { ok: true, session: saveSession(data.user) };
        }
        return { ok: false, message: "Username atau kata sandi salah." };
      })
      .catch(function (err) {
        return { ok: false, message: err.message || "Username atau kata sandi salah." };
      });
  }

  function isAuthenticated() {
    var sess = getSession();
    return Boolean(sess && sess.username);
  }

  function getSession() {
    try {
      var raw = sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && !Array.isArray(parsed.roles)) {
        parsed.roles = ["admin", "operator"];
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function hasRole(role) {
    var sess = getSession();
    return Boolean(sess && Array.isArray(sess.roles) && sess.roles.indexOf(role) !== -1);
  }

  function isMultiRole() {
    var sess = getSession();
    return Boolean(sess && Array.isArray(sess.roles) && sess.roles.length > 1);
  }

  function getActiveRole() {
    var sess = getSession();
    if (!sess) return null;
    return sess.activeRole || (sess.roles && sess.roles[0]) || null;
  }

  function setActiveRole(role) {
    var sess = getSession();
    if (!sess || !hasRole(role)) return null;
    sess.activeRole = role;
    return saveSession(sess);
  }

  function logout() {
    try {
      sessionStorage.removeItem(AUTH_KEY);
      localStorage.removeItem(AUTH_KEY);
    } catch (e) {}
  }

  global.PastiStore = {
    SERVICES: SERVICES,
    getState: loadState,
    getQueueCycleKey: getQueueCycleKey,
    syncFromServer: syncFromServer,
    subscribe: subscribe,
    broadcast: broadcast,
    issueTicket: issueTicket,
    callNext: callNext,
    callSpecific: callSpecific,
    recallCurrent: recallCurrent,
    completeCurrent: completeCurrent,
    skipCurrent: skipCurrent,
    updateSettings: updateSettings,
    resetDailyQueue: resetDailyQueue,
    getCurrentTicket: getCurrentTicket,
    getWaitingStats: getWaitingStats,
    getNextCodePreview: getNextCodePreview,
    getExternalVisitorUrl: getExternalVisitorUrl,
    formatTicketCode: formatTicketCode
  };

  global.PastiAPI = PastiAPI;

  global.PastiMedia = {
    savePromoVideo: savePromoVideo,
    getPromoVideo: getPromoVideo,
    clearPromoVideo: clearPromoVideo
  };

  global.PastiAuth = {
    login: login,
    loginAsync: loginAsync,
    logout: logout,
    isAuthenticated: isAuthenticated,
    getSession: getSession,
    hasRole: hasRole,
    isMultiRole: isMultiRole,
    getActiveRole: getActiveRole,
    setActiveRole: setActiveRole
  };
})(window);
