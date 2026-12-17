(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;
  var Media = window.PastiMedia;
  var Audio = window.PastiAudio;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  var clockEl = document.getElementById("ribbon-clock");
  var dateEl = document.getElementById("ribbon-date");
  var loketCardEl = document.getElementById("loket-card");
  var loketNameEl = document.getElementById("display-loket-name");
  var loketSubEl = document.getElementById("display-loket-sub");
  var servingNumEl = document.getElementById("display-serving-number");
  var servingSvcEl = document.getElementById("display-serving-service");
  var durationEl = document.getElementById("display-duration");
  var durationDotEl = document.getElementById("duration-live-dot");
  var officerNameEl = document.getElementById("display-officer-name");
  var officerRoleEl = document.getElementById("display-officer-role");
  var officerAvatarsEl = document.getElementById("display-officer-avatars");
  var runningTextEl = document.getElementById("display-running-text");
  var promoStageEl = document.getElementById("promo-stage");
  var promoModeLabelEl = document.getElementById("promo-mode-label");
  var soundBtnEl = document.getElementById("btn-toggle-sound");
  var soundLabelEl = document.getElementById("sound-label");

  var lastCallSignature = "";
  var currentObjectUrl = null;
  var lastPromoSignature = "";
  var slideshowTimer = null;
  var slideshowIndex = 0;

  var PROMO_SLIDES = [
    {
      kicker: "Layanan A • Perpustakaan Digital",
      title: "Akses Publikasi & Tabel Statistik Resmi Secara Cepat",
      desc: "Temukan Jakarta Selatan Dalam Angka, indikator makro, publikasi sektoral, serta koleksi digital BPS melalui anjungan terpadu.",
      chips: ["Gratis & Terbuka", "Publikasi PDF Resmi", "Data Terkini BPS"]
    },
    {
      kicker: "Layanan B • Konsultasi Statistik",
      title: "Konsultasi Data & Metodologi Bersama Statistisi Ahli",
      desc: "Butuh pendampingan membaca indikator ekonomi, sosial, kependudukan, atau metodologi survei? Petugas kami siap membantu di Loket 1.",
      chips: ["Pendampingan Data", "Riset & Skripsi", "Perencanaan Daerah"]
    },
    {
      kicker: "Layanan C • Rekomendasi Kegiatan Statistik",
      title: "Layanan Romantik BPS untuk Instansi & Lembaga",
      desc: "Pengajuan rekomendasi kegiatan statistik sektoral guna memastikan standar metodologi dan menghindari duplikasi survei.",
      chips: ["Romantik BPS", "Satu Data Indonesia", "Standar Nasional"]
    },
    {
      kicker: "PASTI JAKSEL • BPS Jakarta Selatan",
      title: "Data Mencerdaskan Bangsa, Pelayanan Prima Tanpa Pungutan",
      desc: "Seluruh layanan di Pelayanan Statistik Terpadu BPS Kota Administrasi Jakarta Selatan diberikan secara profesional, akurat, dan bebas biaya.",
      chips: ["BerAKHLAK", "Zona Integritas", "Layanan Terpadu"]
    }
  ];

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
      durationDotEl.classList.add("active");
    } else {
      durationEl.textContent = "00:00";
      durationDotEl.classList.remove("active");
    }
  }
  setInterval(updateDurationTimer, 1000);

  function triggerFlashAnimation() {
    if (!loketCardEl) return;
    loketCardEl.classList.remove("flash-call");
    void loketCardEl.offsetWidth;
    loketCardEl.classList.add("flash-call");
  }

  function extractYouTubeEmbed(url) {
    if (!url) return null;
    var ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (!ytMatch) return null;
    var vid = ytMatch[1];
    return "https://www.youtube.com/embed/" + vid + "?autoplay=1&mute=1&loop=1&playlist=" + vid + "&rel=0";
  }

  function clearSlideshow() {
    if (slideshowTimer) {
      clearInterval(slideshowTimer);
      slideshowTimer = null;
    }
  }

  function renderSlideshowSlide() {
    var slide = PROMO_SLIDES[slideshowIndex % PROMO_SLIDES.length];
    var dotsHtml = PROMO_SLIDES.map(function (_, idx) {
      return '<span class="promo-dot' + (idx === slideshowIndex ? " active" : "") + '"></span>';
    }).join("");

    var chipsHtml = slide.chips
      .map(function (c) {
        return '<span class="promo-highlight-chip">' + c + "</span>";
      })
      .join("");

    promoStageEl.innerHTML = [
      '<div class="promo-slideshow">',
      '  <div class="promo-slide-kicker">' + slide.kicker + "</div>",
      '  <div class="promo-slide-body">',
      '    <h2 class="promo-slide-title">' + slide.title + "</h2>",
      '    <p class="promo-slide-desc">' + slide.desc + "</p>",
      '    <div class="promo-slide-highlights">' + chipsHtml + "</div>",
      "  </div>",
      '  <div class="promo-slide-footer">',
      '    <div class="promo-dots">' + dotsHtml + "</div>",
      '    <div class="promo-slide-tag">BPS Kota Administrasi Jakarta Selatan</div>',
      "  </div>",
      "</div>"
    ].join("");
  }

  function startSlideshow() {
    clearSlideshow();
    promoModeLabelEl.textContent = "Promosi Bawaan PST";
    renderSlideshowSlide();
    slideshowTimer = setInterval(function () {
      slideshowIndex = (slideshowIndex + 1) % PROMO_SLIDES.length;
      renderSlideshowSlide();
    }, 6500);
  }

  function renderPromoMedia(state, forceReload) {
    var promo = state.promo || { mode: "slideshow", url: "", fileName: "", muted: true };
    var signature = JSON.stringify({
      mode: promo.mode,
      url: promo.url,
      fileName: promo.fileName,
      muted: promo.muted
    });

    if (!forceReload && signature === lastPromoSignature) {
      return;
    }
    lastPromoSignature = signature;

    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }

    if (promo.mode === "local_file") {
      clearSlideshow();
      Media.getPromoVideo().then(function (blob) {
        if (!blob) {
          startSlideshow();
          return;
        }
        currentObjectUrl = URL.createObjectURL(blob);
        promoModeLabelEl.textContent = promo.fileName || "Video Lokal";
        var videoEl = document.createElement("video");
        videoEl.className = "promo-video";
        videoEl.src = currentObjectUrl;
        videoEl.autoplay = true;
        videoEl.loop = true;
        videoEl.muted = promo.muted !== false;
        videoEl.playsInline = true;
        videoEl.controls = false;
        promoStageEl.innerHTML = "";
        promoStageEl.appendChild(videoEl);
        videoEl.play().catch(function () {});
      });
      return;
    }

    if (promo.mode === "url" && promo.url) {
      clearSlideshow();
      var ytEmbed = extractYouTubeEmbed(promo.url);
      if (ytEmbed) {
        promoModeLabelEl.textContent = "Video Promosi (YouTube)";
        promoStageEl.innerHTML =
          '<iframe class="promo-iframe" src="' +
          ytEmbed +
          '" allow="autoplay; encrypted-media" allowfullscreen title="Video Promosi Layanan Statistik"></iframe>';
        return;
      }

      promoModeLabelEl.textContent = "Video Promosi (URL)";
      var urlVideo = document.createElement("video");
      urlVideo.className = "promo-video";
      urlVideo.src = promo.url;
      urlVideo.autoplay = true;
      urlVideo.loop = true;
      urlVideo.muted = promo.muted !== false;
      urlVideo.playsInline = true;
      urlVideo.onerror = function () {
        startSlideshow();
      };
      promoStageEl.innerHTML = "";
      promoStageEl.appendChild(urlVideo);
      urlVideo.play().catch(function () {});
      return;
    }

    startSlideshow();
  }

  function renderState(state, eventInfo) {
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

    if (runningTextEl && runningTextEl.textContent !== state.runningText) {
      runningTextEl.textContent = state.runningText;
    }

    if (current) {
      servingNumEl.textContent = current.code;
      servingNumEl.classList.remove("idle");
      servingSvcEl.textContent = current.service + ". " + current.serviceName;

      var sig = current.id + "@" + (state.lastRecallAt || current.calledAt);
      if (sig !== lastCallSignature) {
        var isCallEvent =
          !eventInfo ||
          eventInfo.type === "TICKET_CALLED" ||
          eventInfo.type === "TICKET_RECALLED" ||
          eventInfo.type === "STORAGE_SYNC";
        lastCallSignature = sig;
        if (isCallEvent && lastCallSignature) {
          triggerFlashAnimation();
          Audio.announceTicket(current, state.loketName, {
            isRecall: Boolean(eventInfo && eventInfo.type === "TICKET_RECALLED")
          });
        }
      }
    } else {
      servingNumEl.textContent = "---";
      servingNumEl.classList.add("idle");
      servingSvcEl.textContent = "Siap Melayani Pengunjung";
      lastCallSignature = "";
    }

    ["A", "B", "C"].forEach(function (key) {
      var el = document.getElementById("disp-wait-" + key);
      if (el) el.textContent = String(stats[key] || 0);
    });

    updateDurationTimer();
    renderPromoMedia(state, eventInfo && eventInfo.type === "VIDEO_UPDATED");
  }

  soundBtnEl.addEventListener("click", function () {
    var next = !Audio.isEnabled();
    Audio.setEnabled(next);
    soundLabelEl.textContent = next ? "Suara Aktif" : "Aktifkan Suara";
    soundBtnEl.classList.toggle("btn-extend", next);
    if (next) {
      Audio.playChime();
    }
  });

  document.getElementById("btn-fullscreen").addEventListener("click", function () {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(function () {});
    } else {
      document.exitFullscreen().catch(function () {});
    }
  });

  Store.subscribe(function (state, evInfo) {
    if (evInfo && evInfo.type === "DISPLAY_PING") {
      Store.broadcast("DISPLAY_PONG");
      return;
    }
    renderState(state, evInfo);
  });

  // Notify kiosk immediately that display is open & keep synced with server (17:00 auto-reset & duty schedule)
  Store.broadcast("DISPLAY_PONG");
  Store.syncFromServer();
  renderState(Store.getState(), null);
  setInterval(function () {
    Store.syncFromServer();
  }, 15000);
})();
