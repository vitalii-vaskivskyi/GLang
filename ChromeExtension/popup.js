const DEFAULTS = {
  enabled: true,
  source: "en",
  target: "uk",
  fontSize: 26,
  showEnglish: true,
  showTranslation: true,
};
const ids = Object.keys(DEFAULTS);

chrome.storage.sync.get(DEFAULTS, (s) => {
  populateMyMemoryLanguageSelect(document.getElementById("source"), s.source);
  populateMyMemoryLanguageSelect(document.getElementById("target"), s.target);
  ids.forEach((id) => {
    const el = document.getElementById(id);
    const value = (id === "source" || id === "target") ? el.value : s[id];
    if (value !== s[id]) chrome.storage.sync.set({ [id]: value });
    if (el.type === "checkbox") el.checked = value;
    else el.value = value;
  });
  updateFontValue(s.fontSize);
});

ids.forEach((id) => {
  const el = document.getElementById(id);
  el.addEventListener("input", () => {
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (id === "fontSize") v = Number(v);
    chrome.storage.sync.set({ [id]: v });
    if (id === "fontSize") updateFontValue(v);
  });
});

function updateFontValue(value) {
  const label = document.getElementById("fontValue");
  if (label) label.textContent = value + " px";
}

const status = document.getElementById("status");
const fileInput = document.getElementById("file");
document.getElementById("load").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  const text = await file.text();
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs[0]) return;
    // goes to every frame of the tab; the frame that contains the video picks it up
    chrome.tabs.sendMessage(tabs[0].id, { type: "loadSubs", text, name: file.name }, () => {
      void chrome.runtime.lastError;
      status.textContent = "Subtitle file loaded: " + file.name;
    });
  });
});

// ---- list of subtitle files the page has loaded ----
const foundBox = document.getElementById("found");

function sendToFrame(tabId, frameId, msg) {
  chrome.tabs.sendMessage(tabId, msg, { frameId }, () => void chrome.runtime.lastError);
}

async function showFound() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const all = await chrome.storage.session.get(null);
  const frames = Object.entries(all)
    .filter(([k]) => k.startsWith("subs:" + tab.id + ":"))
    .map(([, v]) => v)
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
        sendToFrame(tab.id, f.frameId, { type: "pickSub", id: null });
        setTimeout(showFound, 300);
      };
      foundBox.append(auto);
    }
    for (const c of f.list) {
      const b = document.createElement("button");
      b.className = "item" + (c.id === f.activeId ? " active" : "");
      b.textContent = (c.english ? "EN" : "SUB") + " · " + c.count + " phrases · " + c.label;
      b.onclick = () => {
        sendToFrame(tab.id, f.frameId, { type: "pickSub", id: c.id });
        setTimeout(showFound, 300);
      };
      foundBox.append(b);
    }
  }
}
showFound();

document.getElementById("saved").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("saved.html") });
});
