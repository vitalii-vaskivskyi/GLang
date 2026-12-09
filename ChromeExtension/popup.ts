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
  populateMyMemoryLanguageSelect(sourceSelect, s.source);
  populateMyMemoryLanguageSelect(targetSelect, s.target);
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
      loadStatus.textContent = "Subtitle file loaded: " + file.name;
    });
  });
});

// ---- list of subtitle files the page has loaded ----
const foundBox = document.getElementById("found")!;

function sendToFrame(tabId: number, frameId: number | undefined, msg: FrameMessage) {
  chrome.tabs.sendMessage(tabId, msg, { frameId }, () => void chrome.runtime.lastError);
}

async function showFound() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  if (tabId === undefined) return;
  const all = await chrome.storage.session.get(null);
  const frames = Object.entries(all)
    .filter(([k]) => k.startsWith("subs:" + tabId + ":"))
    .map(([, v]) => v as FrameSubtitles)
    .filter((v) => v.list && v.list.length);

  foundBox.textContent = "";
  if (!frames.length) {
    foundBox.innerHTML = '<div class="hint">None yet. Start the video and turn subtitles on in the player.</div>';
    return;
  }
  for (const f of frames) {
    if (f.pickedId) {
      const auto = document.createElement("button");
      auto.className = "item";
      auto.textContent = "↺ Automatic (selected source language)";
      auto.onclick = () => {
        sendToFrame(tabId, f.frameId, { type: "pickSub", id: null });
        setTimeout(showFound, 300);
      };
      foundBox.append(auto);
    }
    for (const c of f.list) {
      const b = document.createElement("button");
      b.className = "item" + (c.id === f.activeId ? " active" : "");
      b.textContent = (c.english ? "EN" : "SUB") + " · " + c.count + " phrases · " + c.label;
      b.onclick = () => {
        sendToFrame(tabId, f.frameId, { type: "pickSub", id: c.id });
        setTimeout(showFound, 300);
      };
      foundBox.append(b);
    }
  }
}
showFound();

document.getElementById("saved")!.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("saved.html") });
});
