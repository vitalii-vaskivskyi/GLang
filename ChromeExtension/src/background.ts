// Network work happens here so that page CORS rules don't get in the way.
importScripts("firebase-config.js", "languages.js", "vocabulary-index.js", "account-deletion.js", "transcript-panel.js");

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

interface FirestoreValue {
  stringValue?: string;
  timestampValue?: string;
  doubleValue?: number;
  integerValue?: string;
  arrayValue?: { values: FirestoreValue[] };
}

type FirestoreFields = Record<string, FirestoreValue>;

interface FirestoreDocument {
  name: string;
  fields: FirestoreFields;
  updateTime: string;
}

type FirestorePrecondition = { exists: false } | { updateTime: string };
type FirestoreTimeTransform = { fieldPath: string; setToServerValue: "REQUEST_TIME" };
type FirestoreWrite = {
  update: Pick<FirestoreDocument, "name" | "fields">;
  currentDocument?: FirestorePrecondition;
  updateMask?: { fieldPaths: string[] };
  updateTransforms: FirestoreTimeTransform[];
} | {
  transform: { document: string; fieldTransforms: FirestoreTimeTransform[] };
  currentDocument: FirestorePrecondition;
} | { delete: string; currentDocument?: FirestorePrecondition };

type FirestoreField = { fieldPath: string };
type FirestoreOperator = "ARRAY_CONTAINS" | "EQUAL" | "IN";
type FirestoreFieldFilter = { fieldFilter: { field: FirestoreField; op: FirestoreOperator; value: FirestoreValue } };

interface FirestoreQuery {
  from: { collectionId: string }[];
  where?: FirestoreFieldFilter | { compositeFilter: { op: "AND"; filters: FirestoreFieldFilter[] } };
  select?: { fields: FirestoreField[] };
  orderBy?: { field: FirestoreField; direction: "ASCENDING" | "DESCENDING" }[];
  limit?: number;
  startAt?: { values: VocabularyCursor; before: boolean };
}

type FirestoreErrorResponse = { error?: { message?: string; status?: string } };
type StoredVocabularyEntry = VocabularyEntry & { lookupKey: string };
type StoredVocabularyExample = VocabularyExample & { entryId: string };
type VocabularyRecord = { document: FirestoreDocument; entry: StoredVocabularyEntry };

class FirestoreWriteError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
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

const translationCache = new Map<string, string>();
const pendingTranslations = new Map<string, Promise<string>>();
const MYMEMORY_EMAIL = "grozerthebest@gmail.com";

const FIREBASE_AUTH_KEY = "firebaseAuth";
let accountDeletionPending = false;
const VOCABULARY_TERMS = "vocabularyTerms";
const VOCABULARY_KEYS = "vocabularyKeys";
const VOCABULARY_EXAMPLES = "vocabularyExamples";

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
    const current = (await chrome.storage.session.get(FIREBASE_AUTH_KEY))[FIREBASE_AUTH_KEY] as FirebaseSession | undefined;
    if (current?.uid !== auth.uid || data.user_id !== auth.uid) throw new Error("The signed-in Firebase account changed.");
    auth = { ...auth, idToken: data.id_token, refreshToken: data.refresh_token, uid: data.user_id, expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000 };
    await chrome.storage.session.set({ [FIREBASE_AUTH_KEY]: auth });
  }
  return { config, auth };
}

async function firebaseDeleteAccount(uid: string) {
  if (accountDeletionPending) throw new Error("Account deletion is already in progress.");
  accountDeletionPending = true;
  try {
    const { config, auth } = await firebaseToken();
    if (auth.uid !== uid) throw new Error("The signed-in account changed. Open the account deletion dialog again.");
    const origin = config.useEmulators ? config.firestoreEmulatorUrl : "https://firestore.googleapis.com";
    await deleteGlangAccount({
      uid: auth.uid,
      idToken: auth.idToken,
      documentsUrl: origin + "/v1/projects/" + config.projectId + "/databases/(default)/documents",
      deleteAccountUrl: identityToolkitUrl(config, "accounts:delete"),
      request: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(20000) }),
    });
    const current = (await chrome.storage.session.get(FIREBASE_AUTH_KEY))[FIREBASE_AUTH_KEY] as FirebaseSession | undefined;
    if (current?.uid === auth.uid) await chrome.storage.session.remove(FIREBASE_AUTH_KEY);
    return { deleted: true };
  } finally {
    accountDeletionPending = false;
  }
}

