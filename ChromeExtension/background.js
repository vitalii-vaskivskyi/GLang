// Network work happens here so that page CORS rules don't get in the way.
const cache = new Map();
const DEFAULT_SERVER = "http://localhost:5080";
let translateRequestQueue = Promise.resolve();

async function getTranslateConfig() {
  const syncSettings = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER });
  return {
    serverUrl: (syncSettings.serverUrl || DEFAULT_SERVER).trim().replace(/\/+$/, ""),
  };
}

function translationCacheKey(serverUrl, source, target, text) {
  return serverUrl + "|" + source + "|" + target + "|" + text;
}

async function requestApiTranslation(text, source, target, config) {
  const res = await fetch(config.serverUrl + "/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, source, target }),
  });
  if (!res.ok) {
    const contentType = res.headers.get("Content-Type") || "";
    const responseBody = contentType.includes("json") ? await res.json() : await res.text();
    const detail = typeof responseBody === "string"
      ? responseBody
      : responseBody.detail || responseBody.title || "";
    throw new Error("Translation API HTTP " + res.status + (detail ? ": " + detail.slice(0, 200) : ""));
  }
  const data = await res.json();
  if (!data || typeof data.translatedText !== "string") {
    throw new Error("Invalid translation API response");
  }
  return data.translatedText;
}

function requestTranslation(text, source, target, config) {
  const request = translateRequestQueue.then(() => requestApiTranslation(text, source, target, config));
  translateRequestQueue = request.catch(() => {});
  return request;
}

function remember(key, value) {
  if (cache.size > 6000) cache.delete(cache.keys().next().value);
  cache.set(key, value);
}

async function translate(text, source, target, config) {
  config = config || await getTranslateConfig();
  const key = translationCacheKey(config.serverUrl, source, target, text);
  if (cache.has(key)) return cache.get(key);
  const result = await requestTranslation(text, source, target, config);
  remember(key, result);
  return result;
}

const wordInfoCache = new Map();

async function getWordInfo(word) {
  const key = word.toLowerCase();
  if (wordInfoCache.has(key)) return wordInfoCache.get(key);
  try {
    const res = await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(key));
    if (!res.ok) throw new Error("Dictionary lookup unavailable");
    const data = await res.json();
    const entry = Array.isArray(data) ? data[0] : null;
    if (!entry) throw new Error("No dictionary entry");

    const meanings = (entry.meanings || []).slice(0, 3).map((meaning) => ({
      partOfSpeech: meaning.partOfSpeech || "",
      synonyms: [...new Set((meaning.synonyms || []).concat(
        (meaning.definitions || []).flatMap((definition) => definition.synonyms || [])
      ))].slice(0, 5),
      definition: (meaning.definitions || [])[0]?.definition || "",
    }));
    const pronunciation = entry.phonetic ||
      (entry.phonetics || []).find((item) => item.text)?.text ||
      "";
    const audio = (entry.phonetics || []).find((item) => item.audio)?.audio || "";
    const info = { pronunciation, audio, meanings };
    if (wordInfoCache.size >= 600) wordInfoCache.delete(wordInfoCache.keys().next().value);
    wordInfoCache.set(key, info);
    return info;
  } catch (e) {
    const info = { pronunciation: "", audio: "", meanings: [] };
    wordInfoCache.set(key, info);
    return info;
  }
}

async function fetchText(url) {
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 4e6) throw new Error("too large");
  return new TextDecoder("utf-8").decode(buf);
}

// Subtitle files found per tab/frame, so the popup can list them
async function clearTab(tabId) {
  const all = await chrome.storage.session.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith("subs:" + tabId + ":"));
  if (keys.length) await chrome.storage.session.remove(keys);
}
chrome.tabs.onRemoved.addListener((id) => clearTab(id));
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.status === "loading") clearTab(id);
});

async function saveWord(msg, sender) {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER });
  // The address of the whole tab (not of an embedded player frame) is the page the word came from
  const url = (sender.tab && sender.tab.url) || msg.pageUrl;
  let res;
  try {
    res = await fetch((serverUrl || DEFAULT_SERVER).replace(/\/+$/, "") + "/api/saved-words", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: msg.word,
        sourceLanguage: msg.sourceLanguage || "en",
        translation: msg.translation,
        context: msg.context,
        pageTitle: (sender.tab && sender.tab.title) || msg.pageTitle,
        url,
        videoTimeSeconds: msg.videoTimeSeconds,
      }),
    });
  } catch (e) {
    throw new Error("Server not reachable");
  }
  if (!res.ok) throw new Error(res.status === 400 ? (await res.text()).slice(0, 80) : "Server error " + res.status);
  const data = await res.json();
  return { alreadySaved: !!data.alreadySaved, id: data.id || null, occurrenceId: data.occurrenceId || null };
}

async function checkSavedWord(msg, sender) {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER });
  const url = (sender.tab && sender.tab.url) || msg.pageUrl;
  try {
    const params = new URLSearchParams({ word: msg.word, url, sourceLanguage: msg.sourceLanguage || "en", videoTimeSeconds: String(msg.videoTimeSeconds || 0) });
    const res = await fetch(
      (serverUrl || DEFAULT_SERVER).replace(/\/+$/, "") + "/api/saved-words/status?" + params
    );
    if (!res.ok) return { alreadySaved: false, id: null, occurrenceId: null };
    const data = await res.json();
    return { alreadySaved: !!data.alreadySaved, id: data.id || null, occurrenceId: data.occurrenceId || null };
  } catch (e) {
    return { alreadySaved: false, id: null, occurrenceId: null };
  }
}

async function removeSavedWord(id) {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER });
  let res;
  try {
    res = await fetch((serverUrl || DEFAULT_SERVER).replace(/\/+$/, "") + "/api/saved-word-occurrences/" + encodeURIComponent(id), {
      method: "DELETE",
    });
  } catch (e) {
    throw new Error("Server not reachable");
  }
  if (!res.ok && res.status !== 404) throw new Error("Server error " + res.status);
  return { removed: res.status !== 404 };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "subsReport") {
    if (sender.tab) {
      chrome.storage.session.set({
        ["subs:" + sender.tab.id + ":" + sender.frameId]: {
          frameId: sender.frameId,
          list: msg.list,
          pickedId: msg.pickedId,
          activeId: msg.activeId,
        },
      });
    }
    return;
  }
  let job;
  if (msg.type === "translate") job = translate(msg.text, msg.source || "en", msg.target).then((result) => ({ result }));
  else if (msg.type === "wordInfo") job = getWordInfo(msg.word).then((info) => ({ info }));
  else if (msg.type === "checkSavedWord") job = checkSavedWord(msg, sender).then((result) => result);
  else if (msg.type === "openSavedWords") {
    const url = chrome.runtime.getURL("saved.html") + "?search=" + encodeURIComponent(msg.word || "") +
      "&sourceLanguage=" + encodeURIComponent(msg.sourceLanguage || "en");
    chrome.tabs.create({ url });
    sendResponse({ ok: true });
    return;
  }
  else if (msg.type === "removeSavedWord") job = removeSavedWord(msg.id);
  else if (msg.type === "saveWord") job = saveWord(msg, sender);
  else if (msg.type === "fetchText") job = fetchText(msg.url).then((text) => ({ text }));
  else return;
  job
    .then((r) => sendResponse({ ok: true, ...r }))
    .catch((err) => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
  return true;
});
