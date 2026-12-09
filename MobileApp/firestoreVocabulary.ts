import { randomUUID } from "expo-crypto";
import { FirebaseError, firebaseRequest } from "./firebaseAuth";
import type { FirebaseAuth } from "./firebaseAuth";
import { config, firestoreOrigin } from "./vocabularyConfig";
import { editFields, searchVocabulary, sourceAddress, summarize, validateTerm, vocabularyDocumentId } from "./vocabulary";
import type { Entry, Occurrence, VocabularyStore } from "./vocabulary";

type Document = {
  name: string;
  updateTime: string;
  fields?: { data?: { stringValue?: string } };
};
type Write = {
  update?: Pick<Document, "name" | "fields">;
  delete?: string;
  updateMask?: { fieldPaths: string[] };
  currentDocument: { exists: false } | { updateTime: string };
};

function decode(document: Document): Entry | null {
  const value = document.fields?.data?.stringValue;
  if (!value) return null;
  try {
    const entry: Entry = JSON.parse(value);
    return typeof entry?.word === "string" && typeof entry.sourceLanguage === "string" && Array.isArray(entry.occurrences)
      ? { ...entry, id: decodeURIComponent(document.name.slice(document.name.lastIndexOf("/") + 1)) }
      : null;
  } catch {
    return null;
  }
}