async function firestoreRequest(
  pathForUser: (encodedUid: string, root: string) => string,
  optionsForUser: RequestInit | ((uid: string, root: string) => RequestInit) = {},
) {
  const { config, auth } = await firebaseToken();
  const firestoreBaseUrl = config.useEmulators ? config.firestoreEmulatorUrl + "/v1" : "https://firestore.googleapis.com/v1";
  const root = "projects/" + config.projectId + "/databases/(default)/documents";
  const url = firestoreBaseUrl + "/" + root + pathForUser(encodeURIComponent(auth.uid), root);
  const options = typeof optionsForUser === "function" ? optionsForUser(auth.uid, root) : optionsForUser;
  let response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + auth.idToken, ...(options.headers || {}) } });
  if (response.status === 401) {
    const refreshed = await firebaseToken(true);
    if (refreshed.auth.uid !== auth.uid) throw new Error("The signed-in Firebase account changed.");
    response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + refreshed.auth.idToken, ...(options.headers || {}) } });
  }
  return response;
}

function firestoreText(doc: FirestoreDocument, field: string, type: "stringValue" | "timestampValue" = "stringValue") {
  const value = doc.fields[field]?.[type];
  if (value === undefined) throw new Error(`Firestore returned an invalid ${field} field.`);
  return value;
}

function entryFromDocument(doc: FirestoreDocument): StoredVocabularyEntry {
  return {
    id: documentId(doc),
    term: firestoreText(doc, "term"),
    sourceLanguage: firestoreText(doc, "sourceLanguage"),
    lookupKey: firestoreText(doc, "lookupKey"),
    createdAtUtc: firestoreText(doc, "createdAt", "timestampValue"),
  };
}

function exampleFromDocument(doc: FirestoreDocument): StoredVocabularyExample {
  const { videoTimeSeconds } = doc.fields;
  return {
    id: documentId(doc),
    entryId: firestoreText(doc, "entryId"),
    translation: firestoreText(doc, "translation"),
    context: firestoreText(doc, "context"),
    pageTitle: firestoreText(doc, "pageTitle"),
    url: firestoreText(doc, "url"),
    videoTimeSeconds: Number(videoTimeSeconds.doubleValue ?? videoTimeSeconds.integerValue),
    savedAtUtc: firestoreText(doc, "savedAt", "timestampValue"),
  };
}

function documentId(document: FirestoreDocument) {
  return document.name.slice(document.name.lastIndexOf("/") + 1);
}

function documentOwner(document: FirestoreDocument) {
  return document.name.split("/").slice(0, -2).join("/");
}

// Firestore omits trailing fractional zeros in REST timestamps.
function timestampSortKey(value: string) {
  return value.slice(0, 19) + value.slice(20, -1).padEnd(9, "0");
}

function compareVocabularyExamples(a: Pick<VocabularyExample, "id" | "savedAtUtc">, b: Pick<VocabularyExample, "id" | "savedAtUtc">) {
  return timestampSortKey(b.savedAtUtc).localeCompare(timestampSortKey(a.savedAtUtc)) || a.id.localeCompare(b.id);
}

async function readFirestoreResponse<T>(response: Response, message: string): Promise<T> {
  if (response.ok) return response.json();
  const { error }: FirestoreErrorResponse = await response.json();
  throw new Error(error?.message || message);
}

async function vocabularyOwner() {
  const { config, auth } = await firebaseToken();
  return `projects/${config.projectId}/databases/(default)/documents/users/${auth.uid}`;
}

async function readVocabularyDocument(collection: string, id: string, expectedOwner?: string) {
  const response = await firestoreRequest((uid, root) => {
    if (expectedOwner && expectedOwner !== `${root}/users/${decodeURIComponent(uid)}`) {
      throw new Error("The signed-in Firebase account changed.");
    }
    return `/users/${uid}/${collection}/${encodeURIComponent(id)}`;
  });
  if (response.status === 404) return null;
  return readFirestoreResponse<FirestoreDocument>(response, "Could not load vocabulary from Firestore.");
}

async function readVocabulary(id: string, owner?: string): Promise<VocabularyRecord | null> {
  const document = await readVocabularyDocument(VOCABULARY_TERMS, id, owner);
  return document ? { document, entry: entryFromDocument(document) } : null;
}

