(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  var params = new URLSearchParams(window.location.search);
  var ticketParam = (params.get("ticket") || "").trim().toUpperCase();

  var clockEl = document.getElementById("ribbon-clock");
  var dateEl = document.getElementById("ribbon-date");
  var loketNameEl = document.getElementById("visitor-loket-name");
  var loketSubEl = document.getElementById("visitor-loket-sub");
  var servingNumEl = document.getElementById("visitor-serving-number");
  var servingSvcEl = document.getElementById("visitor-serving-service");
  var durationEl = document.getElementById("visitor-duration");
  var liveDotEl = document.getElementById("visitor-live-dot");
  var officerNameEl = document.getElementById("visitor-officer-name");
  var officerRoleEl = document.getElementById("visitor-officer-role");
  var officerAvatarsEl = document.getElementById("visitor-officer-avatars");
  var runningTextEl = document.getElementById("visitor-running-text");

  var myBannerEl = document.getElementById("my-ticket-banner");
  var myCodeEl = document.getElementById("my-ticket-code");
  var myServiceEl = document.getElementById("my-ticket-service");
  var myStatusEl = document.getElementById("my-ticket-status");

  var linkBukuTamu = document.getElementById("link-buku-tamu");
  var linkPenilaian = document.getElementById("link-penilaian");
  var guestbookDoneEl = document.getElementById("badge-guestbook-done");
  var ratingDoneEl = document.getElementById("badge-rating-done");

  if (ticketParam) {
    var qs = "?ticket=" + encodeURIComponent(ticketParam);
    linkBukuTamu.href = "buku-tamu.html" + qs;
    linkPenilaian.href = "penilaian.html" + qs;
  }

  try {
    if (sessionStorage.getItem("pasti_guestbook_done_" + ticketParam)) {
      guestbookDoneEl.style.display = "inline-block";
    }
    if (sessionStorage.getItem("pasti_rating_done_" + ticketParam)) {
      ratingDoneEl.style.display = "inline-block";
    }
  } catch (e) {
    // Ignore storage errors
  }

  function updateClock() {
    var now = new Date();
    if (clockEl) clockEl.textContent = Brand.formatClockWIB(now);
    if (dateEl) dateEl.textContent = Brand.formatDateID(now);
  }
  updateClock();
  setInterval(updateClock, 1000);

  function updateDurationTimer() {
    var state = Store.getState();
    var current = Store.getCurrentTicket(state);
    if (current && current.calledAt) {
      var elapsed = Math.floor((Date.now() - current.calledAt) / 1000);
      durationEl.textContent = Brand.formatDuration(elapsed);
      liveDotEl.classList.add("active");
    } else {
      durationEl.textContent = "00:00";
      liveDotEl.classList.remove("active");
    }
  }
  setInterval(updateDurationTimer, 1000);

  function renderPersonalTicket(state) {
    if (!ticketParam) {
      myBannerEl.style.display = "none";
      return;
    }
    myBannerEl.style.display = "flex";
    myCodeEl.textContent = ticketParam;

    var svcLetter = ticketParam.charAt(0);
    var svcInfo = Store.SERVICES[svcLetter];
    var matching = (state.queue || []).filter(function (t) {
      return t.code === ticketParam;
    });
    var ticketObj = matching.length ? matching[matching.length - 1] : null;

    myServiceEl.textContent = ticketObj
      ? ticketObj.service + ". " + ticketObj.serviceName
      : svcInfo
        ? svcInfo.key + ". " + svcInfo.name
        : "Pelayanan Statistik Terpadu";

    myBannerEl.classList.remove("serving");
    if (!ticketObj) {
      myStatusEl.textContent = "Terdaftar di Sistem";
      return;
    }
    if (ticketObj.status === "serving") {
      myBannerEl.classList.add("serving");
      myStatusEl.textContent = "Sedang Dilayani di " + (state.loketName || "LOKET 1");
    } else if (ticketObj.status === "completed") {
      myStatusEl.textContent = "Layanan Selesai";
    } else if (ticketObj.status === "skipped") {
      myStatusEl.textContent = "Terlewati";
    } else {
      var ahead = 0;
      for (var i = 0; i < state.queue.length; i++) {
        var q = state.queue[i];
        if (q.id === ticketObj.id) break;
        if (q.status === "waiting") ahead++;
      }
      myStatusEl.textContent = ahead === 0 ? "Antrian Berikutnya" : "Menunggu (" + ahead + " di depan)";
    }
  }

  function renderState(state) {
    var current = Store.getCurrentTicket(state);
    var stats = Store.getWaitingStats(state);

    loketNameEl.textContent = state.loketName || "LOKET 1";
    loketSubEl.textContent = state.loketSubtitle || "Pelayanan Statistik Terpadu";
    officerNameEl.textContent = state.officerName || "Petugas Pelayanan";
    officerRoleEl.textContent = state.officerRole || "Petugas Pelayanan Statistik Terpadu";
    if (officerAvatarsEl) {
      var offWithPhoto = (state.todayOfficers || []).filter(function (o) {
        return o && o.photo && String(o.photo).indexOf("data:image/") === 0;
      });
      if (offWithPhoto.length > 0) {
        officerAvatarsEl.style.display = "flex";
        officerAvatarsEl.innerHTML = "";
        offWithPhoto.forEach(function (o) {
          var img = document.createElement("img");
          img.src = o.photo;
          img.alt = o.name || "Petugas Piket";
          img.title = o.name || "Petugas Piket";
          officerAvatarsEl.appendChild(img);
        });
      } else {
        officerAvatarsEl.style.display = "none";
        officerAvatarsEl.innerHTML = "";
      }
    }
    if (runningTextEl && state.runningText && runningTextEl.textContent !== state.runningText) {
      runningTextEl.textContent = state.runningText;
    }

    if (current) {
      servingNumEl.textContent = current.code;
      servingNumEl.classList.remove("idle");
      servingSvcEl.textContent = current.service + ". " + current.serviceName;
    } else {
      servingNumEl.textContent = "---";
      servingNumEl.classList.add("idle");
      servingSvcEl.textContent = "Siap Melayani Pengunjung";
    }

    ["A", "B", "C"].forEach(function (key) {
      var el = document.getElementById("vis-wait-" + key);
      if (el) el.textContent = String(stats[key] || 0);
    });

    renderPersonalTicket(state);
    updateDurationTimer();
  }

  Store.subscribe(renderState);
  Store.syncFromServer().then(renderState);
  setInterval(function () {
    Store.syncFromServer();
  }, 2500);
})();
