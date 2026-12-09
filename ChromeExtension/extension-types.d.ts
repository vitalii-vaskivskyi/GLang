// These globals are provided by classic scripts loaded before the entry points.
declare function isMyMemoryLanguage(code: unknown): code is string;
declare function myMemoryLanguageName(code: string): string;
declare function populateMyMemoryLanguageSelect(select: HTMLSelectElement, selected: string): void;
declare function importScripts(...urls: string[]): void;

interface FirebaseConfig {
  projectId: string;
  apiKey: string;
  googleClientId?: string;
  useEmulators?: boolean;
  authEmulatorUrl?: string;
  firestoreEmulatorUrl?: string;
}

interface Window {
  __glangLoaded?: boolean;
}

interface VocabularyOccurrence {
  id: string;
  translation: string;
  context: string;
  pageTitle: string;
  url: string;
  videoTimeSeconds: number;
  savedAtUtc: string;
}

interface VocabularyEntry {
  id: string;
  userId: string;
  word: string;
  sourceLanguage: string;
  occurrences: VocabularyOccurrence[];
  lastSavedAtUtc: string;
}

interface VocabularyListItem extends VocabularyEntry {
  occurrenceCount: number;
  latestOccurrence: VocabularyOccurrence | null;
}

interface VocabularyQuery {
  search?: string;
  sourceLanguage?: string;
  page?: string | number;
  pageSize?: string | number;
  pageTitle?: string;
}

interface VocabularyPage {
  items: VocabularyListItem[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

interface VocabularyLocation {
  word: string;
  sourceLanguage: string;
  pageUrl: string;
  videoTimeSeconds: number;
}

interface VocabularyMatch {
  alreadySaved: boolean;
  id: string | null;
  occurrenceId: string | null;
  error?: string;
}

type OccurrenceUpdate = Partial<Pick<VocabularyOccurrence, "translation" | "context">>;
type FirebaseUser = { uid: string; email?: string };

interface WordInfo {
  pronunciation: string;
  audio: string;
  meanings: { partOfSpeech: string; synonyms: string[]; definition: string }[];
}

interface SubtitleReport {
  list: { id: string; label: string; count: number; english: boolean }[];
  pickedId: string | null;
  activeId: string | null;
}

type FrameSubtitles = SubtitleReport & { frameId?: number };
type FrameMessage = { type: "loadSubs"; text: string; name: string } | { type: "pickSub"; id: string | null };
type PageSubtitleMessage = { kind: "sub" | "yt"; url: string } | { kind: "subtext"; url: string; text: string };

interface BackgroundMessages {
  translate: [{ text: string; source: string; target: string }, { result: string }];
  wordInfo: [{ word: string }, { info: WordInfo }];
  fetchText: [{ url: string }, { text: string }];
  firebaseSignIn: [{ googleIdToken: string }, FirebaseUser];
  firebaseLocalSignIn: [{ email: string; password: string; createAccount: boolean }, FirebaseUser];
  firebaseOAuthConfig: [unknown, { googleClientId?: string; useEmulators: boolean }];
  firebaseSignOut: [unknown, { signedOut: boolean }];
  firebaseSession: [unknown, { user: FirebaseUser | null }];
  findVocabularyOccurrence: [VocabularyLocation, VocabularyMatch];
  saveVocabularyTerm: [VocabularyLocation & { translation: string; context: string; pageTitle: string }, VocabularyMatch];
  openVocabulary: [{ word: string; sourceLanguage: string }, unknown];
  listVocabulary: [{ params: VocabularyQuery }, VocabularyPage];
  listVocabularyPageTitles: [{ sourceLanguage: string }, { items: string[] }];
  updateVocabulary: [{ id: string; update: Partial<Pick<VocabularyEntry, "word">> }, { entry: VocabularyEntry }];
  updateOccurrence: [{ id: string; occurrenceId: string; update: OccurrenceUpdate }, { occurrence: VocabularyOccurrence }];
  deleteOccurrence: [{ id: string; occurrenceId: string }, { removed: boolean }];
  deleteVocabularyOccurrence: [{ entryId: string | null; occurrenceId: string }, { removed: boolean }];
  deleteVocabulary: [{ id: string }, { removed: boolean }];
}

type BackgroundRequest<K extends keyof BackgroundMessages = keyof BackgroundMessages> = {
  [T in K]: { type: T } & BackgroundMessages[T][0];
}[K];
type BackgroundSuccess<K extends keyof BackgroundMessages> = { ok: true } & BackgroundMessages[K][1];
type BackgroundReply<K extends keyof BackgroundMessages> = BackgroundSuccess<K> | { ok: false; error?: string };
