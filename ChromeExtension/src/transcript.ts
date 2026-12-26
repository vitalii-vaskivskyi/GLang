(() => {
  const search = document.querySelector<HTMLInputElement>("#transcript-search")!;
  const followPlayback = document.querySelector<HTMLInputElement>("#transcript-follow")!;
  const goToCurrent = document.querySelector<HTMLButtonElement>("#transcript-current")!;
  const viewport = document.querySelector<HTMLElement>("#transcript-scroll")!;
  const list = document.querySelector<HTMLOListElement>("#transcript-lines")!;
  const status = document.querySelector<HTMLParagraphElement>("#transcript-status")!;
  const lookupPanel = document.querySelector<HTMLElement>("#transcript-lookup")!;
  const lookupTitle = document.querySelector<HTMLHeadingElement>("#lookup-title")!;
  const lookupTranslation = document.querySelector<HTMLParagraphElement>("#lookup-translation")!;
  const lookupPronunciation = document.querySelector<HTMLParagraphElement>("#lookup-pronunciation")!;
  const lookupDefinitions = document.querySelector<HTMLUListElement>("#lookup-definitions")!;
  const lookupStatus = document.querySelector<HTMLParagraphElement>("#lookup-status")!;
  const lookupListen = document.querySelector<HTMLButtonElement>("#lookup-listen")!;
  const lookupSave = document.querySelector<HTMLButtonElement>("#lookup-save")!;
  let windowId: number | undefined;
  let tabId: number | undefined;
  let pageRevision = 0;
  let transcript: (Required<TranscriptState> & { frameId: number }) | undefined;
  let currentLine: HTMLLIElement | null = null;
  interface TranscriptLookup {
    term: string;
    kind: "word" | "phrase";
    trigger: HTMLButtonElement;
    cue?: TranscriptCueContext;
    translation: string;
    info?: TermInfo;
    audio?: HTMLAudioElement;
    audioFailed?: boolean;
    speech?: SpeechSynthesisUtterance;
    vocabulary: "checking" | "ready" | "signed-out" | "saving" | "saved";
  }
  let lookup: TranscriptLookup | undefined;
  const phraseDrag = attachSubtitlePhraseDrag(list, {
    onPhrase(word, phrase) {
      const row = word.closest<HTMLLIElement>("li[data-index]");
      if (row && word instanceof HTMLButtonElement) void lookUpTerm(word, Number(row.dataset.index), phrase, "phrase");
    },
    onRangeStart: closeLookup,
  });
  const unavailableMessage = "No timed subtitles available. Turn on subtitles in the player or load an SRT or VTT file in GLang.";

  function formatTimestamp(milliseconds: number) {
    const seconds = Math.max(0, Math.floor(milliseconds / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const suffix = String(seconds % 60).padStart(2, "0");
    return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${suffix}` : `${minutes}:${suffix}`;
  }

  function updateCurrentLine(center = followPlayback.checked) {
    const index = transcript?.currentIndex ?? -1;
    goToCurrent.disabled = !transcript?.cues[index];
    const next = goToCurrent.disabled || search.value.trim() ? null : list.querySelector<HTMLLIElement>(`[data-index="${index}"]`);
    if (next === currentLine) return;
    currentLine?.removeAttribute("aria-current");
    next?.setAttribute("aria-current", "true");
    currentLine = next;
    if (center) centerCurrentLine();
  }

  function centerCurrentLine() {
    if (!lookup && !phraseDrag.active) currentLine?.scrollIntoView({ block: "center", inline: "nearest" });
  }

  function appendHighlighted(node: Node, text: string, start: number, end: number, matches: RegExpMatchArray[]) {
    let cursor = start;
    for (const match of matches) {
      const matchStart = match.index ?? 0;
      const matchEnd = matchStart + match[0].length;
      if (matchEnd <= start) continue;
      if (matchStart >= end) break;
      const from = Math.max(start, matchStart);
      const to = Math.min(end, matchEnd);
      const mark = document.createElement("mark");
      mark.textContent = text.slice(from, to);
      node.appendChild(document.createTextNode(text.slice(cursor, from)));
      node.appendChild(mark);
      cursor = to;
    }
    node.appendChild(document.createTextNode(text.slice(cursor, end)));
  }

  function renderTranscript(center = followPlayback.checked) {
    phraseDrag.cancel();
    currentLine = null;
    search.disabled = !transcript;
    if (!transcript) {
      goToCurrent.disabled = true;
      list.classList.remove("full-transcript");
      list.replaceChildren();
      status.textContent = unavailableMessage;
      return;
    }

    const query = search.value.trim();
    const pattern = query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu") : null;
    const segmenter = new Intl.Segmenter(transcript.sourceLanguage, { granularity: "word" });
    const rows = document.createDocumentFragment();
    transcript.cues.forEach((cue, index) => {
      const matches = pattern ? [...cue.text.matchAll(pattern)] : [];
      if (pattern && !matches.length) return;

      const row = document.createElement("li");
      row.className = "line";
      row.dataset.index = String(index);
      const timestamp = document.createElement("button");
      timestamp.type = "button";
      timestamp.className = "timestamp";
      timestamp.textContent = formatTimestamp(cue.start);
      timestamp.setAttribute("aria-label", `Jump to ${timestamp.textContent}`);
      const text = document.createElement("span");
      text.className = "cue-words";
      text.dir = "auto";
      text.setAttribute("role", "group");
      text.setAttribute("aria-label", "Subtitle words");
      for (const { segment, index: start, isWordLike } of segmenter.segment(cue.text)) {
        const end = start + segment.length;
        if (!isWordLike) {
          appendHighlighted(text, cue.text, start, end, matches);
          continue;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = "transcript-word";
        button.dataset.word = segment;
        button.dataset.wordStart = String(start);
        button.dataset.wordEnd = String(end);
        button.setAttribute("aria-label", `Look up ${segment}`);
        appendHighlighted(button, cue.text, start, end, matches);
        text.append(button);
      }
      row.append(timestamp, text);
      rows.append(row);
    });
    status.textContent = rows.childElementCount ? "" : "No matching subtitles.";
    list.classList.toggle("full-transcript", !query && rows.childElementCount > 0);
    list.replaceChildren(rows);
    if (query) viewport.scrollTop = 0;
    updateCurrentLine(center);
  }

  async function sendToFrame<T>(id: number, frameId: number, message: FrameMessage): Promise<T | undefined> {
    try {
      return await chrome.tabs.sendMessage(id, message, { frameId }) as T;
    } catch {
      // Frames can disappear while a video or tab is changing.
      return undefined;
    }
  }

  async function sendLookupRequest<K extends keyof BackgroundMessages>(message: { type: K } & BackgroundRequest<K>): Promise<BackgroundReply<K>> {
    try {
      return await chrome.runtime.sendMessage(message) ?? { ok: false };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : undefined };
    }
  }

  function showLookupPanel(visible: boolean) {
    if (lookupPanel.hidden === !visible) return;
    const height = viewport.clientHeight;
    const top = viewport.scrollTop;
    lookupPanel.hidden = !visible;
    if (list.classList.contains("full-transcript")) {
      viewport.scrollTop = top + (viewport.clientHeight - height) / 2;
    }
  }

  function closeLookup() {
    const previous = lookup;
    if (!previous) return;
    stopPronunciation(previous);
    lookup = undefined;
    showLookupPanel(false);
    return previous.trigger;
  }

  function dismissLookup() {
    const trigger = closeLookup();
    if (!trigger) return;
    (trigger.isConnected ? trigger : search).focus({ preventScroll: true });
    if (followPlayback.checked) centerCurrentLine();
  }

  function updateVocabularyAction(request: TranscriptLookup) {
    const actions = {
      checking: { label: "Save to Vocabulary", text: "♡", className: "glang-save" },
      ready: { label: "Save to Vocabulary", text: "♡", className: "glang-save" },
      "signed-out": { label: "Sign in to save", text: "Sign in to save", className: "glang-vocabulary-signin" },
      saving: { label: "Saving…", text: "…", className: "glang-save" },
      saved: { label: "View in Vocabulary", text: "↗", className: "glang-view-saved" },
    };
    const action = actions[request.vocabulary];
    lookupSave.textContent = action.text;
    lookupSave.title = action.label;
    lookupSave.setAttribute("aria-label", action.label);
    lookupSave.className = action.className;
    lookupSave.disabled = request.vocabulary === "checking" || request.vocabulary === "saving" ||
      (request.vocabulary === "ready" && !request.translation);
  }

  async function loadVocabularyStatus(request: TranscriptLookup, cue: TranscriptCueContext) {
    const session = await sendLookupRequest({ type: "firebaseSession" });
    if (lookup !== request) return;
    if (session.ok && !session.user) {
      request.vocabulary = "signed-out";
    } else if (session.ok) {
      const saved = await sendLookupRequest({ type: "findVocabularyExample", term: request.term, ...cue });
      if (lookup !== request) return;
      request.vocabulary = saved.ok && saved.alreadySaved ? "saved" : "ready";
    } else {
      request.vocabulary = "ready";
    }
    updateVocabularyAction(request);
  }

  async function loadDictionary(request: TranscriptLookup) {
    const result = await sendLookupRequest({ type: "termInfo", term: request.term });
    if (lookup !== request || !result.ok) return;
    request.info = result.info;
    lookupPronunciation.textContent = result.info.pronunciation;
    lookupListen.hidden = !result.info.audio && !canSpeak();
    for (const { partOfSpeech, definition } of result.info.meanings) {
      if (!definition) continue;
      const item = document.createElement("li");
      item.textContent = partOfSpeech ? `${partOfSpeech} · ${definition}` : definition;
      lookupDefinitions.append(item);
    }
  }

  function canSpeak() {
    return typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
  }

  function stopPronunciation(request: TranscriptLookup) {
    const audio = request.audio;
    request.audio = undefined;
    audio?.pause();
    if (request.speech) {
      request.speech = undefined;
      speechSynthesis.cancel();
    }
  }

  function speakPronunciation(request: TranscriptLookup) {
    if (!canSpeak()) {
      lookupStatus.textContent = "Pronunciation audio unavailable.";
      return;
    }
    const speech = new SpeechSynthesisUtterance(request.term);
    speech.lang = request.cue?.sourceLanguage ?? "en";
    request.speech = speech;
    speech.addEventListener("end", () => {
      if (request.speech === speech) request.speech = undefined;
    });
    speech.addEventListener("error", () => {
      if (lookup !== request || request.speech !== speech) return;
      request.speech = undefined;
      lookupStatus.textContent = "Pronunciation audio unavailable.";
    });
    speechSynthesis.speak(speech);
  }

  function playPronunciation() {
    const request = lookup;
    if (!request || lookupListen.hidden) return;
    stopPronunciation(request);
    if (lookupStatus.textContent === "Pronunciation audio unavailable.") lookupStatus.textContent = "";
    if (!request.info?.audio || request.audioFailed) {
      speakPronunciation(request);
      return;
    }
    const source = request.info.audio;
    const audio = new Audio(source.startsWith("//") ? `https:${source}` : source);
    request.audio = audio;
    const fallback = () => {
      if (lookup !== request || request.audio !== audio) return;
      stopPronunciation(request);
      request.audioFailed = true;
      speakPronunciation(request);
    };
    audio.addEventListener("error", fallback, { once: true });
    void audio.play().catch(fallback);
  }

  async function lookUpTerm(trigger: HTMLButtonElement, index: number, term: string, kind: TranscriptLookup["kind"]) {
    const id = tabId;
    const track = transcript;
    if (!term || id === undefined || !track) return;
    if (lookup) stopPronunciation(lookup);
    const request: TranscriptLookup = { term, kind, trigger, translation: "", vocabulary: "checking" };
    lookup = request;
    lookupTitle.textContent = term;
    lookupTranslation.textContent = kind === "phrase" ? "Translating phrase…" : "Looking up word…";
    lookupPronunciation.textContent = lookupStatus.textContent = "";
    lookupDefinitions.replaceChildren();
    lookupListen.hidden = true;
    lookupPanel.scrollTop = 0;
    updateVocabularyAction(request);
    showLookupPanel(true);
    trigger.scrollIntoView({ block: "nearest", inline: "nearest" });
    lookupTitle.focus({ preventScroll: true });

    const [cue, tab] = await Promise.all([
      sendToFrame<TranscriptCueContext | null>(id, track.frameId, { type: "getTranscriptCue", trackId: track.trackId, index }),
      chrome.tabs.get(id).catch(() => undefined),
    ]);
    if (lookup !== request) return;
    if (!cue) {
      lookupTranslation.textContent = "This subtitle is no longer available.";
      return;
    }
    if (tab?.url && /^https?:/.test(tab.url)) {
      cue.pageUrl = tab.url;
      cue.pageTitle = tab.title ?? cue.pageTitle;
    }
    request.cue = cue;
    void loadVocabularyStatus(request, cue);
    if (kind === "word" && cue.sourceLanguage === "en") {
      lookupListen.hidden = !canSpeak();
      void loadDictionary(request);
    }
    const translated = await sendLookupRequest({ type: "translate", text: term, source: cue.sourceLanguage, target: cue.targetLanguage });
    if (lookup !== request) return;
    request.translation = translated.ok ? translated.result.trim() : "";
    lookupTranslation.textContent = request.translation || "Translation unavailable.";
    updateVocabularyAction(request);
  }

  async function saveLookup() {
    const request = lookup;
    const cue = request?.cue;
    if (!request || !cue || lookupSave.disabled) return;
    const term = request.term;
    if (request.vocabulary === "signed-out" || request.vocabulary === "saved") {
      await sendLookupRequest({ type: "openVocabulary", term, sourceLanguage: cue.sourceLanguage });
      return;
    }
    request.vocabulary = "saving";
    lookupStatus.textContent = "";
    updateVocabularyAction(request);
    const result = await sendLookupRequest({ type: "saveVocabularyTerm", term, translation: request.translation, ...cue });
    if (lookup !== request) return;
    if (result.ok) {
      request.vocabulary = "saved";
      lookupStatus.textContent = "Saved to Vocabulary.";
    } else {
      const session = await sendLookupRequest({ type: "firebaseSession" });
      if (lookup !== request) return;
      request.vocabulary = session.ok && !session.user ? "signed-out" : "ready";
      lookupStatus.textContent = request.vocabulary === "signed-out"
        ? `Sign in to save this ${request.kind}.`
        : result.error || `Could not save this ${request.kind}. Try again.`;
    }
    updateVocabularyAction(request);
  }

  async function refreshTranscript() {
    const id = tabId;
    const revision = pageRevision;
    if (id === undefined) return;
    const previous = transcript;
    let frameId = previous?.frameId ?? 0;
    let state = await sendToFrame<TranscriptState | null>(id, frameId, { type: "getTranscript", knownTrackId: previous?.trackId });
    if (!state && revision === pageRevision) {
      const reports = await chrome.storage.session.get(null);
      const otherFrames = new Set([0]);
      for (const [key, report] of Object.entries(reports)) {
        if (!key.startsWith(`subs:${id}:`)) continue;
        const reportedFrame = (report as FrameSubtitles).frameId;
        if (reportedFrame !== undefined) otherFrames.add(reportedFrame);
      }
      otherFrames.delete(frameId);
      for (const otherFrameId of otherFrames) {
        if (revision !== pageRevision) return;
        state = await sendToFrame<TranscriptState | null>(id, otherFrameId, { type: "getTranscript" });
        if (!state) continue;
        frameId = otherFrameId;
        break;
      }
    }
    if (revision !== pageRevision) return;
    if (state?.cues) {
      closeLookup();
      transcript = { trackId: state.trackId, currentIndex: state.currentIndex, sourceLanguage: state.sourceLanguage, cues: state.cues, frameId };
      renderTranscript();
      return;
    }
    if (state && previous?.trackId === state.trackId && previous.frameId === frameId) {
      if (previous.sourceLanguage !== state.sourceLanguage) {
        closeLookup();
        previous.sourceLanguage = state.sourceLanguage;
        previous.currentIndex = state.currentIndex;
        renderTranscript();
        return;
      }
      if (previous.currentIndex !== state.currentIndex) {
        previous.currentIndex = state.currentIndex;
        updateCurrentLine();
      }
      return;
    }
    if (!transcript && status.textContent === unavailableMessage) return;
    closeLookup();
    transcript = undefined;
    renderTranscript();
  }

  function resetPage(nextTabId: number | undefined) {
    closeLookup();
    if (nextTabId !== tabId) search.value = "";
    tabId = nextTabId;
    pageRevision++;
    transcript = undefined;
    renderTranscript();
  }

  async function pollTranscript() {
    try {
      if (!document.hidden) await refreshTranscript();
    } catch (error) {
      console.debug("[GLang] Could not refresh the transcript", error);
    } finally {
      window.setTimeout(pollTranscript, 400);
    }
  }

  search.addEventListener("input", () => renderTranscript());
  goToCurrent.addEventListener("click", () => {
    if (goToCurrent.disabled) return;
    closeLookup();
    phraseDrag.cancel();
    if (search.value) {
      search.value = "";
      renderTranscript(true);
    } else {
      centerCurrentLine();
    }
  });
  followPlayback.addEventListener("change", () => {
    if (followPlayback.checked) centerCurrentLine();
    void chrome.storage.local.set({ transcriptFollowPlayback: followPlayback.checked }).catch((error) => {
      console.debug("[GLang] Could not save the transcript scroll preference", error);
    });
  });
  new ResizeObserver(() => {
    if (followPlayback.checked) centerCurrentLine();
  }).observe(viewport);
  document.querySelector<HTMLButtonElement>("#lookup-close")!.addEventListener("click", dismissLookup);
  lookupSave.addEventListener("click", () => void saveLookup());
  lookupListen.addEventListener("click", playPronunciation);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || (!lookup && !phraseDrag.active)) return;
    event.preventDefault();
    if (phraseDrag.active) {
      phraseDrag.cancel();
      if (followPlayback.checked) centerCurrentLine();
    } else {
      dismissLookup();
    }
  });
  list.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target instanceof HTMLButtonElement && event.target.dataset.word) {
      event.preventDefault();
    }
  });
  list.addEventListener("click", async (event) => {
    if (!(event.target instanceof Element) || tabId === undefined || !transcript) return;
    const row = event.target.closest<HTMLLIElement>("li[data-index]");
    if (!row) return;
    const index = Number(row.dataset.index);
    const word = event.target.closest<HTMLButtonElement>("button[data-word]");
    if (word?.dataset.word) {
      phraseDrag.cancel();
      void lookUpTerm(word, index, word.dataset.word, "word");
      return;
    }
    if (!event.target.closest("button.timestamp")) return;
    phraseDrag.cancel();
    const revision = pageRevision;
    const trackId = transcript.trackId;
    const seeked = await sendToFrame<boolean>(tabId, transcript.frameId, {
      type: "seekTranscript", trackId, index,
    });
    if (revision !== pageRevision || transcript?.trackId !== trackId) return;
    status.textContent = seeked ? "" : "Could not jump to that subtitle.";
  });

  chrome.tabs.onActivated.addListener((info) => {
    if (info.windowId === windowId) resetPage(info.tabId);
  });
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (id === tabId && change.status === "loading") resetPage(id);
  });
  chrome.tabs.onRemoved.addListener((id) => {
    if (id === tabId) resetPage(undefined);
  });
  const defaultPreferences = { transcriptFollowPlayback: true };
  const preferences = chrome.storage.local.get(defaultPreferences).catch(() => defaultPreferences);
  Promise.all([chrome.windows.getCurrent(), preferences]).then(async ([browserWindow, settings]) => {
    followPlayback.checked = settings.transcriptFollowPlayback !== false;
    followPlayback.disabled = false;
    windowId = browserWindow.id;
    if (windowId === undefined) return resetPage(undefined);
    const revision = pageRevision;
    const [active] = await chrome.tabs.query({ active: true, windowId });
    if (revision === pageRevision) resetPage(active?.id);
    void pollTranscript();
  }).catch(() => {
    status.textContent = "Could not read the active tab.";
  });
})();
