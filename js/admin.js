(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;
  var Media = window.PastiMedia;
  var Auth = window.PastiAuth;
  var API = window.PastiAPI;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  var clockEl = document.getElementById("ribbon-clock");
  var dateEl = document.getElementById("ribbon-date");
  var loginGateEl = document.getElementById("admin-login-gate");
  var workspaceEl = document.getElementById("admin-workspace");
  var logoutBtnEl = document.getElementById("btn-logout");
  var switchOpBtn = document.getElementById("btn-switch-operator");
  var adminUserBadge = document.getElementById("admin-user-badge");

  var adminLoginForm = document.getElementById("admin-login-form");
  var adminLoginError = document.getElementById("admin-login-error");
  var adminUsernameEl = document.getElementById("admin-username");
  var adminPasswordEl = document.getElementById("admin-password");

  var statTotalEl = document.getElementById("stat-total");
  var statWaitingEl = document.getElementById("stat-waiting");
  var statServingEl = document.getElementById("stat-serving");
  var statCompletedEl = document.getElementById("stat-completed");
  var statOfficersEl = document.getElementById("stat-officers");

  // Officers CRUD elements
  var officersTbody = document.getElementById("officers-table-body");
  var officerFormCard = document.getElementById("officer-form-card");
  var btnAddOfficer = document.getElementById("btn-add-officer");
  var offFormTitle = document.getElementById("officer-form-title");
  var offEditId = document.getElementById("off-edit-id");
  var offPhotoPreview = document.getElementById("off-photo-preview");
  var offPhotoFile = document.getElementById("off-photo-file");
  var btnClearOffPhoto = document.getElementById("btn-clear-off-photo");
  var offName = document.getElementById("off-name");
  var offNip = document.getElementById("off-nip");
  var offEmail = document.getElementById("off-email");
  var offPosition = document.getElementById("off-position");
  var offWhatsapp = document.getElementById("off-whatsapp");
  var offRoleOperator = document.getElementById("off-role-operator");
  var offRoleAdmin = document.getElementById("off-role-admin");
  var btnSaveOfficer = document.getElementById("btn-save-officer");
  var btnCancelOfficer = document.getElementById("btn-cancel-officer");

  // Schedule & Calendar elements
  var schedTodayDateEl = document.getElementById("sched-today-date");
  var schedTodayP1El = document.getElementById("sched-today-p1");
  var schedTodayP2El = document.getElementById("sched-today-p2");
  var repSlotEl = document.getElementById("rep-slot");
  var repOfficerIdEl = document.getElementById("rep-officer-id");
  var repReasonEl = document.getElementById("rep-reason");
  var calMonthLabelEl = document.getElementById("cal-month-label");
  var calGridEl = document.getElementById("schedule-calendar-grid");
  var repHistoryBody = document.getElementById("replacement-history-body");
  var btnDownloadTemplate = document.getElementById("btn-download-template");
  var inputImportXlsx = document.getElementById("input-import-xlsx");
  var xlsxImportStatus = document.getElementById("xlsx-import-status");

  var schedModal = document.getElementById("schedule-modal");
  var schedModalTitle = document.getElementById("sched-modal-title");
  var schedModalDate = document.getElementById("sched-modal-date");
  var schedModalP1 = document.getElementById("sched-modal-p1");
  var schedModalP2 = document.getElementById("sched-modal-p2");

  // Ratings & Indicators elements
  var adminIndicatorList = document.getElementById("admin-indicator-list");
  var indFormTitle = document.getElementById("indicator-form-title");
  var indEditId = document.getElementById("ind-edit-id");
  var indTitleInput = document.getElementById("ind-title");
  var indDescInput = document.getElementById("ind-desc");
  var indOrderInput = document.getElementById("ind-order");
  var indActiveInput = document.getElementById("ind-active");
  var btnCancelIndicator = document.getElementById("btn-cancel-indicator");

  var ratingOverallAvg = document.getElementById("rating-overall-avg");
  var ratingTotalCount = document.getElementById("rating-total-count");
  var ratingIndicatorBars = document.getElementById("rating-indicator-bars");
  var ratingsTableBody = document.getElementById("ratings-table-body");
  var admRateFromEl = document.getElementById("adm-rate-from");
  var admRateToEl = document.getElementById("adm-rate-to");
  var admRateSizeEl = document.getElementById("adm-rate-size");
  var admRatePageInfoEl = document.getElementById("adm-rate-page-info");
  var btnAdmPrevRate = document.getElementById("btn-adm-prev-rate");
  var btnAdmNextRate = document.getElementById("btn-adm-next-rate");

  // Guestbook elements
  var gbSearchInput = document.getElementById("gb-search-input");
  var gbTableBody = document.getElementById("guestbook-table-body");
  var gbTotalBadge = document.getElementById("gb-total-badge");
  var gbTodayBadge = document.getElementById("gb-today-badge");
  var sigModal = document.getElementById("sig-modal");
  var sigModalTitle = document.getElementById("sig-modal-title");
  var sigModalImg = document.getElementById("sig-modal-img");

  // Display & Printer Settings elements
  var inputOfficerName = document.getElementById("input-officer-name");
  var inputOfficerRole = document.getElementById("input-officer-role");
  var inputRunningText = document.getElementById("input-running-text");
  var selectPromoMode = document.getElementById("select-promo-mode");
  var groupPromoFile = document.getElementById("group-promo-file");
  var groupPromoUrl = document.getElementById("group-promo-url");
  var inputPromoFile = document.getElementById("input-promo-file");
  var inputPromoUrl = document.getElementById("input-promo-url");
  var promoFileStatus = document.getElementById("promo-file-status");
  var checkPromoMuted = document.getElementById("check-promo-muted");
  var selectPaperWidth = document.getElementById("select-paper-width");
  var checkAutoPrint = document.getElementById("check-auto-print");
  var inputExternalUrl = document.getElementById("input-external-url");
  var lanUrlHint = document.getElementById("lan-url-hint");

  var settingsHydrated = false;
  var detectedLanUrl = "";
  var officersCache = [];
  var currentOfficerPhotoData = "";
  var currentCalDate = new Date();
  var admRatePage = 1;
  var admRateTotalPages = 1;

  var MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDateTimeShort(ms) {
    if (!ms) return "-";
    var d = new Date(ms);
    return Brand.formatDateID(d) + " " + Brand.formatShortTime(d);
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

  function hasAdminAccess() {
    return Auth.isAuthenticated() && Auth.hasRole("admin");
  }

  function updateAuthUI() {
    var ok = hasAdminAccess();
    loginGateEl.style.display = ok ? "none" : "flex";
    workspaceEl.style.display = ok ? "flex" : "none";
    logoutBtnEl.style.display = ok ? "inline-flex" : "none";

    if (ok) {
      Auth.setActiveRole("admin");
      var sess = Auth.getSession();
      adminUserBadge.textContent = "Admin: " + (sess.full_name || sess.username);
      switchOpBtn.style.display = Auth.isMultiRole() ? "inline-flex" : "none";

      hydrateSettingsForm(Store.getState());
      renderState(Store.getState());
      loadServerInfo();
      loadOfficers().then(function () {
        loadSchedule();
      });
      loadGuestbook();
      loadIndicators();
      loadRatings();
    } else {
      switchOpBtn.style.display = "none";
      if (Auth.isAuthenticated() && !Auth.hasRole("admin")) {
        adminLoginError.textContent = "Akun saat ini tidak memiliki role Admin. Silakan login dengan akun Admin atau Multi-Role.";
        adminLoginError.classList.add("show");
      }
    }
  }

  adminLoginForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    adminLoginError.classList.remove("show");
    Auth.loginAsync(adminUsernameEl.value, adminPasswordEl.value).then(function (res) {
      if (!res.ok) {
        adminLoginError.textContent = res.message;
        adminLoginError.classList.add("show");
        return;
      }
      if (!Auth.hasRole("admin")) {
        adminLoginError.textContent = "Akun tersebut hanya memiliki role Operator (bukan Admin).";
        adminLoginError.classList.add("show");
        return;
      }
      updateAuthUI();
    });
  });

  logoutBtnEl.addEventListener("click", function () {
    Auth.logout();
    settingsHydrated = false;
    updateAuthUI();
  });

  switchOpBtn.addEventListener("click", function () {
    Auth.setActiveRole("operator");
  });

  document.getElementById("btn-open-display").addEventListener("click", function () {
    var left = (window.screen && window.screen.availWidth) ? window.screen.availWidth : 1280;
    window.open("display.html", "PASTI_JAKSEL_DISPLAY", "popup=yes,left=" + left + ",top=0,width=1280,height=720");
  });

  // Tab Navigation
  Array.prototype.forEach.call(document.querySelectorAll(".admin-tab-btn"), function (tabBtn) {
    tabBtn.addEventListener("click", function () {
      var target = tabBtn.getAttribute("data-tab");
      Array.prototype.forEach.call(document.querySelectorAll(".admin-tab-btn"), function (b) {
        b.classList.toggle("active", b === tabBtn);
      });
      Array.prototype.forEach.call(document.querySelectorAll(".tab-panel"), function (p) {
        p.classList.toggle("active", p.id === "tab-" + target);
      });
      if (target === "officers") loadOfficers();
      if (target === "schedule") loadSchedule();
      if (target === "guestbook") loadGuestbook();
      if (target === "ratings") {
        loadIndicators();
        loadRatings();
      }
    });
  });

  function renderState(state) {
    if (!hasAdminAccess()) return;
    var current = Store.getCurrentTicket(state);
    var stats = Store.getWaitingStats(state);
    var completed = (state.queue || []).filter(function (t) { return t.status === "completed"; });

    statTotalEl.textContent = String((state.queue || []).length);
    statWaitingEl.textContent = String(stats.total);
    statServingEl.textContent = current ? current.code : "---";
    statCompletedEl.textContent = String(completed.length);

    if (inputOfficerName && document.activeElement !== inputOfficerName) {
      inputOfficerName.value = state.officerName || "";
    }
  }

  // ==================== 5a. Petugas CRUD ====================
  function populateOfficerSelects() {
    var optionsHtml =
      '<option value="">-- Pilih Petugas --</option>' +
      officersCache
        .map(function (o) {
          return '<option value="' + o.id + '">' + escapeHtml(o.full_name) + " (" + escapeHtml(o.nip) + ")</option>";
        })
        .join("");
    if (repOfficerIdEl) repOfficerIdEl.innerHTML = optionsHtml;
    if (schedModalP1) schedModalP1.innerHTML = optionsHtml;
    if (schedModalP2) schedModalP2.innerHTML = optionsHtml;
  }

  function getOfficerInitials(fullName) {
    var cleaned = String(fullName || "")
      .replace(/\b(Drs|Dr|Ir|H|Hj)\.\s*/gi, "")
      .split(",")[0]
      .trim();
    if (!cleaned) return "PT";
    var parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  }

  function renderOfficerPhotoPreview(photoData, name) {
    if (!offPhotoPreview) return;
    if (photoData && photoData.indexOf("data:image/") === 0) {
      offPhotoPreview.innerHTML = '<img src="' + photoData + '" alt="Pratinjau Foto Petugas" />';
      if (btnClearOffPhoto) btnClearOffPhoto.style.display = "inline-flex";
    } else {
      var label = name ? getOfficerInitials(name) : "Foto";
      offPhotoPreview.innerHTML = '<span class="officer-photo-placeholder">' + escapeHtml(label) + "</span>";
      if (btnClearOffPhoto) btnClearOffPhoto.style.display = "none";
    }
  }

  function resizeImageFileToDataUrl(file, targetSize, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var size = targetSize || 256;
          var canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, size, size);
          var side = Math.min(img.width, img.height);
          var sx = Math.max(0, (img.width - side) / 2);
          var sy = Math.max(0, (img.height - side) / 2);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", quality || 0.85));
        };
        img.onerror = function () {
          reject(new Error("File gambar tidak dapat dibaca."));
        };
        img.src = String(reader.result || "");
      };
      reader.onerror = function () {
        reject(new Error("Gagal membaca file foto."));
      };
      reader.readAsDataURL(file);
    });
  }

  function highlightOfficerFormCard() {
    if (!officerFormCard) return;
    officerFormCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    officerFormCard.classList.add("panel-highlight");
    setTimeout(function () {
      officerFormCard.classList.remove("panel-highlight");
    }, 1400);
  }

  if (offPhotoFile) {
    offPhotoFile.addEventListener("change", function () {
      var file = offPhotoFile.files && offPhotoFile.files[0];
      if (!file) return;
      if (file.type && file.type.indexOf("image/") !== 0) {
        showToast("Pilih file gambar berformat JPG, PNG, atau WebP.");
        offPhotoFile.value = "";
        return;
      }
      resizeImageFileToDataUrl(file, 256, 0.85)
        .then(function (dataUrl) {
          currentOfficerPhotoData = dataUrl;
          renderOfficerPhotoPreview(currentOfficerPhotoData, offName.value);
          showToast("Foto petugas siap disimpan.");
        })
        .catch(function (err) {
          showToast(err.message);
          offPhotoFile.value = "";
        });
    });
  }

  if (btnClearOffPhoto) {
    btnClearOffPhoto.addEventListener("click", function () {
      currentOfficerPhotoData = "";
      if (offPhotoFile) offPhotoFile.value = "";
      renderOfficerPhotoPreview("", offName.value);
    });
  }

  if (btnAddOfficer) {
    btnAddOfficer.addEventListener("click", function () {
      resetOfficerForm();
      highlightOfficerFormCard();
      setTimeout(function () {
        if (offName) offName.focus();
      }, 150);
    });
  }

  function resetOfficerForm() {
    offEditId.value = "";
    offFormTitle.textContent = "Tambah Petugas Piket / Operator";
    currentOfficerPhotoData = "";
    if (offPhotoFile) offPhotoFile.value = "";
    renderOfficerPhotoPreview("", "");
    offName.value = "";
    offNip.value = "";
    offEmail.value = "";
    offPosition.value = "";
    offWhatsapp.value = "";
    if (offRoleOperator) offRoleOperator.checked = true;
    if (offRoleAdmin) offRoleAdmin.checked = false;
    if (btnSaveOfficer) btnSaveOfficer.textContent = "Simpan Petugas";
    btnCancelOfficer.style.display = "none";
  }
  btnCancelOfficer.addEventListener("click", resetOfficerForm);

  function renderRoleBadges(roles) {
    var list = Array.isArray(roles) && roles.length ? roles : ["operator"];
    return (
      '<div class="role-pill-wrap">' +
      list
        .map(function (role) {
          var cls = role === "admin" ? "admin" : "operator";
          var label = role === "admin" ? "Admin" : "Operator";
          return '<span class="role-pill ' + cls + '">' + label + "</span>";
        })
        .join("") +
      "</div>"
    );
  }

  function loadOfficers() {
    if (!hasAdminAccess()) return Promise.resolve();
    return API.getOfficers()
      .then(function (data) {
        officersCache = data.officers || [];
        statOfficersEl.textContent = String(officersCache.length);
        populateOfficerSelects();

        if (officersCache.length === 0) {
          officersTbody.innerHTML =
            '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-soft);">Belum ada petugas terdaftar.</td></tr>';
          return;
        }
        officersTbody.innerHTML = officersCache
          .map(function (o) {
            var hasPhoto = o.photo_data && o.photo_data.indexOf("data:image/") === 0;
            var avatarCell = hasPhoto
              ? '<td><img src="' + o.photo_data + '" alt="Foto ' + escapeHtml(o.full_name) + '" class="officer-avatar-img" data-name="' + escapeHtml(o.full_name) + '" title="Klik untuk memperbesar foto" /></td>'
              : '<td><div class="officer-avatar-initials" title="Belum ada foto">' + escapeHtml(getOfficerInitials(o.full_name)) + "</div></td>";
            return [
              "<tr>",
              "  " + avatarCell,
              "  <td><strong>" + escapeHtml(o.full_name) + "</strong></td>",
              "  <td>" + escapeHtml(o.nip) + "</td>",
              "  <td>" + escapeHtml(o.email) + "</td>",
              "  <td>" + escapeHtml(o.position) + "</td>",
              "  <td>" + renderRoleBadges(o.roles) + "</td>",
              "  <td>" + escapeHtml(o.whatsapp) + "</td>",
              '  <td style="white-space:nowrap;">',
              '    <button type="button" class="btn-compact btn-edit-off" data-id="' + o.id + '">Edit</button>',
              '    <button type="button" class="btn-danger btn-del-off" style="padding:6px 10px; font-size:0.76rem; margin-left:4px;" data-id="' + o.id + '">Hapus</button>',
              "  </td>",
              "</tr>"
            ].join("");
          })
          .join("");

        Array.prototype.forEach.call(officersTbody.querySelectorAll(".officer-avatar-img"), function (img) {
          img.addEventListener("click", function () {
            sigModalTitle.textContent = "Foto Petugas: " + img.getAttribute("data-name");
            sigModalImg.src = img.src;
            sigModal.classList.add("open");
            sigModal.setAttribute("aria-hidden", "false");
          });
        });

        Array.prototype.forEach.call(officersTbody.querySelectorAll(".btn-edit-off"), function (btn) {
          btn.addEventListener("click", function () {
            var id = parseInt(btn.getAttribute("data-id"), 10);
            var target = officersCache.find(function (x) { return x.id === id; });
            if (!target) return;
            offEditId.value = String(target.id);
            offFormTitle.textContent = "Edit Data Petugas";
            currentOfficerPhotoData = target.photo_data || "";
            if (offPhotoFile) offPhotoFile.value = "";
            renderOfficerPhotoPreview(currentOfficerPhotoData, target.full_name);
            offName.value = target.full_name;
            offNip.value = target.nip;
            offEmail.value = target.email;
            offPosition.value = target.position;
            offWhatsapp.value = target.whatsapp;
            var roles = Array.isArray(target.roles) ? target.roles : ["operator"];
            if (offRoleOperator) offRoleOperator.checked = roles.indexOf("operator") !== -1;
            if (offRoleAdmin) offRoleAdmin.checked = roles.indexOf("admin") !== -1;
            if (btnSaveOfficer) btnSaveOfficer.textContent = "Perbarui Petugas";
            btnCancelOfficer.style.display = "inline-flex";
            highlightOfficerFormCard();
          });
        });

        Array.prototype.forEach.call(officersTbody.querySelectorAll(".btn-del-off"), function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-id");
            if (!window.confirm("Hapus data petugas ini?")) return;
            API.deleteOfficer(id)
              .then(function () {
                showToast("Data petugas berhasil dihapus.");
                if (offEditId.value === id) resetOfficerForm();
                loadOfficers().then(loadSchedule);
                Store.syncFromServer();
              })
              .catch(function (err) { showToast(err.message); });
          });
        });
      })
      .catch(function (err) {
        officersTbody.innerHTML =
          '<tr><td colspan="8" style="text-align:center; padding:20px; color:var(--danger);">' + escapeHtml(err.message) + "</td></tr>";
      });
  }

  document.getElementById("btn-refresh-officers").addEventListener("click", loadOfficers);

  document.getElementById("form-officer-crud").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var selectedRoles = [];
    if (offRoleOperator && offRoleOperator.checked) selectedRoles.push("operator");
    if (offRoleAdmin && offRoleAdmin.checked) selectedRoles.push("admin");
    if (selectedRoles.length === 0) {
      showToast("Pilih minimal satu role petugas (Operator atau Admin).");
      return;
    }
    var payload = {
      full_name: offName.value.trim(),
      nip: offNip.value.trim(),
      email: offEmail.value.trim(),
      position: offPosition.value.trim(),
      whatsapp: offWhatsapp.value.trim(),
      roles: selectedRoles,
      photo_data: currentOfficerPhotoData
    };
    var editId = offEditId.value;
    var req = editId ? API.updateOfficer(editId, payload) : API.createOfficer(payload);
    req
      .then(function () {
        showToast(editId ? "Data petugas diperbarui." : "Petugas baru berhasil ditambahkan.");
        resetOfficerForm();
        loadOfficers().then(loadSchedule);
        Store.syncFromServer();
      })
      .catch(function (err) { showToast(err.message); });
  });

  // ==================== 5b. Jadwal & Matrik Piket (Kalendar + Excel + Replace Today) ====================
  function getCalMonthKey() {
    var y = currentCalDate.getFullYear();
    var m = String(currentCalDate.getMonth() + 1).padStart(2, "0");
    return y + "-" + m;
  }

  function shortFirstName(fullName) {
    if (!fullName) return "-";
    return String(fullName).split(",")[0].split(" ").slice(0, 2).join(" ");
  }

  function renderTodayDutySlot(targetEl, name, photo) {
    if (!targetEl) return;
    if (!name) {
      targetEl.textContent = "Belum ditetapkan";
      return;
    }
    if (photo && photo.indexOf("data:image/") === 0) {
      targetEl.innerHTML =
        '<div class="duty-slot-row"><img src="' +
        photo +
        '" alt="' +
        escapeHtml(name) +
        '" class="duty-slot-avatar" /><span>' +
        escapeHtml(name) +
        "</span></div>";
    } else {
      targetEl.textContent = name;
    }
  }

  function loadSchedule() {
    if (!hasAdminAccess()) return;
    var monthKey = getCalMonthKey();
    calMonthLabelEl.textContent = MONTHS_ID[currentCalDate.getMonth()] + " " + currentCalDate.getFullYear();
    btnDownloadTemplate.href = "/api/schedule/template.xlsx?month=" + encodeURIComponent(monthKey);

    API.getSchedule(monthKey)
      .then(function (data) {
        var today = data.today || {};
        schedTodayDateEl.textContent = data.todayDate || "-";
        renderTodayDutySlot(schedTodayP1El, today.officer1_name, today.officer1_photo);
        renderTodayDutySlot(schedTodayP2El, today.officer2_name, today.officer2_photo);

        renderCalendar(monthKey, data.schedules || {}, data.todayDate);
        renderReplacementHistory(data.replacements || []);
      })
      .catch(function (err) {
        showToast("Gagal memuat jadwal piket: " + err.message);
      });
  }

  function renderCalendar(monthKey, schedulesMap, todayDateStr) {
    var parts = monthKey.split("-");
    var year = parseInt(parts[0], 10);
    var monthIdx = parseInt(parts[1], 10) - 1;
    var firstDay = new Date(year, monthIdx, 1);
    var daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
    // Monday=0 .. Sunday=6
    var startOffset = (firstDay.getDay() + 6) % 7;

    var weekdays = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
    var html = weekdays.map(function (d) { return '<div class="cal-weekday">' + d + "</div>"; }).join("");

    for (var i = 0; i < startOffset; i++) {
      html += '<div class="cal-cell empty"></div>';
    }

    for (var day = 1; day <= daysInMonth; day++) {
      var dateStr = monthKey + "-" + String(day).padStart(2, "0");
      var sched = schedulesMap[dateStr];
      var isToday = dateStr === todayDateStr;
      var p1 = sched && sched.officer1_name ? shortFirstName(sched.officer1_name) : "";
      var p2 = sched && sched.officer2_name ? shortFirstName(sched.officer2_name) : "";

      html += [
        '<button type="button" class="cal-cell' + (isToday ? " today" : "") + '" data-date="' + dateStr + '">',
        '  <div class="cal-day-num"><span>' + day + "</span>" + (isToday ? '<span style="font-size:0.68rem; color:var(--green-dark);">HARI INI</span>' : "") + "</div>",
        p1 ? '  <div class="cal-off-pill">1. ' + escapeHtml(p1) + "</div>" : '  <div style="font-size:0.7rem; color:#94a3b8;">1. Kosong</div>',
        p2 ? '  <div class="cal-off-pill p2">2. ' + escapeHtml(p2) + "</div>" : '  <div style="font-size:0.7rem; color:#94a3b8;">2. Kosong</div>',
        "</button>"
      ].join("");
    }

    calGridEl.innerHTML = html;

    Array.prototype.forEach.call(calGridEl.querySelectorAll(".cal-cell[data-date]"), function (cell) {
      cell.addEventListener("click", function () {
        var dateStr = cell.getAttribute("data-date");
        var existing = schedulesMap[dateStr] || {};
        schedModalDate.value = dateStr;
        schedModalTitle.textContent = "Atur 2 Petugas Piket • " + dateStr;
        schedModalP1.value = existing.officer1_id ? String(existing.officer1_id) : "";
        schedModalP2.value = existing.officer2_id ? String(existing.officer2_id) : "";
        schedModal.classList.add("open");
        schedModal.setAttribute("aria-hidden", "false");
      });
    });
  }

  function renderReplacementHistory(list) {
    if (!list.length) {
      repHistoryBody.innerHTML =
        '<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-soft);">Belum ada riwayat penggantian petugas piket.</td></tr>';
      return;
    }
    repHistoryBody.innerHTML = list
      .map(function (r) {
        return [
          "<tr>",
          "  <td>" + escapeHtml(r.duty_date) + "</td>",
          "  <td>Petugas " + escapeHtml(r.slot) + "</td>",
          "  <td>" + escapeHtml(r.original_officer_name || "-") + "</td>",
          "  <td><strong>" + escapeHtml(r.replacement_officer_name) + "</strong></td>",
          "  <td>" + escapeHtml(r.reason) + "</td>",
          "  <td>" + escapeHtml(r.replaced_by || "-") + "</td>",
          "</tr>"
        ].join("");
      })
      .join("");
  }

  document.getElementById("btn-cal-prev").addEventListener("click", function () {
    currentCalDate = new Date(currentCalDate.getFullYear(), currentCalDate.getMonth() - 1, 1);
    loadSchedule();
  });

  document.getElementById("btn-cal-next").addEventListener("click", function () {
    currentCalDate = new Date(currentCalDate.getFullYear(), currentCalDate.getMonth() + 1, 1);
    loadSchedule();
  });

  document.getElementById("btn-close-sched-modal").addEventListener("click", function () {
    schedModal.classList.remove("open");
    schedModal.setAttribute("aria-hidden", "true");
  });

  document.getElementById("form-schedule-date").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var dateStr = schedModalDate.value;
    API.saveScheduleDate(dateStr, {
      officer1_id: schedModalP1.value ? parseInt(schedModalP1.value, 10) : null,
      officer2_id: schedModalP2.value ? parseInt(schedModalP2.value, 10) : null
    })
      .then(function () {
        schedModal.classList.remove("open");
        schedModal.setAttribute("aria-hidden", "true");
        showToast("Jadwal piket tanggal " + dateStr + " berhasil disimpan.");
        loadSchedule();
        Store.syncFromServer();
      })
      .catch(function (err) { showToast(err.message); });
  });

  document.getElementById("form-replace-today").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var sess = Auth.getSession() || {};
    var payload = {
      slot: parseInt(repSlotEl.value, 10),
      replacement_officer_id: repOfficerIdEl.value ? parseInt(repOfficerIdEl.value, 10) : null,
      reason: repReasonEl.value.trim(),
      replaced_by: sess.full_name || sess.username || "Admin"
    };
    if (!payload.replacement_officer_id || !payload.reason) {
      showToast("Pilih petugas pengganti dan isi alasan penggantian.");
      return;
    }
    API.replaceTodayOfficer(payload)
      .then(function () {
        repReasonEl.value = "";
        showToast("Petugas piket hari ini berhasil diganti dan disinkronkan ke layar antrian.");
        loadSchedule();
        Store.syncFromServer();
      })
      .catch(function (err) { showToast(err.message); });
  });

  document.getElementById("btn-import-xlsx").addEventListener("click", function () {
    var file = inputImportXlsx.files && inputImportXlsx.files[0];
    if (!file) {
      showToast("Pilih file Excel (.xlsx) terlebih dahulu.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      API.importScheduleXlsx(file.name, reader.result)
        .then(function (res) {
          var msg = "Berhasil mengimpor " + res.importedCount + " jadwal tanggal.";
          if (res.warnings && res.warnings.length) {
            msg += " Peringatan: " + res.warnings.join(" | ");
          }
          xlsxImportStatus.textContent = msg;
          showToast("Impor jadwal Excel selesai (" + res.importedCount + " tanggal).");
          loadSchedule();
          Store.syncFromServer();
        })
        .catch(function (err) { showToast(err.message); });
    };
    reader.readAsDataURL(file);
  });

  // ==================== 5c. Akses Penilaian Layanan ====================
  function resetIndicatorForm() {
    indEditId.value = "";
    indFormTitle.textContent = "Kustomisasi / Tambah Pertanyaan Penilaian";
    indTitleInput.value = "";
    indDescInput.value = "";
    indOrderInput.value = "1";
    indActiveInput.checked = true;
    btnCancelIndicator.style.display = "none";
  }
  btnCancelIndicator.addEventListener("click", resetIndicatorForm);

  function loadIndicators() {
    if (!hasAdminAccess()) return;
    API.getIndicators(false)
      .then(function (data) {
        var list = data.indicators || [];
        if (list.length === 0) {
          adminIndicatorList.innerHTML = '<div class="queue-empty">Belum ada pertanyaan penilaian.</div>';
          return;
        }
        adminIndicatorList.innerHTML = list
          .map(function (ind) {
            return [
              '<div class="indicator-admin-item' + (ind.active ? "" : " inactive") + '">',
              "  <div>",
              '    <div style="font-weight:800; font-size:0.92rem;">#' + ind.sort_order + " &bull; " + escapeHtml(ind.title) + (ind.active ? "" : " (Nonaktif)") + "</div>",
              ind.description ? '    <div style="font-size:0.8rem; color:var(--text-muted); margin-top:2px;">' + escapeHtml(ind.description) + "</div>" : "",
              "  </div>",
              '  <div class="indicator-admin-actions">',
              '    <button type="button" class="btn-compact btn-edit-ind" data-id="' + ind.id + '">Edit</button>',
              '    <button type="button" class="btn-compact btn-toggle-ind" data-id="' + ind.id + '">' + (ind.active ? "Nonaktifkan" : "Aktifkan") + "</button>",
              '    <button type="button" class="btn-danger btn-del-ind" style="padding:6px 10px; font-size:0.76rem;" data-id="' + ind.id + '">Hapus</button>',
              "  </div>",
              "</div>"
            ].join("");
          })
          .join("");

        Array.prototype.forEach.call(adminIndicatorList.querySelectorAll(".btn-edit-ind"), function (btn) {
          btn.addEventListener("click", function () {
            var id = parseInt(btn.getAttribute("data-id"), 10);
            var target = list.find(function (x) { return x.id === id; });
            if (!target) return;
            indEditId.value = String(target.id);
            indFormTitle.textContent = "Edit Pertanyaan #" + target.id;
            indTitleInput.value = target.title;
            indDescInput.value = target.description || "";
            indOrderInput.value = String(target.sort_order || 1);
            indActiveInput.checked = Boolean(target.active);
            btnCancelIndicator.style.display = "inline-flex";
          });
        });

        Array.prototype.forEach.call(adminIndicatorList.querySelectorAll(".btn-toggle-ind"), function (btn) {
          btn.addEventListener("click", function () {
            var id = parseInt(btn.getAttribute("data-id"), 10);
            var target = list.find(function (x) { return x.id === id; });
            if (!target) return;
            API.updateIndicator(id, { active: target.active ? 0 : 1 })
              .then(function () {
                showToast("Status pertanyaan diperbarui.");
                loadIndicators();
                loadRatings();
              })
              .catch(function (err) { showToast(err.message); });
          });
        });

        Array.prototype.forEach.call(adminIndicatorList.querySelectorAll(".btn-del-ind"), function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-id");
            if (!window.confirm("Hapus pertanyaan penilaian ini?")) return;
            API.deleteIndicator(id)
              .then(function () {
                showToast("Pertanyaan dihapus.");
                if (indEditId.value === id) resetIndicatorForm();
                loadIndicators();
                loadRatings();
              })
              .catch(function (err) { showToast(err.message); });
          });
        });
      })
      .catch(function (err) {
        adminIndicatorList.innerHTML = '<div class="form-error show">' + escapeHtml(err.message) + "</div>";
      });
  }

  document.getElementById("form-indicator").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var payload = {
      title: String(indTitleInput.value || "").trim(),
      description: String(indDescInput.value || "").trim(),
      sort_order: parseInt(indOrderInput.value || "1", 10),
      active: indActiveInput.checked ? 1 : 0
    };
    if (!payload.title) {
      showToast("Judul pertanyaan wajib diisi.");
      return;
    }
    var editId = indEditId.value;
    var req = editId ? API.updateIndicator(editId, payload) : API.createIndicator(payload);
    req
      .then(function () {
        showToast(editId ? "Pertanyaan penilaian diperbarui." : "Pertanyaan penilaian baru ditambahkan.");
        resetIndicatorForm();
        loadIndicators();
        loadRatings();
      })
      .catch(function (err) { showToast(err.message); });
  });

  function loadRatings() {
    if (!hasAdminAccess()) return;
    API.getRatingsFiltered({
      from: admRateFromEl.value,
      to: admRateToEl.value,
      page: admRatePage,
      pageSize: parseInt(admRateSizeEl.value || "10", 10)
    })
      .then(function (data) {
        var summary = data.summary || { count: 0, overallAverage: 0, byIndicator: [] };
        var pag = data.pagination || { page: 1, totalPages: 1, totalItems: 0 };
        admRatePage = pag.page;
        admRateTotalPages = pag.totalPages;
        admRatePageInfoEl.textContent = "Halaman " + pag.page + " dari " + pag.totalPages + " (Total " + pag.totalItems + " data)";
        btnAdmPrevRate.disabled = admRatePage <= 1;
        btnAdmNextRate.disabled = admRatePage >= admRateTotalPages;

        ratingOverallAvg.textContent = Number(summary.overallAverage || 0).toFixed(2) + " / 5.00";
        ratingTotalCount.textContent = String(summary.count || 0);

        ratingIndicatorBars.innerHTML = (summary.byIndicator || [])
          .map(function (b) {
            var pct = Math.min(100, Math.max(0, (Number(b.average || 0) / 5) * 100));
            return [
              '<div class="rating-bar-row">',
              '  <div class="rating-bar-head"><span>' + escapeHtml(b.title) + "</span><span>" + Number(b.average || 0).toFixed(2) + " (" + b.count + " resp.)</span></div>",
              '  <div class="rating-bar-track"><div class="rating-bar-fill" style="width:' + pct + '%"></div></div>',
              "</div>"
            ].join("");
          })
          .join("");

        var ratings = data.ratings || [];
        if (ratings.length === 0) {
          ratingsTableBody.innerHTML =
            '<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-soft);">Belum ada penilaian masuk.</td></tr>';
          return;
        }
        ratingsTableBody.innerHTML = ratings
          .map(function (r) {
            return [
              "<tr>",
              "  <td>" + escapeHtml(formatDateTimeShort(r.created_at)) + "</td>",
              "  <td><strong>" + escapeHtml(r.ticket_code || "-") + "</strong></td>",
              "  <td>" + escapeHtml(r.visitor_name || "Anonim") + "</td>",
              "  <td>" + escapeHtml(r.officer_name || "-") + "</td>",
              '  <td><strong style="color:var(--green-dark);">' + Number(r.average_score || 0).toFixed(2) + " / 5</strong></td>",
              "  <td>" + escapeHtml(r.comment || "-") + "</td>",
              "</tr>"
            ].join("");
          })
          .join("");
      })
      .catch(function (err) {
        ratingIndicatorBars.innerHTML = '<div class="form-error show">' + escapeHtml(err.message) + "</div>";
      });
  }

  document.getElementById("btn-refresh-ratings").addEventListener("click", loadRatings);
  document.getElementById("btn-adm-filter-ratings").addEventListener("click", function () {
    admRatePage = 1;
    loadRatings();
  });
  admRateSizeEl.addEventListener("change", function () {
    admRatePage = 1;
    loadRatings();
  });
  btnAdmPrevRate.addEventListener("click", function () {
    if (admRatePage > 1) { admRatePage -= 1; loadRatings(); }
  });
  btnAdmNextRate.addEventListener("click", function () {
    if (admRatePage < admRateTotalPages) { admRatePage += 1; loadRatings(); }
  });

  // ==================== Database Pengunjung ====================
  function loadGuestbook() {
    if (!hasAdminAccess()) return;
    var query = gbSearchInput ? gbSearchInput.value.trim() : "";
    API.getGuestbook(query)
      .then(function (data) {
        gbTotalBadge.textContent = "Total: " + (data.total || 0);
        gbTodayBadge.textContent = "Hari Ini: " + (data.todayCount || 0);
        var entries = data.entries || [];
        if (entries.length === 0) {
          gbTableBody.innerHTML =
            '<tr><td colspan="10" style="text-align:center; padding:24px; color:var(--text-soft);">Belum ada data pengunjung di buku tamu.</td></tr>';
          return;
        }
        gbTableBody.innerHTML = entries
          .map(function (entry) {
            var digits = String(entry.whatsapp || "").replace(/\D/g, "");
            var waNum = digits.indexOf("0") === 0 ? "62" + digits.slice(1) : digits;
            var jkAge = (entry.gender || "-") + " / " + (entry.age ? entry.age + " th" : "-");
            return [
              "<tr>",
              "  <td>" + escapeHtml(formatDateTimeShort(entry.created_at)) + "</td>",
              '  <td><span class="queue-code-pill">' + escapeHtml(entry.ticket_code || "-") + "</span></td>",
              "  <td><strong>" + escapeHtml(entry.full_name) + "</strong></td>",
              "  <td>" + escapeHtml(jkAge) + "</td>",
              "  <td>" + escapeHtml(entry.occupation || "-") + "</td>",
              '  <td><a class="wa-link" href="https://wa.me/' + escapeHtml(waNum) + '" target="_blank" rel="noopener">' + escapeHtml(entry.whatsapp) + "</a></td>",
              "  <td>" + escapeHtml(entry.address) + "</td>",
              "  <td>" + escapeHtml(entry.purpose) + "</td>",
              '  <td><img src="' + entry.signature_data + '" alt="TTD ' + escapeHtml(entry.full_name) + '" class="sig-thumb" data-name="' + escapeHtml(entry.full_name) + '" /></td>',
              '  <td><button type="button" class="btn-danger btn-del-gb" style="padding:6px 10px; font-size:0.76rem;" data-id="' + entry.id + '">Hapus</button></td>',
              "</tr>"
            ].join("");
          })
          .join("");

        Array.prototype.forEach.call(gbTableBody.querySelectorAll(".sig-thumb"), function (img) {
          img.addEventListener("click", function () {
            sigModalTitle.textContent = "Tanda Tangan: " + img.getAttribute("data-name");
            sigModalImg.src = img.src;
            sigModal.classList.add("open");
            sigModal.setAttribute("aria-hidden", "false");
          });
        });

        Array.prototype.forEach.call(gbTableBody.querySelectorAll(".btn-del-gb"), function (btn) {
          btn.addEventListener("click", function () {
            var id = btn.getAttribute("data-id");
            if (!window.confirm("Hapus data pengunjung ini?")) return;
            API.deleteGuestbook(id)
              .then(function () {
                showToast("Data pengunjung dihapus.");
                loadGuestbook();
              })
              .catch(function (err) { showToast(err.message); });
          });
        });
      })
      .catch(function (err) {
        gbTableBody.innerHTML =
          '<tr><td colspan="10" style="text-align:center; padding:20px; color:var(--danger);">' + escapeHtml(err.message) + "</td></tr>";
      });
  }

  document.getElementById("btn-gb-search").addEventListener("click", loadGuestbook);
  document.getElementById("btn-gb-refresh").addEventListener("click", loadGuestbook);
  gbSearchInput.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") { ev.preventDefault(); loadGuestbook(); }
  });

  document.getElementById("btn-close-sig").addEventListener("click", function () {
    sigModal.classList.remove("open");
    sigModal.setAttribute("aria-hidden", "true");
  });

  // ==================== Display, Promo Video, Printer & QR Settings ====================
  function updatePromoVisibility() {
    var mode = selectPromoMode.value;
    groupPromoFile.style.display = mode === "local_file" ? "block" : "none";
    groupPromoUrl.style.display = mode === "url" ? "block" : "none";
  }
  selectPromoMode.addEventListener("change", updatePromoVisibility);

  function hydrateSettingsForm(state) {
    if (settingsHydrated) return;
    settingsHydrated = true;
    inputOfficerName.value = state.officerName || "";
    inputOfficerRole.value = state.officerRole || "";
    inputRunningText.value = state.runningText || "";

    var promo = state.promo || {};
    selectPromoMode.value = promo.mode || "slideshow";
    inputPromoUrl.value = promo.url || "";
    checkPromoMuted.checked = promo.muted !== false;
    promoFileStatus.textContent = promo.fileName ? "Video tersimpan: " + promo.fileName : "Belum ada file video lokal.";
    updatePromoVisibility();

    var printer = state.printer || {};
    selectPaperWidth.value = printer.paperWidth || "80mm";
    checkAutoPrint.checked = printer.autoPrint !== false;
    inputExternalUrl.value = state.externalBaseUrl || "";
  }

  document.getElementById("form-officer").addEventListener("submit", function (ev) {
    ev.preventDefault();
    Store.updateSettings({
      officerName: inputOfficerName.value,
      officerRole: inputOfficerRole.value,
      runningText: inputRunningText.value
    });
    showToast("Pengaturan tampilan dan running text jam operasional disimpan.");
  });

  document.getElementById("btn-save-promo").addEventListener("click", function () {
    var mode = selectPromoMode.value;
    var muted = checkPromoMuted.checked;
    if (mode === "local_file") {
      var file = inputPromoFile.files && inputPromoFile.files[0];
      if (file) {
        Media.savePromoVideo(file).then(function () {
          Store.updateSettings({ promo: { mode: "local_file", fileName: file.name, url: "", muted: muted } });
          Store.broadcast("VIDEO_UPDATED");
          promoFileStatus.textContent = "Video tersimpan: " + file.name;
          showToast("Video promosi lokal diterapkan.");
        });
        return;
      }
    } else if (mode === "url") {
      var url = String(inputPromoUrl.value || "").trim();
      if (!url) { showToast("Masukkan URL video terlebih dahulu."); return; }
      Store.updateSettings({ promo: { mode: "url", url: url, muted: muted } });
      Store.broadcast("VIDEO_UPDATED");
      showToast("URL video promosi diterapkan.");
      return;
    }
    Store.updateSettings({ promo: { mode: "slideshow", muted: muted } });
    Store.broadcast("VIDEO_UPDATED");
    showToast("Slideshow promosi bawaan PST diaktifkan.");
  });

  document.getElementById("btn-save-printer").addEventListener("click", function () {
    Store.updateSettings({
      printer: { paperWidth: selectPaperWidth.value, autoPrint: checkAutoPrint.checked }
    });
    showToast("Pengaturan printer thermal disimpan.");
  });

  function loadServerInfo() {
    API.getServerInfo()
      .then(function (info) {
        detectedLanUrl = info.lanUrl || "";
        lanUrlHint.innerHTML =
          "IP LAN server: <strong>" + escapeHtml(detectedLanUrl) + "</strong> (otomatis direset setiap 17:00 WIB).";
      })
      .catch(function () {});
  }

  document.getElementById("btn-use-lan-ip").addEventListener("click", function () {
    if (!detectedLanUrl) return;
    inputExternalUrl.value = detectedLanUrl;
    Store.updateSettings({ externalBaseUrl: detectedLanUrl });
    showToast("Link QR Code diatur ke: " + detectedLanUrl);
  });

  document.getElementById("btn-save-external-url").addEventListener("click", function () {
    var val = String(inputExternalUrl.value || "").trim().replace(/\/+$/, "");
    Store.updateSettings({ externalBaseUrl: val });
    showToast("Link dasar QR Code disimpan.");
  });

  document.getElementById("btn-reset-queue").addEventListener("click", function () {
    if (window.confirm("Reset seluruh nomor antrian siklus saat ini ke nol?")) {
      Store.resetDailyQueue();
      showToast("Antrian berhasil direset.");
    }
  });

  Store.subscribe(renderState);
  Store.syncFromServer().then(function () {
    updateAuthUI();
  });
})();
