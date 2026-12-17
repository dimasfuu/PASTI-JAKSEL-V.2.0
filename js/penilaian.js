(function () {
  "use strict";

  var Brand = window.PastiBrand;
  var Store = window.PastiStore;
  var API = window.PastiAPI;

  Brand.renderTopBrand(document.getElementById("brand-header"));

  var params = new URLSearchParams(window.location.search);
  var ticketParam = (params.get("ticket") || "").trim().toUpperCase();
  var returnUrl = "visitor.html" + (ticketParam ? "?ticket=" + encodeURIComponent(ticketParam) : "");

  document.getElementById("btn-back-visitor").href = returnUrl;
  document.getElementById("btn-rating-return-now").href = returnUrl;

  var visitorNameEl = document.getElementById("rating-visitor-name");
  var indicatorListEl = document.getElementById("indicator-list");
  var commentEl = document.getElementById("rating-comment");
  var errorEl = document.getElementById("rating-error");
  var submitBtn = document.getElementById("btn-submit-rating");
  var successModal = document.getElementById("rating-success-modal");
  var successCountdownEl = document.getElementById("rating-success-countdown");

  try {
    var savedName = sessionStorage.getItem("pasti_visitor_name");
    if (savedName) visitorNameEl.value = savedName;
  } catch (e) {}

  var SCORE_LABELS = {
    1: "1 - Sangat Kurang",
    2: "2 - Kurang",
    3: "3 - Cukup",
    4: "4 - Baik",
    5: "5 - Sangat Baik"
  };

  var indicators = [];
  var selectedScores = {};

  function renderIndicators() {
    if (!indicators.length) {
      indicatorListEl.innerHTML =
        '<div style="padding: 18px; text-align: center; color: var(--text-soft);">Belum ada indikator penilaian aktif.</div>';
      submitBtn.disabled = true;
      return;
    }

    submitBtn.disabled = false;
    indicatorListEl.innerHTML = indicators
      .map(function (ind, idx) {
        var currentVal = selectedScores[ind.id] || 0;
        var stars = [1, 2, 3, 4, 5]
          .map(function (val) {
            return (
              '<button type="button" class="star-btn' +
              (val <= currentVal ? " active" : "") +
              '" data-ind="' +
              ind.id +
              '" data-val="' +
              val +
              '" aria-label="Nilai ' +
              val +
              '">&#9733;</button>'
            );
          })
          .join("");

        return [
          '<div class="indicator-card">',
          '  <div class="indicator-title">' + (idx + 1) + ". " + escapeHtml(ind.title) + "</div>",
          ind.description ? '  <div class="indicator-desc">' + escapeHtml(ind.description) + "</div>" : "",
          '  <div class="star-row">',
          '    <div class="star-buttons">' + stars + "</div>",
          '    <div class="star-score-label" id="score-label-' + ind.id + '">' +
            (currentVal ? SCORE_LABELS[currentVal] : "Pilih bintang (1-5)") +
            "</div>",
          "  </div>",
          "</div>"
        ].join("");
      })
      .join("");

    Array.prototype.forEach.call(indicatorListEl.querySelectorAll(".star-btn"), function (btn) {
      btn.addEventListener("click", function () {
        var indId = btn.getAttribute("data-ind");
        var val = parseInt(btn.getAttribute("data-val"), 10);
        selectedScores[indId] = val;
        renderIndicators();
      });
    });
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  API.getIndicators(true)
    .then(function (data) {
      indicators = (data && data.indicators) || [];
      renderIndicators();
    })
    .catch(function (err) {
      indicatorListEl.innerHTML =
        '<div class="form-error show">Gagal memuat indikator penilaian: ' + escapeHtml(err.message) + "</div>";
      submitBtn.disabled = true;
    });

  document.getElementById("rating-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    errorEl.classList.remove("show");

    for (var i = 0; i < indicators.length; i++) {
      var ind = indicators[i];
      if (!selectedScores[ind.id]) {
        errorEl.textContent = 'Mohon berikan penilaian bintang untuk indikator "' + ind.title + '".';
        errorEl.classList.add("show");
        return;
      }
    }

    var state = Store.getState();
    submitBtn.disabled = true;
    submitBtn.textContent = "Mengirim Penilaian...";

    API.submitRating({
      ticket_code: ticketParam,
      visitor_name: String(visitorNameEl.value || "").trim(),
      officer_name: state.officerName || "",
      scores: selectedScores,
      comment: String(commentEl.value || "").trim()
    })
      .then(function () {
        try {
          sessionStorage.setItem("pasti_rating_done_" + ticketParam, "1");
        } catch (e) {}

        successModal.classList.add("open");
        successModal.setAttribute("aria-hidden", "false");

        var secs = 2;
        successCountdownEl.textContent =
          "Penilaian berhasil disimpan. Kembali ke halaman pantauan antrian dalam " + secs + " detik...";
        var timer = setInterval(function () {
          secs -= 1;
          if (secs <= 0) {
            clearInterval(timer);
            window.location.href = returnUrl;
          } else {
            successCountdownEl.textContent =
              "Penilaian berhasil disimpan. Kembali ke halaman pantauan antrian dalam " + secs + " detik...";
          }
        }, 1000);
      })
      .catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Kirim Penilaian Pelayanan";
        errorEl.textContent = err.message || "Gagal mengirim penilaian.";
        errorEl.classList.add("show");
      });
  });
})();