function vocabularyLookupKey(term: string, language: string) {
  const bytes = new TextEncoder().encode(language + ":" + term.trim().toLowerCase());
  let binary = "";
  bytes.forEach((value) => binary += String.fromCharCode(value));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function createVocabularyDocument(name: string, fields: FirestoreFields, timeFields: string[] = []): FirestoreWrite {
  return {
    update: { name, fields },
    currentDocument: { exists: false },
    updateTransforms: timeFields.map((fieldPath) => ({ fieldPath, setToServerValue: "REQUEST_TIME" })),
  };
}

function updateVocabularyDocument(document: FirestoreDocument, fields: FirestoreFields, timeFields: string[] = []): FirestoreWrite {
  const fieldPaths = Object.keys(fields);
  const fieldTransforms: FirestoreTimeTransform[] = timeFields.map((fieldPath) => ({ fieldPath, setToServerValue: "REQUEST_TIME" }));
  const currentDocument = { updateTime: document.updateTime };
  if (!fieldPaths.length) return { transform: { document: document.name, fieldTransforms }, currentDocument };
  return {
    update: { name: document.name, fields },
    updateMask: { fieldPaths },
    currentDocument,
    updateTransforms: fieldTransforms,
  };
}

async function commitVocabulary(owner: string, writes: FirestoreWrite[]) {
  const response = await firestoreRequest(() => ":commit", (uid, root) => {
    if (owner !== `${root}/users/${uid}`) throw new Error("The signed-in Firebase account changed.");
    return { method: "POST", body: JSON.stringify({ writes }) };
  });
  if (response.ok) return;
  const { error }: FirestoreErrorResponse = await response.json();
  throw new FirestoreWriteError(error?.message || "Could not save changes to Firestore.", error?.status);
}

async function runVocabularyQuery(structuredQuery: FirestoreQuery, expectedOwner?: string) {
  const response = await firestoreRequest((uid, root) => {
    if (expectedOwner && expectedOwner !== `${root}/users/${decodeURIComponent(uid)}`) {
      throw new Error("The signed-in Firebase account changed.");
    }
    return `/users/${uid}:runQuery`;
  }, {
    method: "POST",
    body: JSON.stringify({ structuredQuery }),
  });
  const data = await readFirestoreResponse<{ document?: FirestoreDocument }[]>(response, "Could not load vocabulary from Firestore.");
  return data.flatMap(({ document }) => document ? [document] : []);
}

function fieldFilter(fieldPath: string, op: FirestoreOperator, value: FirestoreValue): FirestoreFieldFilter {
  return { fieldFilter: { field: { fieldPath }, op, value } };
}

function andFilters(filters: FirestoreFieldFilter[]): NonNullable<FirestoreQuery["where"]> {
  return filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } };
}

function queryExampleDocuments(
  owner: string,
  ids: string[],
  { url, limit, fields }: { url?: string; limit?: number; fields?: string[] } = {},
) {
  const filters = [ids.length === 1 ? fieldFilter("entryId", "EQUAL", { stringValue: ids[0] })
    : fieldFilter("entryId", "IN", { arrayValue: { values: ids.map((stringValue) => ({ stringValue })) } })];
  // Firestore indexes only the first 1,500 bytes. Callers compare full URLs.
  if (url && new TextEncoder().encode(url).length <= 1500) filters.push(fieldFilter("url", "EQUAL", { stringValue: url }));
  return runVocabularyQuery({
    from: [{ collectionId: VOCABULARY_EXAMPLES }],
    where: andFilters(filters),
    ...(fields ? { select: { fields: fields.map((fieldPath) => ({ fieldPath })) } } : {}),
    ...(limit ? { limit } : {}),
  }, owner);
}

function splitTranslationText(text: string) {
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let chunk = "";
  let bytes = 0;
  for (const word of text.match(/\S+\s*/gu) ?? []) {
    const wordBytes = encoder.encode(word).length;
    if (chunk && bytes + wordBytes > 500) {
      chunks.push(chunk.trim());
      chunk = "";
      bytes = 0;
    }
    // Keep words intact where possible and never split a Unicode code point.
    for (const part of wordBytes > 500 ? [...word] : [word]) {
      const size = encoder.encode(part).length;
      if (bytes + size > 500) {
        chunks.push(chunk.trim());
        chunk = "";
        bytes = 0;
      }
      chunk += part;
      bytes += size;
    }
  }
  if (chunk.trim()) chunks.push(chunk.trim());
  return chunks.filter(Boolean);
}

