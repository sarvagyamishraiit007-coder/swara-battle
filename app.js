// SwaraBattle Pro Engine — Multilingual Tongue-Twister & Shiksha Pronunciation Coach
// Supports zero-backend Browser Mode (GitHub Pages) & optional Sarvam AI / Indus API mode.

(function () {
  "use strict";

  const state = {
    mode: "battle",
    sarvamConnected: false,
    sfxEnabled: true,
    countdownEnabled: true,
    highlightTraps: true,
    voicePace: 1.0,
    twisters: [...TWISTERS],
    currentTwister: TWISTERS[3],
    recording: false,
    countingDown: false,
    startTimeMs: 0,
    timerInterval: null,
    recognition: null,
    mediaRecorder: null,
    audioChunks: [],
    audioCtx: null,
    analyser: null,
    micStream: null,
    animFrame: null,
    capturedText: "",
    lastResult: null,
    battle: {
      round: 1,
      maxRounds: 3,
      turn: 1,
      p1Score: 0,
      p2Score: 0,
      finished: false
    },
    solo: {
      streak: 0,
      attempts: 0,
      totalScore: 0,
      bestSps: 0
    }
  };

  const LANG_TO_SPEAKER = {
    "hi-IN": "shubh",
    "mr-IN": "shubh",
    "ta-IN": "shubh",
    "bn-IN": "shubh",
    "te-IN": "shubh",
    "gu-IN": "shubh",
    "kn-IN": "shubh",
    "en-IN": "simran_en_customer"
  };

  const $ = (id) => document.getElementById(id);

  document.addEventListener("DOMContentLoaded", () => {
    populateLanguageFilter();
    renderSwaraLab();
    renderLeaderboard();
    bindEvents();
    selectTwister(state.twisters[3]);
    updateBattleUI();
    checkServerHealth();
    drawIdleWaveform();
  });

  // ---------------- Web Audio UI Chimes ----------------
  function playChime(freq = 660, duration = 0.09, type = "sine") {
    if (!state.sfxEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
      setTimeout(() => ctx.close().catch(() => {}), (duration + 0.05) * 1000);
    } catch (_) {}
  }

  function playWinFanfare() {
    if (!state.sfxEnabled) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => playChime(f, 0.16, "triangle"), idx * 110);
    });
  }

  async function checkServerHealth() {
    if (window.location.protocol === "file:") return;
    try {
      const res = await fetch("/api/health", { method: "GET" });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.sarvam_connected) {
        state.sarvamConnected = true;
        const badge = $("engineBadge");
        badge.classList.remove("engine-browser");
        badge.classList.add("engine-sarvam");
        $("engineText").textContent = "Indus / Sarvam AI Live (Saaras + Bulbul + 105B)";
      }
    } catch (_) {}
  }

  function populateLanguageFilter() {
    const select = $("langFilter");
    const langs = [...new Set(state.twisters.map((t) => t.language))];
    langs.forEach((lang) => {
      const opt = document.createElement("option");
      opt.value = lang;
      opt.textContent = lang;
      select.appendChild(opt);
    });
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((t) => {
          t.classList.remove("active");
          t.setAttribute("aria-selected", "false");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");

        const target = tab.dataset.tab;
        document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));

        if (target === "battle" || target === "solo") {
          state.mode = target;
          $("arenaView").classList.add("active");
          $("battleBar").classList.toggle("hidden", target !== "battle");
          $("soloBar").classList.toggle("hidden", target !== "solo");
          $("winnerBanner").classList.add("hidden");
          $("resultCard").classList.add("hidden");
        } else if (target === "swara") {
          $("swaraView").classList.add("active");
        } else if (target === "studio") {
          $("studioView").classList.add("active");
        } else if (target === "leaderboard") {
          renderLeaderboard();
          $("leaderboardView").classList.add("active");
        }
      });
    });

    // Header toggles
    $("sfxToggleBtn").addEventListener("click", () => {
      state.sfxEnabled = !state.sfxEnabled;
      $("sfxToggleBtn").classList.toggle("active", state.sfxEnabled);
      $("sfxToggleBtn").textContent = state.sfxEnabled ? "🔔 Sound FX: On" : "🔕 Sound FX: Off";
    });

    $("countdownToggleBtn").addEventListener("click", () => {
      state.countdownEnabled = !state.countdownEnabled;
      $("countdownToggleBtn").classList.toggle("active", state.countdownEnabled);
      $("countdownToggleBtn").textContent = state.countdownEnabled ? "⏱ 3-2-1 Prep: On" : "⚡ Instant Start";
    });

    // Speed pills
    document.querySelectorAll(".speed-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        document.querySelectorAll(".speed-pill").forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        state.voicePace = parseFloat(pill.dataset.speed) || 1.0;
      });
    });

    $("phoneticHintToggle").addEventListener("click", () => {
      state.highlightTraps = !state.highlightTraps;
      $("phoneticHintToggle").textContent = state.highlightTraps
        ? "🔍 Highlight Swaras & Traps: On"
        : "🔍 Highlight Swaras & Traps: Off";
      renderTwisterWords();
    });

    $("langFilter").addEventListener("change", pickFilteredTwister);
    $("diffFilter").addEventListener("change", pickFilteredTwister);
    $("nextTwisterBtn").addEventListener("click", pickFilteredTwister);
    $("listenBtn").addEventListener("click", speakCurrentTwister);
    $("micBtn").addEventListener("click", handleMicClick);

    $("p1Name").addEventListener("input", updateBattleUI);
    $("p2Name").addEventListener("input", updateBattleUI);

    $("manualScoreBtn").addEventListener("click", () => {
      const text = $("manualInput").value.trim();
      const timeSec = parseFloat($("manualTime").value) || 6.5;
      if (!text) return;
      evaluateAttempt(text, timeSec);
    });

    $("retryBtn").addEventListener("click", () => {
      $("resultCard").classList.add("hidden");
      $("liveTranscriptBox").classList.add("hidden");
      $("timerDisplay").textContent = "0.0s";
      $("liveSpsDisplay").textContent = "0.0 syl/s";
      renderTwisterWords();
    });

    $("shareResultBtn").addEventListener("click", copyScorecard);
    $("shareBattleBtn").addEventListener("click", copyMatchResult);
    $("advanceBtn").addEventListener("click", advanceTurnOrChallenge);
    $("newBattleBtn").addEventListener("click", resetBattle);
    $("playAgainBattleBtn").addEventListener("click", resetBattle);

    $("generateTwisterBtn").addEventListener("click", handleGenerateTwister);
    $("copyPromptBtn").addEventListener("click", () => {
      navigator.clipboard.writeText($("indusPromptText").textContent);
      $("copyPromptBtn").textContent = "Copied!";
      setTimeout(() => ($("copyPromptBtn").textContent = "Copy Prompt"), 1600);
    });
    $("addCustomBtn").addEventListener("click", addCustomTwister);

    $("clearLbBtn").addEventListener("click", () => {
      localStorage.removeItem("swarabattle_lb");
      renderLeaderboard();
    });

    // Keyboard shortcuts (ignored while typing)
    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!$("arenaView").classList.contains("active")) return;

      if (e.code === "Space") {
        e.preventDefault();
        handleMicClick();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        speakCurrentTwister();
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        pickFilteredTwister();
      }
    });
  }

  function getFilteredPool() {
    const lang = $("langFilter").value;
    const diff = $("diffFilter").value;
    return state.twisters.filter((t) => {
      const okLang = lang === "ALL" || t.language === lang;
      const okDiff = diff === "ALL" || t.difficulty === diff;
      return okLang && okDiff;
    });
  }

  function pickFilteredTwister() {
    let pool = getFilteredPool();
    if (pool.length === 0) pool = state.twisters;
    const candidates = pool.filter((t) => t.id !== state.currentTwister.id);
    const list = candidates.length > 0 ? candidates : pool;
    const next = list[Math.floor(Math.random() * list.length)];
    selectTwister(next);
  }

  function selectTwister(twister) {
    state.currentTwister = twister;
    const sylCount = twister.syllables || estimateSyllables(twister.romanized);
    $("twisterLang").textContent = twister.language;
    $("twisterDiff").textContent = twister.difficulty;
    $("twisterTimeTarget").textContent = `⏱ Target: ${twister.targetTimeSec}s`;
    $("twisterSylTarget").textContent = `🗣 ~${sylCount} syllables`;
    $("twisterRoman").textContent = twister.romanized;
    $("twisterSwara").textContent = twister.swaraFocus;
    $("twisterTip").textContent = twister.tip;
    $("twisterMeaning").textContent = twister.meaning;
    $("resultCard").classList.add("hidden");
    $("liveTranscriptBox").classList.add("hidden");
    $("timerDisplay").textContent = "0.0s";
    $("liveSpsDisplay").textContent = "0.0 syl/s";
    renderTwisterWords();
  }

  // Highlight Dirgha vowel signs, Mahaprana aspirated consonants, & Murdhanya retroflexes
  function formatWordWithTraps(word) {
    if (!state.highlightTraps) return escapeHtml(word);
    return [...word]
      .map((ch) => {
        const esc = escapeHtml(ch);
        if (/[आईऊएऐओऔाीूेैोौृंःँஆஈஊஏஐஓஔாீூேைோௌআঈঊএঐওঔাীূেৈোৌఆఈఊఏఐఓఔాీూేైోౌઆઈઊએઐઓઔાીૂેૈોૌಆಈಊಏಐಓಔಾೀೂೇೈೋೌ]/.test(ch)) {
          return `<span class="hl-dirgha" title="Dirgha / Swara">${esc}</span>`;
        }
        if (/[खघछझठढथधफभখঘছঝঠঢথধফభఖఘఛఝఠఢథధఫభખઘછઝઠઢથધફભಖಘಛಝಠಢಥಧಫಭ]/.test(ch)) {
          return `<span class="hl-asp" title="Mahaprana (Aspirated)">${esc}</span>`;
        }
        if (/[टठडढड़णषळழடணటఠడఢణషట్టడ్డಳಟಠಡಢಣಷ]/.test(ch)) {
          return `<span class="hl-retro" title="Murdhanya (Retroflex)">${esc}</span>`;
        }
        return esc;
      })
      .join("");
  }

  function renderTwisterWords(matchedIndices = new Set()) {
    const container = $("twisterScript");
    container.innerHTML = "";
    const words = state.currentTwister.script.split(/\s+/).filter(Boolean);
    words.forEach((word, idx) => {
      const span = document.createElement("span");
      span.className = "word-token" + (matchedIndices.has(idx) ? " live-matched" : "");
      span.innerHTML = formatWordWithTraps(word);
      span.title = "Tap to hear this word at 0.75x speed";
      span.addEventListener("click", () => {
        const cleanWord = word.replace(/[।॥.,!?;:"'()]/g, "");
        speakText(cleanWord, state.currentTwister.ttsLang || state.currentTwister.langCode, 0.75);
      });
      container.appendChild(span);
    });
  }

  // ---------------- TTS (Bulbul API or Browser SpeechSynthesis) ----------------
  async function speakCurrentTwister() {
    const t = state.currentTwister;
    await speakText(t.script, t.ttsLang || t.langCode, state.voicePace);
  }

  async function speakText(text, langCode, speed = 1.0) {
    if (state.sarvamConnected) {
      try {
        $("listenBtn").disabled = true;
        $("listenBtn").textContent = "🔊 Generating Bulbul Audio...";
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            language_code: langCode,
            speaker: LANG_TO_SPEAKER[langCode] || "shubh",
            pace: speed
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.audio_base64) {
            const audio = new Audio(`data:audio/wav;base64,${data.audio_base64}`);
            audio.playbackRate = speed;
            await audio.play();
            return;
          }
        }
      } catch (_) {
      } finally {
        $("listenBtn").disabled = false;
        $("listenBtn").innerHTML = '🔊 Listen to AI Voice <kbd>L</kbd>';
      }
    }

    if (!("speechSynthesis" in window)) {
      alert("Speech synthesis is unavailable in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = speed;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(langCode.slice(0, 2).toLowerCase()));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  }

  // ---------------- Countdown + Recording ----------------
  function handleMicClick() {
    if (state.countingDown) return;
    if (state.recording) {
      stopRecording();
      return;
    }
    if (state.countdownEnabled) {
      runCountdownThenRecord();
    } else {
      startRecording();
    }
  }

  function runCountdownThenRecord() {
    state.countingDown = true;
    $("micBtn").disabled = true;
    $("countdownBanner").classList.remove("hidden");
    let count = 3;
    $("countdownNum").textContent = count;
    playChime(520, 0.07);

    const step = setInterval(() => {
      count -= 1;
      if (count > 0) {
        $("countdownNum").textContent = count;
        playChime(520, 0.07);
      } else {
        clearInterval(step);
        $("countdownBanner").classList.add("hidden");
        state.countingDown = false;
        $("micBtn").disabled = false;
        playChime(880, 0.12);
        startRecording();
      }
    }, 650);
  }

  async function startRecording() {
    state.capturedText = "";
    renderTwisterWords();
    $("resultCard").classList.add("hidden");
    $("liveTranscriptBox").classList.remove("hidden");
    $("liveTranscript").textContent = "Listening... speak clearly!";

    try {
      state.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      startWaveform(state.micStream);
    } catch (err) {
      $("liveTranscript").textContent = "Microphone access denied or unavailable. Use the typed fallback below.";
      return;
    }

    state.recording = true;
    state.startTimeMs = performance.now();
    $("micBtn").classList.add("recording");
    $("micBtn").innerHTML = '⏹️ Stop &amp; Score <kbd>Space</kbd>';

    state.timerInterval = setInterval(() => {
      const elapsed = (performance.now() - state.startTimeMs) / 1000;
      $("timerDisplay").textContent = `${elapsed.toFixed(1)}s`;
      const spokenSyl = estimateSyllables(state.capturedText || "");
      const sps = spokenSyl / Math.max(0.5, elapsed);
      $("liveSpsDisplay").textContent = `${sps.toFixed(1)} syl/s`;
      if (elapsed >= 25) stopRecording();
    }, 100);

    if (state.sarvamConnected) {
      state.audioChunks = [];
      state.mediaRecorder = new MediaRecorder(state.micStream);
      state.mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) state.audioChunks.push(e.data);
      };
      state.mediaRecorder.onstop = async () => {
        const elapsed = Math.max(0.8, (performance.now() - state.startTimeMs) / 1000);
        const blob = new Blob(state.audioChunks, { type: state.mediaRecorder.mimeType || "audio/webm" });
        await transcribeWithSarvam(blob, elapsed);
      };
      state.mediaRecorder.start();
    } else {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        $("liveTranscript").textContent = "Web Speech API not supported in this browser. Use Chrome/Edge or the typed fallback below.";
        stopMicHardwareOnly();
        return;
      }
      const rec = new SpeechRec();
      rec.lang = state.currentTwister.langCode;
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = (event) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript + " ";
        }
        state.capturedText = transcript.trim();
        $("liveTranscript").textContent = state.capturedText || "Listening...";
        highlightMatchedLive(state.capturedText);
      };
      rec.onerror = (ev) => {
        if (ev.error !== "aborted") {
          $("liveTranscript").textContent = `Speech recognition error (${ev.error}). Try again or use typed fallback.`;
        }
      };
      state.recognition = rec;
      rec.start();
    }
  }

  function highlightMatchedLive(spokenText) {
    const t = state.currentTwister;
    const isLatin = /^[a-z0-9\s.,!?'"-]+$/i.test(spokenText);
    const refWords = cleanTokens(isLatin ? t.romanized : t.script);
    const spokenWords = cleanTokens(spokenText);
    const matched = new Set();
    refWords.forEach((rw, idx) => {
      if (spokenWords.some((sw) => similarity(rw, sw) >= 0.72)) {
        matched.add(idx);
      }
    });
    renderTwisterWords(matched);
  }

  function stopMicHardwareOnly() {
    state.recording = false;
    clearInterval(state.timerInterval);
    $("micBtn").classList.remove("recording");
    $("micBtn").innerHTML = '🎙️ Start Speaking <kbd>Space</kbd>';
    if (state.animFrame) cancelAnimationFrame(state.animFrame);
    if (state.micStream) {
      state.micStream.getTracks().forEach((t) => t.stop());
      state.micStream = null;
    }
    if (state.audioCtx) {
      state.audioCtx.close().catch(() => {});
      state.audioCtx = null;
    }
    drawIdleWaveform();
  }

  function stopRecording() {
    if (!state.recording) return;
    const elapsed = Math.max(0.8, (performance.now() - state.startTimeMs) / 1000);
    stopMicHardwareOnly();

    if (state.sarvamConnected && state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
      $("liveTranscript").textContent = "Transcribing with Sarvam Saaras (verbatim)...";
      state.mediaRecorder.stop();
      return;
    }

    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch (_) {}
      setTimeout(() => {
        const text = state.capturedText.trim();
        if (text) {
          evaluateAttempt(text, elapsed);
        } else {
          $("liveTranscript").textContent = "No speech detected—try speaking closer to the mic or use the typed fallback.";
        }
      }, 350);
    }
  }

  async function transcribeWithSarvam(blob, elapsed) {
    try {
      const form = new FormData();
      const ext = blob.type.includes("ogg") ? "ogg" : "webm";
      form.append("file", blob, `recording.${ext}`);
      form.append("language_code", state.currentTwister.langCode);

      const res = await fetch("/api/stt", { method: "POST", body: form });
      const data = await res.json();
      const transcript = (data.transcript || "").trim();
      if (transcript) {
        $("liveTranscript").textContent = transcript;
        evaluateAttempt(transcript, elapsed);
      } else {
        $("liveTranscript").textContent = data.error || "Could not transcribe audio. Try again!";
      }
    } catch (_) {
      $("liveTranscript").textContent = "Failed to reach Sarvam STT proxy.";
    }
  }

  // ---------------- Waveform Visualizer ----------------
  function startWaveform(stream) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    state.audioCtx = new AudioCtx();
    const src = state.audioCtx.createMediaStreamSource(stream);
    state.analyser = state.audioCtx.createAnalyser();
    state.analyser.fftSize = 128;
    src.connect(state.analyser);

    const canvas = $("waveform");
    const ctx = canvas.getContext("2d");
    const buf = new Uint8Array(state.analyser.frequencyBinCount);

    const draw = () => {
      state.animFrame = requestAnimationFrame(draw);
      state.analyser.getByteFrequencyData(buf);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const barWidth = canvas.width / buf.length;
      for (let i = 0; i < buf.length; i++) {
        const val = buf[i] / 255;
        const h = Math.max(4, val * canvas.height * 0.9);
        ctx.fillStyle = i % 2 === 0 ? "#ff9933" : "#6366f1";
        ctx.fillRect(i * barWidth, (canvas.height - h) / 2, barWidth - 2, h);
      }
    };
    draw();
  }

  function drawIdleWaveform() {
    const canvas = $("waveform");
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();
  }

  // ---------------- Multi-Axis Shiksha Phonetic Scoring ----------------
  function cleanTokens(str) {
    return (str || "")
      .toLowerCase()
      .replace(/[।॥.,!?;:"'()\[\]\-–—]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  function estimateSyllables(str) {
    const clean = (str || "").trim();
    if (!clean) return 0;
    const latin = /^[a-z0-9\s.,!?'"-]+$/i.test(clean);
    if (latin) {
      const matches = clean.toLowerCase().match(/[aeiouy]+/g);
      return matches ? matches.length : clean.split(/\s+/).length;
    }
    const indicCons = clean.match(/[\u0904-\u0939\u0985-\u09B9\u0A85-\u0AB9\u0B85-\u0BB9\u0C05-\u0C39\u0C85-\u0CB9]/g);
    return indicCons ? indicCons.length : clean.split(/\s+/).length * 2;
  }

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function similarity(a, b) {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) return 1;
    return 1 - levenshtein(a, b) / maxLen;
  }

  function extractSwaras(str) {
    const indicMarks = str.match(/[\u0904-\u0914\u093E-\u094C\u0902\u0903\u0901\u0985-\u0994\u09BE-\u09CC\u0A85-\u0A94\u0ABE-\u0ACC\u0B85-\u0B94\u0BBE-\u0BCC\u0C05-\u0C14\u0C3E-\u0C4C\u0C85-\u0C94\u0CBE-\u0CCC]/g);
    if (indicMarks && indicMarks.length > 0) return indicMarks.join("");
    const latinVowels = str.toLowerCase().match(/[aeiou]/g);
    return latinVowels ? latinVowels.join("") : "";
  }

  function extractAspirated(str, isLatin) {
    if (isLatin) {
      const m = str.toLowerCase().match(/(kh|gh|chh|jh|th|dh|ph|bh)/g);
      return m ? m.join("") : "";
    }
    const m = str.match(/[खघछझठढथधफभখঘছঝঠঢথধফభఖఘఛఝఠఢథధఫభખઘછઝઠઢથધફભಖಘಛಝಠಢಥಧಫಭ]/g);
    return m ? m.join("") : "";
  }

  function extractRetroflex(str, isLatin) {
    if (isLatin) {
      const m = str.toLowerCase().match(/(t|d|zh|sh|l|n)/g);
      return m ? m.join("") : "";
    }
    const m = str.match(/[टठडढड़णषळழடணటఠడఢణషట్టడ్డಳಟಠಡಢಣಷ]/g);
    return m ? m.join("") : "";
  }

  function evaluateAttempt(spokenText, timeSec) {
    const t = state.currentTwister;
    const spokenIsLatin = /^[a-z0-9\s.,!?'"-]+$/i.test(spokenText);
    const targetRef = spokenIsLatin ? t.romanized : t.script;

    const targetTokens = cleanTokens(targetRef);
    const spokenTokens = cleanTokens(spokenText);
    const nativeTokens = cleanTokens(t.script);

    let wordScoreSum = 0;
    const breakdown = targetTokens.map((tw, idx) => {
      let best = 0;
      const start = Math.max(0, idx - 2);
      const end = Math.min(spokenTokens.length - 1, idx + 2);
      for (let j = start; j <= end; j++) {
        best = Math.max(best, similarity(tw, spokenTokens[j]));
      }
      if (best < 0.5) {
        spokenTokens.forEach((sw) => {
          best = Math.max(best, similarity(tw, sw) * 0.9);
        });
      }
      wordScoreSum += best;
      return { word: nativeTokens[idx] || tw, score: best };
    });

    const wordAcc = Math.round((wordScoreSum / Math.max(1, targetTokens.length)) * 100);
    const swaraMatch = Math.round(similarity(extractSwaras(targetRef), extractSwaras(spokenText)) * 100);

    const tAsp = extractAspirated(targetRef, spokenIsLatin);
    const sAsp = extractAspirated(spokenText, spokenIsLatin);
    const aspMatch = tAsp.length > 0 ? Math.round(similarity(tAsp, sAsp) * 100) : wordAcc;

    const tRetro = extractRetroflex(targetRef, spokenIsLatin);
    const sRetro = extractRetroflex(spokenText, spokenIsLatin);
    const retroMatch = tRetro.length > 0 ? Math.round(similarity(tRetro, sRetro) * 100) : wordAcc;

    const totalSyl = t.syllables || estimateSyllables(targetRef);
    const actualSps = (totalSyl * (wordAcc / 100)) / Math.max(1, timeSec);
    const targetSps = totalSyl / Math.max(1, t.targetTimeSec);
    const paceMatch = Math.min(100, Math.round((actualSps / Math.max(0.5, targetSps)) * 100));

    let speedBonus = 0;
    if (wordAcc >= 55) {
      const ratio = t.targetTimeSec / Math.max(1.5, timeSec);
      speedBonus = Math.min(15, Math.max(0, Math.round((ratio - 0.7) * 18)));
    }

    const rawTotal = Math.round(wordAcc * 0.55 + swaraMatch * 0.25 + ((aspMatch + retroMatch) / 2) * 0.08 + speedBonus);
    const totalScore = Math.min(100, Math.max(0, rawTotal));

    const resultObj = {
      totalScore,
      wordAcc,
      swaraMatch,
      aspMatch,
      retroMatch,
      paceMatch,
      actualSps,
      speedBonus,
      timeSec,
      breakdown,
      spokenText
    };
    state.lastResult = resultObj;
    displayResult(resultObj);
  }

  function displayResult(res) {
    const activePlayer =
      state.mode === "battle"
        ? state.battle.turn === 1
          ? $("p1Name").value.trim() || "Player 1"
          : $("p2Name").value.trim() || "Player 2"
        : $("soloName").value.trim() || "Challenger";

    $("resultPlayerBadge").textContent = activePlayer;
    $("resultTotalScore").textContent = res.totalScore;
    $("metricAccuracy").textContent = `${res.wordAcc}%`;
    $("metricSwara").textContent = `${res.swaraMatch}%`;
    $("metricPace").textContent = `${res.actualSps.toFixed(1)} syl/s`;
    $("metricSpeed").textContent = `+${res.speedBonus}`;

    // Diagnostic Bars
    $("diagSwaraVal").textContent = `${res.swaraMatch}%`;
    $("diagSwaraBar").style.width = `${res.swaraMatch}%`;
    $("diagAspVal").textContent = `${res.aspMatch}%`;
    $("diagAspBar").style.width = `${res.aspMatch}%`;
    $("diagRetroVal").textContent = `${res.retroMatch}%`;
    $("diagRetroBar").style.width = `${res.retroMatch}%`;
    $("diagPaceVal").textContent = `${res.paceMatch}%`;
    $("diagPaceBar").style.width = `${res.paceMatch}%`;

    let headline = "Keep Practicing!";
    if (res.totalScore >= 88) {
      headline = "🔥 Swara Grandmaster!";
      playWinFanfare();
    } else if (res.totalScore >= 70) {
      headline = "👏 Strong Articulation!";
      playChime(740, 0.14);
    } else {
      playChime(400, 0.14);
    }
    $("resultHeadline").textContent = headline;

    // Targeted Shiksha diagnosis for weakest dimension
    const lowest = [
      { key: "Swara Matra (vowel length)", val: res.swaraMatch, advice: "Hold long Dirgha vowels (आ, ई, ऊ) cleanly for 2 beats instead of rushing." },
      { key: "Mahaprana (aspiration)", val: res.aspMatch, advice: "Release an audible puff of breath on aspirated letters (ख, घ, छ, झ, ठ, ढ, थ, ध, फ, भ)." },
      { key: "Murdhanya / Sthana", val: res.retroMatch, advice: "Curl the tongue tip back toward the roof of your mouth on retroflex sounds (ट, ड, ड़, ष, ळ, ழ)." },
      { key: "Laya (tempo)", val: res.paceMatch, advice: "Try 0.75x Shadow Mode twice, then push your speed toward the target timer." }
    ].sort((a, b) => a.val - b.val)[0];

    $("coachFeedback").innerHTML =
      res.totalScore >= 88
        ? `<strong>Shiksha Verdict:</strong> Crisp <em>Swaras</em> and steady <em>Laya</em> (${res.actualSps.toFixed(1)} syl/s)! Ready for 1.35x Boss Speed.`
        : `<strong>Priority Fix — ${lowest.key} (${lowest.val}%):</strong> ${lowest.advice} <em>Tip:</em> ${escapeHtml(state.currentTwister.tip)}`;

    const diffEl = $("wordDiff");
    diffEl.innerHTML = "";
    res.breakdown.forEach((item) => {
      const span = document.createElement("span");
      span.textContent = item.word;
      span.className = "w-chip " + (item.score >= 0.78 ? "w-ok" : item.score >= 0.45 ? "w-close" : "w-miss");
      span.title = `Match: ${Math.round(item.score * 100)}% — Tap to hear`;
      span.addEventListener("click", () => {
        speakText(item.word, state.currentTwister.ttsLang || state.currentTwister.langCode, 0.75);
      });
      diffEl.appendChild(span);
    });

    $("resultCard").classList.remove("hidden");
    saveScoreToLeaderboard(activePlayer, res);

    if (state.mode === "battle" && !state.battle.finished) {
      if (state.battle.turn === 1) state.battle.p1Score += res.totalScore;
      else state.battle.p2Score += res.totalScore;
      updateBattleUI();
    } else if (state.mode === "solo") {
      state.solo.attempts += 1;
      state.solo.totalScore += res.totalScore;
      state.solo.streak = res.totalScore >= 70 ? state.solo.streak + 1 : 0;
      state.solo.bestSps = Math.max(state.solo.bestSps, res.actualSps);
      $("soloStreak").textContent = state.solo.streak;
      $("soloAvg").textContent = Math.round(state.solo.totalScore / state.solo.attempts);
      $("soloBestSps").textContent = state.solo.bestSps.toFixed(1);
    }
  }

  function copyScorecard() {
    if (!state.lastResult) return;
    const r = state.lastResult;
    const t = state.currentTwister;
    const txt = `SwaraBattle (${t.language} · ${t.difficulty})\nScore: ${r.totalScore}/100 | Accuracy: ${r.wordAcc}% | Swara: ${r.swaraMatch}% | Pace: ${r.actualSps.toFixed(1)} syl/s\n"${t.script}"`;
    navigator.clipboard.writeText(txt);
    $("shareResultBtn").textContent = "✅ Copied!";
    setTimeout(() => ($("shareResultBtn").textContent = "📋 Copy Scorecard"), 1600);
  }

  function copyMatchResult() {
    const p1 = $("p1Name").value.trim() || "Player 1";
    const p2 = $("p2Name").value.trim() || "Player 2";
    const txt = `⚔️ SwaraBattle 3-Round Match Result\n${p1}: ${state.battle.p1Score} pts vs. ${p2}: ${state.battle.p2Score} pts\n${$("winnerTitle").textContent}`;
    navigator.clipboard.writeText(txt);
    $("shareBattleBtn").textContent = "✅ Copied!";
    setTimeout(() => ($("shareBattleBtn").textContent = "📋 Share Match Result"), 1600);
  }

  function advanceTurnOrChallenge() {
    $("resultCard").classList.add("hidden");
    $("liveTranscriptBox").classList.add("hidden");
    $("timerDisplay").textContent = "0.0s";
    $("liveSpsDisplay").textContent = "0.0 syl/s";

    if (state.mode === "solo") {
      pickFilteredTwister();
      return;
    }

    if (state.battle.turn === 1) {
      state.battle.turn = 2;
      updateBattleUI();
    } else if (state.battle.round >= state.battle.maxRounds) {
      finishBattle();
    } else {
      state.battle.round += 1;
      state.battle.turn = 1;
      pickFilteredTwister();
      updateBattleUI();
    }
  }

  function updateBattleUI() {
    $("p1Score").textContent = state.battle.p1Score;
    $("p2Score").textContent = state.battle.p2Score;
    $("roundBadge").textContent = `Round ${state.battle.round} / ${state.battle.maxRounds}`;
    const p1 = $("p1Name").value.trim() || "Player 1";
    const p2 = $("p2Name").value.trim() || "Player 2";
    $("turnIndicator").textContent = state.battle.turn === 1 ? `${p1}'s Turn` : `${p2}'s Turn`;
    $("p1Card").classList.toggle("active-turn", state.battle.turn === 1);
    $("p2Card").classList.toggle("active-turn", state.battle.turn === 2);
    $("p1TurnTag").classList.toggle("hidden", state.battle.turn !== 1);
    $("p2TurnTag").classList.toggle("hidden", state.battle.turn !== 2);
  }

  function finishBattle() {
    state.battle.finished = true;
    const p1 = $("p1Name").value.trim() || "Player 1";
    const p2 = $("p2Name").value.trim() || "Player 2";
    const s1 = state.battle.p1Score;
    const s2 = state.battle.p2Score;

    if (s1 > s2) $("winnerTitle").textContent = `${p1} Wins the SwaraBattle!`;
    else if (s2 > s1) $("winnerTitle").textContent = `${p2} Wins the SwaraBattle!`;
    else $("winnerTitle").textContent = `It's a Phonetic Tie!`;

    $("winnerSubtitle").textContent = `Final Score: ${p1} (${s1} pts) vs. ${p2} (${s2} pts)`;
    $("winnerBanner").classList.remove("hidden");
    playWinFanfare();
  }

  function resetBattle() {
    state.battle = { round: 1, maxRounds: 3, turn: 1, p1Score: 0, p2Score: 0, finished: false };
    $("winnerBanner").classList.add("hidden");
    $("resultCard").classList.add("hidden");
    pickFilteredTwister();
    updateBattleUI();
  }

  // ---------------- Swaram & Swaraha Lab ----------------
  function renderSwaraLab() {
    const grid = $("swaraGrid");
    grid.innerHTML = "";
    SWARA_GUIDE.forEach((item) => {
      const card = document.createElement("div");
      card.className = "swara-card";
      card.innerHTML = `
        <div class="swara-symbol">${item.symbol} <small class="muted">(${item.roman})</small></div>
        <div class="swara-meta">${item.type} · ${item.place}</div>
        <div class="muted">${item.example}</div>
        <div class="swara-drill">${item.drill}</div>
        <div class="muted">${item.tip}</div>
        <button class="btn btn-outline btn-sm" type="button">🔊 Hear Drill (0.85x)</button>
      `;
      card.querySelector("button").addEventListener("click", () => speakText(item.drill, "hi-IN", 0.85));
      grid.appendChild(card);
    });
  }

  // ---------------- Indus / Sarvam AI Studio ----------------
  async function handleGenerateTwister() {
    const lang = $("genLang").value;
    const topic = $("genTopic").value.trim() || "Indian AI & Techfest";
    const diff = $("genDiff").value;

    const prompt = `Create 1 original ${diff}-difficulty tongue twister in ${lang} about "${topic}" that tests Swaram/Swaraha (vowel length & tricky Indian consonants). Reply strictly as JSON with keys: script, romanized, meaning, swaraFocus, tip.`;

    if (state.sarvamConnected) {
      $("generateTwisterBtn").disabled = true;
      $("generateTwisterBtn").textContent = "⚡ Asking Sarvam 105B...";
      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: lang, topic, difficulty: diff })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.twister && data.twister.script) {
            $("customScript").value = data.twister.script || "";
            $("customRoman").value = data.twister.romanized || "";
            $("customMeaning").value = data.twister.meaning || "";
            $("customSwara").value = data.twister.swaraFocus || "";
            $("studioPromptFallback").classList.add("hidden");
            return;
          }
        }
      } catch (_) {
      } finally {
        $("generateTwisterBtn").disabled = false;
        $("generateTwisterBtn").textContent = "⚡ Generate with Indus / Sarvam AI";
      }
    }

    $("indusPromptText").textContent = prompt;
    $("studioPromptFallback").classList.remove("hidden");
  }

  function addCustomTwister() {
    const script = $("customScript").value.trim();
    const roman = $("customRoman").value.trim() || script;
    const meaning = $("customMeaning").value.trim() || "Custom Indus-generated tongue twister.";
    const swaraFocus = $("customSwara").value.trim() || "Custom Swara & consonant articulation";
    if (!script) {
      alert("Please enter the tongue twister text first.");
      return;
    }
    const lang = $("genLang").value;
    const langMap = {
      Hindi: "hi-IN",
      Sanskrit: "hi-IN",
      Marathi: "mr-IN",
      Tamil: "ta-IN",
      Bengali: "bn-IN",
      Telugu: "te-IN",
      Gujarati: "gu-IN",
      Kannada: "kn-IN",
      Hinglish: "en-IN"
    };
    const newItem = {
      id: "custom-" + Date.now(),
      language: lang,
      langCode: langMap[lang] || "hi-IN",
      ttsLang: langMap[lang] || "hi-IN",
      difficulty: $("genDiff").value,
      script,
      romanized: roman,
      meaning,
      swaraFocus,
      tip: "Speak every Swara cleanly before increasing speed!",
      targetTimeSec: 9,
      syllables: estimateSyllables(roman)
    };
    state.twisters.unshift(newItem);
    selectTwister(newItem);
    document.querySelector('.tab[data-tab="battle"]').click();
  }

  // ---------------- Leaderboard ----------------
  function saveScoreToLeaderboard(player, res) {
    const rows = JSON.parse(localStorage.getItem("swarabattle_lb") || "[]");
    rows.push({
      player,
      language: state.currentTwister.language,
      score: res.totalScore,
      accuracy: res.wordAcc,
      pace: res.actualSps.toFixed(1),
      time: res.timeSec.toFixed(1),
      engine: state.sarvamConnected ? "Sarvam AI" : "Browser"
    });
    rows.sort((a, b) => b.score - a.score);
    localStorage.setItem("swarabattle_lb", JSON.stringify(rows.slice(0, 20)));
  }

  function renderLeaderboard() {
    const rows = JSON.parse(localStorage.getItem("swarabattle_lb") || "[]");
    const tbody = $("lbBody");
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="muted">No scores yet—play a round in 1v1 Battle or Solo Arena!</td></tr>`;
      return;
    }
    tbody.innerHTML = rows
      .map(
        (r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(r.player)}</strong></td>
        <td>${escapeHtml(r.language)}</td>
        <td><strong>${r.score}</strong></td>
        <td>${r.accuracy}%</td>
        <td>${r.pace || "-"} syl/s</td>
        <td>${r.time}s</td>
        <td>${escapeHtml(r.engine)}</td>
      </tr>`
      )
      .join("");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