export function firestoreVocabulary(auth: FirebaseAuth, uid: string): VocabularyStore {
  const root = `projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents`;
  const base = `${firestoreOrigin}/v1/${root}`;
  let cachedList: { entries: Promise<Entry[]>; expires: number } | null = null;

  function request<T>(path: (collection: string) => string, writes?: Write[]) {
    return auth.authorize((token, uid) => firebaseRequest<T>(base + path(collection(uid)), {
      method: writes ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: writes ? JSON.stringify({ writes }) : undefined,
    }));
  }

  function collection(uid: string) {
    return `/users/${encodeURIComponent(uid)}/vocabulary`;
  }

  async function loadAll() {
    const entries: Entry[] = [];
    let pageToken = "";
    do {
      const params = new URLSearchParams({ pageSize: "1000" });
      if (pageToken) params.set("pageToken", pageToken);
      const result = await request<{ documents?: Document[]; nextPageToken?: string }>((path) => path + "?" + params);
      for (const document of result.documents ?? []) {
        const entry = decode(document);
        if (entry) entries.push(entry);
      }
      pageToken = result.nextPageToken || "";
    } while (pageToken);
    return entries;
  }

  async function read(id: Entry["id"]) {
    const document = await request<Document>((path) => path + "/" + encodeURIComponent(id));
    const entry = decode(document);
    if (!entry) throw new Error("The Firestore vocabulary record could not be read.");
    return { document, entry };
  }

  async function commit(writes: Write[]) {
    try {
      await request(() => ":commit", writes);
    } finally {
      cachedList = null;
    }
  }

  function writeEntry(entry: Entry, name: string, updateTime?: string): Write {
    const { id, word, sourceLanguage, occurrences, lastSavedAtUtc } = summarize(entry);
    return {
      update: {
        name,
        fields: { data: { stringValue: JSON.stringify({ ...entry, id, word, sourceLanguage, occurrences, lastSavedAtUtc }) } },
      },
      updateMask: updateTime ? { fieldPaths: ["data"] } : undefined,
      currentDocument: updateTime ? { updateTime } : { exists: false },
    };
  }

  const remove = (document: Document): Write => ({
    delete: document.name,
    currentDocument: { updateTime: document.updateTime },
  });

  function changeOccurrence(entry: Entry, occurrenceId: Occurrence["id"], change: (item: Occurrence) => Occurrence) {
    if (!entry.occurrences.some((item) => item.id === occurrenceId)) throw new Error("This occurrence no longer exists.");
    return entry.occurrences.map((item) => item.id === occurrenceId ? change(item) : item);
  }

  return {
    async list(query, refresh) {
      if (refresh || !cachedList || cachedList.expires <= Date.now()) {
        const entries = loadAll().catch((error) => {
          if (cachedList?.entries === entries) cachedList = null;
          throw error;
        });
        cachedList = { entries, expires: Date.now() + 30000 };
      }
      return searchVocabulary(await cachedList.entries, query);
    },
    async addOccurrence(input) {
      const word = validateTerm(input.word);
      const id = vocabularyDocumentId(word, input.sourceLanguage);
      const newOccurrence = editFields({
        id: randomUUID(),
        url: sourceAddress(input.url)?.href ?? "",
        videoTimeSeconds: input.videoTimeSeconds,
        pageTitle: input.pageTitle.trim().slice(0, 300),
        savedAtUtc: new Date().toISOString(),
        translation: null,
        context: null,
      }, input);
      for (let attempt = 0; ; attempt++) {
        const existing = await read(id).catch((error) => {
          if (error instanceof FirebaseError && error.status === 404) return null;
          throw error;
        });
        if (existing?.entry.occurrences.some((item) => {
          const sameTime = Math.abs(item.videoTimeSeconds - newOccurrence.videoTimeSeconds) < 1;
          if (newOccurrence.url || item.url) return !!newOccurrence.url && item.url === newOccurrence.url && sameTime;
          return sameTime && item.pageTitle === newOccurrence.pageTitle && item.translation === newOccurrence.translation && item.context === newOccurrence.context;
        })) {
          return { alreadySaved: true };
        }
        const entry = existing?.entry ?? { id, userId: uid, word, sourceLanguage: input.sourceLanguage, occurrences: [], lastSavedAtUtc: newOccurrence.savedAtUtc };
        const next = { ...entry, occurrences: [newOccurrence, ...entry.occurrences] };
        const name = existing?.document.name ?? root + collection(uid) + "/" + id;
        try {
          await commit([writeEntry(next, name, existing?.document.updateTime)]);
          return { alreadySaved: false };
        } catch (error) {
          const concurrentEdit = error instanceof FirebaseError && ["ALREADY_EXISTS", "FAILED_PRECONDITION", "ABORTED"].includes(error.code);
          if (!concurrentEdit || attempt >= 2) throw error;
        }
      }
    },
    async updateWord(id, input, latest) {
      const word = validateTerm(input);
      const { document, entry } = await read(id);
      const newId = vocabularyDocumentId(word, entry.sourceLanguage);
      const occurrences = latest
        ? changeOccurrence(entry, latest.id, (item) => editFields(item, {
            translation: latest.translation ?? "",
            context: latest.context ?? "",
            pageTitle: latest.pageTitle ?? "",
            url: latest.url ?? "",
            videoTimeSeconds: latest.videoTimeSeconds,
          }))
        : entry.occurrences;
      const next = { ...entry, id: newId, word, occurrences };
      if (newId === id) {
        await commit([writeEntry(next, document.name, document.updateTime)]);
      } else {
        const name = document.name.slice(0, document.name.lastIndexOf("/") + 1) + newId;
        try {
          await commit([writeEntry(next, name), remove(document)]);
        } catch (error) {
          if (error instanceof FirebaseError && error.code === "ALREADY_EXISTS") {
            throw new Error("That vocabulary term already exists.");
          }
          throw error;
        }
      }
      return summarize(next);
    },
    async updateOccurrence({ id }, occurrenceId, edit) {
      const { document, entry } = await read(id);
      const next = { ...entry, occurrences: changeOccurrence(entry, occurrenceId, (item) => editFields(item, edit)) };
      await commit([writeEntry(next, document.name, document.updateTime)]);
      return summarize(next);
    },
    async deleteOccurrence({ id }, occurrenceId) {
      const { document, entry } = await read(id);
      const next = { ...entry, occurrences: entry.occurrences.filter((item) => item.id !== occurrenceId) };
      if (next.occurrences.length === entry.occurrences.length) return summarize(entry);
      if (next.occurrences.length === 0) {
        await commit([remove(document)]);
        return null;
      }
      await commit([writeEntry(next, document.name, document.updateTime)]);
      return summarize(next);
    },
    async deleteWord(id) {
      try {
        const { document } = await read(id);
        await commit([remove(document)]);
      } catch (error) {
        if (!(error instanceof FirebaseError) || error.status !== 404) throw error;
        cachedList = null;
      }
    },
  };
}
