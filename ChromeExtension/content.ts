interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}


interface SubtitleCandidate {
  id: string;
  url: string;
  label: string;
  cues: SubtitleCue[];
  english: boolean;
}

interface YoutubeCaptions {
  events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string; tOffsetMs?: number }[] }[];
}

(() => {
  if (window.__glangLoaded) return;
  window.__glangLoaded = true;

  const IS_YT = /(^|\.)youtube\.com$/.test(location.hostname);
  const DEFAULTS = {
    enabled: true,
    source: "en",
    target: "uk",
    fontSize: 26,
    showEnglish: true,
    showTranslation: true,
  };
  let settings = { ...DEFAULTS };
  const log = (...a: unknown[]) => console.debug("[GLang]", ...a);

  /* ---------------- state ---------------- */

  let overlay: HTMLDivElement, enEl: HTMLDivElement, trEl: HTMLDivElement, tip: HTMLDivElement;
  let subtitleAttribution: HTMLDivElement | undefined;
  let attributionShown = false;
  let attributionTimer: number | undefined;
  let primary: HTMLVideoElement | null = null; // the main <video> of this frame
  let pausedByUs = false;
  let shownKey = "";
  let shownCueText = "";
  let noticeUntil = 0;
  let viewerPaused = false;
  let cueTranslationRequest: { key: string } | null = null;

  // Subtitle sources, in priority order: manual file > YouTube > <track>/TextTrack > intercepted file
  const src: Record<"manual" | "yt" | "track" | "url", SubtitleCue[] | null> = { manual: null, yt: null, track: null, url: null };
  let activeCues: SubtitleCue[] | null = null;
  let transcriptRevision = 0;
  let primaryMediaUrl = "";
  let subtitleDiscoveryStart = 0;

  const seenUrls = new Set<string>();
  let ytLoadedKey: string | null = null;
  let ytLoadingKey: string | null = null;
  const ytFailed = new Set<string>();
  let ccTriedForVideo: string | null = null;
  let trackSigs = new WeakMap<TextTrack, { len: number; cues: SubtitleCue[] }>();


  chrome.storage.sync.get(DEFAULTS, (s) => {
    if (!isVocabularyLanguage(s.source)) {
      s.source = "en";
      chrome.storage.sync.set({ source: "en" });
    }
    if (!isVocabularyLanguage(s.target)) {
      s.target = "uk";
      chrome.storage.sync.set({ target: "uk" });
    }
    settings = { ...DEFAULTS, ...s };
    applySettings();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    for (const k in changes) Object.assign(settings, { [k]: changes[k].newValue });
    if (changes.enabled?.newValue === false) resetSubtitleAttribution();
    applySettings();
    shownKey = "";
    clearCueTranslation();
    dismissTip();
    update();
  });

  /* ---------------- messaging / translation ---------------- */

  function bg<K extends keyof BackgroundMessages>(msg: { type: K } & BackgroundRequest<K>) {
    return new Promise<BackgroundReply<K>>((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          resolve(resp || { ok: false, error: chrome.runtime.lastError?.message });
        });
      } catch (e) {
        resolve({ ok: false });
      }
    });
  }

  function translateText(text: string) {
    return bg({ type: "translate", text, source: settings.source, target: settings.target });
  }

  /* ---------------- subtitle parsing ---------------- */

  function cleanText(t: string) {
    return t
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  function finishCues(out: SubtitleCue[]) {
    out.sort((a, b) => a.start - b.start);
    for (let i = 0; i < out.length; i++) {
      if (out[i].end <= out[i].start) out[i].end = out[i].start + 2000;
      if (i < out.length - 1 && out[i].end > out[i + 1].start) out[i].end = out[i + 1].start;
    }
    return out;
  }

  // SRT and WebVTT
  function parseTimed(text: string) {
    text = text.replace(/^\uFEFF/, "").replace(/\r/g, "");
    const timeRe =
      /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;
    const toMs = (h: string, m: string, s: string, f: string) => ((+h || 0) * 3600 + +m * 60 + +s) * 1000 + Number(f.padEnd(3, "0"));
    const out: SubtitleCue[] = [];
    for (const block of text.split(/\n{2,}/)) {
      const lines = block.split("\n");
      const i = lines.findIndex((l) => l.includes("-->"));
      if (i < 0) continue;
      const m = lines[i].match(timeRe);
      if (!m) continue;
      const t = cleanText(lines.slice(i + 1).join(" "));
      if (!t) continue;
      out.push({ start: toMs(m[1], m[2], m[3], m[4]), end: toMs(m[5], m[6], m[7], m[8]), text: t });
    }
    return finishCues(out);
  }

  // ASS / SSA
  function parseAss(text: string) {
    const toMs = (t: string) => {
      const m = t.trim().match(/(\d+):(\d{2}):(\d{2})[.](\d{1,3})/);
      return m ? ((+m[1]) * 3600 + +m[2] * 60 + +m[3]) * 1000 + Number(m[4].padEnd(3, "0")) : 0;
    };
    const out: SubtitleCue[] = [];
    for (const line of text.replace(/\r/g, "").split("\n")) {
      if (!line.startsWith("Dialogue:")) continue;
      const parts = line.slice(9).split(",");
      if (parts.length < 10) continue;
      const t = cleanText(parts.slice(9).join(",").replace(/\\[Nn]/g, " "));
      if (t) out.push({ start: toMs(parts[1]), end: toMs(parts[2]), text: t });
    }
    return finishCues(out);
  }

  // TTML / DFXP
  function parseTtml(text: string) {
    const toMs = (v: string | null) => {
      if (!v) return NaN;
      let m = v.match(/^(\d+):(\d{2}):(\d{2}(?:[.,]\d+)?)/);
      if (m) return ((+m[1]) * 3600 + +m[2] * 60 + parseFloat(m[3].replace(",", "."))) * 1000;
      m = v.match(/^([\d.]+)(ms|s|m|h)$/);
      if (m) return parseFloat(m[1]) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[m[2] as "ms" | "s" | "m" | "h"];
      return NaN;
    };
    const attr = (tag: string, name: string) => {
      const m = tag.match(new RegExp("\\b" + name + '="([^"]*)"'));
      return m ? m[1] : null;
    };
    const out: SubtitleCue[] = [];
    const re = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
    let m;
    while ((m = re.exec(text))) {
      const start = toMs(attr(m[1], "begin"));
      let end = toMs(attr(m[1], "end"));
      if (isNaN(end)) end = start + toMs(attr(m[1], "dur"));
      const t = cleanText(m[2].replace(/<br\s*\/?>/gi, " "));
      if (t && !isNaN(start)) out.push({ start, end, text: t });
    }
    return finishCues(out);
  }

  // Works out the format from the content itself, not from the file name
  function parseSubs(text: string) {
    if (!text) return [];
    const head = text.slice(0, 4000);
    if (/\[Script Info\]|^Dialogue:/m.test(head)) return parseAss(text);
    if (/<tt[\s>]/.test(head) && /<p\b/.test(text)) return parseTtml(text);
    if (text.includes("-->")) return parseTimed(text);
    return [];
  }

  // YouTube json3 -> phrases. Auto-generated captions are a stream of words: group them.
  function parseJson3(json: YoutubeCaptions, isAsr: boolean) {
    const out: SubtitleCue[] = [];
    const words: { t: number; text: string }[] = [];
    for (const ev of json.events || []) {
      if (!ev.segs) continue;
      const start = ev.tStartMs || 0;
      if (!isAsr) {
        const text = ev.segs.map((s) => s.utf8 || "").join("").replace(/\s+/g, " ").trim();
        if (text) out.push({ start, end: start + (ev.dDurationMs || 2500), text });
        continue;
      }
      for (const s of ev.segs) {
        const text = (s.utf8 || "").replace(/\s+/g, " ").trim();
        if (!text) continue;
        const t = start + (s.tOffsetMs || 0);
        const prev = words[words.length - 1];
        if (prev && prev.t === t && prev.text === text) continue;
        words.push({ t, text });
      }
    }
    if (isAsr) {
      let cur: { start: number; last: number; text: string } | null = null;
      const flush = () => {
        if (cur) out.push({ start: cur.start, end: cur.last + 1800, text: cur.text });
        cur = null;
      };
      for (const w of words) {
        if (cur) {
          const gap = w.t - cur.last;
          if (gap > 900 || cur.text.length > 70 || /[.!?]$/.test(cur.text)) flush();
        }
        if (!cur) cur = { start: w.t, last: w.t, text: w.text };
        else {
          cur.text += " " + w.text;
          cur.last = w.t;
        }
      }
      flush();
    }
    return finishCues(out);
  }

  const EN_WORDS = new Set(
    "the and you to is it of that in i a this for on with not are we have be was but they what he she my your so do can will just no yes there me know like".split(
      " "
    )
  );
  function isEnglish(cues: SubtitleCue[]) {
    const step = Math.max(1, Math.floor(cues.length / 80));
    let total = 0,
      hits = 0;
    for (let i = 0; i < cues.length; i += step) {
      for (const w of cues[i].text.toLowerCase().match(/[a-z']+/g) || []) {
        total++;
        if (EN_WORDS.has(w)) hits++;
      }
    }
    return total >= 30 && hits / total > 0.2;
  }

  /* ---------------- subtitle sources ---------------- */

  const SUB_RE =
    /\.(vtt|srt|ass|ssa|ttml|dfxp|webvtt)(\?|#|$)|[/_-](subtitles?|captions?|subs)[/_.?-]/i;
  const NOT_SUB_RE = /\.(png|jpe?g|gif|svg|webp|ico|woff2?|ttf|css|js|mp4|ts|m4s|mp3|aac)(\?|#|$)/i;

  // Every subtitle file found on this page. Prefer the selected source language when known.
  const candidates = new Map<string, SubtitleCandidate>();
  let pickedId: string | null = null;
  let manualIsPick = false;
  let activeId: string | null = null;

  function shortName(url: string) {
    try {
      const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || "");
      return (last || new URL(url).hostname).slice(0, 40);
    } catch (e) {
      return "subtitles";
    }
  }

  function report() {
    try {
      const message: SubtitleReport & { type: "subsReport" } = {
        type: "subsReport",
        list: [...candidates.values()].map((c) => ({
          id: c.id,
          label: c.label,
          count: c.cues.length,
          english: c.english,
        })),
        pickedId,
        activeId,
      };
      chrome.runtime.sendMessage(message, () => void chrome.runtime.lastError);
    } catch (e) {}
  }

  function reselect() {
    activeId = null;
    src.url = null;
    if (pickedId && candidates.has(pickedId)) {
      activeId = pickedId;
      return;
    }
    let best = null;
    for (const c of candidates.values()) {
      const sourceCode = settings.source.toLowerCase();
      const sourceName = languageName(settings.source).toLowerCase().split(" (")[0];
      const candidateLabel = (c.label + " " + c.url).toLowerCase();
      if (settings.source === "en" ? c.english : candidateLabel.includes(sourceCode) || candidateLabel.includes(sourceName)) best = c;
    }
    if (!best && settings.source !== "en") best = [...candidates.values()].at(-1) || null;
    if (best) {
      src.url = best.cues;
      activeId = best.id;
    }
  }

  function addCandidate(url: string, cues: SubtitleCue[], label?: string) {
    const id = url || "text-" + candidates.size;
    if (candidates.has(id) || cues.length < 8) return;
    const english = isEnglish(cues);
    candidates.set(id, { id, url, label: label || shortName(url), cues, english });
    log("subtitle file found:", cues.length, "phrases,", english ? "English" : "other language", url);
    reselect();
    report();
  }

  function applyPick(id: string | null) {
    pickedId = id;
    const c = id && candidates.get(id);
    if (c) {
      src.manual = c.cues;
      manualIsPick = true;
      activeId = id;
      notice("Using: " + c.label);
    } else {
      if (manualIsPick) src.manual = null;
      manualIsPick = false;
      pickedId = null;
      reselect();
    }
    report();
  }

  const attrsOf = (line: string) => {
    const out: Record<string, string | undefined> = {};
    for (const m of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) out[m[1]] = m[2].replace(/^"|"$/g, "");
    return out;
  };

  // HLS: master playlist with subtitle renditions, or a subtitle media playlist of .vtt segments
  async function handleHls(url: string, text: string, label?: string) {
    const discoveryStart = subtitleDiscoveryStart;
    const lines = text.split(/\r?\n/);
    const media = lines.filter((l) => l.startsWith("#EXT-X-MEDIA") && /TYPE=SUBTITLES/.test(l));
    if (media.length) {
      for (const line of media) {
        const a = attrsOf(line);
        if (!a.URI) continue;
        const u = new URL(a.URI, url).href;
        if (seenUrls.has(u)) continue;
        seenUrls.add(u);
        const r = await bg({ type: "fetchText", url: u });
        if (discoveryStart !== subtitleDiscoveryStart) return;
        if (r.ok) await handleHls(u, r.text, a.NAME);
      }
      return;
    }
    if (!lines.some((l) => l.startsWith("#EXTINF"))) return;
    const segs = lines.filter((l) => l && !l.startsWith("#")).map((l) => new URL(l, url).href);
    if (!segs.length || !segs.some((s) => /\.(vtt|webvtt|srt)(\?|#|$)/i.test(s))) return; // not subtitles
    const all: SubtitleCue[] = [];
    let next = 0;
    const work = async () => {
      while (discoveryStart === subtitleDiscoveryStart && next < Math.min(segs.length, 600)) {
        const i = next++;
        const r = await bg({ type: "fetchText", url: segs[i] });
        if (r.ok) all.push(...parseTimed(r.text));
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    if (discoveryStart === subtitleDiscoveryStart) addCandidate(url, finishCues(all), label);
  }

  // Content of a subtitle-like response (from the page itself or fetched by us)
  async function handleText(url: string, text: string, label?: string) {
    if (!text) return;
    if (/^\uFEFF?#EXTM3U/.test(text.slice(0, 20))) return handleHls(url, text, label);
    addCandidate(url, parseSubs(text), label);
  }

  async function handleSubUrl(url: string) {
    if (!url || seenUrls.has(url) || seenUrls.size > 80 || NOT_SUB_RE.test(url)) return;
    seenUrls.add(url);
    const discoveryStart = subtitleDiscoveryStart;
    const r = await bg({ type: "fetchText", url });
    if (discoveryStart !== subtitleDiscoveryStart) return;
    if (!r.ok) return log("could not fetch", url, r.error);
    await handleText(url, r.text);
  }

  function looksEnglishTrack(t: { label: string; language?: string }) {
    const lang = (t.language || "").toLowerCase();
    const label = (t.label || "").toLowerCase();
    const source = settings.source.toLowerCase();
    if (lang === source || lang.startsWith(source + "-") || lang.startsWith(source + "_")) return true;
    const sourceName = languageName(settings.source).toLowerCase().split(" (")[0];
    if (sourceName && label.includes(sourceName)) return true;
    if (!lang && !label) return settings.source === "en"; // unknown tracks remain a safe English fallback
    return false;
  }

  function cuesFromTextTrack(t: TextTrack) {
    const out: SubtitleCue[] = [];
    for (const c of Array.from(t.cues || [])) {
      if (!("text" in c) || typeof c.text !== "string") continue;
      const text = cleanText(c.text);
      if (text) out.push({ start: c.startTime * 1000, end: c.endTime * 1000, text });
    }
    return out;
  }

  // <track> elements / TextTrack API (video.js, hls.js, plain HTML5, ...)
  function scanTextTracks(v: HTMLVideoElement) {
    // Tracks whose cues the page doesn't expose (cross-origin): fetch the file ourselves.
    for (const el of v.querySelectorAll<HTMLTrackElement>("track[src]")) {
      if ((el.kind === "subtitles" || el.kind === "captions") && looksEnglishTrack(el)) handleSubUrl(el.src);
    }

    let chosen = null;
    for (const t of Array.from(v.textTracks || [])) {
      if (t.kind !== "subtitles" && t.kind !== "captions") continue;
      if (!looksEnglishTrack(t)) continue;
      if (t.mode === "disabled" && settings.enabled) t.mode = "hidden"; // load cues without displaying them
      if (!t.cues || !t.cues.length) continue;
      const sig = trackSigs.get(t);
      let cues;
      if (sig && sig.len === t.cues.length) cues = sig.cues;
      else {
        cues = cuesFromTextTrack(t);
        trackSigs.set(t, { len: t.cues.length, cues });
      }
      if (!cues.length) continue;
      const trusted = (t.language || "").toLowerCase().startsWith("en") || /engl/i.test(t.label || "");
      if (settings.source !== "en" || trusted || isEnglish(cues)) {
        chosen = { t, cues };
        break;
      }
    }
    if (chosen) {
      if (chosen.t.mode === "showing" && settings.enabled) chosen.t.mode = "hidden"; // avoid double subtitles
      if (src.track !== chosen.cues) src.track = chosen.cues;
    } else {
      src.track = null;
    }
  }

  function loadManual(text: string, name: string) {
    const parsed = parseSubs(text);
    if (!parsed.length) return notice("Could not read subtitles from " + name);
    src.manual = parsed;
    manualIsPick = false;
    pickedId = null;
    notice("Loaded " + name + " (" + parsed.length + " phrases)");
  }

  // YouTube: fetch the player's own caption track (full phrases)
  function currentVideoId() {
    return new URLSearchParams(location.search).get("v");
  }

  function handleTimedtextUrl(url: string) {
    let u;
    try {
      u = new URL(url, location.href);
    } catch (e) {
      return;
    }
    const lang = u.searchParams.get("lang") || "";
    if (!lang.startsWith("en") || u.searchParams.get("tlang")) return;
    const vid = u.searchParams.get("v");
    if (!vid || vid !== currentVideoId()) return;

    const kind = u.searchParams.get("kind") || "";
    const key = vid + "|" + lang + "|" + kind;
    if (key === ytLoadedKey || key === ytLoadingKey || ytFailed.has(key)) return;
    ytLoadingKey = key;
    const discoveryStart = subtitleDiscoveryStart;

    const asJson3 = new URL(u.href);
    asJson3.searchParams.set("fmt", "json3");
    const attempt = (href: string) =>
      fetch(href, { credentials: "same-origin" })
        .then((r) => r.text())
        .then((t) => {
          const parsed = parseJson3(JSON.parse(t), kind === "asr");
          if (!parsed.length) throw new Error("no cues");
          return parsed;
        });

    attempt(asJson3.href)
      .catch(() => attempt(u.href))
      .then((parsed) => {
        if (discoveryStart !== subtitleDiscoveryStart || ytLoadingKey !== key || vid !== currentVideoId()) return;
        src.yt = parsed;
        ytLoadedKey = key;
        log("YouTube captions loaded:", parsed.length, "phrases");
      })
      .catch((err) => {
        if (discoveryStart !== subtitleDiscoveryStart) return;
        ytFailed.add(key);
        log("could not load YouTube caption track, using live captions:", String(err));
      })
      .finally(() => {
        if (discoveryStart === subtitleDiscoveryStart && ytLoadingKey === key) ytLoadingKey = null;
      });
  }

  function scanPerformanceEntries() {
    let entries;
    try {
      entries = performance.getEntriesByType("resource");
    } catch (e) {
      return;
    }
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].startTime < subtitleDiscoveryStart) continue;
      const name = entries[i].name;
      if (IS_YT && name.includes("/api/timedtext")) {
        if (!src.yt && !ytLoadingKey) handleTimedtextUrl(name);
      } else if (SUB_RE.test(name)) handleSubUrl(name);
    }
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.source !== "glang") return;
    const d: PageSubtitleMessage = e.data;
    if (d.kind === "yt") {
      if (IS_YT) handleTimedtextUrl(d.url);
    } else if (d.kind === "subtext") {
      if (d.url) seenUrls.add(d.url);
      handleText(d.url, d.text);
    } else if (d.kind === "sub") handleSubUrl(d.url);
  });

  chrome.runtime.onMessage.addListener((msg: FrameMessage | null, _sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === "loadSubs" && primary) loadManual(msg.text, msg.name || "subtitles");
    else if (msg.type === "pickSub") applyPick(msg.id || null);
    else if (msg.type === "getTranscript") sendResponse(getTranscript(msg.knownTrackId));
    else if (msg.type === "getTranscriptCue") sendResponse(getTranscriptCue(msg.trackId, msg.index));
    else if (msg.type === "seekTranscript") sendResponse(seekTranscript(msg.trackId, msg.index));
  });

  // Drag & drop a .srt/.vtt file onto the video
  window.addEventListener(
    "dragover",
    (e) => {
      if (primary && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) e.preventDefault();
    },
    true
  );
  window.addEventListener(
    "drop",
    async (e) => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!primary || !f || !/\.(srt|vtt)$/i.test(f.name)) return;
      e.preventDefault();
      e.stopPropagation();
      loadManual(await f.text(), f.name);
    },
    true
  );

  /* ---------------- overlay ---------------- */

  let tipBox: HTMLDivElement, leaveTimer: number | undefined;
  let phraseDrag: ReturnType<typeof attachSubtitlePhraseDrag> | undefined;
  interface FullscreenKeyboard {
    lock(keys: string[]): Promise<void>;
    unlock(): void;
  }
  let unlockEscape: (() => void) | undefined;
  let fullscreenLookupPort: chrome.runtime.Port | undefined;
  let escapeReleaseTimer: number | undefined;

  function buildOverlay() {
    overlay = document.createElement("div");
    overlay.id = "glang-overlay";
    subtitleAttribution = document.createElement("div");
    subtitleAttribution.className = "glang-attribution";
    subtitleAttribution.textContent = "Subtitles displayed by GLang";
    subtitleAttribution.hidden = true;
    enEl = document.createElement("div");
    enEl.className = "glang-en";
    trEl = document.createElement("div");
    trEl.className = "glang-tr";
    tip = document.createElement("div");
    tip.id = "glang-tip";
    tipBox = document.createElement("div");
    tipBox.className = "glang-tip-box";
    tip.append(tipBox);
    overlay.append(subtitleAttribution, enEl, trEl, tip);
    phraseDrag = attachSubtitlePhraseDrag(enEl, {
      onPhrase: (word, phrase) => void showWordTip(word, phrase, true),
      onRangeStart: dismissTip,
      onDragEnd: () => {
        if (!overlay.matches(":hover")) scheduleOverlayLeave();
      },
    });

    // Clicks on our UI must not reach the player (pause / fullscreen toggles).
    ["click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup"].forEach((ev) =>
      overlay.addEventListener(ev, (e) => e.stopPropagation())
    );

    // Pause while the pointer is over the subtitles so words can be read.
    overlay.addEventListener("mouseenter", () => {
      clearTimeout(leaveTimer);
      if (primary && !primary.paused) {
        pausedByUs = true;
        primary.pause();
      }
    });
    overlay.addEventListener("mouseleave", () => {
      if (phraseDrag?.active) return;
      scheduleOverlayLeave();
    });
    window.addEventListener("pointerdown", (event) => {
      if (!(event.target instanceof Node)) return;
      if (overlay.contains(event.target)) void lockPopupEscape();
      else dismissTip();
    }, true);
    applySettings();
  }

  function scheduleOverlayLeave() {
    clearTimeout(leaveTimer);
    leaveTimer = window.setTimeout(() => {
      if (phraseDrag?.active || (overlay && overlay.matches(":hover"))) return;
      if (primary && pausedByUs) void primary.play().catch(() => {});
      pausedByUs = false;
      dismissTip();
    }, 250);
  }

  function dismissTip() {
    if (tip?.style.display !== "block") return;
    tip.style.display = "none";
    if (escapeReleaseTimer === undefined) releasePopupEscape();
    if (!shouldShowCueTranslation()) clearCueTranslation();
  }

  async function lockPopupEscape() {
    if (tip?.style.display !== "block" || !primary?.isConnected || fullscreenLookupPort) return;
    if (window.top !== window) {
      let port: chrome.runtime.Port;
      try {
        port = chrome.runtime.connect({ name: "glang:fullscreen-lookup" });
      } catch {
        return;
      }
      trackFullscreenLookup(port);
      port.onMessage.addListener((message) => {
        if (fullscreenLookupPort !== port || message !== "dismiss") return;
        holdEscapeUntilRelease();
        closeTipAndResume();
      });
      return;
    }
    const fullscreen = document.fullscreenElement;
    if (fullscreen?.contains(tip) && fullscreen.contains(primary)) await lockFullscreenEscape();
  }

  async function lockFullscreenEscape() {
    if (unlockEscape) return;
    const keyboard = (navigator as Navigator & { keyboard?: FullscreenKeyboard }).keyboard;
    if (!keyboard || typeof keyboard.lock !== "function" || typeof keyboard.unlock !== "function") return;

    const unlock = () => keyboard.unlock();
    unlockEscape = unlock;
    try {
      await keyboard.lock(["Escape"]);
    } catch {
      if (unlockEscape === unlock) unlockEscape = undefined;
    }
  }

  function releasePopupEscape() {
    clearTimeout(escapeReleaseTimer);
    escapeReleaseTimer = undefined;
    const port = fullscreenLookupPort;
    fullscreenLookupPort = undefined;
    port?.disconnect();
    unlockEscape?.();
    unlockEscape = undefined;
  }

  function trackFullscreenLookup(port: chrome.runtime.Port) {
    fullscreenLookupPort = port;
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (fullscreenLookupPort !== port) return;
      fullscreenLookupPort = undefined;
      releasePopupEscape();
    });
  }

  function hasFullscreenFrame() {
    const fullscreen = document.fullscreenElement;
    const focused = document.activeElement;
    return fullscreen?.tagName === "IFRAME" || (focused?.tagName === "IFRAME" && fullscreen?.contains(focused));
  }

  function holdEscapeUntilRelease() {
    if (unlockEscape || fullscreenLookupPort) escapeReleaseTimer ??= window.setTimeout(releasePopupEscape, 1000);
  }

  function closeTipAndResume() {
    phraseDrag?.cancel();
    dismissTip();
    if (pausedByUs && primary?.paused) void primary.play().catch(() => {});
  }

  function applySettings() {
    if (!overlay) return;
    overlay.style.setProperty("--ds-size", settings.fontSize + "px");
    enEl.style.display = settings.showEnglish ? "" : "none";
    trEl.style.display = settings.showTranslation ? "" : "none";
  }

  function placeOverlay(v: HTMLVideoElement) {
    const fs = document.fullscreenElement;
    const host = fs && fs !== v && fs.tagName !== "VIDEO" ? fs : document.documentElement;
    if (overlay.parentNode !== host) host.appendChild(overlay);
    const r = v.getBoundingClientRect();
    overlay.style.left = r.left + r.width / 2 + "px";
    overlay.style.width = Math.max(200, r.width * 0.8) + "px";
    overlay.style.bottom = window.innerHeight - r.bottom + r.height * 0.1 + "px";
  }

  function showSubtitleAttribution() {
    const label = subtitleAttribution;
    if (!label || attributionShown) return;
    attributionShown = true;
    label.hidden = false;
    attributionTimer = window.setTimeout(() => { label.hidden = true; }, 3000);
  }

  function resetSubtitleAttribution() {
    clearTimeout(attributionTimer);
    attributionShown = false;
    if (subtitleAttribution) subtitleAttribution.hidden = true;
  }

  function renderEnglish(text: string) {
    phraseDrag?.cancel();
    dismissTip();
    enEl.textContent = "";
    const segmenter = new Intl.Segmenter(settings.source, { granularity: "word" });
    for (const { segment, index, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike) {
        enEl.append(segment);
        continue;
      }
      const span = document.createElement("span");
      span.className = "glang-word";
      span.dataset.word = segment;
      span.dataset.wordStart = String(index);
      span.dataset.wordEnd = String(index + segment.length);
      span.textContent = segment;
      span.addEventListener("mouseenter", () => {
        if (phraseDrag?.active || (tip.style.display === "block" && tipBox.dataset.kind === "phrase")) return;
        void showWordTip(span, segment);
      });
      span.addEventListener("click", () => {
        if (tip.style.display !== "block" || tipBox.dataset.kind === "phrase") void showWordTip(span, segment);
      });
      enEl.append(span);
    }
  }

  async function showWordTip(span: Pick<Element, "getBoundingClientRect">, raw: string, phrase = false) {
    if (!settings.enabled) return;
    const word = raw.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
    if (!word) return;

    tipBox.textContent = "";
    tipBox.className = "glang-tip-box glang-dictionary";
    tipBox.dataset.word = word;
    tipBox.dataset.kind = phrase ? "phrase" : "word";

    const header = document.createElement("div");
    header.className = "glang-dict-header";
    const title = document.createElement("div");
    title.className = "glang-dict-title";
    title.textContent = word;
    const meta = document.createElement("span");
    meta.className = "glang-dict-meta";
    meta.textContent = phrase ? "Selected phrase" : "";
    title.append(meta);
    const speaker = document.createElement("button");
    speaker.type = "button";
    speaker.className = "glang-sound";
    speaker.title = "Listen";
    speaker.textContent = "🔊";
    const close = document.createElement("button");
    close.type = "button";
    close.title = "Close lookup";
    close.setAttribute("aria-label", "Close lookup");
    close.textContent = "×";
    close.addEventListener("click", closeTipAndResume);
    header.append(title, speaker, close);

    const translation = document.createElement("div");
    translation.className = "glang-dict-translation";
    translation.textContent = "…";
    const isCurrentTip = () => tip.style.display === "block" && tipBox.contains(translation);
    const sourceLanguage = settings.source;
    const pageUrl = location.href;
    const videoTimeSeconds = primary?.currentTime ?? 0;
    const context = (enEl.textContent || "").replace(/\s+/g, " ").trim();

    const tags = document.createElement("div");
    tags.className = "glang-dict-tags";
    const definitions = document.createElement("ul");
    definitions.className = "glang-dict-definitions";
    definitions.setAttribute("aria-label", "Definitions");

    const synonyms = document.createElement("div");
    synonyms.className = "glang-dict-synonyms";
    synonyms.hidden = true;
    const synonymTitle = document.createElement("span");
    synonymTitle.textContent = "Similar";
    synonyms.append(synonymTitle);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "glang-save";
    btn.textContent = "♡";
    btn.title = "Add to vocabulary";
    btn.setAttribute("aria-label", "Add to vocabulary");
    btn.disabled = true;
    const details = document.createElement("div");
    details.className = "glang-dict-details";
    details.append(tags, definitions, synonyms);

    const actions = document.createElement("div");
    actions.className = "glang-dict-actions";
    const vocabularyNote = document.createElement("p");
    vocabularyNote.id = "glang-vocabulary-note";
    vocabularyNote.className = "glang-vocabulary-note";
    vocabularyNote.setAttribute("role", "status");
    vocabularyNote.hidden = true;
    const signIn = document.createElement("button");
    signIn.type = "button";
    signIn.className = "glang-vocabulary-signin";
    signIn.setAttribute("aria-describedby", vocabularyNote.id);
    signIn.hidden = true;
    signIn.addEventListener("click", () => bg({ type: "openVocabulary", term: word, sourceLanguage }));
    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "glang-dict-action glang-view-saved";
    viewBtn.textContent = "↗";
    viewBtn.title = "View vocabulary entry";
    viewBtn.setAttribute("aria-label", "View vocabulary entry");
    viewBtn.hidden = true;
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "glang-dict-action glang-remove-saved";
    removeBtn.textContent = "🗑";
    removeBtn.title = "Remove from vocabulary";
    removeBtn.setAttribute("aria-label", "Remove from vocabulary");
    removeBtn.hidden = true;
    actions.append(signIn, btn, viewBtn, removeBtn);
    tipBox.append(header, translation, details, vocabularyNote, actions);
    tip.style.display = "block";
    void lockPopupEscape();
    updateCueTranslation();

    let info: TermInfo | null = null;

    const renderInfo = () => {
      const meanings = info?.meanings ?? [];
      tags.textContent = "";
      const parts = [...new Set(meanings.map((meaning) => meaning.partOfSpeech).filter(Boolean))].slice(0, 4);
      if (!parts.length) {
        const languageTag = document.createElement("span");
        languageTag.textContent = languageName(sourceLanguage);
        tags.append(languageTag);
      } else {
        parts.forEach((part) => {
          const tag = document.createElement("span");
          tag.textContent = part;
          tags.append(tag);
        });
      }

      definitions.replaceChildren();
      for (const { partOfSpeech, definition } of meanings) {
        if (!definition) continue;
        const item = document.createElement("li");
        if (partOfSpeech) {
          const label = document.createElement("strong");
          label.textContent = partOfSpeech;
          item.append(label, " · ");
        }
        item.append(definition);
        definitions.append(item);
      }

      synonyms.replaceChildren(synonymTitle);
      const words = [...new Set(meanings.flatMap((meaning) => meaning.synonyms || []))].slice(0, 5);
      synonyms.hidden = !words.length;
      words.forEach((value) => {
        const chip = document.createElement("span");
        chip.className = "glang-synonym";
        chip.textContent = value;
        synonyms.append(chip);
      });
    };

    renderInfo();
    positionTip(span);
    if (!phrase && sourceLanguage === "en") {
      void bg({ type: "termInfo", term: word }).then((response) => {
        if (!isCurrentTip()) return;
        info = response.ok ? response.info : null;
        meta.textContent = info?.pronunciation || "";
        renderInfo();
        positionTip(span);
      });
    }

    const speak = () => {
      if (info?.audio) {
        const audio = new Audio(info.audio);
        audio.play().catch(() => {});
        return;
      }
      if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(word));
      }
    };
    speaker.onclick = speak;

    const showVocabularySignIn = (sessionKnown: boolean) => {
      vocabularyNote.textContent = sessionKnown
        ? `Sign in to add this ${phrase ? "phrase" : "word"} to your vocabulary.`
        : "Open Vocabulary to check your sign-in status.";
      vocabularyNote.hidden = false;
      signIn.textContent = sessionKnown ? "Sign in" : "Open Vocabulary";
      signIn.hidden = false;
      btn.hidden = viewBtn.hidden = removeBtn.hidden = true;
      positionTip(span);
    };

    const savedLookup = bg({ type: "firebaseSession" }).then((session) => {
      if (!isCurrentTip()) return null;
      if (session.ok && session.user) {
        return bg({ type: "findVocabularyExample", term: word, sourceLanguage, pageUrl, videoTimeSeconds });
      }
      showVocabularySignIn(session.ok);
      return null;
    });
    const translated = await translateText(word);
    if (!isCurrentTip()) return;
    const translatedTerm = translated.ok ? translated.result : "";
    translation.textContent = translatedTerm || (!translated.ok && translated.error) || "Translation unavailable";
    positionTip(span);

    const savedResponse = await savedLookup;
    if (!isCurrentTip() || !savedResponse) return;
    if (savedResponse.error) {
      const session = await bg({ type: "firebaseSession" });
      if (!isCurrentTip()) return;
      if (session.ok && !session.user) {
        showVocabularySignIn(true);
        return;
      }
    }
    let savedExampleId = savedResponse.ok ? savedResponse.exampleId : null;
    let savedEntryId = savedResponse.ok ? savedResponse.id : null;
    const renderSavedState = () => {
      const isSaved = !!savedExampleId;
      btn.textContent = isSaved ? "✓" : "♡";
      btn.title = isSaved ? "In vocabulary" : translatedTerm ? "Add to vocabulary" : "A translation is required to save this term";
      btn.setAttribute("aria-label", btn.title);
      btn.disabled = !translatedTerm;
      btn.hidden = isSaved;
      viewBtn.hidden = !isSaved;
      removeBtn.hidden = !isSaved;
    };
    renderSavedState();
    positionTip(span);

    btn.addEventListener("click", async () => {
      vocabularyNote.hidden = true;
      btn.disabled = true;
      btn.textContent = "…";
      btn.title = "Saving term";
      const r = await bg({
        type: "saveVocabularyTerm",
        term: word,
        sourceLanguage,
        translation: translatedTerm,
        context,
        pageTitle: document.title,
        pageUrl, // the background replaces this with the address of the whole tab
        videoTimeSeconds,
      });
      if (r.ok) {
        savedExampleId = r.exampleId;
        savedEntryId = r.id;
        if (!savedExampleId) {
          const current = await bg({ type: "findVocabularyExample", term: word, sourceLanguage, pageUrl, videoTimeSeconds });
          savedExampleId = current.ok ? current.exampleId : null;
          savedEntryId = current.ok ? current.id : savedEntryId;
        }
        renderSavedState();
      }
      else {
        const session = await bg({ type: "firebaseSession" });
        if (!isCurrentTip()) return;
        if (session.ok && !session.user) {
          showVocabularySignIn(true);
          return;
        }
        btn.textContent = "♡";
        btn.title = "Retry adding to vocabulary";
        vocabularyNote.textContent = r.error || "Could not add to vocabulary. Try again.";
        vocabularyNote.hidden = false;
        btn.disabled = false;
      }
      if (isCurrentTip()) positionTip(span);
    });
    viewBtn.addEventListener("click", () => bg({ type: "openVocabulary", term: word, sourceLanguage }));
    removeBtn.addEventListener("click", async () => {
      if (!savedExampleId) return;
      removeBtn.disabled = true;
      removeBtn.textContent = "…";
      const result = await bg({ type: "deleteVocabularyExample", entryId: savedEntryId, exampleId: savedExampleId });
      if (result.ok) {
        savedExampleId = null;
        renderSavedState();
      } else {
        removeBtn.disabled = false;
        removeBtn.textContent = "🗑";
        removeBtn.title = result.error || "Could not remove vocabulary entry";
      }
      if (isCurrentTip()) positionTip(span);
    });
  }

  function positionTip(span: Pick<Element, "getBoundingClientRect">) {
    const o = overlay.getBoundingClientRect();
    const r = span.getBoundingClientRect();
    tip.style.left = r.left - o.left + r.width / 2 + "px";
    tip.style.top = Math.max(8, r.top - tip.offsetHeight) - o.top + "px";
  }

  function clearOverlay() {
    phraseDrag?.cancel();
    if (enEl) enEl.textContent = "";
    if (trEl) trEl.textContent = "";
  }

  function notice(text: string) {
    if (!overlay) return;
    noticeUntil = Date.now() + 3000;
    shownKey = "";
    enEl.textContent = text;
    clearCueTranslation();
    dismissTip();
  }


  /* ---------------- display loop ---------------- */

  const LIVE_SELECTORS = [
    ".ytp-caption-segment",
    ".jw-text-track-cue",
    ".vjs-text-track-cue",
    ".plyr__caption",
    ".art-subtitle",
    ".dplayer-subtitle",
    ".mejs__captions-text",
  ].join(",");

  function liveCaptionText() {
    return Array.from(document.querySelectorAll(LIVE_SELECTORS))
      .map((s) => s.textContent?.trim())
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }


  function findLastStartedCue(cues: SubtitleCue[], ms: number) {
    let lo = 0,
      hi = cues.length - 1,
      ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= ms) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return ans;
  }

  function findCue(cues: SubtitleCue[], ms: number) {
    const index = findLastStartedCue(cues, ms);
    return index >= 0 && ms < cues[index].end ? index : -1;
  }

  function transcriptTrackId() {
    return `${performance.timeOrigin}:${transcriptRevision}`;
  }

  function getTranscript(knownTrackId?: string): TranscriptState | null {
    refreshActiveCues();
    if (!settings.enabled || !primary?.isConnected || !activeCues?.length) return null;
    const trackId = transcriptTrackId();
    return {
      trackId,
      currentIndex: findCue(activeCues, primary.currentTime * 1000),
      sourceLanguage: settings.source,
      ...(knownTrackId === trackId ? {} : { cues: activeCues.map(({ start, text }) => ({ start, text })) }),
    };
  }

  function getTranscriptCue(trackId: string, index: number): TranscriptCueContext | null {
    refreshActiveCues();
    if (!settings.enabled || !primary?.isConnected || trackId !== transcriptTrackId() || !Number.isInteger(index)) return null;
    const cue = activeCues?.[index];
    if (!cue) return null;
    return {
      context: cue.text,
      videoTimeSeconds: cue.start / 1000,
      sourceLanguage: settings.source,
      targetLanguage: settings.target,
      pageUrl: location.href,
      pageTitle: document.title,
    };
  }

  function seekTranscript(trackId: string, index: number) {
    refreshActiveCues();
    const video = primary;
    if (!settings.enabled || !video?.isConnected || video.readyState < 1 || trackId !== transcriptTrackId()) return false;
    const cue = Number.isInteger(index) ? activeCues?.[index] : undefined;
    if (!cue || !Number.isFinite(cue.start) || cue.start < 0 || cue.start / 1000 >= video.duration) return false;
    video.currentTime = cue.start / 1000;
    return true;
  }

  function onSubtitleShortcut(event: KeyboardEvent) {
    const video = primary;
    const cues = activeCues;
    if (!settings.enabled || !video?.isConnected || !cues?.length || video.readyState < 1) return;
    if (event.defaultPrevented || event.isComposing || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;

    const key = event.code;
    if (key !== "KeyJ" && key !== "KeyK" && key !== "KeyL") return;
    if (document.designMode === "on" || event.composedPath().some((target) =>
      target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select, [role='textbox'], [role='searchbox'], [role='combobox']")))) return;

    const ms = video.currentTime * 1000;
    // A seek can land a fraction of a millisecond before the cue start.
    const current = findLastStartedCue(cues, ms + 1);
    let target = current;
    if (key === "KeyL") target++;
    if (key === "KeyJ" && current >= 0 && ms < cues[current].end) {
      // Several cues can share a start time. Skip them to reach the previous line.
      while (target >= 0 && cues[target].start === cues[current].start) target--;
    }
    const cue = cues[target];
    if (!cue || cue.start < 0 || cue.start / 1000 >= video.duration) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    video.currentTime = cue.start / 1000;
    if (key === "KeyK" && video.paused) void video.play().catch(() => {});
  }

  function clearCueTranslation() {
    cueTranslationRequest = null;
    if (trEl) trEl.textContent = "";
  }

  function shouldShowCueTranslation() {
    return settings.enabled && settings.showTranslation && !!primary?.isConnected && !primary.seeking &&
      !primary.ended && (tip?.style.display === "block" || (viewerPaused && primary.paused));
  }

  function updateCueTranslation() {
    const key = shownKey;
    const text = shownCueText;
    if (!key || !text || !shouldShowCueTranslation()) {
      if (cueTranslationRequest) clearCueTranslation();
      return;
    }
    if (cueTranslationRequest?.key === key) return;
    const request = { key };
    cueTranslationRequest = request;
    trEl.textContent = "Translating…";
    void translateText(text).then((reply) => {
      if (cueTranslationRequest !== request || shownKey !== key || !shouldShowCueTranslation()) return;
      trEl.textContent = reply.ok ? reply.result :
        "Translation unavailable" + (reply.error ? ": " + reply.error : ".");
      if (reply.ok && reply.result.trim()) showSubtitleAttribution();
    });
  }

  function update() {
    if (!overlay) return;
    const root = document.documentElement;
    if (!primary || !settings.enabled || !primary.isConnected) {
      phraseDrag?.cancel();
      overlay.style.display = "none";
      root.classList.remove("glang-hide-native");
      clearCueTranslation();
      dismissTip();
      return;
    }
    overlay.style.display = "";
    placeOverlay(primary);
    if (Date.now() < noticeUntil) return;
    if (primary.seeking) {
      clearCueTranslation();
      return;
    }
    if (pausedByUs && shownKey) {
      updateCueTranslation();
      return;
    }

    const idx = activeCues ? findCue(activeCues, primary.currentTime * 1000) : -1;
    const cue = activeCues?.[idx];
    const live = cue ? "" : liveCaptionText();
    root.classList.toggle("glang-hide-native", !!activeCues || IS_YT || !!live);
    const text = cue?.text ?? live;
    const key = cue ? "c:" + idx + ":" + text : "l:" + text;

    if (key !== shownKey) {
      shownKey = key;
      shownCueText = text;
      clearCueTranslation();
      if (text) renderEnglish(text);
      else clearOverlay();
    }
    if (text && settings.showEnglish) showSubtitleAttribution();
    updateCueTranslation();
  }

  function onPlayerPause() {
    if (!pausedByUs && !primary?.ended) viewerPaused = true;
    update();
  }

  function onPlayerPlay() {
    pausedByUs = false;
    viewerPaused = false;
    clearCueTranslation();
    dismissTip();
    phraseDrag?.cancel();
    update();
  }

  function onPlayerSeeking() {
    phraseDrag?.cancel();
    shownKey = "";
    clearCueTranslation();
    dismissTip();
  }

  /* ---------------- housekeeping ---------------- */

  function findPrimaryVideo() {
    let best = null,
      area = 0;
    for (const v of document.querySelectorAll("video")) {
      const r = v.getBoundingClientRect();
      if (r.width < 200 || r.height < 110) continue;
      if (r.width * r.height > area) {
        best = v;
        area = r.width * r.height;
      }
    }
    return best;
  }

  function ensureYouTubeCaptionsOn() {
    const id = currentVideoId();
    if (!id || ccTriedForVideo === id) return;
    const btn = document.querySelector<HTMLElement>(".ytp-subtitles-button");
    if (!btn || btn.style.display === "none") return;
    ccTriedForVideo = id;
    if (btn.getAttribute("aria-pressed") === "false") btn.click();
  }

  function resetSources() {
    resetSubtitleAttribution();
    subtitleDiscoveryStart = performance.now();
    candidates.clear();
    seenUrls.clear();
    trackSigs = new WeakMap();
    pickedId = activeId = null;
    manualIsPick = false;
    src.yt = src.track = src.url = src.manual = null;
    activeCues = null;
    transcriptRevision++;
    viewerPaused = false;
    clearCueTranslation();
    dismissTip();
    ytLoadedKey = ytLoadingKey = null;
    shownKey = "";
    clearOverlay();
    report();
  }

  function onPlayerLoadStart() {
    resetSubtitleAttribution();
    const url = primary?.currentSrc || "";
    if (!IS_YT && primaryMediaUrl && url && url !== primaryMediaUrl) resetSources();
    primaryMediaUrl = url;
  }

  function refreshActiveCues() {
    const next = src.manual || src.yt || src.track || src.url || null;
    if (next === activeCues) return;
    activeCues = next;
    transcriptRevision++;
    shownKey = "";
    clearCueTranslation();
  }

  function tick() {
    if (!document.documentElement) return;
    const v = findPrimaryVideo();
    if (v !== primary) {
      const hadVideo = !!primary;
      primary?.removeEventListener("pause", onPlayerPause);
      primary?.removeEventListener("play", onPlayerPlay);
      primary?.removeEventListener("seeking", onPlayerSeeking);
      primary?.removeEventListener("seeked", update);
      primary?.removeEventListener("loadstart", onPlayerLoadStart);
      resetSubtitleAttribution();
      pausedByUs = false;
      viewerPaused = false;
      clearCueTranslation();
      dismissTip();
      primary = v;
      primaryMediaUrl = v?.currentSrc || "";
      primary?.addEventListener("pause", onPlayerPause);
      primary?.addEventListener("play", onPlayerPlay);
      primary?.addEventListener("seeking", onPlayerSeeking);
      primary?.addEventListener("seeked", update);
      primary?.addEventListener("loadstart", onPlayerLoadStart);
      if (hadVideo) resetSources();
      if (v) {
        log("video found", location.hostname);
        src.track = null;
        reselect();
        shownKey = "";
        report();
      }
    }
    if (!primary) return;
    if (!overlay) buildOverlay();

    if (settings.enabled) {
      if (IS_YT) ensureYouTubeCaptionsOn();
      scanPerformanceEntries();
      scanTextTracks(primary);
    }

    refreshActiveCues();
  }

  setInterval(tick, 1000);
  setInterval(update, 100);
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "glang:fullscreen-lookup-host" || window.top !== window) return;
    if (!hasFullscreenFrame()) {
      port.disconnect();
      return;
    }
    releasePopupEscape();
    trackFullscreenLookup(port);
    void lockFullscreenEscape();
  });
  document.addEventListener("fullscreenchange", () => {
    if (!fullscreenLookupPort || window.top !== window || !hasFullscreenFrame()) releasePopupEscape();
    if (primary?.isConnected) placeOverlay(primary);
    void lockPopupEscape();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const localPopup = tip?.style.display === "block";
    const embeddedPopup = window.top === window ? fullscreenLookupPort : undefined;
    if (!localPopup && !embeddedPopup && escapeReleaseTimer === undefined) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (escapeReleaseTimer !== undefined) return;
    holdEscapeUntilRelease();
    if (localPopup) closeTipAndResume();
    else {
      try {
        embeddedPopup?.postMessage("dismiss");
      } catch {
        releasePopupEscape();
      }
    }
  }, true);
  window.addEventListener("keyup", (event) => {
    if (event.key !== "Escape" || escapeReleaseTimer === undefined) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    releasePopupEscape();
  }, true);
  window.addEventListener("keydown", onSubtitleShortcut, true);
  document.addEventListener("yt-navigate-start", resetSources);
})();
