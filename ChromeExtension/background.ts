// Network work happens here so that page CORS rules don't get in the way.
importScripts("firebase-config.js", "languages.js");

interface FirebaseSignInData {
  idToken: string;
  refreshToken: string;
  localId: string;
  email?: string;
  expiresIn?: string;
}

interface FirebaseSession extends FirebaseUser {
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface FirestoreDocument {
  fields?: { data?: { stringValue?: string } };
}

interface DictionaryEntry {
  phonetic?: string;
  phonetics?: { text?: string; audio?: string }[];
  meanings?: {
    partOfSpeech?: string;
    synonyms?: string[];
    definitions?: { definition?: string; synonyms?: string[] }[];
  }[];
}

const cache = new Map<string, string>();
let translateRequestQueue: Promise<unknown> = Promise.resolve();

const FIREBASE_AUTH_KEY = "firebaseAuth";

async function firebaseConfig() {
  if (!FIREBASE_CONFIG.projectId || !FIREBASE_CONFIG.apiKey) {
    throw new Error("Firebase is not configured in firebase-config.js.");
  }
  return FIREBASE_CONFIG;
}

function identityToolkitUrl(config: FirebaseConfig, method: string) {
  const origin = config.useEmulators ? config.authEmulatorUrl + "/identitytoolkit.googleapis.com" : "https://identitytoolkit.googleapis.com";
  return origin + "/v1/" + method + "?key=" + encodeURIComponent(config.apiKey);
}

function secureTokenUrl(config: FirebaseConfig) {
  const origin = config.useEmulators ? config.authEmulatorUrl + "/securetoken.googleapis.com" : "https://securetoken.googleapis.com";
  return origin + "/v1/token?key=" + encodeURIComponent(config.apiKey);
}

function saveFirebaseSession(data: FirebaseSignInData) {
  const auth = { idToken: data.idToken, refreshToken: data.refreshToken, uid: data.localId, email: data.email, expiresAt: Date.now() + Number(data.expiresIn || 3600) * 1000 };
  return chrome.storage.session.set({ [FIREBASE_AUTH_KEY]: auth }).then(() => ({ uid: auth.uid, email: auth.email }));
}

async function firebaseSignIn(googleIdToken: string) {
  const config = await firebaseConfig();
  if (!config.googleClientId) throw new Error("Firebase Google sign-in is not configured.");
  if (!googleIdToken) throw new Error("Google sign-in did not return an ID token.");
  const redirectUri = chrome.identity.getRedirectURL();
  const response = await fetch(identityToolkitUrl(config, "accounts:signInWithIdp"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requestUri: redirectUri,
      postBody: new URLSearchParams({ id_token: googleIdToken, providerId: "google.com" }).toString(),
      returnSecureToken: true,
      returnIdpCredential: true,
    }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Firebase sign-in failed.");
  return saveFirebaseSession(data);
}

async function firebaseLocalSignIn(email: string, password: string, createAccount: boolean) {
  const config = await firebaseConfig();
  if (!config.useEmulators) throw new Error("Local sign-in is available only in the emulator build.");
  const method = createAccount ? "accounts:signUp" : "accounts:signInWithPassword";
  const response = await fetch(identityToolkitUrl(config, method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: String(email || "").trim(), password: String(password || ""), returnSecureToken: true }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Local Firebase sign-in failed.");
  return saveFirebaseSession(data);
}

async function firebaseToken(forceRefresh = false) {
  const config = await firebaseConfig();
  const stored = await chrome.storage.session.get(FIREBASE_AUTH_KEY);
  let auth = stored[FIREBASE_AUTH_KEY] as FirebaseSession | undefined;
  if (!auth) throw new Error(config.useEmulators ? "Sign in with a local test account to access your vocabulary." : "Sign in with Google to access your vocabulary.");
  if (forceRefresh || auth.expiresAt < Date.now() + 60000) {
    const response = await fetch(secureTokenUrl(config), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: auth.refreshToken }),
    });
    const data = await response.json();
    if (!response.ok) {
      await chrome.storage.session.remove(FIREBASE_AUTH_KEY);
      throw new Error(data.error?.message || "Firebase session expired. Sign in again.");
    }
    auth = { ...auth, idToken: data.id_token, refreshToken: data.refresh_token, uid: data.user_id, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 };
    await chrome.storage.session.set({ [FIREBASE_AUTH_KEY]: auth });
  }
  return { config, auth };
}

