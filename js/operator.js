(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;
  var Auth = window.PastiAuth;
  var API = window.PastiAPI;
  var Audio = window.PastiAudio;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  var clockEl = document.getElementById("ribbon-clock");
  var dateEl = document.getElementById("ribbon-date");
  var loginGateEl = document.getElementById("op-login-gate");
  var workspaceEl = document.getElementById("op-workspace");
  var logoutBtnEl = document.getElementById("btn-logout");
  var switchAdminBtn = document.getElementById("btn-switch-admin");
  var userBadgeEl = document.getElementById("op-user-badge");

  var loginForm = document.getElementById("op-login-form");
  var loginError = document.getElementById("op-login-error");
  var usernameInput = document.getElementById("op-username");
  var passwordInput = document.getElementById("op-password");

  var servingCodeEl = document.getElementById("op-serving-code");
  var servingVisitorEl = document.getElementById("op-serving-visitor");
  var servingPurposeEl = document.getElementById("op-serving-purpose");
  var servingTimerEl = document.getElementById("op-serving-timer");
  var queueTbodyEl = document.getElementById("op-queue-tbody");

  var btnCompleteNext = document.getElementById("btn-op-complete-next");
  var btnRecall = document.getElementById("btn-op-recall");
  var btnCompleteOnly = document.getElementById("btn-op-complete-only");
  var aiVoiceSelectEl = document.getElementById("op-ai-voice-select");
  var btnTestVoiceEl = document.getElementById("btn-op-test-voice");
  var voiceStatusEl = document.getElementById("op-voice-status");
  var voiceDotEl = document.getElementById("op-voice-dot");

  var rateFromEl = document.getElementById("op-rate-from");
  var rateToEl = document.getElementById("op-rate-to");
  var rateQEl = document.getElementById("op-rate-q");
  var rateSizeEl = document.getElementById("op-rate-size");
  var ratingsTbodyEl = document.getElementById("op-ratings-tbody");
  var rateSummaryPill = document.getElementById("op-rating-summary-pill");
  var ratePageInfo = document.getElementById("op-rate-page-info");
  var btnPrevPage = document.getElementById("btn-op-prev-page");
  var btnNextPage = document.getElementById("btn-op-next-page");

  var guestbookByTicket = {};
  var currentRatingsPage = 1;
  var totalRatingsPages = 1;
  var lastDashboardData = null;

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(message) {
    var container = document.getElementById("toast-container");
    if (!container) return;
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3800);
  }

  function updateClock() {
    var now = new Date();
    if (clockEl) clockEl.textContent = Brand.formatClockWIB(now);
    if (dateEl) dateEl.textContent = Brand.formatDateID(now);
  }
  updateClock();
  setInterval(updateClock, 1000);

  function updateTimer() {
    var state = Store.getState();
    var current = Store.getCurrentTicket(state);
    if (current && current.calledAt) {
      servingTimerEl.textContent = Brand.formatDuration(Math.floor((Date.now() - current.calledAt) / 1000));
    } else {
      servingTimerEl.textContent = "00:00";
    }
  }
  setInterval(updateTimer, 1000);

  function hasOperatorAccess() {
    return Auth.isAuthenticated() && Auth.hasRole("operator");
  }

  function updateAuthUI() {
    var ok = hasOperatorAccess();
    loginGateEl.style.display = ok ? "none" : "flex";
    workspaceEl.style.display = ok ? "flex" : "none";
    logoutBtnEl.style.display = ok ? "inline-flex" : "none";

    if (ok) {
      Auth.setActiveRole("operator");
      var sess = Auth.getSession();
      userBadgeEl.textContent = "Operator: " + (sess.full_name || sess.username);
      switchAdminBtn.style.display = Auth.isMultiRole() ? "inline-flex" : "none";
      refreshAll();
    } else {
      switchAdminBtn.style.display = "none";
      if (Auth.isAuthenticated() && !Auth.hasRole("operator")) {
        loginError.textContent = "Akun saat ini tidak memiliki role Operator. Silakan login dengan akun Operator atau Multi-Role.";
        loginError.classList.add("show");
      }
    }
  }

  loginForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    loginError.classList.remove("show");
    Auth.loginAsync(usernameInput.value, passwordInput.value).then(function (res) {
      if (!res.ok) {
        loginError.textContent = res.message;
        loginError.classList.add("show");
        return;
      }
      if (!Auth.hasRole("operator")) {
        loginError.textContent = "Akun tersebut hanya memiliki role Admin (bukan Operator).";
        loginError.classList.add("show");
        return;
      }
      updateAuthUI();
    });
  });

  logoutBtnEl.addEventListener("click", function () {
    Auth.logout();
    updateAuthUI();
  });

  switchAdminBtn.addEventListener("click", function () {
    Auth.setActiveRole("admin");
  });

  document.getElementById("btn-open-display").addEventListener("click", function () {
    var left = (window.screen && window.screen.availWidth) ? window.screen.availWidth : 1280;
    window.open("display.html", "PASTI_JAKSEL_DISPLAY", "popup=yes,left=" + left + ",top=0,width=1280,height=720");
  });

  // Tab Navigation
  Array.prototype.forEach.call(document.querySelectorAll(".op-tab-btn"), function (btn) {
    btn.addEventListener("click", function () {
      var target = btn.getAttribute("data-tab");
      Array.prototype.forEach.call(document.querySelectorAll(".op-tab-btn"), function (b) {
        b.classList.toggle("active", b === btn);
      });
      Array.prototype.forEach.call(document.querySelectorAll(".tab-panel"), function (p) {
        p.classList.toggle("active", p.id === "tab-" + target);
      });
      if (target === "dashboard") loadDashboardStats();
      if (target === "antrian") loadQueueAndBiodata();
      if (target === "penilaian") loadRatings();
    });
  });

  // Dashboard Charts
  function renderVBarChart(containerEl, items) {
    if (!containerEl) return;
    if (!items || !items.length) {
      containerEl.innerHTML = '<div style="margin:auto; color:var(--text-soft); font-size:0.86rem;">Belum ada data.</div>';
      return;
    }
    var maxVal = Math.max.apply(null, items.map(function (i) { return i.count; }).concat([1]));
    containerEl.innerHTML = items
      .map(function (item) {
        var heightPct = Math.max(6, Math.round((item.count / maxVal) * 100));
        return [
          '<div class="vbar-col">',
          '  <div class="vbar-count">' + item.count + "</div>",
          '  <div class="vbar-fill" style="height:' + heightPct + '%;"></div>',
          '  <div class="vbar-label">' + escapeHtml(item.label) + "</div>",
          "</div>"
        ].join("");
      })
      .join("");
  }

  function renderHBarList(containerEl, items) {
    if (!containerEl) return;
    if (!items || !items.length) {
      containerEl.innerHTML = '<div style="color:var(--text-soft); font-size:0.86rem;">Belum ada data pengunjung.</div>';
      return;
    }
    var total = items.reduce(function (acc, i) { return acc + (i.count || 0); }, 0) || 1;
    var maxVal = Math.max.apply(null, items.map(function (i) { return i.count; }).concat([1]));
    containerEl.innerHTML = items
      .map(function (item) {
        var widthPct = Math.round((item.count / maxVal) * 100);
        var sharePct = Math.round((item.count / total) * 100);
        return [
          "<div>",
          '  <div class="hbar-item-head">',
          "    <span>" + escapeHtml(item.label) + "</span>",
          "    <span>" + item.count + " (" + sharePct + "%)</span>",
          "  </div>",
          '  <div class="hbar-track"><div class="hbar-fill" style="width:' + widthPct + '%;"></div></div>',
          "</div>"
        ].join("");
      })
      .join("");
  }

  function renderLineChart(containerEl, items) {
    if (!containerEl) return;
    if (!items || !items.length) {
      containerEl.innerHTML = '<div style="margin:auto; color:var(--text-soft); font-size:0.86rem;">Belum ada data.</div>';
      return;
    }
    var W = 640;
    var H = 220;
    var padL = 38;
    var padR = 26;
    var padT = 26;
    var padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxVal = Math.max.apply(null, items.map(function (i) { return i.count || 0; }).concat([1]));
    var ySteps = 4;

    var gridSvg = "";
    for (var g = 0; g <= ySteps; g++) {
      var gy = padT + (plotH * g) / ySteps;
      var yVal = Math.round(maxVal - (maxVal * g) / ySteps);
      gridSvg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" class="' + (g === ySteps ? "lc-axis-line" : "lc-grid") + '"/>';
      gridSvg += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" class="lc-axis-label">' + yVal + "</text>";
    }

    var pts = items.map(function (item, idx) {
      var x = items.length === 1 ? padL + plotW / 2 : padL + (plotW * idx) / (items.length - 1);
      var y = padT + plotH - ((item.count || 0) / maxVal) * plotH;
      return { x: x, y: y, count: item.count || 0, label: item.label || "" };
    });

    var polyPoints = pts.map(function (p) { return p.x.toFixed(1) + "," + p.y.toFixed(1); }).join(" ");
    var areaPoints =
      pts[0].x.toFixed(1) + "," + (padT + plotH) + " " +
      polyPoints + " " +
      pts[pts.length - 1].x.toFixed(1) + "," + (padT + plotH);

    var dotsAndLabels = pts
      .map(function (p) {
        return [
          '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5.5" class="lc-dot"/>',
          '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 11).toFixed(1) + '" text-anchor="middle" class="lc-val-label">' + p.count + "</text>",
          '<text x="' + p.x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="lc-axis-label">' + escapeHtml(p.label) + "</text>"
        ].join("");
      })
      .join("");

    containerEl.innerHTML = [
      '<svg viewBox="0 0 ' + W + " " + H + '" class="line-chart-svg" role="img" aria-label="Grafik Garis Pengunjung 1 Minggu Terakhir">',
      "  <defs>",
      '    <linearGradient id="pastiLineStroke" x1="0%" y1="0%" x2="100%" y2="0%">',
      '      <stop offset="0%" stop-color="#0284c7"/>',
      '      <stop offset="100%" stop-color="#16a34a"/>',
      "    </linearGradient>",
      '    <linearGradient id="pastiAreaFill" x1="0%" y1="0%" x2="0%" y2="100%">',
      '      <stop offset="0%" stop-color="#0284c7" stop-opacity="0.24"/>',
      '      <stop offset="100%" stop-color="#16a34a" stop-opacity="0.02"/>',
      "    </linearGradient>",
      "  </defs>",
      gridSvg,
      '  <polygon points="' + areaPoints + '" fill="url(#pastiAreaFill)"/>',
      '  <polyline points="' + polyPoints + '" fill="none" stroke="url(#pastiLineStroke)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
      dotsAndLabels,
      "</svg>"
    ].join("");
  }

  function csvEscape(val) {
    var s = String(val === null || val === undefined ? "" : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildShareRows(items, firstCol) {
    var list = items || [];
    var total = list.reduce(function (acc, it) { return acc + (it.count || 0); }, 0) || 1;
    var rows = [[firstCol, "Jumlah Pengunjung", "Persentase (%)"]];
    list.forEach(function (it) {
      var cnt = it.count || 0;
      var pct = Math.round((cnt / total) * 100);
      rows.push([it.label || "-", cnt, pct]);
    });
    return rows;
  }

  function downloadChartCSV(chartKey) {
    if (!lastDashboardData) {
      showToast("Data grafik belum siap untuk diunduh.");
      return;
    }

    var svcMap = lastDashboardData.todayByService || { A: 0, B: 0, C: 0 };
    var filename = "";
    var rows = [];

    if (chartKey === "today-services") {
      filename = "grafik_pengunjung_hari_ini.csv";
      rows = [
        ["Layanan", "Jumlah Pengunjung Terlayani"],
        ["A. Perpustakaan Digital", svcMap.A || 0],
        ["B. Konsultasi Statistik", svcMap.B || 0],
        ["C. Rekomendasi Kegiatan Statistik", svcMap.C || 0]
      ];
    } else if (chartKey === "weekly-trend") {
      filename = "grafik_pengunjung_1_minggu.csv";
      rows = [["Tanggal", "Hari", "Jumlah Pengunjung"]];
      (lastDashboardData.weeklyTrend || []).forEach(function (it) {
        rows.push([it.date || "-", it.label || "-", it.count || 0]);
      });
    } else if (chartKey === "by-purpose") {
      filename = "grafik_berdasarkan_keperluan.csv";
      rows = buildShareRows(lastDashboardData.byPurpose, "Jenis Keperluan");
    } else if (chartKey === "by-gender") {
      filename = "grafik_berdasarkan_jenis_kelamin.csv";
      rows = buildShareRows(lastDashboardData.byGender, "Jenis Kelamin");
    } else if (chartKey === "by-occupation") {
      filename = "grafik_berdasarkan_pekerjaan.csv";
      rows = buildShareRows(lastDashboardData.byOccupation, "Pekerjaan");
    } else if (chartKey === "by-age") {
      filename = "grafik_berdasarkan_usia.csv";
      rows = buildShareRows(lastDashboardData.byAgeGroup, "Kelompok Usia");
    } else {
      return;
    }

    var csvText = "\uFEFF" + rows.map(function (r) { return r.map(csvEscape).join(","); }).join("\r\n");
    var blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    showToast("Data grafik berhasil diunduh (" + filename + ").");
  }

  Array.prototype.forEach.call(document.querySelectorAll(".btn-download-chart"), function (btn) {
    btn.addEventListener("click", function () {
      downloadChartCSV(btn.getAttribute("data-chart"));
    });
  });

  function loadDashboardStats() {
    if (!hasOperatorAccess()) return;
    API.getDashboardStats()
      .then(function (data) {
        lastDashboardData = data;
        document.getElementById("kpi-today-served").textContent = String(data.todayServed || 0);
        document.getElementById("kpi-waiting-now").textContent = String(data.todayWaiting || 0);
        document.getElementById("kpi-week-total").textContent = String(data.weekTotal || 0);
        document.getElementById("kpi-avg-duration").textContent = Brand.formatDuration(data.avgDurationSec || 0);
        document.getElementById("kpi-avg-rating").textContent = Number(data.avgRating || 0).toFixed(2) + " / 5";
        document.getElementById("kpi-rating-count").textContent = (data.ratingCount || 0) + " responden";

        var officers = data.todayOfficers && data.todayOfficers.length ? data.todayOfficers.join(" & ") : Store.getState().officerName;
        document.getElementById("dash-duty-officers").textContent = officers || "-";
        document.getElementById("dash-reset-info").textContent = "Reset Antrian Otomatis: Pukul " + (data.nextResetTime || "17:00 WIB");

        var svcMap = data.todayByService || { A: 0, B: 0, C: 0 };
        renderVBarChart(document.getElementById("chart-today-services"), [
          { label: "A. Perpustakaan", count: svcMap.A || 0 },
          { label: "B. Konsultasi", count: svcMap.B || 0 },
          { label: "C. Rekomendasi", count: svcMap.C || 0 }
        ]);
        renderLineChart(document.getElementById("chart-weekly-trend"), data.weeklyTrend || []);
        renderHBarList(document.getElementById("chart-by-purpose"), data.byPurpose || []);
        renderHBarList(document.getElementById("chart-by-gender"), data.byGender || []);
        renderHBarList(document.getElementById("chart-by-occupation"), data.byOccupation || []);
        renderHBarList(document.getElementById("chart-by-age"), data.byAgeGroup || []);
      })
      .catch(function (err) {
        showToast("Gagal memuat dashboard: " + err.message);
      });
  }

  // Queue Table with Biodata Gate + Voice Announcement
  function getCurrentCycleStartMs() {
    var d = new Date();
    if (d.getHours() < 17) {
      d.setDate(d.getDate() - 1);
    }
    d.setHours(17, 0, 0, 0);
    return d.getTime();
  }

  function loadQueueAndBiodata() {
    if (!hasOperatorAccess()) return;
    var cycleStartMs = getCurrentCycleStartMs();
    API.getGuestbook("")
      .then(function (data) {
        var map = {};
        var entries = (data && data.entries) || [];
        // Match only guestbook submissions from the current 17:00 cycle
        entries.forEach(function (e) {
          if ((e.created_at || 0) < cycleStartMs) return;
          var code = String(e.ticket_code || "").trim().toUpperCase();
          if (code && !map[code]) {
            map[code] = e;
          }
        });
        guestbookByTicket = map;
        renderQueueTable(Store.getState());
      })
      .catch(function () {
        renderQueueTable(Store.getState());
      });
  }

  function statusBadgeHTML(status) {
    if (status === "serving") return '<span class="badge green">Sedang Dilayani (Loket 1)</span>';
    if (status === "completed") return '<span class="badge blue">Selesai</span>';
    if (status === "skipped") return '<span class="badge gray">Dilewati</span>';
    return '<span class="badge amber">Menunggu</span>';
  }

  function announceWithSound(ticket, state, options) {
    if (!Audio || !ticket) return;
    Audio.setEnabled(true);
    var bio = guestbookByTicket[ticket.code];
    Audio.announceTicket(ticket, (state && state.loketName) || "LOKET 1", {
      visitorName: bio ? bio.full_name : "",
      isRecall: Boolean(options && options.isRecall)
    });
  }

  if (Audio && typeof Audio.onStatusChange === "function") {
    Audio.onStatusChange(function (status) {
      if (voiceDotEl) {
        voiceDotEl.classList.toggle("loading", status === "loading");
        voiceDotEl.classList.toggle("speaking", status === "speaking" || status === "fallback");
      }
      if (voiceStatusEl) {
        if (status === "loading") {
          voiceStatusEl.textContent = "Menyiapkan suara AI...";
        } else if (status === "speaking") {
          voiceStatusEl.textContent = "Sedang memanggil dengan Suara AI...";
        } else if (status === "fallback") {
          voiceStatusEl.textContent = "Memanggil (mode cadangan browser)...";
        } else {
          voiceStatusEl.textContent = "Siap memanggil";
        }
      }
    });
  }

  if (aiVoiceSelectEl && Audio && typeof Audio.getVoice === "function") {
    aiVoiceSelectEl.value = Audio.getVoice();
    aiVoiceSelectEl.addEventListener("change", function () {
      var chosen = Audio.setVoice(aiVoiceSelectEl.value);
      var optText =
        aiVoiceSelectEl.options[aiVoiceSelectEl.selectedIndex]
          ? aiVoiceSelectEl.options[aiVoiceSelectEl.selectedIndex].text
          : chosen;
      showToast("Suara AI panggilan diubah ke " + optText + ".");
    });
  }

  if (btnTestVoiceEl && Audio) {
    btnTestVoiceEl.addEventListener("click", function () {
      Audio.setEnabled(true);
      Audio.speakText(
        "Selamat datang di Pelayanan Statistik Terpadu BPS Jakarta Selatan. Sistem panggilan suara A I berbahasa Indonesia siap digunakan.",
        { playChimeFirst: true }
      );
      showToast("Memutar uji panggilan suara AI berbahasa Indonesia.");
    });
  }

  function callTicketWithBiodataCheck(ticketId) {
    var state = Store.getState();
    var target = (state.queue || []).find(function (t) { return t.id === ticketId; });
    if (!target) return;
    var bio = guestbookByTicket[target.code];
    if (!bio) {
      showToast("Pengunjung " + target.code + " belum mengisi biodata buku tamu. Arahkan pengunjung untuk mengisi biodata terlebih dahulu.");
      return;
    }
    var res = Store.callSpecific(ticketId);
    if (res.called) {
      announceWithSound(res.called, res.state, { isRecall: false });
      showToast("Memanggil " + res.called.code + " (" + bio.full_name + ") dengan Suara AI ke Loket 1.");
      renderQueueTable(res.state);
      loadDashboardStats();
    }
  }

  function renderQueueTable(state) {
    if (!hasOperatorAccess()) return;
    var current = Store.getCurrentTicket(state);
    var queue = state.queue || [];

    if (current) {
      var curBio = guestbookByTicket[current.code];
      servingCodeEl.textContent = current.code;
      servingVisitorEl.textContent = curBio ? curBio.full_name : "Pengunjung " + current.code;
      servingPurposeEl.textContent = (curBio && curBio.purpose) || current.serviceName;
      btnRecall.disabled = false;
      btnCompleteOnly.disabled = false;
    } else {
      servingCodeEl.textContent = "---";
      servingVisitorEl.textContent = "Belum ada pengunjung dipanggil";
      servingPurposeEl.textContent = "Klik tombol Panggil Antrian Selanjutnya";
      btnRecall.disabled = true;
      btnCompleteOnly.disabled = true;
    }

    var hasReadyWaiting = queue.some(function (t) {
      return t.status === "waiting" && Boolean(guestbookByTicket[t.code]);
    });
    btnCompleteNext.disabled = !hasReadyWaiting && !current;

    if (queue.length === 0) {
      queueTbodyEl.innerHTML =
        '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-soft);">Belum ada nomor antrian pada siklus hari ini.</td></tr>';
      return;
    }

    queueTbodyEl.innerHTML = queue
      .map(function (t) {
        var bio = guestbookByTicket[t.code];
        var bioName = bio ? escapeHtml(bio.full_name) : '<span style="color:var(--text-soft); font-style:italic;">Belum mengisi biodata</span>';
        var bioPurpose = bio ? escapeHtml(bio.purpose) : escapeHtml(t.serviceName);
        var bioBadge = bio
          ? '<span class="badge green">Sudah Isi Biodata</span>'
          : '<span class="badge amber">Belum Isi Biodata</span>';

        var actionHtml = "";
        if (t.status === "waiting") {
          if (bio) {
            actionHtml =
              '<button type="button" class="btn-compact btn-extend btn-op-call" data-id="' +
              t.id +
              '">Panggil (Suara)</button>';
          } else {
            actionHtml =
              '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
              '<button type="button" class="btn-compact btn-op-call-blocked" data-code="' + t.code + '" style="opacity:0.65;">Panggil</button>' +
              '<a href="buku-tamu.html?ticket=' + encodeURIComponent(t.code) + '" target="_blank" rel="noopener" class="btn-compact">Isi Biodata</a>' +
              "</div>";
          }
        } else if (t.status === "serving") {
          actionHtml =
            '<button type="button" class="btn-compact btn-extend btn-op-done" data-id="' +
            t.id +
            '">Selesai Pelayanan</button>';
        } else {
          actionHtml = '<span style="color:var(--text-soft); font-size:0.8rem;">-</span>';
        }

        return [
          "<tr>",
          '  <td><span class="code-pill">' + escapeHtml(t.code) + "</span></td>",
          "  <td><strong>" + bioName + "</strong></td>",
          "  <td>" + bioPurpose + "</td>",
          "  <td>" + bioBadge + "</td>",
          "  <td>" + statusBadgeHTML(t.status) + "</td>",
          "  <td>" + actionHtml + "</td>",
          "</tr>"
        ].join("");
      })
      .join("");

    Array.prototype.forEach.call(queueTbodyEl.querySelectorAll(".btn-op-call"), function (btn) {
      btn.addEventListener("click", function () {
        callTicketWithBiodataCheck(btn.getAttribute("data-id"));
      });
    });

    Array.prototype.forEach.call(queueTbodyEl.querySelectorAll(".btn-op-call-blocked"), function (btn) {
      btn.addEventListener("click", function () {
        var code = btn.getAttribute("data-code");
        showToast("Nomor " + code + " belum mengisi biodata buku tamu. Pengunjung wajib mengisi biodata sebelum dilayani.");
      });
    });

    Array.prototype.forEach.call(queueTbodyEl.querySelectorAll(".btn-op-done"), function (btn) {
      btn.addEventListener("click", function () {
        btnCompleteOnly.click();
      });
    });

    updateTimer();
  }

  btnCompleteNext.addEventListener("click", function () {
    Audio.setEnabled(true);
    var state = Store.getState();
    var nextReady = (state.queue || []).find(function (t) {
      return t.status === "waiting" && Boolean(guestbookByTicket[t.code]);
    });

    if (!nextReady) {
      var anyWaiting = (state.queue || []).some(function (t) { return t.status === "waiting"; });
      if (anyWaiting) {
        showToast("Antrian menunggu belum mengisi biodata buku tamu.");
        return;
      }
      var completed = Store.completeCurrent();
      if (completed.completed) {
        Audio.playChime();
        showToast("Layanan " + completed.completed.code + " selesai. Tidak ada antrian menunggu lagi.");
        loadDashboardStats();
      }
      return;
    }

    var res = Store.callSpecific(nextReady.id);
    if (res.called) {
      announceWithSound(res.called, res.state, { isRecall: false });
      var bio = guestbookByTicket[res.called.code];
      showToast("Selesai & memanggil antrian selanjutnya: " + res.called.code + " (" + bio.full_name + ") dengan Suara AI.");
      renderQueueTable(res.state);
      loadDashboardStats();
    }
  });

  btnRecall.addEventListener("click", function () {
    var res = Store.recallCurrent();
    if (res.recalled) {
      announceWithSound(res.recalled, res.state, { isRecall: true });
      showToast("Memanggil ulang " + res.recalled.code + " dengan Suara AI.");
    }
  });

  btnCompleteOnly.addEventListener("click", function () {
    Audio.setEnabled(true);
    var res = Store.completeCurrent();
    if (res.completed) {
      Audio.playChime();
      showToast("Layanan untuk " + res.completed.code + " telah selesai.");
      renderQueueTable(res.state);
      loadDashboardStats();
    }
  });

  document.getElementById("btn-op-refresh-queue").addEventListener("click", function () {
    Store.syncFromServer().then(loadQueueAndBiodata);
    showToast("Data antrian & biodata diperbarui.");
  });

  // Ratings Filter & Pagination
  function formatDateTimeShort(ms) {
    if (!ms) return "-";
    var d = new Date(ms);
    return Brand.formatDateID(d) + " " + Brand.formatShortTime(d);
  }

  function loadRatings() {
    if (!hasOperatorAccess()) return;
    API.getRatingsFiltered({
      from: rateFromEl.value,
      to: rateToEl.value,
      q: rateQEl.value.trim(),
      page: currentRatingsPage,
      pageSize: parseInt(rateSizeEl.value || "10", 10)
    })
      .then(function (data) {
        var summary = data.summary || { count: 0, overallAverage: 0 };
        var pag = data.pagination || { page: 1, pageSize: 10, totalItems: 0, totalPages: 1 };
        totalRatingsPages = pag.totalPages || 1;
        currentRatingsPage = pag.page || 1;

        rateSummaryPill.textContent =
          "Rata-rata: " + Number(summary.overallAverage || 0).toFixed(2) + " / 5.00 (" + summary.count + " data)";
        ratePageInfo.textContent =
          "Halaman " + pag.page + " dari " + pag.totalPages + " (Total " + pag.totalItems + " penilaian)";
        btnPrevPage.disabled = currentRatingsPage <= 1;
        btnNextPage.disabled = currentRatingsPage >= totalRatingsPages;

        var rows = data.ratings || [];
        if (rows.length === 0) {
          ratingsTbodyEl.innerHTML =
            '<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-soft);">Tidak ada data penilaian pada periode ini.</td></tr>';
          return;
        }
        ratingsTbodyEl.innerHTML = rows
          .map(function (r) {
            return [
              "<tr>",
              "  <td>" + escapeHtml(formatDateTimeShort(r.created_at)) + "</td>",
              '  <td><span class="code-pill" style="font-size:0.78rem;">' + escapeHtml(r.ticket_code || "-") + "</span></td>",
              "  <td><strong>" + escapeHtml(r.visitor_name || "Anonim") + "</strong></td>",
              "  <td>" + escapeHtml(r.officer_name || "-") + "</td>",
              '  <td><span class="badge green">' + Number(r.average_score || 0).toFixed(2) + " / 5</span></td>",
              "  <td>" + escapeHtml(r.comment || "-") + "</td>",
              "</tr>"
            ].join("");
          })
          .join("");
      })
      .catch(function (err) {
        ratingsTbodyEl.innerHTML =
          '<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--danger);">' + escapeHtml(err.message) + "</td></tr>";
      });
  }

  document.getElementById("btn-op-filter-ratings").addEventListener("click", function () {
    currentRatingsPage = 1;
    loadRatings();
  });

  document.getElementById("btn-op-reset-filter").addEventListener("click", function () {
    rateFromEl.value = "";
    rateToEl.value = "";
    rateQEl.value = "";
    currentRatingsPage = 1;
    loadRatings();
  });

  rateSizeEl.addEventListener("change", function () {
    currentRatingsPage = 1;
    loadRatings();
  });

  btnPrevPage.addEventListener("click", function () {
    if (currentRatingsPage > 1) {
      currentRatingsPage -= 1;
      loadRatings();
    }
  });

  btnNextPage.addEventListener("click", function () {
    if (currentRatingsPage < totalRatingsPages) {
      currentRatingsPage += 1;
      loadRatings();
    }
  });

  function refreshAll() {
    loadDashboardStats();
    loadQueueAndBiodata();
    loadRatings();
  }

  Store.subscribe(function () {
    if (hasOperatorAccess()) {
      loadQueueAndBiodata();
    }
  });

  Store.syncFromServer().then(function () {
    updateAuthUI();
  });

  setInterval(function () {
    if (hasOperatorAccess()) {
      Store.syncFromServer().then(loadQueueAndBiodata);
    }
  }, 5000);
})();
