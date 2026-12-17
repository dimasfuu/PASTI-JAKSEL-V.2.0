(function (global) {
  "use strict";

  var VOICE_STORAGE_KEY = "pasti_jaksel_ai_voice_v1";
  var DEFAULT_VOICE = "id-ID-GadisNeural";
  var ALLOWED_VOICES = ["id-ID-GadisNeural", "id-ID-ArdiNeural"];

  var audioCtx = null;
  var soundEnabled = false;
  var currentAudioEl = null;
  var currentObjectUrl = null;
  var pendingTimer = null;
  var activeToken = 0;
  var statusListeners = [];

  function emitStatus(status, detail) {
    statusListeners.forEach(function (fn) {
      try {
        fn(status, detail || "");
      } catch (e) {
        // Ignore listener errors
      }
    });
  }

  function onStatusChange(fn) {
    if (typeof fn === "function") {
      statusListeners.push(fn);
    }
  }

  function getVoice() {
    try {
      var saved = global.localStorage && global.localStorage.getItem(VOICE_STORAGE_KEY);
      if (saved && ALLOWED_VOICES.indexOf(saved) !== -1) {
        return saved;
      }
    } catch (e) {
      // Ignore storage errors
    }
    return DEFAULT_VOICE;
  }

  function setVoice(voiceId) {
    var clean = ALLOWED_VOICES.indexOf(voiceId) !== -1 ? voiceId : DEFAULT_VOICE;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(VOICE_STORAGE_KEY, clean);
      }
    } catch (e) {
      // Ignore storage errors
    }
    return clean;
  }

  function ensureContext() {
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function cleanupCurrentAudio() {
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    if (currentAudioEl) {
      try {
        currentAudioEl.onended = null;
        currentAudioEl.onerror = null;
        currentAudioEl.pause();
      } catch (e) {
        // Ignore pause errors
      }
      currentAudioEl = null;
    }
    if (currentObjectUrl) {
      try {
        URL.revokeObjectURL(currentObjectUrl);
      } catch (e) {
        // Ignore revoke errors
      }
      currentObjectUrl = null;
    }
    if (global.speechSynthesis) {
      try {
        global.speechSynthesis.cancel();
      } catch (e) {
        // Ignore cancel errors
      }
    }
  }

  function stop() {
    activeToken += 1;
    cleanupCurrentAudio();
    emitStatus("idle", "");
  }

  function setEnabled(enabled) {
    soundEnabled = Boolean(enabled);
    if (soundEnabled) {
      ensureContext();
    } else {
      stop();
    }
    return soundEnabled;
  }

  function isEnabled() {
    return soundEnabled;
  }

  function playTone(ctx, freq, startOffset, duration, gainVal) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + startOffset + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.05);
  }

  function playChime() {
    var ctx = ensureContext();
    if (!ctx) return;
    // Two-note pleasant chime ("Ding - Dong")
    playTone(ctx, 659.25, 0.0, 0.45, 0.22); // E5
    playTone(ctx, 523.25, 0.28, 0.7, 0.24); // C5
  }

  function spellTicketCode(code) {
    var digitsMap = {
      "0": "nol",
      "1": "satu",
      "2": "dua",
      "3": "tiga",
      "4": "empat",
      "5": "lima",
      "6": "enam",
      "7": "tujuh",
      "8": "delapan",
      "9": "sembilan"
    };
    var clean = String(code || "").replace("-", "");
    return clean
      .split("")
      .map(function (ch) {
        return digitsMap[ch] || ch;
      })
      .join(", ");
  }

  function formatLoketSpoken(loketName) {
    var digitsMap = {
      "1": "Satu",
      "2": "Dua",
      "3": "Tiga",
      "4": "Empat",
      "5": "Lima",
      "6": "Enam",
      "7": "Tujuh",
      "8": "Delapan",
      "9": "Sembilan"
    };
    var text = String(loketName || "Loket Satu").trim();
    text = text.replace(/\bLOKET\b/gi, "Loket");
    return text.replace(/[1-9]/g, function (d) {
      return digitsMap[d] || d;
    });
  }

  function buildAnnouncementText(ticket, loketName, options) {
    var spokenCode = spellTicketCode(ticket && ticket.code);
    var spokenLoket = formatLoketSpoken(loketName);
    var visitorName = options && options.visitorName ? String(options.visitorName).trim() : "";
    var isRecall = Boolean(options && options.isRecall);
    var svcName = (ticket && ticket.serviceName) || "Pelayanan Statistik Terpadu";

    var parts = [];
    if (isRecall) {
      parts.push("Panggilan ulang.");
    }
    parts.push("Nomor antrian, " + spokenCode + ".");
    if (visitorName) {
      parts.push("Atas nama, " + visitorName + ".");
    }
    parts.push("Layanan " + svcName + ".");
    parts.push((isRecall ? "Silakan segera menuju ke " : "Silakan menuju ke ") + spokenLoket + ".");
    return parts.join(" ");
  }

  function speakBrowserFallback(text, token) {
    if (token !== activeToken || !soundEnabled) return;
    if (!("speechSynthesis" in global)) {
      emitStatus("idle", "");
      return;
    }
    try {
      global.speechSynthesis.cancel();
      var utter = new SpeechSynthesisUtterance(text);
      utter.lang = "id-ID";
      utter.rate = 0.94;
      utter.pitch = 1.0;

      var voices = global.speechSynthesis.getVoices() || [];
      var idVoice = voices.find(function (v) {
        return (v.lang || "").toLowerCase().indexOf("id") === 0;
      });
      if (idVoice) utter.voice = idVoice;

      utter.onend = function () {
        if (token === activeToken) emitStatus("idle", "");
      };
      utter.onerror = function () {
        if (token === activeToken) emitStatus("idle", "");
      };
      emitStatus("fallback", "Browser TTS");
      global.speechSynthesis.speak(utter);
    } catch (e) {
      if (token === activeToken) emitStatus("idle", "");
    }
  }

  function speakText(text, opts) {
    var cleanText = String(text || "").trim();
    if (!soundEnabled || !cleanText) return Promise.resolve(false);

    cleanupCurrentAudio();
    activeToken += 1;
    var token = activeToken;

    var playChimeFirst = !opts || opts.playChimeFirst !== false;
    var chimeStartedAt = Date.now();
    if (playChimeFirst) {
      playChime();
    }

    emitStatus("loading", "Memproses suara AI...");

    if (typeof fetch !== "function" || !global.location || global.location.protocol === "file:") {
      pendingTimer = setTimeout(function () {
        speakBrowserFallback(cleanText, token);
      }, playChimeFirst ? 620 : 20);
      return Promise.resolve(false);
    }

    return fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: cleanText,
        voice: getVoice(),
        rate: "-4%"
      })
    })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("TTS HTTP " + res.status);
        }
        var engine = res.headers.get("X-TTS-Engine") || "edge-neural-ai";
        return res.blob().then(function (blob) {
          return { blob: blob, engine: engine };
        });
      })
      .then(function (payload) {
        if (token !== activeToken || !soundEnabled) return false;
        if (!payload.blob || payload.blob.size < 200) {
          throw new Error("Audio AI kosong");
        }
        var url = URL.createObjectURL(payload.blob);
        currentObjectUrl = url;
        var audio = new global.Audio(url);
        currentAudioEl = audio;

        var waitMs = playChimeFirst ? Math.max(0, 620 - (Date.now() - chimeStartedAt)) : 0;
        return new Promise(function (resolve) {
          pendingTimer = setTimeout(function () {
            pendingTimer = null;
            if (token !== activeToken || !soundEnabled) {
              cleanupCurrentAudio();
              resolve(false);
              return;
            }
            audio.onended = function () {
              if (token === activeToken) {
                cleanupCurrentAudio();
                emitStatus("idle", "");
              }
              resolve(true);
            };
            audio.onerror = function () {
              if (token === activeToken) {
                cleanupCurrentAudio();
                speakBrowserFallback(cleanText, token);
              }
              resolve(false);
            };
            emitStatus("speaking", payload.engine);
            var playPromise = audio.play();
            if (playPromise && typeof playPromise.catch === "function") {
              playPromise.catch(function () {
                if (token === activeToken) {
                  cleanupCurrentAudio();
                  speakBrowserFallback(cleanText, token);
                }
                resolve(false);
              });
            }
          }, waitMs);
        });
      })
      .catch(function () {
        if (token !== activeToken || !soundEnabled) return false;
        var waitMs = playChimeFirst ? Math.max(0, 620 - (Date.now() - chimeStartedAt)) : 0;
        pendingTimer = setTimeout(function () {
          pendingTimer = null;
          speakBrowserFallback(cleanText, token);
        }, waitMs);
        return false;
      });
  }

  function announceTicket(ticket, loketName, options) {
    if (!soundEnabled || !ticket) return Promise.resolve(false);
    var text = buildAnnouncementText(ticket, loketName, options);
    return speakText(text, { playChimeFirst: true });
  }

  global.PastiAudio = {
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    playChime: playChime,
    stop: stop,
    getVoice: getVoice,
    setVoice: setVoice,
    onStatusChange: onStatusChange,
    speakText: speakText,
    buildAnnouncementText: buildAnnouncementText,
    announceTicket: announceTicket
  };
})(window);
