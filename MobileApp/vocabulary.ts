export type Occurrence = {
  id: string;
  translation: string | null;
  context: string | null;
  pageTitle: string | null;
  url: string;
  videoTimeSeconds: number;
  savedAtUtc: string;
};

export type Entry = {
  id: string;
  word: string;
  sourceLanguage: string;
  occurrences: Occurrence[];
  lastSavedAtUtc: string;
};

export type SavedWord = Entry & {
  occurrenceCount: number;
  latestOccurrence: Occurrence | null;
};

export type Query = { sourceLanguage: string; pageTitle: string; search: string; page: number };
export type Results = { items: SavedWord[]; pageTitles: string[]; totalPages: number; totalCount: number };
export type OccurrenceEdit = {
  translation: string;
  context: string;
  pageTitle?: string;
  url?: string;
  videoTimeSeconds?: number;
};
export type NewOccurrence = OccurrenceEdit & {
  word: string;
  sourceLanguage: string;
  pageTitle: string;
  url: string;
  videoTimeSeconds: number;
};

export interface VocabularyStore {
  list(query: Query, refresh: boolean): Promise<Results>;
  addOccurrence(input: NewOccurrence): Promise<{ alreadySaved: boolean }>;
  updateWord(id: Entry["id"], word: string, latest?: Occurrence): Promise<SavedWord>;
  updateOccurrence(entry: Entry, occurrenceId: Occurrence["id"], edit: OccurrenceEdit): Promise<SavedWord>;
  deleteOccurrence(entry: Entry, occurrenceId: Occurrence["id"]): Promise<SavedWord | null>;
  deleteWord(id: Entry["id"]): Promise<void>;
}

export const PAGE_SIZE = 30;

export function summarize(entry: Entry): SavedWord {
  const occurrences = [...entry.occurrences].sort((a, b) => Date.parse(b.savedAtUtc) - Date.parse(a.savedAtUtc));
  const latestOccurrence = occurrences[0] ?? null;
  return { ...entry, occurrences, latestOccurrence, occurrenceCount: occurrences.length,
    lastSavedAtUtc: latestOccurrence?.savedAtUtc ?? entry.lastSavedAtUtc };
}

export function searchVocabulary(entries: Entry[], query: Query): Results {
  const terms = entries.filter((entry) => entry.sourceLanguage === query.sourceLanguage);
  const search = query.search.trim().toLocaleLowerCase();
  const pageTitle = query.pageTitle.toLocaleLowerCase();
  const pageTitles = [...new Set(terms.flatMap((entry) => entry.occurrences.map((item) => item.pageTitle))
    .filter((title): title is string => !!title))].sort((a, b) => a.localeCompare(b));
  const matches = terms.filter((entry) =>
    (!search || entry.word.toLocaleLowerCase().includes(search) ||
      entry.occurrences.some((item) => item.translation?.toLocaleLowerCase().includes(search))) &&
    (!pageTitle || entry.occurrences.some((item) => item.pageTitle?.toLocaleLowerCase() === pageTitle)))
    .map(summarize)
    .sort((a, b) => Date.parse(b.lastSavedAtUtc) - Date.parse(a.lastSavedAtUtc));
  const start = (query.page - 1) * PAGE_SIZE;
  return {
    items: matches.slice(start, start + PAGE_SIZE),
    pageTitles,
    totalPages: Math.max(1, Math.ceil(matches.length / PAGE_SIZE)),
    totalCount: matches.length,
  };
}

// Firestore document IDs must match the extension, including terms with non-ASCII letters.
export function vocabularyDocumentId(word: string, language: string) {
  const bytes = encodeURIComponent(language + ":" + word.trim().toLowerCase())
    .replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  const base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let id = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i);
    const b = bytes.charCodeAt(i + 1) || 0;
    const c = bytes.charCodeAt(i + 2) || 0;
    id += base64[a >> 2] + base64[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) id += base64[((b & 15) << 2) | (c >> 6)];
    if (i + 2 < bytes.length) id += base64[c & 63];
  }
  return id;
}

export function validateTerm(input: string) {
  const word = input.trim();
  if (!word || word.length > 100) throw new Error("Term must be 1–100 characters.");
  return word;
}

export function parseVideoDuration(input: string) {
  const value = input.trim();
  if (!value) return 0;
  const parts = value.split(":");
  if ((parts.length !== 2 && parts.length !== 3) || parts.some((part) => !/^\d+$/.test(part))) {
    throw new Error("Use MM:SS or H:MM:SS, for example 1:23.");
  }
  const values = parts.map(Number);
  const seconds = values[values.length - 1];
  const minutes = values.length === 2 ? values[0] : values[1];
  const hours = values.length === 3 ? values[0] : 0;
  if (!Number.isSafeInteger(hours) || !Number.isSafeInteger(minutes) || !Number.isSafeInteger(seconds) ||
    minutes < 0 || seconds < 0 || (values.length === 3 && minutes > 59) || seconds > 59) {
    throw new Error("Minutes and seconds must be less than 60.");
  }
  const total = hours * 3600 + minutes * 60 + seconds;
  if (!Number.isSafeInteger(total)) throw new Error("That video duration is too long.");
  return total;
}

export function sourceAddress(input: string) {
  const value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\/[^\s/@?#]+(?:[/?#][^\s]*)?$/i.test(value)) {
    throw new Error("Enter a valid HTTP or HTTPS source link.");
  }
  const url = new URL(value);
  if (!url.hostname) throw new Error("Enter a valid HTTP or HTTPS source link.");
  return url;
}

export function editFields(occurrence: Occurrence, edit: OccurrenceEdit): Occurrence {
  if (edit.videoTimeSeconds !== undefined && (!Number.isFinite(edit.videoTimeSeconds) || edit.videoTimeSeconds < 0)) {
    throw new Error("Video duration must be nonnegative.");
  }
  return {
    ...occurrence,
    translation: edit.translation.trim().slice(0, 500),
    context: edit.context.trim().slice(0, 1000),
    ...(edit.pageTitle !== undefined ? { pageTitle: edit.pageTitle.trim().slice(0, 300) } : {}),
    ...(edit.url !== undefined ? { url: sourceAddress(edit.url)?.href ?? "" } : {}),
    ...(edit.videoTimeSeconds !== undefined ? { videoTimeSeconds: edit.videoTimeSeconds } : {}),
  };
}

export async function fetchWithTimeout(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}