async function requestTranslation(text: string, source: string, target: string) {
  const params = new URLSearchParams({ q: text, langpair: source + "|" + target, de: MYMEMORY_EMAIL });
  const response = await fetch("https://api.mymemory.translated.net/get?" + params, {
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 429) throw new Error("MyMemory is rate limiting translations. Try again later.");
  if (!response.ok) throw new Error("MyMemory returned HTTP " + response.status);
  const data = await response.json();
  if (data?.quotaFinished || /free translations for today/i.test(data?.responseDetails || "")) {
    throw new Error("MyMemory’s daily translation quota is exhausted. Try again after it resets.");
  }
  if (data?.responseStatus && Number(data.responseStatus) !== 200) {
    throw new Error(data.responseDetails || "MyMemory could not translate this text.");
  }
  const result = data?.responseData?.translatedText;
  if (typeof result !== "string" || !result.trim()) throw new Error("MyMemory returned no translation.");
  return result.trim();
}

async function translate(text: string, source: string, target: string) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Enter text to translate.");
  text = text.trim();
  if (source === target) return text;
  const key = JSON.stringify([source, target, text]);
  const cached = translationCache.get(key);
  if (cached !== undefined) return cached;
  const pending = pendingTranslations.get(key);
  if (pending) return pending;
  const request = (async () => {
    const results: string[] = [];
    for (const chunk of splitTranslationText(text)) results.push(await requestTranslation(chunk, source, target));
    const result = results.join(" ");
    if (translationCache.size >= 6000) translationCache.delete(translationCache.keys().next().value!);
    translationCache.set(key, result);
    return result;
  })().finally(() => pendingTranslations.delete(key));
  pendingTranslations.set(key, request);
  return request;
}

const termInfoCache = new Map<string, TermInfo>();