async function firestoreRequest(path: string, options: RequestInit = {}) {
  const { config, auth } = await firebaseToken();
  const firestoreBaseUrl = config.useEmulators ? config.firestoreEmulatorUrl + "/v1" : "https://firestore.googleapis.com/v1";
  const url = firestoreBaseUrl + "/projects/" + encodeURIComponent(config.projectId) + "/databases/(default)/documents/" + path;
  let response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.idToken, ...(options.headers || {}) } });
  if (response.status === 401) {
    const refreshed = await firebaseToken(true);
    response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + refreshed.auth.idToken, ...(options.headers || {}) } });
  }
  return response;
}

function entryFromDocument(doc: FirestoreDocument): VocabularyEntry | null {
  try { return JSON.parse(doc.fields?.data?.stringValue || "{}"); } catch { return null; }
}

async function listVocabularyDocuments() {
  const { auth } = await firebaseToken();
  const docs: FirestoreDocument[] = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await firestoreRequest(`users/${encodeURIComponent(auth.uid)}/vocabulary?${query}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || "Could not load vocabulary from Firestore.");
    docs.push(...(data.documents || []));
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return docs.map(entryFromDocument).filter((entry) => entry !== null);
}

function encodeFirestoreData(value: VocabularyEntry) {
  return { fields: { data: { stringValue: JSON.stringify(value) } } };
}

function vocabularyDocumentId(word: string, language: string) {
  const bytes = new TextEncoder().encode(language + ":" + word.trim().toLowerCase());
  let binary = "";
  bytes.forEach((value) => binary += String.fromCharCode(value));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function writeVocabulary(entry: VocabularyEntry) {
  const { auth } = await firebaseToken();
  const collectionPath = `users/${encodeURIComponent(auth.uid)}/vocabulary`;
  const path = `${collectionPath}/${encodeURIComponent(entry.id)}`;
  const body = JSON.stringify(encodeFirestoreData(entry));
  const create = await firestoreRequest(collectionPath + "?documentId=" + encodeURIComponent(entry.id), { method: "POST", body });
  if (create.ok) return;
  if (create.status !== 409) {
    const data = await create.json().catch(() => ({}));
    throw new Error(data.error?.message || "Could not save vocabulary entry to Firestore.");
  }
  const update = await firestoreRequest(path + "?updateMask.fieldPaths=data", { method: "PATCH", body });
  if (!update.ok) {
    const data = await update.json().catch(() => ({}));
    throw new Error(data.error?.message || "Could not update vocabulary entry in Firestore.");
  }
}

function translationCacheKey(source: string, target: string, text: string) {
  return source + "|" + target + "|" + text;
}

async function requestMyMemoryTranslation(text: string, source: string, target: string) {
  const startedAt = performance.now();
  const params = new URLSearchParams({ q: text, langpair: source + "|" + target });
  try {
    const res = await fetch("https://api.mymemory.translated.net/get?" + params);
    if (!res.ok) {
      throw new Error("MyMemory Translation API HTTP " + res.status);
    }
    const data = await res.json();
    if (!data || !data.responseData || typeof data.responseData.translatedText !== "string") {
      throw new Error(data && data.responseDetails ? data.responseDetails : "Invalid MyMemory response");
    }
    if (data.responseStatus && data.responseStatus !== 200) {
      throw new Error(data.responseDetails || "MyMemory could not translate this subtitle");
    }
    const translatedText = data.responseData.translatedText;
    console.info("[GLang] MyMemory translation", {
      original: text,
      translated: translatedText,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return translatedText;
  } catch (error) {
    console.warn("[GLang] MyMemory translation failed", {
      original: text,
      durationMs: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

function requestTranslation(text: string, source: string, target: string) {
  const request = translateRequestQueue.then(() => requestMyMemoryTranslation(text, source, target));
  translateRequestQueue = request.catch(() => {});
  return request;
}

function remember(key: string, value: string) {
  if (cache.size > 6000) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
}

async function translate(text: string, source: string, target: string) {
  const key = translationCacheKey(source, target, text);
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const result = await requestTranslation(text, source, target);
  remember(key, result);
  return result;
}

const wordInfoCache = new Map<string, WordInfo>();

async function getWordInfo(word: string): Promise<WordInfo> {
  const key = word.toLowerCase();
  const cached = wordInfoCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(key));
    if (!res.ok) throw new Error("Dictionary lookup unavailable");
    const data = await res.json();
    const entry: DictionaryEntry | null = Array.isArray(data) ? data[0] : null;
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
    if (wordInfoCache.size >= 600) wordInfoCache.delete(wordInfoCache.keys().next().value!);
    wordInfoCache.set(key, info);
    return info;
  } catch (e) {
    const info = { pronunciation: "", audio: "", meanings: [] };
    wordInfoCache.set(key, info);
    return info;
  }
}

async function fetchText(url: string) {
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 4e6) throw new Error("too large");
  return new TextDecoder("utf-8").decode(buf);
}

// Subtitle files found per tab/frame, so the popup can list them
async function clearTab(tabId: number) {
  const all = await chrome.storage.session.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith("subs:" + tabId + ":"));
  if (keys.length) await chrome.storage.session.remove(keys);
}
chrome.tabs.onRemoved.addListener((id) => clearTab(id));
chrome.tabs.onUpdated.addListener((id, info) => {
  if (info.status === "loading") clearTab(id);
});

async function saveVocabularyTerm(msg: BackgroundRequest<"saveVocabularyTerm">, sender: chrome.runtime.MessageSender) {
  const word = String(msg.word || "").trim();
  if (!word || word.length > 100) throw new Error("Term must be 1–100 characters.");
  const sourceLanguage = isMyMemoryLanguage(msg.sourceLanguage) ? msg.sourceLanguage : "en";
  const { auth } = await firebaseToken();
  const id = vocabularyDocumentId(word, sourceLanguage);
  const existing = (await listVocabularyDocuments()).find((entry) => entry.id === id);
  const url = (sender.tab && sender.tab.url) || msg.pageUrl || "";
  let normalizedUrl;
  try {
    normalizedUrl = new URL(url);
    if (!["http:", "https:"].includes(normalizedUrl.protocol)) throw new Error();
  } catch { throw new Error("Source page must use a valid HTTP or HTTPS address."); }
  const seconds = Number(msg.videoTimeSeconds);
  const currentTime = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const matching = (existing?.occurrences || []).find((occurrence) => occurrence.url === normalizedUrl.href && Math.abs(occurrence.videoTimeSeconds - currentTime) < 1);
  if (matching) return { alreadySaved: true, id, occurrenceId: matching.id };
  const occurrence = {
    id: crypto.randomUUID(),
    translation: String(msg.translation || "").trim().slice(0, 500),
    context: String(msg.context || "").trim().slice(0, 1000),
    pageTitle: String((sender.tab && sender.tab.title) || msg.pageTitle || "").trim().slice(0, 300),
    url: normalizedUrl.href,
    videoTimeSeconds: currentTime,
    savedAtUtc: new Date().toISOString(),
  };
  const entry: VocabularyEntry = existing || { id, userId: auth.uid, word, sourceLanguage, occurrences: [], lastSavedAtUtc: occurrence.savedAtUtc };
  entry.occurrences = [occurrence, ...(entry.occurrences || [])];
  entry.lastSavedAtUtc = occurrence.savedAtUtc;
  await writeVocabulary(entry);
  return { alreadySaved: false, id, occurrenceId: occurrence.id };
}

async function findVocabularyOccurrence(msg: BackgroundRequest<"findVocabularyOccurrence">, sender: chrome.runtime.MessageSender): Promise<VocabularyMatch> {
  const url = (sender.tab && sender.tab.url) || msg.pageUrl;
  try {
    const id = vocabularyDocumentId(String(msg.word || ""), isMyMemoryLanguage(msg.sourceLanguage) ? msg.sourceLanguage : "en");
    const entry = (await listVocabularyDocuments()).find((item) => item.id === id);
    const currentTime = Number(msg.videoTimeSeconds);
    const normalizedUrl = new URL(url).href;
    const occurrence = (entry?.occurrences || []).find((item) => item.url === normalizedUrl && Number.isFinite(currentTime) && Math.abs(item.videoTimeSeconds - Math.max(0, currentTime)) < 1);
    return { alreadySaved: !!occurrence, id: entry?.id || null, occurrenceId: occurrence?.id || null };
  } catch (e) {
    return { alreadySaved: false, id: null, occurrenceId: null, error: e instanceof Error ? e.message : undefined };
  }
}

async function updateVocabularyEntry(id: string, update: BackgroundRequest<"updateVocabulary">["update"]) {
  const entry = (await listVocabularyDocuments()).find((item) => item.id === id);
  if (!entry) throw new Error("Vocabulary entry not found.");
  if (typeof update.word === "string") {
    const word = update.word.trim();
    if (!word || word.length > 100) throw new Error("Term must be 1–100 characters.");
    const newId = vocabularyDocumentId(word, entry.sourceLanguage);
    if (newId !== id) {
      if ((await listVocabularyDocuments()).some((item) => item.id === newId)) throw new Error("That vocabulary term already exists.");
      entry.word = word;
      entry.id = newId;
      await writeVocabulary(entry);
      const { auth } = await firebaseToken();
      const deleted = await firestoreRequest(`users/${encodeURIComponent(auth.uid)}/vocabulary/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!deleted.ok && deleted.status !== 404) throw new Error("Could not remove the old vocabulary record.");
      return entry;
    }
    entry.word = word;
  }
  await writeVocabulary(entry);
  return entry;
}

