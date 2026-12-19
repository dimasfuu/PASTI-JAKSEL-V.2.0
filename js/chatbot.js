(function () {
  "use strict";

  // Do not clutter the dedicated TV/monitor display page
  if (document.body && document.body.classList.contains("display-page")) {
    return;
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getLiveStatusText() {
    if (!window.PastiStore) {
      return "Informasi antrian real-time tersedia di halaman Pantauan Antrian.";
    }
    var state = window.PastiStore.getState();
    var current = window.PastiStore.getCurrentTicket(state);
    var stats = window.PastiStore.getWaitingStats(state);
    var officer = state.officerName || "Petugas Pelayanan PST";
    var servingMsg = current
      ? "Saat ini <strong>Loket 1</strong> sedang melayani nomor <strong>" +
        escapeHtml(current.code) +
        "</strong> (" +
        escapeHtml(current.serviceName) +
        ")."
      : "Saat ini <strong>Loket 1</strong> siap melayani pengunjung berikutnya.";
    return (
      servingMsg +
      "<br>Antrian menunggu: <strong>" +
      stats.total +
      "</strong> (A: " +
      stats.A +
      ", B: " +
      stats.B +
      ", C: " +
      stats.C +
      ").<br>Petugas hari ini: <strong>" +
      escapeHtml(officer) +
      "</strong>."
    );
  }

  function buildReply(rawInput) {
    var q = String(rawInput || "").toLowerCase().trim();

    if (/^(halo|hai|hi|pagi|siang|sore|malam|assalamualaikum)/.test(q)) {
      return (
        "Halo! Selamat datang di <strong>PASTI JAKSEL</strong> (Pelayanan Anjungan Statistik Terpadu Informatif-BPS Jakarta Selatan). " +
        "Ada yang bisa saya bantu terkait antrian, layanan statistik, buku tamu, atau penilaian?"
      );
    }

    if (q.indexOf("jam") !== -1 || q.indexOf("buka") !== -1 || q.indexOf("operasional") !== -1 || q.indexOf("reset") !== -1) {
      return (
        "<strong>Jam Pelayanan Operasional PST BPS Jakarta Selatan:</strong><br>" +
        "&bull; Senin - Kamis: <strong>08.00 - 15.30 WIB</strong><br>" +
        "&bull; Jumat: <strong>08.00 - 16.00 WIB</strong><br>" +
        "&bull; Istirahat: 12.00 - 13.00 WIB<br>" +
        "&bull; Nomor antrian otomatis direset setiap hari pukul <strong>17.00 WIB</strong>."
      );
    }

    if (q.indexOf("status") !== -1 || q.indexOf("antrian") !== -1 || q.indexOf("loket") !== -1 || q.indexOf("petugas") !== -1 || q.indexOf("giliran") !== -1) {
      return getLiveStatusText();
    }

    if (q.indexOf("layanan") !== -1 || q.indexOf("perpustakaan") !== -1 || q.indexOf("konsultasi") !== -1 || q.indexOf("rekomendasi") !== -1 || q.indexOf("romantik") !== -1 || q.indexOf("menu") !== -1) {
      return (
        "<strong>3 Layanan Utama PASTI JAKSEL:</strong><br>" +
        "1. <strong>A. Perpustakaan Digital</strong> &mdash; Akses publikasi, tabel statistik, &amp; koleksi digital BPS.<br>" +
        "2. <strong>B. Konsultasi Statistik</strong> &mdash; Konsultasi data &amp; metodologi bersama statistisi.<br>" +
        "3. <strong>C. Rekomendasi Kegiatan Statistik</strong> &mdash; Pendampingan Romantik BPS."
      );
    }

    if (q.indexOf("buku tamu") !== -1 || q.indexOf("biodata") !== -1 || q.indexOf("tamu") !== -1 || q.indexOf("tanda tangan") !== -1) {
      return (
        "Pengunjung wajib mengisi <strong>Buku Tamu Digital</strong> (Nama, WhatsApp, Alamat, Jenis Kelamin, Usia, Pekerjaan, Keperluan, &amp; Tanda Tangan) sebelum dilayani di Loket 1.<br>" +
        '<a href="buku-tamu.html" target="_blank" rel="noopener" class="chatbot-inline-link">Buka Form Buku Tamu &rarr;</a>'
      );
    }

    if (q.indexOf("nilai") !== -1 || q.indexOf("penilaian") !== -1 || q.indexOf("rating") !== -1 || q.indexOf("survei") !== -1 || q.indexOf("kepuasan") !== -1) {
      return (
        "Kami sangat menghargai masukan Anda! Silakan berikan bintang 1&ndash;5 pada indikator kualitas pelayanan PST BPS Jakarta Selatan.<br>" +
        '<a href="penilaian.html" target="_blank" rel="noopener" class="chatbot-inline-link">Isi Penilaian Pelayanan &rarr;</a>'
      );
    }

    if (q.indexOf("biaya") !== -1 || q.indexOf("gratis") !== -1 || q.indexOf("bayar") !== -1 || q.indexOf("syarat") !== -1 || q.indexOf("tarif") !== -1) {
      return (
        "Seluruh layanan statistik di PST BPS Kota Administrasi Jakarta Selatan <strong>GRATIS (Rp 0)</strong> dan bebas pungutan sesuai Zona Integritas."
      );
    }

    if (q.indexOf("web") !== -1 || q.indexOf("alamat") !== -1 || q.indexOf("lokasi") !== -1 || q.indexOf("kontak") !== -1) {
      return (
        "Kantor <strong>BPS Kota Administrasi Jakarta Selatan</strong><br>" +
        "Portal resmi data: <strong>jakselkota.bps.go.id</strong>.<br>" +
        "Untuk memantau antrian lewat HP, Anda dapat memindai QR Code di tiket atau klik <em>Buka Laman Pengunjung</em>."
      );
    }

    return (
      "Maaf, saya belum memahami pertanyaan tersebut. Anda bisa memilih topik cepat di bawah atau menanyakan tentang <em>jam operasional</em>, <em>status antrian</em>, <em>layanan A/B/C</em>, <em>buku tamu</em>, <em>penilaian</em>, atau <em>biaya layanan</em>."
    );
  }

  var root = document.createElement("div");
  root.className = "chatbot-root";
  root.innerHTML = [
    '<div class="chatbot-panel" id="pasti-chatbot-panel" aria-hidden="true">',
    '  <div class="chatbot-header">',
    '    <div class="chatbot-header-title">',
    '      <span class="chatbot-online-dot"></span>',
    '      <div>',
    '        <strong>Asisten PASTI JAKSEL</strong>',
    '        <span>Info Antrian &amp; Layanan PST</span>',
    '      </div>',
    '    </div>',
    '    <button type="button" class="chatbot-close" id="pasti-chatbot-close" aria-label="Tutup Chatbot">&times;</button>',
    '  </div>',
    '  <div class="chatbot-messages" id="pasti-chatbot-messages"></div>',
    '  <div class="chatbot-chips" id="pasti-chatbot-chips">',
    '    <button type="button" class="chatbot-chip" data-q="Jadwal Piket Besok">Jadwal Piket</button>',
    '    <button type="button" class="chatbot-chip" data-q="Jam Operasional">Jam Operasional</button>',
    '    <button type="button" class="chatbot-chip" data-q="Status Antrian Sekarang">Status Antrian</button>',
    '    <button type="button" class="chatbot-chip" data-q="Jenis Layanan">Layanan A, B, C</button>',
    '    <button type="button" class="chatbot-chip" data-q="Isi Buku Tamu">Buku Tamu</button>',
    '    <button type="button" class="chatbot-chip" data-q="Penilaian Layanan">Penilaian</button>',
    '    <button type="button" class="chatbot-chip" data-q="Biaya Layanan">Biaya &amp; Syarat</button>',
    '  </div>',
    '  <form class="chatbot-form" id="pasti-chatbot-form">',
    '    <input type="text" class="chatbot-input" id="pasti-chatbot-input" placeholder="Tulis pertanyaan Anda..." autocomplete="off" />',
    '    <button type="submit" class="chatbot-send" aria-label="Kirim">Kirim</button>',
    '  </form>',
    '</div>',
    '<button type="button" class="chatbot-fab" id="pasti-chatbot-fab" aria-label="Buka Asisten Chatbot PASTI JAKSEL">',
    '  <span class="chatbot-fab-dot"></span>',
    '  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">',
    '    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    '  </svg>',
    '  <span>Tanya PASTI</span>',
    '</button>'
  ].join("\n");

  document.body.appendChild(root);

  var panel = document.getElementById("pasti-chatbot-panel");
  var fab = document.getElementById("pasti-chatbot-fab");
  var closeBtn = document.getElementById("pasti-chatbot-close");
  var messagesEl = document.getElementById("pasti-chatbot-messages");
  var chipsEl = document.getElementById("pasti-chatbot-chips");
  var form = document.getElementById("pasti-chatbot-form");
  var input = document.getElementById("pasti-chatbot-input");

  function appendMessage(role, htmlOrText, isRawHtml) {
    var msg = document.createElement("div");
    msg.className = "chatbot-msg " + (role === "user" ? "user" : "bot");
    if (isRawHtml) {
      msg.innerHTML = htmlOrText;
    } else {
      msg.textContent = htmlOrText;
    }
    messagesEl.appendChild(msg);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  appendMessage(
    "bot",
    "Halo! Saya <strong>Asisten PASTI JAKSEL</strong>. Silakan pilih topik di bawah atau ketik pertanyaan Anda seputar antrian dan layanan BPS Jakarta Selatan.",
    true
  );

  function togglePanel(forceOpen) {
    var isOpen = typeof forceOpen === "boolean" ? forceOpen : !panel.classList.contains("open");
    panel.classList.toggle("open", isOpen);
    panel.setAttribute("aria-hidden", isOpen ? "false" : "true");
    if (isOpen) {
      setTimeout(function () {
        input.focus();
      }, 120);
    }
  }

  function handleUserQuery(text) {
    var clean = String(text || "").trim();
    if (!clean) return;
    appendMessage("user", clean, false);
    var low = clean.toLowerCase();
    if (
      (low.indexOf("jadwal") !== -1 || low.indexOf("piket") !== -1 || low.indexOf("besok") !== -1 || low.indexOf("whatsapp") !== -1) &&
      typeof fetch === "function" &&
      window.location &&
      window.location.protocol !== "file:"
    ) {
      fetch("/api/wa-bot/public-schedule")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var todayNames = (d.todayOfficers && d.todayOfficers.length) ? d.todayOfficers.join(" &amp; ") : "-";
          var tomNames = (d.tomorrowOfficers && d.tomorrowOfficers.length) ? d.tomorrowOfficers.join(" &amp; ") : "Belum ditetapkan";
          var html =
            "<strong>Jadwal Petugas Piket PST BPS Jakarta Selatan:</strong><br>" +
            "&bull; Hari ini (" + escapeHtml(d.todayDate) + "): <strong>" + todayNames + "</strong><br>" +
            "&bull; Besok (" + escapeHtml(d.tomorrowLabel) + "): <strong>" + tomNames + "</strong><br>" +
            "&bull; Jam layanan besok: " + escapeHtml(d.tomorrowHours) + "<br>" +
            "&bull; WhatsApp Bisnis resmi: <strong>" + escapeHtml(d.businessPhone) + "</strong><br>" +
            "<em>Petugas dapat membalas HADIR, IZIN &lt;alasan&gt;, atau JADWAL melalui WA Chatbot resmi.</em>";
          appendMessage("bot", html, true);
        })
        .catch(function () {
          appendMessage("bot", buildReply(clean), true);
        });
      return;
    }
    var replyHtml = buildReply(clean);
    setTimeout(function () {
      appendMessage("bot", replyHtml, true);
    }, 150);
  }

  fab.addEventListener("click", function () {
    togglePanel();
  });

  closeBtn.addEventListener("click", function () {
    togglePanel(false);
  });

  chipsEl.addEventListener("click", function (ev) {
    var btn = ev.target.closest(".chatbot-chip");
    if (!btn) return;
    handleUserQuery(btn.getAttribute("data-q") || btn.textContent);
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var val = input.value;
    if (!val.trim()) return;
    input.value = "";
    handleUserQuery(val);
  });
})();
