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
  var offFormError = document.getElementById("officer-form-error");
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
  var offUsername = document.getElementById("off-username");
  var offPassword = document.getElementById("off-password");
  var offPasswordReqMark = document.getElementById("off-password-req-mark");
  var offPasswordHint = document.getElementById("off-password-hint");
  var btnToggleOffPassword = document.getElementById("btn-toggle-off-password");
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
      loadWaReminders();
      loadMonthlyBestOfficers();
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
      if (target === "wa-reminder") loadWaReminders();
      if (target === "best-officers") loadMonthlyBestOfficers();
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

  var OFFICER_INPUT_FIELDS = [offName, offNip, offEmail, offPosition, offWhatsapp, offUsername, offPassword];

  function clearOfficerFormError() {
    if (offFormError) {
      offFormError.textContent = "";
      offFormError.classList.remove("show");
    }
    OFFICER_INPUT_FIELDS.forEach(function (el) {
      if (el) el.classList.remove("is-invalid");
    });
  }

  function showOfficerFormError(message, fieldEl) {
    clearOfficerFormError();
    if (offFormError) {
      offFormError.textContent = message;
      offFormError.classList.add("show");
    }
    if (fieldEl) {
      fieldEl.classList.add("is-invalid");
      fieldEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      fieldEl.focus();
    }
    showToast(message);
  }

  OFFICER_INPUT_FIELDS.forEach(function (el) {
    if (!el) return;
    el.addEventListener("input", function () {
      el.classList.remove("is-invalid");
      if (offFormError && offFormError.classList.contains("show")) {
        offFormError.classList.remove("show");
      }
    });
  });

  if (btnToggleOffPassword && offPassword) {
    btnToggleOffPassword.addEventListener("click", function () {
      var isHidden = offPassword.type === "password";
      offPassword.type = isHidden ? "text" : "password";
      btnToggleOffPassword.textContent = isHidden ? "Sembunyikan" : "Lihat";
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
    if (offUsername) offUsername.value = "";
    if (offPassword) {
      offPassword.value = "";
      offPassword.type = "password";
      offPassword.required = true;
    }
    if (btnToggleOffPassword) btnToggleOffPassword.textContent = "Lihat";
    if (offPasswordReqMark) offPasswordReqMark.style.display = "inline";
    if (offPasswordHint) {
      offPasswordHint.textContent = "Minimal 6 karakter. Digunakan petugas untuk login ke aplikasi PASTI JAKSEL.";
    }
    if (offRoleOperator) offRoleOperator.checked = true;
    if (offRoleAdmin) offRoleAdmin.checked = false;
    if (btnSaveOfficer) btnSaveOfficer.textContent = "Simpan Petugas";
    btnCancelOfficer.style.display = "none";
    clearOfficerFormError();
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
            var usernameHtml = o.username
              ? '<div class="officer-username-tag">@' + escapeHtml(o.username) + "</div>"
              : "";
            return [
              "<tr>",
              "  " + avatarCell,
              "  <td><strong>" + escapeHtml(o.full_name) + "</strong>" + usernameHtml + "</td>",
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
            if (offUsername) offUsername.value = target.username || "";
            if (offPassword) {
              offPassword.value = "";
              offPassword.type = "password";
              offPassword.required = !target.username;
            }
            if (btnToggleOffPassword) btnToggleOffPassword.textContent = "Lihat";
            if (target.username) {
              if (offPasswordReqMark) offPasswordReqMark.style.display = "none";
              if (offPasswordHint) {
                offPasswordHint.textContent = "Kosongkan jika tidak ingin mengubah kata sandi.";
              }
            } else {
              if (offPasswordReqMark) offPasswordReqMark.style.display = "inline";
              if (offPasswordHint) {
                offPasswordHint.textContent = "Petugas ini belum memiliki akun login. Isi username & kata sandi minimal 6 karakter.";
              }
            }
            var roles = Array.isArray(target.roles) ? target.roles : ["operator"];
            if (offRoleOperator) offRoleOperator.checked = roles.indexOf("operator") !== -1;
            if (offRoleAdmin) offRoleAdmin.checked = roles.indexOf("admin") !== -1;
            if (btnSaveOfficer) btnSaveOfficer.textContent = "Perbarui Petugas";
            btnCancelOfficer.style.display = "inline-flex";
            clearOfficerFormError();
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
    clearOfficerFormError();

    var editId = offEditId.value;
    var existingTarget = editId
      ? officersCache.find(function (x) { return String(x.id) === String(editId); })
      : null;
    var hasLinkedUser = Boolean(existingTarget && existingTarget.username);

    var nameVal = offName.value.trim();
    var nipVal = offNip.value.replace(/\s+/g, "");
    var emailVal = offEmail.value.trim();
    var positionVal = offPosition.value.trim();
    var waVal = offWhatsapp.value.trim();
    var waDigits = waVal.replace(/\D/g, "");
    var usernameVal = offUsername ? offUsername.value.trim().toLowerCase() : "";
    var passwordVal = offPassword ? offPassword.value.trim() : "";

    if (nameVal.length < 3) {
      showOfficerFormError("Nama Lengkap wajib diisi (minimal 3 karakter).", offName);
      return;
    }
    if (!/^\d{8,20}$/.test(nipVal)) {
      showOfficerFormError("NIP wajib diisi berupa angka 8 hingga 20 digit.", offNip);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      showOfficerFormError("Email wajib diisi dengan format yang valid (contoh: nama@bps.go.id).", offEmail);
      return;
    }
    if (positionVal.length < 2) {
      showOfficerFormError("Jabatan wajib diisi.", offPosition);
      return;
    }
    if (!((waDigits.indexOf("08") === 0 || waDigits.indexOf("628") === 0) && waDigits.length >= 10 && waDigits.length <= 15)) {
      showOfficerFormError("Nomor WhatsApp aktif wajib diisi dengan format yang benar (contoh: 0812xxxxxxxx).", offWhatsapp);
      return;
    }

    var selectedRoles = [];
    if (offRoleOperator && offRoleOperator.checked) selectedRoles.push("operator");
    if (offRoleAdmin && offRoleAdmin.checked) selectedRoles.push("admin");
    if (selectedRoles.length === 0) {
      showOfficerFormError("Pilih minimal satu role petugas (Operator atau Admin).");
      return;
    }

    if (!editId) {
      if (!usernameVal) {
        showOfficerFormError("Username login wajib diisi.", offUsername);
        return;
      }
      if (!/^[a-z0-9._-]{3,32}$/.test(usernameVal)) {
        showOfficerFormError("Username harus 3–32 karakter (huruf, angka, titik, underscore, atau tanda hubung, tanpa spasi).", offUsername);
        return;
      }
      if (passwordVal.length < 6) {
        showOfficerFormError("Kata sandi login wajib diisi minimal 6 karakter.", offPassword);
        return;
      }
    } else {
      if (usernameVal && !/^[a-z0-9._-]{3,32}$/.test(usernameVal)) {
        showOfficerFormError("Username harus 3–32 karakter (huruf, angka, titik, underscore, atau tanda hubung, tanpa spasi).", offUsername);
        return;
      }
      if (passwordVal && !usernameVal && !hasLinkedUser) {
        showOfficerFormError("Username login wajib diisi untuk membuat akun login.", offUsername);
        return;
      }
      if (passwordVal && passwordVal.length < 6) {
        showOfficerFormError("Kata sandi login minimal 6 karakter.", offPassword);
        return;
      }
      if (!hasLinkedUser && usernameVal && passwordVal.length < 6) {
        showOfficerFormError("Kata sandi login wajib diisi minimal 6 karakter untuk membuat akun login baru.", offPassword);
        return;
      }
    }

    var payload = {
      full_name: nameVal,
      nip: nipVal,
      email: emailVal,
      position: positionVal,
      whatsapp: waVal,
      roles: selectedRoles,
      username: usernameVal,
      password: passwordVal,
      photo_data: currentOfficerPhotoData
    };
    var req = editId ? API.updateOfficer(editId, payload) : API.createOfficer(payload);
    req
      .then(function () {
        showToast(editId ? "Data petugas dan akun login diperbarui." : "Petugas baru dan akun login berhasil ditambahkan.");
        resetOfficerForm();
        loadOfficers().then(loadSchedule);
        Store.syncFromServer();
      })
      .catch(function (err) {
        showOfficerFormError(err.message);
      });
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

  // ==================== Automasi WA Chatbot Pengingat & Konfirmasi Piket ====================
  var waBotStatePillEl = document.getElementById("wa-bot-state-pill");
  var waBotTallyPillEl = document.getElementById("wa-bot-tally-pill");
  var waWebhookUrlTextEl = document.getElementById("wa-webhook-url-text");
  var btnCopyWebhookEl = document.getElementById("btn-copy-webhook");
  var btnWaRunAutoEl = document.getElementById("btn-wa-run-auto");
  var btnWaRunFollowupEl = document.getElementById("btn-wa-run-followup");
  var waAbsentAlertEl = document.getElementById("wa-absent-alert");
  var waAbsentAlertTextEl = document.getElementById("wa-absent-alert-text");
  var btnGotoScheduleReplaceEl = document.getElementById("btn-goto-schedule-replace");

  var waSenderBadgeEl = document.getElementById("wa-sender-badge");
  var waTargetDateEl = document.getElementById("wa-target-date");
  var waTargetDateInfoEl = document.getElementById("wa-target-date-info");
  var waTomorrowListEl = document.getElementById("wa-tomorrow-officers-list");
  var waLogsTbodyEl = document.getElementById("wa-logs-tbody");
  var waBusinessNameEl = document.getElementById("wa-business-name");
  var waBusinessPhoneEl = document.getElementById("wa-business-phone");
  var waProviderEl = document.getElementById("wa-provider");
  var waApiFieldsEl = document.getElementById("wa-api-fields");
  var waGroupPhoneIdEl = document.getElementById("wa-group-phone-id");
  var waGroupApiUrlEl = document.getElementById("wa-group-api-url");
  var waPhoneNumberIdEl = document.getElementById("wa-phone-number-id");
  var waApiUrlEl = document.getElementById("wa-api-url");
  var waApiTokenEl = document.getElementById("wa-api-token");
  var waTokenHintEl = document.getElementById("wa-token-hint");
  var waChatbotEnabledEl = document.getElementById("wa-chatbot-enabled");
  var waAutoEnabledEl = document.getElementById("wa-auto-enabled");
  var waAutoTimeEl = document.getElementById("wa-auto-time");
  var waFollowupEnabledEl = document.getElementById("wa-followup-enabled");
  var waFollowupTimeEl = document.getElementById("wa-followup-time");
  var waWebhookTokenEl = document.getElementById("wa-webhook-token");
  var waMessageTemplateEl = document.getElementById("wa-message-template");
  var formWaConfigEl = document.getElementById("form-wa-config");

  var formWaBotSimEl = document.getElementById("form-wa-bot-sim");
  var waSimOfficerEl = document.getElementById("wa-sim-officer");
  var waSimInputEl = document.getElementById("wa-sim-input");
  var waBotChatFeedEl = document.getElementById("wa-bot-chat-feed");
  var btnRefreshWaChatEl = document.getElementById("btn-refresh-wa-chat");

  var waLastLoadedDate = "";
  var waLastConfig = null;
  var waLastOfficers = [];
  var waLastWebhookUrl = "";

  function toggleWaApiFields() {
    if (!waProviderEl || !waApiFieldsEl) return;
    var p = waProviderEl.value;
    if (p === "wa_web") {
      waApiFieldsEl.style.display = "none";
    } else {
      waApiFieldsEl.style.display = "block";
      if (waGroupPhoneIdEl) waGroupPhoneIdEl.style.display = p === "meta_cloud_api" ? "block" : "none";
      if (waGroupApiUrlEl) waGroupApiUrlEl.style.display = p === "custom_gateway" ? "block" : "none";
    }
  }
  if (waProviderEl) waProviderEl.addEventListener("change", toggleWaApiFields);

  function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch (e) {}
      ta.remove();
      resolve();
    });
  }

  function currentAdminSenderName() {
    var sess = Auth.getSession();
    return (sess && (sess.full_name || sess.username)) || "Admin";
  }

  function confirmationBadgeClass(status) {
    if (status === "Terkonfirmasi Hadir") return "wa-confirm-badge confirmed";
    if (status === "Berhalangan") return "wa-confirm-badge absent";
    return "wa-confirm-badge waiting";
  }

  function renderWaChatFeed(messages) {
    if (!waBotChatFeedEl) return;
    if (!messages || messages.length === 0) {
      waBotChatFeedEl.innerHTML =
        '<div class="queue-empty">Belum ada percakapan chatbot. Klik <strong>Jalankan Automasi H-1 Sekarang</strong> atau simulasikan balasan petugas di atas.</div>';
      return;
    }
    waBotChatFeedEl.innerHTML = messages
      .map(function (m) {
        var dirCls = m.direction === "in" ? "in" : "out";
        var senderLbl = m.direction === "in" ? (m.officer_name || m.phone) : "WA Chatbot PASTI JAKSEL";
        var intentTag = m.intent ? " • " + m.intent : "";
        return [
          '<div class="wa-chat-bubble ' + dirCls + '">',
          '  <div class="wa-chat-meta">' + escapeHtml(senderLbl) + " &bull; " + escapeHtml(formatDateTimeShort(m.created_at)) + escapeHtml(intentTag) + "</div>",
          "  <div>" + escapeHtml(m.message_text) + "</div>",
          "</div>"
        ].join("");
      })
      .join("");
    waBotChatFeedEl.scrollTop = waBotChatFeedEl.scrollHeight;
  }

  function renderWaSimOfficerSelect(officers) {
    if (!waSimOfficerEl) return;
    var prev = waSimOfficerEl.value;
    var list = officers && officers.length ? officers : officersCache;
    waSimOfficerEl.innerHTML = list
      .map(function (o) {
        var val = o.whatsapp || "";
        return '<option value="' + escapeHtml(val) + '">' + escapeHtml(o.full_name) + " (" + escapeHtml(val) + ")</option>";
      })
      .join("");
    if (prev) {
      var match = Array.prototype.some.call(waSimOfficerEl.options, function (opt) { return opt.value === prev; });
      if (match) waSimOfficerEl.value = prev;
    }
  }

  function renderWaLogs(logs) {
    if (!waLogsTbodyEl) return;
    if (!logs || logs.length === 0) {
      waLogsTbodyEl.innerHTML =
        '<tr><td colspan="7" style="text-align:center; padding:18px; color:var(--text-soft);">Belum ada riwayat pengingat dikirim.</td></tr>';
      return;
    }
    waLogsTbodyEl.innerHTML = logs
      .map(function (lg) {
        var stCls = lg.status === "Gagal" ? "predicate-pill fair" : "wa-status-pill sent";
        return [
          "<tr>",
          "  <td>" + escapeHtml(formatDateTimeShort(lg.created_at)) + "</td>",
          "  <td>" + escapeHtml(lg.duty_date) + "</td>",
          "  <td><strong>" + escapeHtml(lg.officer_name) + "</strong></td>",
          "  <td>" + escapeHtml(lg.officer_whatsapp) + "</td>",
          "  <td>" + escapeHtml(lg.sender_whatsapp) + "</td>",
          "  <td>" + escapeHtml(lg.channel) + "</td>",
          '  <td><span class="' + stCls + '" title="' + escapeHtml(lg.detail || "") + '">' + escapeHtml(lg.status) + "</span></td>",
          "</tr>"
        ].join("");
      })
      .join("");
  }

  function loadWaReminders(dateOverride) {
    if (!hasAdminAccess() || !waTomorrowListEl) return;
    var reqDate = dateOverride !== undefined ? dateOverride : (waTargetDateEl ? waTargetDateEl.value : "");
    Promise.all([API.getWaReminders(reqDate), API.getWaBotStatus(reqDate)])
      .then(function (pair) {
        var data = pair[0] || {};
        var bot = pair[1] || {};
        var cfg = bot.config || data.config || {};
        var summary = bot.summary || { total: 0, confirmed: 0, absent: 0, pending: 0 };

        waLastConfig = cfg;
        waLastLoadedDate = bot.targetDate || data.targetDate || "";
        waLastOfficers = bot.officers || data.officers || [];
        waLastWebhookUrl = bot.webhookUrl || "";

        if (waWebhookUrlTextEl && waLastWebhookUrl) {
          waWebhookUrlTextEl.textContent = waLastWebhookUrl;
        }
        if (waBotStatePillEl) {
          var isOn = Boolean(cfg.chatbot_enabled);
          waBotStatePillEl.textContent = isOn ? "Automasi Chatbot Aktif" : "Chatbot Nonaktif";
          waBotStatePillEl.className = isOn ? "wa-status-pill sent" : "wa-status-pill pending";
        }
        if (waBotTallyPillEl) {
          waBotTallyPillEl.textContent =
            "Hadir: " + summary.confirmed + " • Izin: " + summary.absent + " • Menunggu: " + summary.pending;
        }
        if (waAbsentAlertEl && waAbsentAlertTextEl) {
          var alerts = bot.absentAlerts || [];
          if (alerts.length > 0) {
            waAbsentAlertEl.style.display = "flex";
            waAbsentAlertTextEl.innerHTML = alerts
              .map(function (a) {
                return (
                  "<strong>" +
                  escapeHtml(a.full_name) +
                  "</strong> melaporkan berhalangan pada " +
                  escapeHtml(a.duty_date) +
                  " (Alasan: " +
                  escapeHtml(a.note || "-") +
                  ")."
                );
              })
              .join("<br>");
          } else {
            waAbsentAlertEl.style.display = "none";
          }
        }

        if (waTargetDateEl && waLastLoadedDate) waTargetDateEl.value = waLastLoadedDate;
        if (waSenderBadgeEl) {
          waSenderBadgeEl.textContent = "WA Bisnis: " + (cfg.business_phone || "-");
        }
        if (waTargetDateInfoEl) {
          waTargetDateInfoEl.innerHTML =
            "Jadwal piket: <strong>" +
            escapeHtml((data.targetDayName || bot.targetDayName) + ", " + (data.targetDateFormatted || bot.targetDateFormatted)) +
            "</strong> &bull; Jam layanan: " +
            escapeHtml(data.serviceHours || bot.serviceHours || "-");
        }

        if (waBusinessNameEl) waBusinessNameEl.value = cfg.business_name || "";
        if (waBusinessPhoneEl) waBusinessPhoneEl.value = cfg.business_phone || "";
        if (waProviderEl) waProviderEl.value = cfg.provider || "wa_web";
        if (waPhoneNumberIdEl) waPhoneNumberIdEl.value = cfg.phone_number_id || "";
        if (waApiUrlEl) waApiUrlEl.value = cfg.api_url || "";
        if (waApiTokenEl) waApiTokenEl.value = "";
        if (waTokenHintEl) {
          waTokenHintEl.textContent = cfg.has_api_token
            ? "Token tersimpan: " + (cfg.api_token_masked || "••••") + " (kosongkan jika tidak diganti)."
            : "Belum ada token API tersimpan.";
        }
        if (waChatbotEnabledEl) waChatbotEnabledEl.checked = cfg.chatbot_enabled !== 0;
        if (waAutoEnabledEl) waAutoEnabledEl.checked = Boolean(cfg.auto_send_enabled);
        if (waAutoTimeEl) waAutoTimeEl.value = cfg.auto_send_time || "16:00";
        if (waFollowupEnabledEl) waFollowupEnabledEl.checked = cfg.followup_enabled !== 0;
        if (waFollowupTimeEl) waFollowupTimeEl.value = cfg.followup_time || "19:00";
        if (waWebhookTokenEl) waWebhookTokenEl.value = cfg.webhook_verify_token || "";
        if (waMessageTemplateEl) waMessageTemplateEl.value = cfg.message_template || "";
        toggleWaApiFields();

        renderWaSimOfficerSelect(waLastOfficers);
        renderWaChatFeed(bot.messages || []);

        if (waLastOfficers.length === 0) {
          waTomorrowListEl.innerHTML =
            '<div class="queue-empty">Belum ada petugas piket yang dijadwalkan pada tanggal <strong>' +
            escapeHtml(waLastLoadedDate) +
            "</strong>. Atur jadwal di tab <strong>Jadwal &amp; Matrik Piket</strong>.</div>";
        } else {
          var isApiMode = cfg.provider === "meta_cloud_api" || cfg.provider === "custom_gateway";
          waTomorrowListEl.innerHTML = waLastOfficers
            .map(function (off) {
              var hasPhoto = off.photo_data && off.photo_data.indexOf("data:image/") === 0;
              var avatarHtml = hasPhoto
                ? '<img src="' + off.photo_data + '" alt="' + escapeHtml(off.full_name) + '" class="officer-avatar-img" style="cursor:default;" />'
                : '<div class="officer-avatar-initials">' + escapeHtml(getOfficerInitials(off.full_name)) + "</div>";
              var pillCls = off.reminded ? "wa-status-pill sent" : "wa-status-pill pending";
              var confStatus = off.confirmation_status || "Menunggu Konfirmasi";
              var confCls = confirmationBadgeClass(confStatus);
              var noteHtml =
                confStatus === "Berhalangan" && off.confirmation_note
                  ? '<div style="font-size:0.78rem; color:#991b1b; font-weight:700;">Alasan izin: ' + escapeHtml(off.confirmation_note) + "</div>"
                  : "";
              return [
                '<div class="wa-officer-card" data-oid="' + off.officer_id + '">',
                '  <div class="wa-officer-head">',
                '    <div class="wa-officer-profile">',
                "      " + avatarHtml,
                "      <div>",
                '        <div class="wa-officer-name">Petugas ' + off.slot + ": " + escapeHtml(off.full_name) + "</div>",
                '        <div class="wa-officer-meta">' + escapeHtml(off.position) + " &bull; WA: <strong>" + escapeHtml(off.whatsapp) + "</strong></div>",
                "      </div>",
                "    </div>",
                '    <div class="inline-row" style="gap:6px;">',
                '      <span class="' + confCls + '">' + escapeHtml(confStatus) + "</span>",
                '      <span class="' + pillCls + '">' + escapeHtml(off.last_status) + "</span>",
                "    </div>",
                "  </div>",
                "  " + noteHtml,
                '  <pre class="wa-msg-preview">' + escapeHtml(off.message_preview) + "</pre>",
                '  <div class="wa-actions-row">',
                '    <button type="button" class="btn-primary btn-compact-primary btn-wa-open" data-oid="' + off.officer_id + '">Kirim via WA Bisnis</button>',
                isApiMode
                  ? '    <button type="button" class="btn-secondary btn-wa-api" data-oid="' + off.officer_id + '" style="padding:7px 12px; font-size:0.8rem;">Kirim Otomatis (API)</button>'
                  : "",
                '    <button type="button" class="btn-compact btn-wa-copy" data-oid="' + off.officer_id + '">Salin Pesan</button>',
                "  </div>",
                "</div>"
              ].join("");
            })
            .join("");

          Array.prototype.forEach.call(waTomorrowListEl.querySelectorAll(".btn-wa-open"), function (btn) {
            btn.addEventListener("click", function () {
              var oid = parseInt(btn.getAttribute("data-oid"), 10);
              var target = waLastOfficers.find(function (x) { return x.officer_id === oid; });
              if (!target) return;
              if (target.wa_url) {
                window.open(target.wa_url, "_blank", "noopener");
              }
              API.sendWaReminder({
                duty_date: waLastLoadedDate,
                officer_id: oid,
                mode: "wa_web",
                sent_by: currentAdminSenderName()
              })
                .then(function () {
                  showToast("Membuka WhatsApp Bisnis untuk mengirim pengingat ke " + target.full_name + ".");
                  loadWaReminders(waLastLoadedDate);
                })
                .catch(function (err) { showToast(err.message); });
            });
          });

          Array.prototype.forEach.call(waTomorrowListEl.querySelectorAll(".btn-wa-api"), function (btn) {
            btn.addEventListener("click", function () {
              var oid = parseInt(btn.getAttribute("data-oid"), 10);
              var target = waLastOfficers.find(function (x) { return x.officer_id === oid; });
              if (!target) return;
              API.sendWaReminder({
                duty_date: waLastLoadedDate,
                officer_id: oid,
                mode: "api",
                sent_by: currentAdminSenderName()
              })
                .then(function (res) {
                  var first = res.results && res.results[0];
                  showToast((first && first.detail) || "Proses kirim API selesai.");
                  loadWaReminders(waLastLoadedDate);
                })
                .catch(function (err) { showToast(err.message); });
            });
          });

          Array.prototype.forEach.call(waTomorrowListEl.querySelectorAll(".btn-wa-copy"), function (btn) {
            btn.addEventListener("click", function () {
              var oid = parseInt(btn.getAttribute("data-oid"), 10);
              var target = waLastOfficers.find(function (x) { return x.officer_id === oid; });
              if (!target) return;
              copyTextToClipboard(target.message_preview).then(function () {
                showToast("Pesan pengingat untuk " + target.full_name + " disalin.");
              });
            });
          });
        }

        renderWaLogs(data.logs || []);
      })
      .catch(function (err) {
        waTomorrowListEl.innerHTML = '<div class="form-error show">' + escapeHtml(err.message) + "</div>";
      });
  }

  if (btnCopyWebhookEl) {
    btnCopyWebhookEl.addEventListener("click", function () {
      if (!waLastWebhookUrl) return;
      copyTextToClipboard(waLastWebhookUrl).then(function () {
        showToast("URL Webhook WA Chatbot berhasil disalin.");
      });
    });
  }
  if (btnWaRunAutoEl) {
    btnWaRunAutoEl.addEventListener("click", function () {
      API.runWaBotAutomation({ duty_date: waLastLoadedDate, stage: "h1" })
        .then(function (res) {
          var cnt = (res.results || []).length;
          showToast("Automasi WA Chatbot H-1 dijalankan untuk " + cnt + " petugas piket.");
          loadWaReminders(waLastLoadedDate);
        })
        .catch(function (err) { showToast(err.message); });
    });
  }
  if (btnWaRunFollowupEl) {
    btnWaRunFollowupEl.addEventListener("click", function () {
      API.runWaBotAutomation({ duty_date: waLastLoadedDate, stage: "followup" })
        .then(function (res) {
          var cnt = (res.results || []).length;
          showToast(
            cnt > 0
              ? "Follow-up otomatis dikirim ke " + cnt + " petugas yang belum konfirmasi."
              : "Seluruh petugas terjadwal sudah melakukan konfirmasi."
          );
          loadWaReminders(waLastLoadedDate);
        })
        .catch(function (err) { showToast(err.message); });
    });
  }
  if (btnGotoScheduleReplaceEl) {
    btnGotoScheduleReplaceEl.addEventListener("click", function () {
      var schedTabBtn = document.getElementById("tab-btn-schedule");
      if (schedTabBtn) schedTabBtn.click();
    });
  }
  if (btnRefreshWaChatEl) {
    btnRefreshWaChatEl.addEventListener("click", function () {
      loadWaReminders(waLastLoadedDate);
    });
  }
  function submitWaBotSimulation(msgText) {
    var phone = waSimOfficerEl ? waSimOfficerEl.value : "";
    var clean = String(msgText || "").trim();
    if (!phone || !clean) {
      showToast("Pilih petugas dan masukkan teks balasan simulasi.");
      return;
    }
    API.sendWaBotWebhookSim({
      phone: phone,
      message: clean,
      duty_date: waLastLoadedDate,
      simulate: true
    })
      .then(function (res) {
        if (waSimInputEl) waSimInputEl.value = "";
        showToast("Balasan diproses WA Chatbot (" + (res.intent || "ok") + ").");
        loadWaReminders(waLastLoadedDate);
      })
      .catch(function (err) { showToast(err.message); });
  }
  if (formWaBotSimEl) {
    formWaBotSimEl.addEventListener("submit", function (ev) {
      ev.preventDefault();
      submitWaBotSimulation(waSimInputEl ? waSimInputEl.value : "");
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll(".wa-bot-chip"), function (chip) {
    chip.addEventListener("click", function () {
      submitWaBotSimulation(chip.getAttribute("data-cmd") || chip.textContent);
    });
  });

  var btnWaLoadDate = document.getElementById("btn-wa-load-date");
  if (btnWaLoadDate) {
    btnWaLoadDate.addEventListener("click", function () {
      loadWaReminders(waTargetDateEl.value);
    });
  }
  var btnRefreshWaLogs = document.getElementById("btn-refresh-wa-logs");
  if (btnRefreshWaLogs) {
    btnRefreshWaLogs.addEventListener("click", function () {
      loadWaReminders(waLastLoadedDate);
    });
  }
  var btnWaSendAll = document.getElementById("btn-wa-send-all");
  if (btnWaSendAll) {
    btnWaSendAll.addEventListener("click", function () {
      if (!waLastOfficers.length) {
        showToast("Belum ada petugas piket terjadwal pada tanggal tersebut.");
        return;
      }
      var mode =
        waLastConfig && (waLastConfig.provider === "meta_cloud_api" || waLastConfig.provider === "custom_gateway")
          ? "api"
          : "wa_web";
      if (mode === "wa_web" && waLastOfficers[0] && waLastOfficers[0].wa_url) {
        window.open(waLastOfficers[0].wa_url, "_blank", "noopener");
      }
      API.sendWaReminder({
        duty_date: waLastLoadedDate,
        officer_id: "all",
        mode: mode,
        sent_by: currentAdminSenderName()
      })
        .then(function (res) {
          var count = (res.results || []).length;
          showToast(
            mode === "api"
              ? "Pengingat API diproses untuk " + count + " petugas piket."
              : "Pengingat dicatat untuk " + count + " petugas piket. Klik tombol per petugas jika browser membatasi popup tab kedua."
          );
          loadWaReminders(waLastLoadedDate);
        })
        .catch(function (err) { showToast(err.message); });
    });
  }

  if (formWaConfigEl) {
    formWaConfigEl.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var payload = {
        business_name: waBusinessNameEl.value.trim(),
        business_phone: waBusinessPhoneEl.value.trim(),
        provider: waProviderEl.value,
        phone_number_id: waPhoneNumberIdEl.value.trim(),
        api_url: waApiUrlEl.value.trim(),
        api_token: waApiTokenEl.value.trim(),
        chatbot_enabled: waChatbotEnabledEl && waChatbotEnabledEl.checked ? 1 : 0,
        auto_send_enabled: waAutoEnabledEl.checked ? 1 : 0,
        auto_send_time: waAutoTimeEl.value || "16:00",
        followup_enabled: waFollowupEnabledEl && waFollowupEnabledEl.checked ? 1 : 0,
        followup_time: (waFollowupTimeEl && waFollowupTimeEl.value) || "19:00",
        webhook_verify_token: (waWebhookTokenEl && waWebhookTokenEl.value.trim()) || "pasti-jaksel-wa-bot-2026",
        message_template: waMessageTemplateEl.value.trim()
      };
      API.saveWaReminderConfig(payload)
        .then(function () {
          showToast("Konfigurasi WhatsApp Bisnis BPS Jaksel berhasil disimpan.");
          loadWaReminders(waLastLoadedDate);
        })
        .catch(function (err) { showToast(err.message); });
    });
  }

  // ==================== Rekap Penilaian Petugas Terbaik Bulanan ====================
  var bestTitleEl = document.getElementById("best-officers-title");
  var bestMonthInputEl = document.getElementById("best-month-input");
  var bestExportCsvEl = document.getElementById("btn-best-export-csv");
  var bestKpiTotalEl = document.getElementById("best-kpi-total");
  var bestKpiAvgEl = document.getElementById("best-kpi-avg");
  var bestKpiRatedEl = document.getElementById("best-kpi-rated");
  var bestKpiWinnerEl = document.getElementById("best-kpi-winner");
  var bestPodiumGridEl = document.getElementById("best-podium-grid");
  var bestScoreBarsEl = document.getElementById("best-score-bars");
  var bestOfficersTbodyEl = document.getElementById("best-officers-tbody");

  function getCurrentMonthKey() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function predicateClass(pred) {
    if (pred === "Sangat Baik") return "excellent";
    if (pred === "Baik") return "good";
    if (pred === "Cukup" || pred === "Perlu Pembinaan") return "fair";
    return "none";
  }

  function loadMonthlyBestOfficers() {
    if (!hasAdminAccess() || !bestOfficersTbodyEl) return;
    if (bestMonthInputEl && !bestMonthInputEl.value) {
      bestMonthInputEl.value = getCurrentMonthKey();
    }
    var monthKey = (bestMonthInputEl && bestMonthInputEl.value) || getCurrentMonthKey();
    if (bestExportCsvEl) {
      bestExportCsvEl.href = "/api/ratings/monthly-recap.csv?month=" + encodeURIComponent(monthKey);
    }

    API.getMonthlyBestOfficers(monthKey)
      .then(function (data) {
        var summary = data.summary || {};
        var rankings = data.rankings || [];
        if (bestTitleEl) {
          bestTitleEl.textContent = "Rekap Penilaian Petugas / Operator Terbaik • " + (data.monthLabel || monthKey);
        }
        if (bestKpiTotalEl) bestKpiTotalEl.textContent = String(summary.totalRatings || 0);
        if (bestKpiAvgEl) bestKpiAvgEl.textContent = Number(summary.avgScore || 0).toFixed(2) + " / 5";
        if (bestKpiRatedEl) bestKpiRatedEl.textContent = (summary.ratedOfficers || 0) + " / " + (summary.totalOfficers || 0);
        if (bestKpiWinnerEl) {
          bestKpiWinnerEl.textContent = summary.bestOfficer ? summary.bestOfficer.full_name : "Belum Ada";
        }

        // Top 3 Podium (display order #2, #1, #3 when 3 rated officers exist)
        var rated = rankings.filter(function (r) { return r.rating_count > 0; }).slice(0, 3);
        if (bestPodiumGridEl) {
          if (rated.length === 0) {
            bestPodiumGridEl.innerHTML =
              '<div class="queue-empty" style="grid-column: 1 / -1;">Belum ada penilaian masuk pada bulan ' +
              escapeHtml(data.monthLabel || monthKey) +
              ".</div>";
          } else {
            var displayOrder = rated.length === 3 ? [rated[1], rated[0], rated[2]] : rated;
            bestPodiumGridEl.innerHTML = displayOrder
              .map(function (r) {
                var rankCls = "rank-" + r.rank;
                var medalLbl = r.rank === 1 ? "Juara 1 • Terbaik" : r.rank === 2 ? "Peringkat 2" : "Peringkat 3";
                var hasPhoto = r.photo_data && r.photo_data.indexOf("data:image/") === 0;
                var avatar = hasPhoto
                  ? '<img src="' + r.photo_data + '" alt="' + escapeHtml(r.full_name) + '" class="podium-avatar-img" />'
                  : '<div class="podium-avatar-initials">' + escapeHtml(getOfficerInitials(r.full_name)) + "</div>";
                return [
                  '<div class="podium-card ' + rankCls + '">',
                  '  <span class="podium-medal">' + medalLbl + "</span>",
                  "  " + avatar,
                  '  <div class="podium-name">' + escapeHtml(r.full_name) + "</div>",
                  '  <div class="podium-pos">' + escapeHtml(r.position) + "</div>",
                  '  <div class="podium-score">' + Number(r.avg_score).toFixed(2) + ' <span style="font-size:0.9rem; color:var(--text-soft);">/ 5</span></div>',
                  '  <div class="podium-stats-row">',
                  "    <span>" + r.rating_count + " ulasan</span>",
                  "    <span>" + r.duty_days + " hari piket</span>",
                  "    <span>Indeks " + Number(r.weighted_score).toFixed(2) + "</span>",
                  "  </div>",
                  "</div>"
                ].join("");
              })
              .join("");
          }
        }

        // Comparison bars
        if (bestScoreBarsEl) {
          if (rated.length === 0) {
            bestScoreBarsEl.innerHTML = '<div style="font-size:0.84rem; color:var(--text-soft);">Belum ada grafik perbandingan bulan ini.</div>';
          } else {
            bestScoreBarsEl.innerHTML = rankings
              .filter(function (r) { return r.rating_count > 0; })
              .map(function (r) {
                var pct = Math.min(100, Math.round((r.avg_score / 5) * 100));
                return [
                  '<div class="rating-bar-row">',
                  '  <div class="rating-bar-head">',
                  "    <span>#" + r.rank + " &bull; " + escapeHtml(r.full_name) + " (" + r.rating_count + " ulasan)</span>",
                  "    <span>" + Number(r.avg_score).toFixed(2) + " / 5 (" + Number(r.satisfaction_pct).toFixed(1) + "%)</span>",
                  "  </div>",
                  '  <div class="rating-bar-track"><div class="rating-bar-fill" style="width:' + pct + '%;"></div></div>',
                  "</div>"
                ].join("");
              })
              .join("");
          }
        }

        // Full monthly table
        if (rankings.length === 0) {
          bestOfficersTbodyEl.innerHTML =
            '<tr><td colspan="10" style="text-align:center; padding:22px; color:var(--text-soft);">Belum ada data petugas.</td></tr>';
          return;
        }
        bestOfficersTbodyEl.innerHTML = rankings
          .map(function (r) {
            var rankHtml =
              r.rank !== null
                ? '<span class="rank-badge' + (r.rank <= 3 ? " r" + r.rank : "") + '">#' + r.rank + "</span>"
                : '<span class="rank-badge">-</span>';
            var hasPhoto = r.photo_data && r.photo_data.indexOf("data:image/") === 0;
            var avatarHtml = hasPhoto
              ? '<img src="' + r.photo_data + '" alt="' + escapeHtml(r.full_name) + '" class="officer-avatar-img" style="cursor:default;" />'
              : '<div class="officer-avatar-initials">' + escapeHtml(getOfficerInitials(r.full_name)) + "</div>";
            return [
              "<tr>",
              "  <td>" + rankHtml + "</td>",
              "  <td>" + avatarHtml + "</td>",
              "  <td><strong>" + escapeHtml(r.full_name) + '</strong><div style="font-size:0.76rem; color:var(--text-soft);">NIP: ' + escapeHtml(r.nip) + "</div></td>",
              "  <td>" + escapeHtml(r.position) + "</td>",
              "  <td>" + r.duty_days + " hari</td>",
              "  <td>" + r.rating_count + " ulasan</td>",
              "  <td><strong>" + Number(r.avg_score).toFixed(2) + " / 5</strong></td>",
              "  <td>" + Number(r.satisfaction_pct).toFixed(1) + "%</td>",
              "  <td><strong>" + Number(r.weighted_score).toFixed(2) + "</strong></td>",
              '  <td><span class="predicate-pill ' + predicateClass(r.predicate) + '">' + escapeHtml(r.predicate) + "</span></td>",
              "</tr>"
            ].join("");
          })
          .join("");
      })
      .catch(function (err) {
        bestOfficersTbodyEl.innerHTML =
          '<tr><td colspan="10" style="text-align:center; padding:20px; color:var(--danger);">' + escapeHtml(err.message) + "</td></tr>";
      });
  }

  var btnBestLoad = document.getElementById("btn-best-load");
  if (btnBestLoad) btnBestLoad.addEventListener("click", loadMonthlyBestOfficers);
  if (bestMonthInputEl) bestMonthInputEl.addEventListener("change", loadMonthlyBestOfficers);

  Store.subscribe(renderState);
  Store.syncFromServer().then(function () {
    updateAuthUI();
  });
})();
