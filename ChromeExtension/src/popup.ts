const DEFAULTS = {
  enabled: true,
  source: "en",
  target: "uk",
  fontSize: 26,
  showEnglish: true,
  showTranslation: true,
};
type PopupSettings = typeof DEFAULTS;
const ids = Object.keys(DEFAULTS) as (keyof PopupSettings)[];
const sourceSelect = document.querySelector<HTMLSelectElement>("#source")!;
const targetSelect = document.querySelector<HTMLSelectElement>("#target")!;

chrome.storage.sync.get(DEFAULTS, (stored) => {
  const s = stored as PopupSettings;
  populateLanguageSelect(sourceSelect, s.source);
  populateLanguageSelect(targetSelect, s.target);
  ids.forEach((id) => {
    const el = document.querySelector<HTMLInputElement | HTMLSelectElement>("#" + id)!;
    const value = el instanceof HTMLSelectElement ? el.value : s[id];
    if (value !== s[id]) chrome.storage.sync.set({ [id]: value });
    if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = Boolean(value);
    else el.value = String(value);
  });
  updateFontValue(s.fontSize);
});

ids.forEach((id) => {
  const el = document.querySelector<HTMLInputElement | HTMLSelectElement>("#" + id)!;
  el.addEventListener("input", () => {
    const v = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value;
    if (id === "fontSize") {
      const size = Number(v);
      chrome.storage.sync.set({ fontSize: size });
      updateFontValue(size);
      return;
    }
    chrome.storage.sync.set({ [id]: v });
  });
});

function updateFontValue(value: number) {
  const label = document.getElementById("fontValue");
  if (label) label.textContent = value + " px";
}

const loadStatus = document.getElementById("status")!;
const fileInput = document.querySelector<HTMLInputElement>("#file")!;
document.getElementById("load")!.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs[0]?.id;
    if (tabId === undefined) return;
    // goes to every frame of the tab; the frame that contains the video picks it up
    const message: FrameMessage = { type: "loadSubs", text, name: file.name };
    chrome.tabs.sendMessage(tabId, message, () => {
      void chrome.runtime.lastError;
      const message = "Subtitle file loaded: " + file.name;
      loadStatus.textContent = message;
      loadStatus.title = message;
    });
  });
});

// ---- list of subtitle files the page has loaded ----
const subtitleSource = document.querySelector<HTMLSelectElement>("#found")!;
const transcriptButton = document.querySelector<HTMLButtonElement>("#transcript")!;
let transcriptWindowId: number | undefined;

function setTranscriptButtonLabel(isOpen: boolean) {
  transcriptButton.textContent = isOpen ? "Close transcript" : "Open transcript";
}

chrome.storage.session.onChanged.addListener((changes) => {
  if (!canToggleTranscript || transcriptWindowId === undefined) return;
  const change = changes[transcriptPanelKey(transcriptWindowId)];
  if (change) setTranscriptButtonLabel(change.newValue === true);
});

transcriptButton.addEventListener("click", () => {
  if (transcriptWindowId === undefined) return;
  void toggleTranscriptPanel(transcriptWindowId).catch(() => {
    loadStatus.textContent = "Could not toggle the transcript";
    loadStatus.title = loadStatus.textContent;
  });
});

function sendToFrame(tabId: number, frameId: number | undefined, msg: FrameMessage) {
  chrome.tabs.sendMessage(tabId, msg, { frameId }, () => void chrome.runtime.lastError);
}

async function showFound() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  transcriptWindowId = tab?.windowId;
  transcriptButton.disabled = transcriptWindowId === undefined || !chrome.sidePanel?.open;
  const tabId = tab?.id;
  if (tabId === undefined) return;
  const all = await chrome.storage.session.get(null);
  if (canToggleTranscript && transcriptWindowId !== undefined) {
    setTranscriptButtonLabel(all[transcriptPanelKey(transcriptWindowId)] === true);
  }
  const frames = Object.entries(all)
    .filter(([k]) => k.startsWith("subs:" + tabId + ":"))
    .map(([, v]) => v as FrameSubtitles)
    .filter((v) => v.list && v.list.length);

  subtitleSource.replaceChildren();
  subtitleSource.disabled = !frames.length;
  if (!frames.length) {
    subtitleSource.title = "Start the video and turn subtitles on in the player.";
    subtitleSource.add(new Option("None detected", ""));
    return;
  }
  subtitleSource.title = "";
  const choices: { frameId?: number; id: string | null }[] = [];
  let selected = 0;
  frames.forEach((frame, index) => {
    const group = document.createElement("optgroup");
    group.label = "Video " + (index + 1);
    const parent = frames.length > 1 ? group : subtitleSource;
    const active = frame.list.find((candidate) => candidate.id === frame.activeId);
    const autoLabel = !frame.pickedId && active ? "Automatic · " + active.label : "Automatic";
    parent.append(new Option(autoLabel, String(choices.length)));
    choices.push({ frameId: frame.frameId, id: null });
    for (const candidate of frame.list) {
      if (candidate.id === frame.pickedId) selected = choices.length;
      const label = `${candidate.english ? "EN" : "SUB"} · ${candidate.count} phrases · ${candidate.label}`;
      parent.append(new Option(label, String(choices.length)));
      choices.push({ frameId: frame.frameId, id: candidate.id });
    }
    if (parent === group) subtitleSource.append(group);
  });
  subtitleSource.value = String(selected);
  subtitleSource.onchange = () => {
    const choice = choices[Number(subtitleSource.value)];
    if (!choice) return;
    sendToFrame(tabId, choice.frameId, { type: "pickSub", id: choice.id });
    setTimeout(showFound, 300);
  };
}
showFound();

document.getElementById("saved")!.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("saved.html") });
});
