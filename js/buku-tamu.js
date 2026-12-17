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
  document.getElementById("btn-gb-return-now").href = returnUrl;

  var ticketWrapEl = document.getElementById("gb-ticket-wrap");
  var ticketInputEl = document.getElementById("gb-ticket");
  var fullnameEl = document.getElementById("gb-fullname");
  var whatsappEl = document.getElementById("gb-whatsapp");
  var addressEl = document.getElementById("gb-address");
  var genderEl = document.getElementById("gb-gender");
  var ageEl = document.getElementById("gb-age");
  var occupationEl = document.getElementById("gb-occupation");
  var occupationOtherWrap = document.getElementById("gb-occupation-other-wrap");
  var occupationOtherEl = document.getElementById("gb-occupation-other");
  var purposeEl = document.getElementById("gb-purpose");
  var purposeOtherWrap = document.getElementById("gb-purpose-other-wrap");
  var purposeOtherEl = document.getElementById("gb-purpose-other");
  var errorEl = document.getElementById("gb-error");
  var submitBtn = document.getElementById("btn-submit-gb");
  var successModal = document.getElementById("gb-success-modal");
  var successCountdownEl = document.getElementById("gb-success-countdown");

  if (ticketParam) {
    ticketWrapEl.style.display = "block";
    ticketInputEl.value = ticketParam;
    var svcLetter = ticketParam.charAt(0);
    if (Store.SERVICES[svcLetter]) {
      purposeEl.value = Store.SERVICES[svcLetter].name;
    }
  }

  purposeEl.addEventListener("change", function () {
    purposeOtherWrap.style.display = purposeEl.value === "Lainnya" ? "block" : "none";
  });

  occupationEl.addEventListener("change", function () {
    occupationOtherWrap.style.display = occupationEl.value === "Lainnya" ? "block" : "none";
  });

  // Digital Signature Canvas Setup
  var canvas = document.getElementById("signature-canvas");
  var ctx = canvas.getContext("2d");
  var isDrawing = false;
  var hasSignature = false;

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.max(window.devicePixelRatio || 1, 1);
    var saved = hasSignature ? canvas.toDataURL() : null;
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(180, Math.floor(rect.height * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, rect.width, rect.height);
    ctx.strokeStyle = "#0c2d48";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (saved) {
      var img = new Image();
      img.onload = function () {
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
      };
      img.src = saved;
    }
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  function getPoint(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  canvas.addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (e) {}
    }
    var pt = getPoint(ev);
    isDrawing = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.01, pt.y + 0.01);
    ctx.stroke();
    hasSignature = true;
  });

  canvas.addEventListener("pointermove", function (ev) {
    if (!isDrawing) return;
    ev.preventDefault();
    var pt = getPoint(ev);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    hasSignature = true;
  });

  function stopDrawing() {
    if (!isDrawing) return;
    isDrawing = false;
    ctx.closePath();
  }

  canvas.addEventListener("pointerup", stopDrawing);
  canvas.addEventListener("pointercancel", stopDrawing);

  document.getElementById("btn-clear-signature").addEventListener("click", function () {
    hasSignature = false;
    var rect = canvas.getBoundingClientRect();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, rect.width, rect.height);
  });

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.add("show");
  }

  document.getElementById("guestbook-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    errorEl.classList.remove("show");

    var fullName = String(fullnameEl.value || "").trim();
    var whatsapp = String(whatsappEl.value || "").trim();
    var address = String(addressEl.value || "").trim();
    var gender = String(genderEl.value || "").trim();
    var ageVal = parseInt(ageEl.value, 10);
    var occupation = occupationEl.value === "Lainnya"
      ? String(occupationOtherEl.value || "").trim()
      : String(occupationEl.value || "").trim();
    var purpose = purposeEl.value === "Lainnya"
      ? String(purposeOtherEl.value || "").trim()
      : String(purposeEl.value || "").trim();

    if (!fullName) {
      showError("Nama Lengkap wajib diisi.");
      fullnameEl.focus();
      return;
    }

    var digitsOnly = whatsapp.replace(/\D/g, "");
    if (digitsOnly.length < 9 || digitsOnly.length > 15) {
      showError("Masukkan nomor WhatsApp aktif yang valid (9-15 digit).");
      whatsappEl.focus();
      return;
    }

    if (!address) {
      showError("Alamat atau nama instansi wajib diisi.");
      addressEl.focus();
      return;
    }

    if (!gender) {
      showError("Jenis kelamin wajib dipilih.");
      genderEl.focus();
      return;
    }

    if (isNaN(ageVal) || ageVal < 10 || ageVal > 100) {
      showError("Usia wajib diisi antara 10 sampai 100 tahun.");
      ageEl.focus();
      return;
    }

    if (!occupation) {
      showError("Pekerjaan saat ini wajib diisi.");
      occupationEl.focus();
      return;
    }

    if (!purpose) {
      showError("Silakan pilih atau tuliskan jenis keperluan Anda.");
      purposeEl.focus();
      return;
    }

    if (!hasSignature) {
      showError("Silakan bubuhkan tanda tangan digital pada kotak yang tersedia.");
      return;
    }

    var signatureData = canvas.toDataURL("image/png");
    var svcLetter = ticketParam.charAt(0);
    var svcName = Store.SERVICES[svcLetter] ? Store.SERVICES[svcLetter].name : purpose;

    submitBtn.disabled = true;
    submitBtn.textContent = "Mengirim Data...";

    API.submitGuestbook({
      ticket_code: ticketParam,
      service_name: svcName,
      full_name: fullName,
      whatsapp: whatsapp,
      address: address,
      gender: gender,
      age: ageVal,
      occupation: occupation,
      purpose: purpose,
      signature_data: signatureData
    })
      .then(function () {
        try {
          sessionStorage.setItem("pasti_guestbook_done_" + ticketParam, "1");
          sessionStorage.setItem("pasti_visitor_name", fullName);
        } catch (e) {}

        successModal.classList.add("open");
        successModal.setAttribute("aria-hidden", "false");

        var secs = 2;
        successCountdownEl.textContent =
          "Terima kasih atas kunjungan Anda. Kembali ke halaman pantauan antrian dalam " + secs + " detik...";
        var timer = setInterval(function () {
          secs -= 1;
          if (secs <= 0) {
            clearInterval(timer);
            window.location.href = returnUrl;
          } else {
            successCountdownEl.textContent =
              "Terima kasih atas kunjungan Anda. Kembali ke halaman pantauan antrian dalam " + secs + " detik...";
          }
        }, 1000);
      })
      .catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Kirim Buku Tamu";
        showError(err.message || "Gagal menyimpan data buku tamu.");
      });
  });
})();
