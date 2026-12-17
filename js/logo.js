(function (global) {
  "use strict";

  // Official BPS Kota Jakarta Selatan logo PNG asset
  var BPS_LOGO_SVG =
    '<img src="assets/logo-bps-jaksel.png?v=2" alt="Logo BPS Kota Jakarta Selatan" class="brand-logo-img" />';

  // Monochrome thermal receipt logo variant
  var BPS_LOGO_MONO_SVG =
    '<img src="assets/logo-bps-jaksel.png?v=2" alt="Logo BPS Kota Jakarta Selatan" class="thermal-logo-img" />';

  var SERVICE_ICONS = {
    A: [
      '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">',
      '  <path d="M8 10.5C8 8.84 9.34 7.5 11 7.5H20.5C22.43 7.5 24 9.07 24 11V39.5C24 37.84 22.66 36.5 21 36.5H11C9.34 36.5 8 35.16 8 33.5V10.5Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
      '  <path d="M40 10.5C40 8.84 38.66 7.5 37 7.5H27.5C25.57 7.5 24 9.07 24 11V39.5C24 37.84 25.34 36.5 27 36.5H37C38.66 36.5 40 35.16 40 33.5V10.5Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
      '  <path d="M13 15H19M13 21H19M29 15H35M29 21H35" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
      '  <circle cx="34" cy="30" r="3.5" fill="#16A34A" opacity="0.22" stroke="#16A34A" stroke-width="2"/>',
      '</svg>'
    ].join("\n"),
    B: [
      '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">',
      '  <path d="M8 12C8 9.79 9.79 8 12 8H36C38.21 8 40 9.79 40 12V28C40 30.21 38.21 32 36 32H21L13 39V32H12C9.79 32 8 30.21 8 28V12Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
      '  <path d="M16 24V19M22 24V15M28 24V18M34 24V13" stroke="#16A34A" stroke-width="2.8" stroke-linecap="round"/>',
      '</svg>'
    ].join("\n"),
    C: [
      '<svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">',
      '  <rect x="10" y="7" width="28" height="34" rx="4" stroke="currentColor" stroke-width="2.6"/>',
      '  <path d="M17 15H31M17 22H27" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
      '  <path d="M17 30.5L21 34.5L30.5 25" stroke="#16A34A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
      '</svg>'
    ].join("\n")
  };

  var DAYS_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  var MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatDateID(date) {
    var d = date instanceof Date ? date : new Date(date);
    return DAYS_ID[d.getDay()] + ", " + d.getDate() + " " + MONTHS_ID[d.getMonth()] + " " + d.getFullYear();
  }

  function formatClockWIB(date) {
    var d = date instanceof Date ? date : new Date(date);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()) + " WIB";
  }

  function formatShortTime(date) {
    var d = date instanceof Date ? date : new Date(date);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + " WIB";
  }

  function formatDuration(totalSeconds) {
    var sec = Math.max(0, Math.floor(totalSeconds || 0));
    var hrs = Math.floor(sec / 3600);
    var mins = Math.floor((sec % 3600) / 60);
    var rem = sec % 60;
    if (hrs > 0) {
      return pad2(hrs) + ":" + pad2(mins) + ":" + pad2(rem);
    }
    return pad2(mins) + ":" + pad2(rem);
  }

  function renderTopBrand(targetEl) {
    if (!targetEl) return;
    targetEl.innerHTML = [
      '<div class="brand-logo">' + BPS_LOGO_SVG + '</div>',
      '<div class="brand-text">',
      '  <div class="brand-title-line">',
      '    <span class="brand-code">PASTI JAKSEL</span>',
      '    <span class="brand-dash">-</span>',
      '    <span class="brand-full">PELAYANAN ANJUNGAN STATISTIK TERPADU BPS JAKARTA SELATAN</span>',
      '  </div>',
      '  <div class="brand-sub">Badan Pusat Statistik Kota Administrasi Jakarta Selatan</div>',
      '</div>'
    ].join("\n");

    var ribbonRight = targetEl.parentElement && targetEl.parentElement.querySelector(".ribbon-right");
    if (ribbonRight && !ribbonRight.querySelector(".partner-logos")) {
      var logosEl = document.createElement("div");
      logosEl.className = "partner-logos";
      logosEl.setAttribute("aria-label", "Logo BerAKHLAK dan Reformasi Birokrasi BPS");
      logosEl.innerHTML = [
        '<img src="assets/logo-berakhlak.png" alt="Logo BerAKHLAK" class="partner-logo berakhlak" />',
        '<img src="assets/logo-rb-bps.png" alt="Logo Reformasi Birokrasi BPS" class="partner-logo rb" />'
      ].join("");
      ribbonRight.appendChild(logosEl);
    }
  }

  global.PastiBrand = {
    BPS_LOGO_SVG: BPS_LOGO_SVG,
    BPS_LOGO_MONO_SVG: BPS_LOGO_MONO_SVG,
    SERVICE_ICONS: SERVICE_ICONS,
    formatDateID: formatDateID,
    formatClockWIB: formatClockWIB,
    formatShortTime: formatShortTime,
    formatDuration: formatDuration,
    renderTopBrand: renderTopBrand
  };
})(window);