async function getTermInfo(term: string): Promise<TermInfo> {
  const key = term.toLowerCase();
  const cached = termInfoCache.get(key);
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
    if (termInfoCache.size >= 600) termInfoCache.delete(termInfoCache.keys().next().value!);
    termInfoCache.set(key, info);
    return info;
  } catch (e) {
    const info = { pronunciation: "", audio: "", meanings: [] };
    termInfoCache.set(key, info);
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

function requiredTranslation(value: unknown) {
  const translation = typeof value === "string" ? value.trim() : "";
  if (!translation) throw new Error("Translation is required.");
  return translation.slice(0, 500);
}

async function saveVocabularyTerm(msg: BackgroundRequest<"saveVocabularyTerm">, sender: chrome.runtime.MessageSender): Promise<VocabularyMatch> {
  const term = String(msg.term || "").trim();
  if (!term || term.length > 100) throw new Error("Term must be 1–100 characters.");
  const translation = requiredTranslation(msg.translation);
  const sourceLanguage = isVocabularyLanguage(msg.sourceLanguage) ? msg.sourceLanguage : "en";
  const owner = await vocabularyOwner();
  const lookupKey = vocabularyLookupKey(term, sourceLanguage);
  const url = (sender.tab && sender.tab.url) || msg.pageUrl || "";
  let normalizedUrl;
  try {
    normalizedUrl = new URL(url);
    if (!["http:", "https:"].includes(normalizedUrl.protocol)) throw new Error();
  } catch { throw new Error("Source page must use a valid HTTP or HTTPS address."); }
  const seconds = Number(msg.videoTimeSeconds);
  const currentTime = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const example = {
    id: crypto.randomUUID(),
    translation,
    context: String(msg.context || "").trim().slice(0, 1000),
    pageTitle: String((sender.tab && sender.tab.title) || msg.pageTitle || "").trim().slice(0, 300),
    url: normalizedUrl.href,
    videoTimeSeconds: currentTime,
  };
  if (example.url.length > 2048) throw new Error("Source page URL must be at most 2048 characters.");
  for (let attempt = 0; ; attempt++) {
    const keyDocument = await readVocabularyDocument(VOCABULARY_KEYS, lookupKey, owner);
    const existing = keyDocument ? await readVocabulary(firestoreText(keyDocument, "entryId"), owner) : null;
    const id = existing?.entry.id || crypto.randomUUID();
    const documents = existing ? await queryExampleDocuments(owner, [id], { url: example.url }) : [];
    const matching = documents.map(exampleFromDocument)
      .find((item) => item.url === example.url && Math.abs(item.videoTimeSeconds - currentTime) < 1);
    if (matching) return { alreadySaved: true, id, exampleId: matching.id };
    const termWrite = existing
      ? updateVocabularyDocument(existing.document, {}, ["updatedAt"])
      : createVocabularyDocument(`${owner}/${VOCABULARY_TERMS}/${id}`, {
        term: { stringValue: term },
        sourceLanguage: { stringValue: sourceLanguage },
        lookupKey: { stringValue: lookupKey },
      }, ["createdAt", "updatedAt"]);
    const exampleFields = {
      entryId: { stringValue: id },
      url: { stringValue: example.url },
      translation: { stringValue: example.translation },
      context: { stringValue: example.context },
      pageTitle: { stringValue: example.pageTitle },
      videoTimeSeconds: { doubleValue: currentTime },
    };
    const writes = [
      termWrite,
      createVocabularyDocument(`${owner}/${VOCABULARY_EXAMPLES}/${example.id}`, exampleFields, ["savedAt"]),
    ];
    if (!existing) writes.push(createVocabularyDocument(`${owner}/${VOCABULARY_KEYS}/${lookupKey}`, {
      entryId: { stringValue: id },
    }));
    try {
      await commitVocabularyChange(owner, id, writes);
      return { alreadySaved: false, id, exampleId: example.id };
    } catch (error) {
      if (attempt >= 2 || !isVocabularyWriteConflict(error)) throw error;
    }
  }
}

async function findVocabularyExample(msg: BackgroundRequest<"findVocabularyExample">, sender: chrome.runtime.MessageSender): Promise<VocabularyMatch> {
  const url = (sender.tab && sender.tab.url) || msg.pageUrl;
  try {
    const key = vocabularyLookupKey(String(msg.term || ""), isVocabularyLanguage(msg.sourceLanguage) ? msg.sourceLanguage : "en");
    const lookup = await readVocabularyDocument(VOCABULARY_KEYS, key);
    if (!lookup) return { alreadySaved: false, id: null, exampleId: null };
    const id = firestoreText(lookup, "entryId");
    const currentTime = Number(msg.videoTimeSeconds);
    const normalizedUrl = new URL(url).href;
    const documents = await queryExampleDocuments(documentOwner(lookup), [id], { url: normalizedUrl });
    const example = documents.map(exampleFromDocument)
      .find((item) => item.url === normalizedUrl && Math.abs(item.videoTimeSeconds - Math.max(0, currentTime)) < 1);
    return { alreadySaved: !!example, id, exampleId: example?.id || null };
  } catch (e) {
    return { alreadySaved: false, id: null, exampleId: null, error: e instanceof Error ? e.message : undefined };
  }
}

async function updateVocabularyEntry(id: string, update: BackgroundRequest<"updateVocabulary">["update"]) {
  const existing = await readVocabulary(id);
  if (!existing) throw new Error("Vocabulary entry not found.");
  const { entry, document } = existing;
  const term = typeof update.term === "string" ? update.term.trim() : entry.term;
  if (!term || term.length > 100) throw new Error("Term must be 1–100 characters.");
  if (term === entry.term && !update.example) return entry;
  const lookupKey = vocabularyLookupKey(term, entry.sourceLanguage);
  const owner = documentOwner(document);
  const writes = [updateVocabularyDocument(document, {
    term: { stringValue: term },
    lookupKey: { stringValue: lookupKey },
  }, ["updatedAt"])];
  if (lookupKey !== entry.lookupKey) {
    writes.push(
      createVocabularyDocument(`${owner}/${VOCABULARY_KEYS}/${lookupKey}`, {
        entryId: { stringValue: id },
      }),
      { delete: `${owner}/${VOCABULARY_KEYS}/${entry.lookupKey}` },
    );
  }
  if (update.example) {
    const exampleDocument = await readVocabularyDocument(VOCABULARY_EXAMPLES, update.example.id, owner);
    if (!exampleDocument || firestoreText(exampleDocument, "entryId") !== id) {
      throw new Error("Example not found.");
    }
    writes.push(updatedVocabularyExample(exampleDocument, update.example).write);
  }
  try {
    await commitVocabularyChange(owner, id, writes);
  } catch (error) {
    if (error instanceof FirestoreWriteError && error.code === "ALREADY_EXISTS") throw new Error("That vocabulary term already exists.");
    throw error;
  }
  return { ...entry, term, lookupKey };
}

function updatedVocabularyExample(document: FirestoreDocument, update: VocabularyExampleUpdate) {
  const example = exampleFromDocument(document);
  if (update.translation !== undefined) example.translation = requiredTranslation(update.translation);
  if (typeof update.context === "string") example.context = update.context.trim().slice(0, 1000);
  if (typeof update.pageTitle === "string") example.pageTitle = update.pageTitle.trim().slice(0, 300);
  if (typeof update.url === "string") {
    let url: URL;
    try {
      url = new URL(update.url.trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
    } catch {
      throw new Error("Enter a valid HTTP or HTTPS source URL.");
    }
    if (url.href.length > 2048) throw new Error("Source URL must be at most 2048 characters.");
    example.url = url.href;
  }
  if (update.videoTimeSeconds !== undefined) {
    const time = update.videoTimeSeconds;
    if (!Number.isFinite(time) || time < 0 || time > Number.MAX_SAFE_INTEGER) {
      throw new Error("Enter a valid video time.");
    }
    example.videoTimeSeconds = time;
  }
  const write = updateVocabularyDocument(document, {
    translation: { stringValue: example.translation },
    context: { stringValue: example.context },
    pageTitle: { stringValue: example.pageTitle },
    url: { stringValue: example.url },
    videoTimeSeconds: { doubleValue: example.videoTimeSeconds },
  });
  return { example, write };
}

async function updateVocabularyExample(id: string, exampleId: string, update: VocabularyExampleUpdate) {
  const [existing, document] = await Promise.all([
    readVocabulary(id), readVocabularyDocument(VOCABULARY_EXAMPLES, exampleId),
  ]);
  if (!existing || !document || firestoreText(document, "entryId") !== id || documentOwner(document) !== documentOwner(existing.document)) {
    throw new Error("Example not found.");
  }
  const { example, write } = updatedVocabularyExample(document, update);
  await commitVocabularyChange(documentOwner(document), id, [
    updateVocabularyDocument(existing.document, {}, ["updatedAt"]),
    write,
  ]);
  return example;
}

async function deleteVocabularyExample(id: string | null, exampleId: string) {
  if (!id) return { removed: false };
  const [existing, document] = await Promise.all([
    readVocabulary(id), readVocabularyDocument(VOCABULARY_EXAMPLES, exampleId),
  ]);
  if (!existing || !document || firestoreText(document, "entryId") !== id || documentOwner(document) !== documentOwner(existing.document)) {
    return { removed: false };
  }
  const owner = documentOwner(document);
  const remaining = await queryExampleDocuments(owner, [id], { limit: 2 });
  const writes = remaining.length > 1
    ? [updateVocabularyDocument(existing.document, {}, ["updatedAt"])]
    : removeVocabularyWrites(existing);
  writes.push({ delete: document.name, currentDocument: { updateTime: document.updateTime } });
  await commitVocabularyChange(owner, id, writes);
  return { removed: true };
}

function removeVocabularyWrites({ entry, document }: VocabularyRecord): FirestoreWrite[] {
  const owner = documentOwner(document);
  return [
    { delete: document.name, currentDocument: { updateTime: document.updateTime } },
    { delete: `${owner}/${VOCABULARY_KEYS}/${entry.lookupKey}` },
  ];
}

async function deleteVocabulary(id: string) {
  const existing = await readVocabulary(id);
  if (!existing) return { removed: false };
  await commitVocabularyChange(documentOwner(existing.document), id, removeVocabularyWrites(existing));
  return { removed: true };
}

async function vocabularyIndexKey(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function listVocabularyPageTitles(sourceLanguage: string, cursor: VocabularyCursor | null): Promise<VocabularyPageTitles> {
  const language = isVocabularyLanguage(sourceLanguage) ? sourceLanguage : "en";
  const owner = await vocabularyOwner();
  await finishPendingVocabularyIndex(owner);
  const pageSize = 100;
  const documents = await runVocabularyQuery({
    from: [{ collectionId: VOCABULARY_PAGE_TITLES }],
    where: fieldFilter("sourceLanguage", "EQUAL", { stringValue: language }),
    orderBy: ["sortTitle", "__name__"].map((fieldPath) => ({ field: { fieldPath }, direction: "ASCENDING" })),
    select: { fields: [{ fieldPath: "pageTitle" }, { fieldPath: "sortTitle" }] },
    limit: pageSize + 1,
    ...(cursor ? { startAt: { values: cursor, before: false } } : {}),
  }, owner);
  const page = documents.slice(0, pageSize);
  const last = page[page.length - 1];
  return {
    items: page.map((doc) => firestoreText(doc, "pageTitle")),
    nextCursor: documents.length > pageSize
      ? [{ stringValue: firestoreText(last, "sortTitle") }, { referenceValue: last.name }]
      : null,
  };
}

async function queryVocabulary(params: VocabularyQuery): Promise<VocabularyPage> {
  const language = isVocabularyLanguage(params.sourceLanguage) ? params.sourceLanguage : "en";
  const term = normalizeVocabularySearch(params.search || "");
  const pageTitle = normalizeVocabularySearch(params.pageTitle || "");
  const sort = params.sort === "term" || params.sort === "translation" ? params.sort : "createdAt";
  const direction = params.direction === "asc" ? "ASCENDING" : "DESCENDING";
  const [scope, prefix] = await Promise.all([vocabularyIndexKey(language + ":" + pageTitle), vocabularyIndexKey(term)]);
  const pageSize = 50;
  const structuredQuery: FirestoreQuery = {
    from: [{ collectionId: VOCABULARY_INDEX }],
    where: andFilters([
      fieldFilter("scope", "EQUAL", { stringValue: scope }),
      fieldFilter("prefixes", "ARRAY_CONTAINS", { stringValue: prefix }),
    ]),
    select: { fields: ["entryId", sort].map((fieldPath) => ({ fieldPath })) },
    orderBy: [sort, "__name__"].map((fieldPath) => ({ field: { fieldPath }, direction })),
    limit: pageSize + 1,
  };
  if (params.cursor) structuredQuery.startAt = { values: params.cursor, before: false };
  const owner = await vocabularyOwner();
  await finishPendingVocabularyIndex(owner);
  const documents = await runVocabularyQuery(structuredQuery, owner);
  const page = documents.slice(0, pageSize);
  if (!page.length) return { items: [], nextCursor: null };

  const entryIds = page.map((document) => firestoreText(document, "entryId"));
  const ownerPath = documentOwner(page[0]);
  const entries = await firestoreRequest((uid, root) => {
    if (ownerPath !== `${root}/users/${decodeURIComponent(uid)}`) {
      throw new Error("The signed-in Firebase account changed.");
    }
    return ":batchGet";
  }, {
    method: "POST",
    body: JSON.stringify({ documents: entryIds.map((id) => `${ownerPath}/${VOCABULARY_TERMS}/${id}`) }),
  });
  const records = await readFirestoreResponse<{ found?: FirestoreDocument }[]>(entries, "Could not load vocabulary entries from Firestore.");
  const byId = new Map<string, VocabularyListItem>();
  for (const { found } of records) {
    if (!found) continue; // A term may have just been deleted while its index is updating.
    const entry = entryFromDocument(found);
    byId.set(entry.id, { ...entry, examples: [], exampleCount: 0, latestExample: null, lastSavedAtUtc: entry.createdAtUtc });
  }
  const foundIds = [...byId.keys()];
  const chunks: string[][] = [];
  for (let offset = 0; offset < foundIds.length; offset += 30) chunks.push(foundIds.slice(offset, offset + 30));
  const examplePages = await Promise.all(chunks.map((ids) => queryExampleDocuments(ownerPath, ids)));
  for (const document of examplePages.flat()) {
    const example = exampleFromDocument(document);
    byId.get(example.entryId)?.examples.push(example);
  }
  for (const entry of byId.values()) {
    entry.examples.sort(compareVocabularyExamples);
    entry.exampleCount = entry.examples.length;
    entry.latestExample = entry.examples[0] || null;
    entry.lastSavedAtUtc = entry.latestExample?.savedAtUtc || entry.createdAtUtc;
  }
  const items = entryIds.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  const last = page[page.length - 1];
  const nextCursor: VocabularyCursor | null = documents.length > pageSize ? [
    sort === "createdAt" ? { timestampValue: firestoreText(last, sort, "timestampValue") } : { stringValue: firestoreText(last, sort) },
    { referenceValue: last.name },
  ] : null;
  return { items, nextCursor };
}

if (canToggleTranscript) {
  chrome.sidePanel.onOpened.addListener(({ windowId }) => {
    void chrome.storage.session.set({ [transcriptPanelKey(windowId)]: true });
  });
  chrome.sidePanel.onClosed.addListener(({ windowId }) => {
    void chrome.storage.session.remove(transcriptPanelKey(windowId));
  });
  chrome.windows.onRemoved.addListener((windowId) => {
    void chrome.storage.session.remove(transcriptPanelKey(windowId));
  });
}

async function navigateTabSubtitle(tabId: number, action: SubtitleNavigation) {
  const message: FrameMessage = { type: "navigateSubtitle", action };
  const send = (frameId: number) => chrome.tabs.sendMessage(tabId, message, { frameId }).then((handled) => handled === true, () => false);
  if (await send(0)) return;

  const reports = await chrome.storage.session.get(null);
  const frames = new Set<number>();
  for (const [key, report] of Object.entries(reports)) {
    if (!key.startsWith(`subs:${tabId}:`)) continue;
    const frameId = (report as FrameSubtitles).frameId;
    if (frameId) frames.add(frameId);
  }
  for (const frameId of frames) {
    if (await send(frameId)) return;
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "open-transcript" && tab?.windowId !== undefined && typeof chrome.sidePanel?.open === "function") {
    void toggleTranscriptPanel(tab.windowId).catch((error) => {
      console.warn("Could not toggle the transcript side panel", error);
    });
  } else if (tab?.id !== undefined && (command === "previous-subtitle" || command === "replay-subtitle" || command === "next-subtitle")) {
    void navigateTabSubtitle(tab.id, command).catch((error) => {
      console.warn("Could not navigate subtitles", error);
    });
  }
});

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
    const source = isVocabularyLanguage(msg.source) ? msg.source : "en";
    const target = isVocabularyLanguage(msg.target) ? msg.target : "uk";
    job = translate(msg.text, source, target).then((result) => ({ result }));
  }
  else if (msg.type === "termInfo") job = getTermInfo(msg.term).then((info) => ({ info }));
  else if (msg.type === "firebaseDeleteAccount") {
    if (sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL("saved.html")) return;
    job = firebaseDeleteAccount(msg.uid);
  }
  else if (accountDeletionPending && ["firebaseSignIn", "firebaseLocalSignIn", "firebaseSignOut"].includes(msg.type)) {
    job = Promise.reject(new Error("Account deletion is in progress."));
  }
  else if (msg.type === "firebaseSignIn") job = firebaseSignIn(msg.googleIdToken);
  else if (msg.type === "firebaseOAuthConfig") job = Promise.resolve({ googleClientId: FIREBASE_CONFIG.googleClientId, useEmulators: !!FIREBASE_CONFIG.useEmulators });
  else if (msg.type === "firebaseLocalSignIn") job = firebaseLocalSignIn(msg.email, msg.password, !!msg.createAccount);
  else if (msg.type === "firebaseSignOut") job = chrome.storage.session.remove(FIREBASE_AUTH_KEY).then(() => ({ signedOut: true }));
  else if (msg.type === "firebaseSession") job = chrome.storage.session.get(FIREBASE_AUTH_KEY).then((data) => {
    const auth = data[FIREBASE_AUTH_KEY] as FirebaseSession | undefined;
    return { user: auth ? { uid: auth.uid, email: auth.email } : null };
  });
  else if (msg.type === "listVocabulary") job = queryVocabulary(msg.params || {});
  else if (msg.type === "listVocabularyPageTitles") job = listVocabularyPageTitles(msg.sourceLanguage, msg.cursor);
  else if (msg.type === "updateVocabulary") job = updateVocabularyEntry(msg.id, msg.update).then((entry) => ({ entry }));
  else if (msg.type === "updateVocabularyExample") job = updateVocabularyExample(msg.entryId, msg.exampleId, msg.update).then((example) => ({ example }));
  else if (msg.type === "deleteVocabularyExample") job = deleteVocabularyExample(msg.entryId, msg.exampleId);
  else if (msg.type === "deleteVocabulary") job = deleteVocabulary(msg.id);
  else if (msg.type === "findVocabularyExample") job = findVocabularyExample(msg, sender).then((result) => result);
  else if (msg.type === "openVocabulary") {
    const url = chrome.runtime.getURL("saved.html") + "?search=" + encodeURIComponent(msg.term || "") +
      "&sourceLanguage=" + encodeURIComponent(msg.sourceLanguage || "en");
    chrome.tabs.create({ url });
    sendResponse({ ok: true });
    return;
  }
  else if (msg.type === "saveVocabularyTerm") job = saveVocabularyTerm(msg, sender);
  else if (msg.type === "fetchText") job = fetchText(msg.url).then((text) => ({ text }));
  else return;
  job
    .then((r) => sendResponse({ ok: true, ...r }))
    .catch((err) => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
  return true;
});
