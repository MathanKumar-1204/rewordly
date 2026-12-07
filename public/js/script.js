/* ==========================================================================
   Rewordly — frontend interactions (vanilla JavaScript, no dependencies)
   ========================================================================== */
(function () {
  "use strict";

  // ---------------------------------------------------------------- Config
  const MAX_WORDS = parseInt(document.body.dataset.maxWords, 10) || 2000;
  const MAX_CHARS = parseInt(document.body.dataset.maxChars, 10) || 30000;
  const WARN_AT = Math.round(MAX_WORDS * 0.9);          // start warning at 90%
  const HEALTH_INTERVAL_MS = 60000;
  // Purely visual progress copy. These do NOT reflect real model stages.
  const LOADING_MESSAGES = [
    "Analyzing your text...",
    "Improving sentence flow...",
    "Refining natural language...",
    "Almost ready...",
  ];

  // --------------------------------------------------------------- Elements
  const $ = (id) => document.getElementById(id);
  const el = {
    nav: document.querySelector(".nav"),
    engineStatus: $("engineStatus"),
    engineStatusLabel: $("engineStatusLabel"),
    styleInputs: Array.from(document.querySelectorAll('input[name="style"]')),
    styleHint: $("styleHint"),
    inputCard: $("inputCard"),
    input: $("inputText"),
    pasteBtn: $("pasteBtn"),
    copyInputBtn: $("copyInputBtn"),
    clearBtn: $("clearBtn"),
    wordCount: $("wordCount"),
    charCount: $("charCount"),
    remaining: $("remaining"),
    meterFill: $("meterFill"),
    limitMessage: $("limitMessage"),
    humanizeBtn: $("humanizeBtn"),
    humanizeLabel: $("humanizeLabel"),
    outputCard: $("outputCard"),
    output: $("outputText"),
    resultStyle: $("resultStyle"),
    regenerateBtn: $("regenerateBtn"),
    downloadBtn: $("downloadBtn"),
    copyOutputBtn: $("copyOutputBtn"),
    outputWordCount: $("outputWordCount"),
    outputDelta: $("outputDelta"),
    banner: $("outputBanner"),
    bannerText: $("outputBannerText"),
    bannerClose: $("bannerClose"),
    loadingText: $("loadingText"),
    loadingHint: $("loadingHint"),
    elapsed: $("elapsed"),
    cancelBtn: $("cancelBtn"),
    errorText: $("errorText"),
    retryBtn: $("retryBtn"),
    toasts: $("toasts"),
    year: $("year"),
  };

  // ------------------------------------------------------------------ State
  const state = {
    busy: false,
    controller: null,     // AbortController for the in-flight request
    hasResult: false,
    timers: [],
    keyIssue: false,      // true when the visitor needs to add or fix their own key
  };

  // ---------------------------------------------------------------- Helpers
  /** Whitespace-delimited word count. Mirrors count_words() in app.py. */
  function countWords(text) {
    const matches = text.trim().match(/\S+/g);
    return matches ? matches.length : 0;
  }

  const fmt = (n) => n.toLocaleString("en-US");
  const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? "" : "s"}`;

  function selectedStyle() {
    const checked = el.styleInputs.find((i) => i.checked);
    return checked ? checked.value : "natural";
  }

  function styleLabel(value) {
    const input = el.styleInputs.find((i) => i.value === value);
    return input ? input.nextElementSibling.textContent.trim() : value;
  }

  // ----------------------------------------------------------------- Toasts
  const TOAST_ICONS = { success: "i-check", error: "i-alert", info: "i-sparkles" };

  /** Show a small notification. Text is inserted with textContent (never HTML). */
  function toast(message, type = "success", duration = 2600) {
    const node = document.createElement("div");
    node.className = `toast toast--${type}`;
    node.setAttribute("role", type === "error" ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "toast__icon";
    icon.innerHTML = `<svg class="icon"><use href="#${TOAST_ICONS[type] || TOAST_ICONS.info}"/></svg>`;
    const text = document.createElement("span");
    text.textContent = message;

    node.append(icon, text);
    el.toasts.appendChild(node);

    // Keep at most three toasts on screen.
    while (el.toasts.children.length > 3) el.toasts.firstElementChild.remove();

    setTimeout(() => {
      node.classList.add("is-leaving");
      node.addEventListener("animationend", () => node.remove(), { once: true });
      setTimeout(() => node.remove(), 400); // fallback if animations are disabled
    }, duration);
  }

  // -------------------------------------------------------------- Clipboard
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) { /* fall through to the legacy path */ }
    }
    // Fallback for browsers / contexts without the async Clipboard API.
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.top = "-1000px";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    helper.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    helper.remove();
    return ok;
  }

  /** Briefly turn a button green with a check mark after a successful copy. */
  function flashDone(button) {
    const use = button.querySelector("use");
    const label = button.querySelector("span");
    const prevIcon = use.getAttribute("href");
    const prevLabel = label ? label.textContent : "";
    button.classList.add("is-done");
    use.setAttribute("href", "#i-check");
    if (label) label.textContent = "Copied";
    clearTimeout(button._flashTimer);
    button._flashTimer = setTimeout(() => {
      button.classList.remove("is-done");
      use.setAttribute("href", prevIcon);
      if (label) label.textContent = prevLabel;
    }, 1600);
  }

  // ------------------------------------------------------- Input & counters
  function updateInputState() {
    const text = el.input.value;
    const words = countWords(text);
    const chars = text.length;
    const hasText = text.trim().length > 0;

    el.wordCount.textContent = fmt(words);
    el.charCount.textContent = plural(chars, "character");
    el.meterFill.style.width = `${Math.min(100, (words / MAX_WORDS) * 100)}%`;

    let limit = "ok";
    let message = "";
    if (words > MAX_WORDS) {
      limit = "over";
      const over = words - MAX_WORDS;
      el.remaining.textContent = `${plural(over, "word")} over the limit`;
      message = `You're ${plural(over, "word")} over the ${fmt(MAX_WORDS)}-word limit. Please shorten your text to continue.`;
    } else if (chars > MAX_CHARS) {
      limit = "over";
      el.remaining.textContent = `${fmt(MAX_WORDS - words)} words remaining`;
      message = `Your text is longer than ${fmt(MAX_CHARS)} characters. Please shorten it to continue.`;
    } else {
      const left = MAX_WORDS - words;
      el.remaining.textContent = `${plural(left, "word")} remaining`;
      if (words >= WARN_AT) {
        limit = "warn";
        message = left === 0
          ? "You've reached the word limit."
          : `You're close to the limit — ${plural(left, "word")} left.`;
      }
    }
    el.inputCard.dataset.limit = limit;
    el.limitMessage.textContent = message;
    el.input.setAttribute("aria-invalid", limit === "over" ? "true" : "false");

    el.copyInputBtn.disabled = !hasText;
    el.clearBtn.disabled = !hasText;
    el.humanizeBtn.disabled = state.busy || !hasText || limit === "over";
    el.regenerateBtn.disabled = state.busy || !hasText || limit === "over";
  }

  function canSubmit() {
    const text = el.input.value;
    return text.trim().length > 0 && countWords(text) <= MAX_WORDS && text.length <= MAX_CHARS;
  }

  // ----------------------------------------------------------- Output state
  function setOutputState(name) {
    el.outputCard.dataset.state = name;
    el.outputCard.setAttribute("aria-busy", name === "loading" ? "true" : "false");
  }

  function updateOutputMeta() {
    const words = countWords(el.output.value);
    const hasOutput = el.output.value.trim().length > 0 && state.hasResult;
    el.outputWordCount.textContent = fmt(words);
    el.copyOutputBtn.disabled = !hasOutput;
    el.downloadBtn.disabled = !hasOutput;

    const inputWords = countWords(el.input.value);
    if (hasOutput && inputWords > 0) {
      const diff = words - inputWords;
      el.outputDelta.textContent = diff === 0
        ? "Same length as original"
        : `${diff > 0 ? "+" : "−"}${plural(Math.abs(diff), "word")} vs. original`;
    } else {
      el.outputDelta.textContent = "";
    }
  }

  function showBanner(message, kind) {
    el.bannerText.textContent = message;
    el.banner.dataset.kind = kind;
    el.banner.hidden = false;
    el.outputCard.classList.add("has-banner");
  }

  function hideBanner() {
    el.banner.hidden = true;
    el.outputCard.classList.remove("has-banner");
  }

  // --------------------------------------------------------- Loading visuals
  function startLoadingVisuals() {
    let index = 0;
    const started = Date.now();
    el.loadingText.textContent = LOADING_MESSAGES[0];
    el.humanizeLabel.textContent = LOADING_MESSAGES[0];
    el.elapsed.textContent = "0s";
    el.loadingHint.textContent = "";

    // Rotate through the messages and stay on the last one.
    state.timers.push(setInterval(() => {
      if (index >= LOADING_MESSAGES.length - 1) return;
      index += 1;
      el.loadingText.classList.add("is-swapping");
      setTimeout(() => {
        el.loadingText.textContent = LOADING_MESSAGES[index];
        el.humanizeLabel.textContent = LOADING_MESSAGES[index];
        el.loadingText.classList.remove("is-swapping");
      }, 220);
    }, 2600));

    state.timers.push(setInterval(() => {
      const secs = Math.floor((Date.now() - started) / 1000);
      el.elapsed.textContent = secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`;
      if (secs === 15) {
        el.loadingHint.textContent = "Longer texts take a little more time";
      }
    }, 1000));
  }

  function stopLoadingVisuals() {
    state.timers.forEach(clearInterval);
    state.timers = [];
    el.humanizeLabel.textContent = "Humanize My Text";
  }

  function setBusy(busy) {
    state.busy = busy;
    el.humanizeBtn.classList.toggle("is-loading", busy);
    el.humanizeBtn.setAttribute("aria-busy", busy ? "true" : "false");
    el.styleInputs.forEach((i) => { i.disabled = busy; });
    updateInputState();
  }

  // --------------------------------------------------------------- Humanize
  async function humanize({ regenerate = false } = {}) {
    if (state.busy) return;                 // prevent duplicate submissions
    if (!canSubmit()) {
      updateInputState();
      if (!el.input.value.trim()) el.input.focus();
      return;
    }

    const text = el.input.value;
    const style = selectedStyle();
    const previousOutput = state.hasResult ? el.output.value : "";

    state.controller = new AbortController();
    setBusy(true);
    hideBanner();
    setOutputState("loading");
    startLoadingVisuals();

    try {
      const response = await fetch("/humanize", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...keyHeaders() },
        body: JSON.stringify({ text, style, regenerate }),
        signal: state.controller.signal,
      });

      let data = null;
      try { data = await response.json(); } catch (_) { data = null; }

      if (!response.ok || !data || data.success !== true || typeof data.humanized_text !== "string") {
        const message = (data && typeof data.error === "string" && data.error)
          || `The server returned an unexpected response (HTTP ${response.status}).`;
        throw Object.assign(new Error(message), { code: data && data.code });
      }

      // Insert as plain text: a textarea never interprets HTML.
      el.output.value = data.humanized_text;
      state.hasResult = true;
      el.resultStyle.textContent = styleLabel(data.style || style);
      el.resultStyle.hidden = false;
      el.regenerateBtn.hidden = false;
      setOutputState("result");
      el.output.scrollTop = 0;
      if (data.warning) showBanner(data.warning, "warning");
      toast(regenerate ? "Fresh version ready!" : "Your text has been humanized!", "success");

      // On small screens, bring the result into view.
      if (window.matchMedia("(max-width: 860px)").matches) {
        el.outputCard.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (err) {
      const aborted = err && err.name === "AbortError";
      const message = aborted
        ? "Request cancelled."
        : (err && err.message && !(err instanceof TypeError))
          ? err.message
          : "Couldn't reach Rewordly. Please check that the app is still running.";

      if (previousOutput) {
        // Keep the earlier result visible and explain what happened above it.
        el.output.value = previousOutput;
        setOutputState("result");
        if (!aborted) showBanner(message, "error");
      } else {
        el.errorText.textContent = message;
        setOutputState(aborted ? "empty" : "error");
      }
      toast(aborted ? "Request cancelled." : "Something went wrong.", aborted ? "info" : "error");

      // Key problems: let the visitor add or fix their own key right away.
      if (err && /^(ai_not_configured|user_key_rejected|invalid_user_key)$/.test(err.code || "")) {
        openKeyDialog(message, "error");
      }
      // Connection-type problems: refresh the engine indicator.
      if (err && /ai_engine_unreachable|model_not_found|ai_auth_error|ai_not_configured|user_key_rejected/.test(err.code || "")) checkHealth();
    } finally {
      stopLoadingVisuals();
      state.controller = null;
      setBusy(false);
      updateOutputMeta();
    }
  }

  // ------------------------------------------------------------- Download
  function downloadOutput() {
    const text = el.output.value;
    if (!text.trim()) return;
    const blob = new Blob([text.replace(/\n/g, "\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

    const link = document.createElement("a");
    link.href = url;
    link.download = `rewordly-${stamp}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Download started.", "success");
  }

  // ---------------------------------------------------------- Personal key
  // A visitor's own API key lives only in this browser: sessionStorage by
  // default (gone when the tab closes), localStorage if they tick "Remember".
  // It's sent in a request header, never in a URL.
  const KEY_STORAGE = "rewordly.apiKey";
  const KEY_PATTERN = /^[A-Za-z0-9_\-.]{20,200}$/;
  let memoryKey = "";   // fallback when storage is blocked (e.g. strict privacy modes)

  const keyStore = {
    get() {
      try {
        return localStorage.getItem(KEY_STORAGE) || sessionStorage.getItem(KEY_STORAGE) || memoryKey;
      } catch (_) { return memoryKey; }
    },
    remembered() {
      try { return Boolean(localStorage.getItem(KEY_STORAGE)); } catch (_) { return false; }
    },
    set(key, remember) {
      this.clear();
      memoryKey = key;
      try { (remember ? localStorage : sessionStorage).setItem(KEY_STORAGE, key); } catch (_) { /* memory only */ }
    },
    clear() {
      memoryKey = "";
      try { localStorage.removeItem(KEY_STORAGE); sessionStorage.removeItem(KEY_STORAGE); } catch (_) { /* ignore */ }
    },
  };

  const keyHeaders = (key = keyStore.get()) => (key ? { "X-User-Api-Key": key } : {});

  const key = {
    btn: $("keyBtn"),
    btnLabel: $("keyBtnLabel"),
    dialog: $("keyDialog"),
    form: $("keyForm"),
    input: $("keyInput"),
    toggle: $("keyToggle"),
    message: $("keyMessage"),
    remember: $("keyRemember"),
    remove: $("keyRemove"),
    cancel: $("keyCancel"),
    close: $("keyClose"),
    save: $("keySave"),
    saveLabel: $("keySaveLabel"),
  };
  const keysEnabled = Boolean(key.dialog);
  const providerName = keysEnabled ? key.dialog.dataset.provider : "AI provider";

  function updateKeyButton() {
    if (!keysEnabled) return;
    const active = Boolean(keyStore.get());
    key.btn.dataset.active = String(active);
    key.btnLabel.textContent = active ? "Your key" : "Your API key";
    key.btn.title = active ? `Using your own ${providerName} key. Click to change or remove it.`
                           : `Use your own ${providerName} API key`;
  }

  function setKeyMessage(text, kind) {
    key.message.textContent = text || "";
    key.message.dataset.kind = kind || "";
    key.input.setAttribute("aria-invalid", kind === "error" ? "true" : "false");
  }

  function openKeyDialog(message, kind) {
    if (!keysEnabled) return;
    const current = keyStore.get();
    key.input.value = current;
    key.input.type = "password";
    key.toggle.setAttribute("aria-pressed", "false");
    key.remember.checked = keyStore.remembered();
    key.remove.hidden = !current;
    setKeyMessage(message || "", kind);
    if (!key.dialog.open) key.dialog.showModal();
    key.input.focus();
    key.input.select();
  }

  function closeKeyDialog() {
    if (keysEnabled && key.dialog.open) key.dialog.close();
  }

  function setKeySaving(saving) {
    key.save.disabled = saving;
    key.save.classList.toggle("is-loading", saving);
    key.saveLabel.textContent = saving ? "Verifying…" : "Save & verify";
  }

  /** Check a key against the provider (via /health) before saving it. */
  async function saveKey() {
    const candidate = key.input.value.trim();
    if (!candidate) {
      setKeyMessage("Paste your API key first.", "error");
      key.input.focus();
      return;
    }
    if (!KEY_PATTERN.test(candidate)) {
      setKeyMessage(`That doesn't look like a ${providerName} API key. Check for missing characters or extra spaces.`, "error");
      key.input.focus();
      return;
    }

    setKeySaving(true);
    setKeyMessage("Checking your key…", "");
    try {
      const response = await fetch("/health", {
        headers: { Accept: "application/json", ...keyHeaders(candidate) },
        cache: "no-store",
      });
      const data = await response.json();
      const engine = (data && data.ai_engine) || {};
      if (response.status === 400) {
        setKeyMessage((data && data.error) || "That key was refused.", "error");
      } else if (engine.auth_error) {
        setKeyMessage(`${providerName} didn't accept this key. Check that you copied all of it.`, "error");
      } else if (!engine.reachable) {
        setKeyMessage(`Couldn't reach ${providerName} to verify the key. Please try again in a moment.`, "error");
      } else {
        keyStore.set(candidate, key.remember.checked);
        updateKeyButton();
        closeKeyDialog();
        toast(`Your ${providerName} key is active.`, "success");
        checkHealth();
      }
    } catch (_) {
      setKeyMessage("Couldn't verify the key because Rewordly isn't responding. Please try again.", "error");
    } finally {
      setKeySaving(false);
    }
  }

  if (keysEnabled) {
    key.btn.addEventListener("click", () => openKeyDialog());
    key.form.addEventListener("submit", (event) => { event.preventDefault(); saveKey(); });
    key.cancel.addEventListener("click", closeKeyDialog);
    key.close.addEventListener("click", closeKeyDialog);
    key.input.addEventListener("input", () => setKeyMessage("", ""));
    key.toggle.addEventListener("click", () => {
      const show = key.input.type === "password";
      key.input.type = show ? "text" : "password";
      key.toggle.setAttribute("aria-pressed", String(show));
      key.toggle.setAttribute("aria-label", show ? "Hide key" : "Show key");
      key.input.focus();
    });
    key.remove.addEventListener("click", () => {
      keyStore.clear();
      updateKeyButton();
      closeKeyDialog();
      toast("Your key was removed from this browser.", "info");
      checkHealth();
    });
    // Click on the dimmed backdrop closes the dialog.
    key.dialog.addEventListener("click", (event) => { if (event.target === key.dialog) closeKeyDialog(); });
  }

  // ---------------------------------------------------------------- Health
  async function checkHealth() {
    const node = el.engineStatus;
    let stateName = "offline";
    let label = "Engine offline";
    let title = "Rewordly can't reach the AI engine. Click to re-check.";
    state.keyIssue = false;
    try {
      const response = await fetch("/health", {
        headers: { Accept: "application/json", ...keyHeaders() },
        cache: "no-store",
      });
      const data = await response.json();
      const engine = (data && data.ai_engine) || {};
      if (data && typeof data.message === "string") title = data.message;
      if (engine.reachable && engine.model_available) {
        stateName = "online";
        label = engine.own_key ? "Using your key" : "AI engine connected";
        title = `Connected${engine.own_key ? " with your own key" : ""} · model ${engine.model}`;
      } else if (engine.configured === false) {
        stateName = "no-model";
        label = engine.user_keys_allowed ? "Add your API key" : "Not configured";
        state.keyIssue = Boolean(engine.user_keys_allowed);
      } else if (engine.auth_error) {
        stateName = "no-model";
        label = engine.own_key ? "Your key was rejected" : "API key rejected";
        state.keyIssue = Boolean(engine.own_key);
      } else if (engine.reachable) {
        stateName = "no-model";
        label = engine.provider === "ollama" ? "Model not installed" : "Model unavailable";
      }
    } catch (_) {
      label = "App offline";
      title = "The Rewordly server isn't responding.";
    }
    node.dataset.state = stateName;
    el.engineStatusLabel.textContent = label;
    node.title = title;
    node.setAttribute("aria-label", `${label}. ${title}`);
    return stateName;
  }

  // ---------------------------------------------------------------- Events
  el.input.addEventListener("input", () => {
    updateInputState();
    updateOutputMeta();
  });

  el.input.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      humanize();
    }
  });

  el.output.addEventListener("input", updateOutputMeta);

  el.styleInputs.forEach((input) => {
    input.addEventListener("change", () => {
      el.styleHint.textContent = input.dataset.summary || "";
    });
  });

  el.humanizeBtn.addEventListener("click", () => humanize());
  el.regenerateBtn.addEventListener("click", () => humanize({ regenerate: true }));
  el.retryBtn.addEventListener("click", () => humanize());
  el.cancelBtn.addEventListener("click", () => { if (state.controller) state.controller.abort(); });
  el.bannerClose.addEventListener("click", hideBanner);

  el.copyInputBtn.addEventListener("click", async () => {
    if (!el.input.value.trim()) return;
    if (await copyText(el.input.value)) {
      flashDone(el.copyInputBtn);
      toast("Text copied!", "success");
    } else {
      toast("Couldn't copy automatically — press Ctrl+C instead.", "error");
    }
  });

  el.copyOutputBtn.addEventListener("click", async () => {
    if (!el.output.value.trim()) return;
    if (await copyText(el.output.value)) {
      flashDone(el.copyOutputBtn);
      toast("Output copied!", "success");
    } else {
      toast("Couldn't copy automatically — press Ctrl+C instead.", "error");
    }
  });

  el.pasteBtn.addEventListener("click", async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") {
      el.input.focus();
      toast("Your browser blocks one-click paste. Press Ctrl+V instead.", "info", 3200);
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        toast("Your clipboard is empty.", "info");
        return;
      }
      el.input.focus();
      // Insert at the cursor (replaces any selection) without touching other text.
      el.input.setRangeText(clip, el.input.selectionStart, el.input.selectionEnd, "end");
      updateInputState();
      updateOutputMeta();
      toast("Text pasted.", "success");
    } catch (_) {
      el.input.focus();
      toast("Clipboard access was blocked. Press Ctrl+V instead.", "info", 3200);
    }
  });

  el.clearBtn.addEventListener("click", () => {
    if (!el.input.value) return;
    el.input.value = "";
    updateInputState();
    updateOutputMeta();
    el.input.focus();
    toast("Text cleared.", "info");
  });

  el.downloadBtn.addEventListener("click", downloadOutput);

  el.engineStatus.addEventListener("click", async () => {
    el.engineStatus.dataset.state = "checking";
    el.engineStatusLabel.textContent = "Checking engine";
    const result = await checkHealth();
    if (result === "online") toast("AI engine is connected.", "success");
    else if (state.keyIssue && keysEnabled) openKeyDialog(el.engineStatus.title, "error");
    else toast(el.engineStatus.title, "error", 4200);
  });

  // Smooth in-page scrolling that respects the sticky header.
  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const id = link.getAttribute("href").slice(1);
      const target = id && document.getElementById(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      if (id === "editor") el.input.focus({ preventScroll: true });
    });
  });

  window.addEventListener("scroll", () => {
    el.nav.classList.toggle("is-scrolled", window.scrollY > 8);
  }, { passive: true });

  // Re-check the engine periodically, but only while the tab is visible.
  setInterval(() => { if (!document.hidden && !state.busy) checkHealth(); }, HEALTH_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkHealth(); });

  // ------------------------------------------------------------------ Init
  el.year.textContent = String(new Date().getFullYear());
  updateInputState();
  updateOutputMeta();
  updateKeyButton();
  checkHealth();
})();