async function updateOccurrence(id: string, occurrenceId: string, update: OccurrenceUpdate) {
  const entry = (await listVocabularyDocuments()).find((item) => item.id === id);
  const occurrence = entry?.occurrences?.find((item) => item.id === occurrenceId);
  if (!entry || !occurrence) throw new Error("Occurrence not found.");
  if (typeof update.translation === "string") occurrence.translation = update.translation.trim().slice(0, 500);
  if (typeof update.context === "string") occurrence.context = update.context.trim().slice(0, 1000);
  await writeVocabulary(entry);
  return occurrence;
}

async function deleteOccurrence(id: string | null, occurrenceId: string) {
  const entry = (await listVocabularyDocuments()).find((item) => item.id === id);
  if (!entry) return { removed: false };
  entry.occurrences = entry.occurrences.filter((item) => item.id !== occurrenceId);
  if (!entry.occurrences.length) return deleteVocabulary(entry.id);
  entry.lastSavedAtUtc = entry.occurrences[0].savedAtUtc;
  await writeVocabulary(entry);
  return { removed: true };
}

async function deleteVocabulary(id: string) {
  const { auth } = await firebaseToken();
  const response = await firestoreRequest(`users/${encodeURIComponent(auth.uid)}/vocabulary/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error?.message || "Could not delete vocabulary entry.");
  }
  return { removed: response.status !== 404 };
}

async function queryVocabulary(params: VocabularyQuery): Promise<VocabularyPage> {
  const all = await listVocabularyDocuments();
  const language = isMyMemoryLanguage(params.sourceLanguage) ? params.sourceLanguage : "en";
  const term = (params.search || "").toLocaleLowerCase();
  const pageTitle = (params.pageTitle || "").toLocaleLowerCase();
  const filtered = all.filter((entry) => entry.sourceLanguage === language &&
    (!term || entry.word.toLocaleLowerCase().includes(term) || entry.occurrences.some((item) => (item.translation || "").toLocaleLowerCase().includes(term))) &&
    (!pageTitle || entry.occurrences.some((item) => (item.pageTitle || "").toLocaleLowerCase() === pageTitle)));
  const items = filtered.map((entry): VocabularyListItem => {
    entry.occurrences.sort((a, b) => Date.parse(b.savedAtUtc) - Date.parse(a.savedAtUtc));
    const latestOccurrence = entry.occurrences[0] || null;
    return {
      ...entry,
      occurrenceCount: entry.occurrences.length,
      latestOccurrence,
      lastSavedAtUtc: latestOccurrence?.savedAtUtc || entry.lastSavedAtUtc,
    };
  });
  items.sort((a, b) => Date.parse(b.lastSavedAtUtc) - Date.parse(a.lastSavedAtUtc));
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 50));
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(totalPages, Math.max(1, Number(params.page) || 1));
  return { items: items.slice((currentPage - 1) * pageSize, currentPage * pageSize), page: currentPage, pageSize, totalCount: filtered.length, totalPages };
}

chrome.runtime.onMessage.addListener((msg: BackgroundRequest | (SubtitleReport & { type: "subsReport" }) | null, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === "subsReport") {
    if (sender.tab) {
      const report: FrameSubtitles = {
        frameId: sender.frameId,
        list: msg.list,
        pickedId: msg.pickedId,
        activeId: msg.activeId,
      };
      chrome.storage.session.set({ ["subs:" + sender.tab.id + ":" + sender.frameId]: report });
    }
    return;
  }
  let job;
  if (msg.type === "translate") {
    const source = isMyMemoryLanguage(msg.source) ? msg.source : "en";
    const target = isMyMemoryLanguage(msg.target) ? msg.target : "uk";
    job = translate(msg.text, source, target).then((result) => ({ result }));
  }
  else if (msg.type === "wordInfo") job = getWordInfo(msg.word).then((info) => ({ info }));
  else if (msg.type === "firebaseSignIn") job = firebaseSignIn(msg.googleIdToken);
  else if (msg.type === "firebaseOAuthConfig") job = Promise.resolve({ googleClientId: FIREBASE_CONFIG.googleClientId, useEmulators: !!FIREBASE_CONFIG.useEmulators });
  else if (msg.type === "firebaseLocalSignIn") job = firebaseLocalSignIn(msg.email, msg.password, !!msg.createAccount);
  else if (msg.type === "firebaseSignOut") job = chrome.storage.session.remove(FIREBASE_AUTH_KEY).then(() => ({ signedOut: true }));
  else if (msg.type === "firebaseSession") job = chrome.storage.session.get(FIREBASE_AUTH_KEY).then((data) => {
    const auth = data[FIREBASE_AUTH_KEY] as FirebaseSession | undefined;
    return { user: auth ? { uid: auth.uid, email: auth.email } : null };
  });
  else if (msg.type === "listVocabulary") job = queryVocabulary(msg.params || {});
  else if (msg.type === "listVocabularyPageTitles") job = listVocabularyDocuments().then((items) => ({ items: [...new Set(items.filter((entry) => entry.sourceLanguage === msg.sourceLanguage).flatMap((entry) => entry.occurrences.map((item) => item.pageTitle).filter(Boolean)))].sort((a, b) => a.localeCompare(b)) }));
  else if (msg.type === "updateVocabulary") job = updateVocabularyEntry(msg.id, msg.update).then((entry) => ({ entry }));
  else if (msg.type === "updateOccurrence") job = updateOccurrence(msg.id, msg.occurrenceId, msg.update).then((occurrence) => ({ occurrence }));
  else if (msg.type === "deleteOccurrence") job = deleteOccurrence(msg.id, msg.occurrenceId);
  else if (msg.type === "deleteVocabulary") job = deleteVocabulary(msg.id);
  else if (msg.type === "findVocabularyOccurrence") job = findVocabularyOccurrence(msg, sender).then((result) => result);
  else if (msg.type === "openVocabulary") {
    const url = chrome.runtime.getURL("saved.html") + "?search=" + encodeURIComponent(msg.word || "") +
      "&sourceLanguage=" + encodeURIComponent(msg.sourceLanguage || "en");
    chrome.tabs.create({ url });
    sendResponse({ ok: true });
    return;
  }
  else if (msg.type === "deleteVocabularyOccurrence") job = deleteOccurrence(msg.entryId, msg.occurrenceId);
  else if (msg.type === "saveVocabularyTerm") job = saveVocabularyTerm(msg, sender);
  else if (msg.type === "fetchText") job = fetchText(msg.url).then((text) => ({ text }));
  else return;
  job
    .then((r) => sendResponse({ ok: true, ...r }))
    .catch((err) => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
  return true;
});
