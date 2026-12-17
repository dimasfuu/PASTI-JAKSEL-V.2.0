(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;
  var Auth = window.PastiAuth;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  ["A", "B", "C"].forEach(function (key) {
    var iconBox = document.getElementById("icon-service-" + key);
    if (iconBox) iconBox.innerHTML = Brand.SERVICE_ICONS[key];
  });

  var selectedService = null;
  var lastIssuedTicket = null;
  var lastWaitingAhead = 0;
  var ticketCountdownTimer = null;
  var displayWindowRef = null;
  var lastPongAt = 0;

  var clockEl = document.getElementById("ribbon-clock");
  var dateEl = document.getElementById("ribbon-date");
  var heroServingEl = document.getElementById("hero-serving-code");
  var heroWaitingEl = document.getElementById("hero-waiting-total");
  var selectedBadgeEl = document.getElementById("selected-badge");
  var selectedLabelEl = document.getElementById("selected-label");
  var printBtnEl = document.getElementById("btn-print-ticket");
  var statusDotEl = document.getElementById("display-status-dot");

  var kioskRunningTextEl = document.getElementById("kiosk-running-text");

  var ticketModal = document.getElementById("ticket-modal");
  var modalTicketCode = document.getElementById("modal-ticket-code");
  var modalTicketService = document.getElementById("modal-ticket-service");
  var modalTicketMeta = document.getElementById("modal-ticket-meta");
  var ticketCountdownEl = document.getElementById("ticket-countdown");
  var modalTicketQr = document.getElementById("modal-ticket-qr");
  var modalVisitorLink = document.getElementById("modal-visitor-link");
  var printAreaEl = document.getElementById("ticket-print-area");

  function showToast(message) {
    var container = document.getElementById("toast-container");
    if (!container) return;
    var el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 4200);
  }

  function updateClock() {
    var now = new Date();
    if (clockEl) clockEl.textContent = Brand.formatClockWIB(now);
    if (dateEl) dateEl.textContent = Brand.formatDateID(now);
  }

  updateClock();
  setInterval(updateClock, 1000);

  function renderState(state) {
    var current = Store.getCurrentTicket(state);
    var stats = Store.getWaitingStats(state);

    if (heroServingEl) {
      heroServingEl.textContent = current ? current.code : "---";
    }
    if (heroWaitingEl) {
      heroWaitingEl.textContent = String(stats.total);
    }
    if (kioskRunningTextEl && state.runningText && kioskRunningTextEl.textContent !== state.runningText) {
      kioskRunningTextEl.textContent = state.runningText;
    }

    ["A", "B", "C"].forEach(function (key) {
      var nextEl = document.getElementById("next-" + key);
      var waitEl = document.getElementById("wait-" + key);
      if (nextEl) nextEl.textContent = Store.getNextCodePreview(state, key);
      if (waitEl) waitEl.textContent = (stats[key] || 0) + " menunggu";
    });

    updateSelectionUI(state);
  }

  function updateSelectionUI(state) {
    var st = state || Store.getState();
    ["A", "B", "C"].forEach(function (key) {
      var card = document.getElementById("card-service-" + key);
      if (!card) return;
      if (selectedService === key) {
        card.classList.add("selected");
      } else {
        card.classList.remove("selected");
      }
    });

    if (selectedService && Store.SERVICES[selectedService]) {
      var svc = Store.SERVICES[selectedService];
      var previewNum = Store.getNextCodePreview(st, selectedService);
      selectedBadgeEl.textContent = selectedService;
      selectedBadgeEl.classList.add("active");
      selectedLabelEl.textContent = svc.key + ". " + svc.name + " (Nomor: " + previewNum + ")";
      printBtnEl.disabled = false;
    } else {
      selectedBadgeEl.textContent = "?";
      selectedBadgeEl.classList.remove("active");
      selectedLabelEl.textContent = "Belum ada layanan dipilih — pilih A, B, atau C";
      printBtnEl.disabled = true;
    }
  }

  ["A", "B", "C"].forEach(function (key) {
    var card = document.getElementById("card-service-" + key);
    if (card) {
      card.addEventListener("click", function () {
        selectedService = key;
        updateSelectionUI();
      });
    }
  });

  function buildThermalTicketHTML(ticket, waitingAhead, state) {
    var paperWidth = (state.printer && state.printer.paperWidth) || "80mm";
    var visitorUrl = Store.getExternalVisitorUrl(ticket.code, state);
    var qrSvg = window.PastiQR ? window.PastiQR.toSVG(visitorUrl, { size: 160 }) : "";
    printAreaEl.className = paperWidth === "58mm" ? "paper-58mm" : "paper-80mm";
    return [
      '<div class="thermal-logo">' + Brand.BPS_LOGO_MONO_SVG + "</div>",
      '<div class="thermal-title">PASTI JAKSEL</div>',
      '<div class="thermal-sub">Pelayanan Anjungan Statistik Terpadu<br>BPS Kota Administrasi Jakarta Selatan</div>',
      '<div class="thermal-divider"></div>',
      '<div class="thermal-label">Nomor Antrian Anda</div>',
      '<div class="thermal-number">' + ticket.code + "</div>",
      '<div class="thermal-service">' + ticket.service + ". " + ticket.serviceName + "</div>",
      '<div class="thermal-loket">' + (state.loketName || "LOKET 1") + "</div>",
      '<div class="thermal-divider"></div>',
      '<div class="thermal-meta">',
      "Tanggal : " + Brand.formatDateID(ticket.createdAt) + "<br>",
      "Waktu   : " + Brand.formatClockWIB(ticket.createdAt) + "<br>",
      "Sisa Antrian di Depan : " + waitingAhead,
      "</div>",
      '<div class="thermal-divider"></div>',
      '<div class="thermal-qr">' + qrSvg + "</div>",
      '<div class="thermal-qr-caption">Scan QR untuk Pantau Antrian, Buku Tamu &amp; Penilaian</div>',
      '<div class="thermal-qr-url">' + visitorUrl + "</div>",
      '<div class="thermal-divider"></div>',
      '<div class="thermal-foot">Mohon menunggu hingga nomor Anda dipanggil pada layar antrian.<br>Terima kasih telah mengunjungi PST BPS Jakarta Selatan.</div>'
    ].join("");
  }

  function triggerPrint(state) {
    var st = state || Store.getState();
    if (st.printer && st.printer.autoPrint === false) {
      showToast("Tiket " + lastIssuedTicket.code + " dibuat (Auto-print dinonaktifkan).");
      return;
    }
    setTimeout(function () {
      try {
        window.print();
      } catch (e) {
        showToast("Tidak dapat membuka dialog printer browser.");
      }
    }, 150);
  }

  function closeTicketModal() {
    ticketModal.classList.remove("open");
    ticketModal.setAttribute("aria-hidden", "true");
    if (ticketCountdownTimer) {
      clearInterval(ticketCountdownTimer);
      ticketCountdownTimer = null;
    }
    selectedService = null;
    updateSelectionUI();
  }

  function openTicketModal(ticket, waitingAhead, state) {
    var visitorUrl = Store.getExternalVisitorUrl(ticket.code, state);
    modalTicketCode.textContent = ticket.code;
    modalTicketService.textContent = ticket.service + ". " + ticket.serviceName;
    modalTicketMeta.innerHTML =
      "Tujuan: <strong>" +
      (state.loketName || "LOKET 1") +
      "</strong> &bull; Sisa antrian di depan: <strong>" +
      waitingAhead +
      "</strong><br>" +
      Brand.formatDateID(ticket.createdAt) +
      " &bull; " +
      Brand.formatClockWIB(ticket.createdAt);

    if (modalTicketQr && window.PastiQR) {
      modalTicketQr.innerHTML = window.PastiQR.toSVG(visitorUrl, { size: 132 });
    }
    if (modalVisitorLink) {
      modalVisitorLink.href = visitorUrl;
    }

    ticketModal.classList.add("open");
    ticketModal.setAttribute("aria-hidden", "false");

    var secondsLeft = 12;
    ticketCountdownEl.textContent = "Menutup otomatis dalam " + secondsLeft + " detik...";
    if (ticketCountdownTimer) clearInterval(ticketCountdownTimer);
    ticketCountdownTimer = setInterval(function () {
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        closeTicketModal();
      } else {
        ticketCountdownEl.textContent = "Menutup otomatis dalam " + secondsLeft + " detik...";
      }
    }, 1000);
  }

  printBtnEl.addEventListener("click", function () {
    if (!selectedService) {
      showToast("Silakan pilih salah satu layanan terlebih dahulu.");
      return;
    }
    var result = Store.issueTicket(selectedService);
    lastIssuedTicket = result.ticket;
    lastWaitingAhead = result.waitingAhead;
    printAreaEl.innerHTML = buildThermalTicketHTML(result.ticket, result.waitingAhead, result.state);
    openTicketModal(result.ticket, result.waitingAhead, result.state);
  });

  document.getElementById("btn-print-counter").addEventListener("click", function () {
    if (!lastIssuedTicket) return;
    if (ticketCountdownTimer) {
      clearInterval(ticketCountdownTimer);
      ticketCountdownTimer = null;
      ticketCountdownEl.textContent = "Menyiapkan dialog cetak printer counter...";
    }
    var state = Store.getState();
    printAreaEl.innerHTML = buildThermalTicketHTML(lastIssuedTicket, lastWaitingAhead, state);
    setTimeout(function () {
      try {
        window.print();
      } catch (e) {
        showToast("Tidak dapat membuka dialog printer browser.");
      }
    }, 100);
  });

  document.getElementById("btn-done-ticket").addEventListener("click", closeTicketModal);
  document.getElementById("btn-close-ticket").addEventListener("click", closeTicketModal);

  document.getElementById("btn-open-login").addEventListener("click", function () {
    if (Auth.isAuthenticated()) {
      var active = Auth.getActiveRole();
      if (active === "admin" && Auth.hasRole("admin")) {
        window.location.href = "admin.html";
      } else if (Auth.hasRole("operator")) {
        Auth.setActiveRole("operator");
        window.location.href = "operator.html";
      } else {
        Auth.setActiveRole("admin");
        window.location.href = "admin.html";
      }
      return;
    }
    window.location.href = "login.html";
  });

  // Extend Layar Antrian ke Monitor Kedua
  function openDisplayWindow(left, top, width, height) {
    var features =
      "popup=yes,noopener=no,left=" +
      Math.round(left) +
      ",top=" +
      Math.round(top) +
      ",width=" +
      Math.round(width) +
      ",height=" +
      Math.round(height);
    var win = window.open("display.html", "PASTI_JAKSEL_DISPLAY", features);
    if (!win) {
      showToast("Pop-up diblokir browser. Izinkan pop-up untuk membuka layar antrian di monitor kedua.");
      return null;
    }
    displayWindowRef = win;
    try {
      win.focus();
    } catch (e) {
      // Ignore focus errors
    }
    return win;
  }

  document.getElementById("btn-extend-display").addEventListener("click", async function () {
    // If Multi-Screen Window Placement API is available, place automatically on secondary monitor
    if (typeof window.getScreenDetails === "function") {
      try {
        var details = await window.getScreenDetails();
        var secondary = details.screens.find(function (scr) {
          return scr !== details.currentScreen;
        });
        if (secondary) {
          var opened = openDisplayWindow(
            secondary.availLeft,
            secondary.availTop,
            secondary.availWidth,
            secondary.availHeight
          );
          if (opened) {
            showToast("Layar antrian dibuka langsung di monitor kedua (" + secondary.availWidth + "x" + secondary.availHeight + ").");
          }
          return;
        }
      } catch (err) {
        // Permission denied or single monitor -> fallback below
      }
    }

    var fallbackLeft = (window.screen && window.screen.availWidth) ? window.screen.availWidth : 1280;
    var fallbackWidth = (window.screen && window.screen.availWidth) ? Math.min(1366, window.screen.availWidth) : 1280;
    var fallbackHeight = (window.screen && window.screen.availHeight) ? Math.min(768, window.screen.availHeight) : 720;
    var win = openDisplayWindow(fallbackLeft, 0, fallbackWidth, fallbackHeight);
    if (win) {
      showToast("Layar antrian dibuka. Geser jendela ke monitor kedua dan tekan tombol Layar Penuh (F11).");
    }
  });

  // Track Display window connection status via BroadcastChannel ping/pong
  Store.subscribe(function (state, evInfo) {
    if (evInfo && evInfo.type === "DISPLAY_PONG") {
      lastPongAt = Date.now();
      if (statusDotEl) statusDotEl.classList.add("connected");
      return;
    }
    renderState(state);
  });

  setInterval(function () {
    Store.broadcast("DISPLAY_PING");
    var isConnected = (Date.now() - lastPongAt < 5000) || (displayWindowRef && !displayWindowRef.closed);
    if (statusDotEl) {
      statusDotEl.classList.toggle("connected", Boolean(isConnected));
    }
  }, 2200);

  Store.syncFromServer();
  renderState(Store.getState());
  setInterval(function () {
    Store.syncFromServer();
  }, 15000);
})();
