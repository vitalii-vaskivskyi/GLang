// These globals are provided by classic scripts loaded before the entry points.
declare function isVocabularyLanguage(code: unknown): code is string;
declare function languageName(code: string): string;
declare function populateLanguageSelect(select: HTMLSelectElement, selected: string): void;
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

interface VocabularyExample {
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
  term: string;
  sourceLanguage: string;
  createdAtUtc: string;
}

interface VocabularyListItem extends VocabularyEntry {
  examples: VocabularyExample[];
  exampleCount: number;
  latestExample: VocabularyExample | null;
  lastSavedAtUtc: string;
}

type VocabularySort = "createdAt" | "term" | "translation";
type VocabularyDirection = "asc" | "desc";
type VocabularyCursor = [{ stringValue: string } | { timestampValue: string }, { referenceValue: string }];

interface VocabularyQuery {
  search?: string;
  sourceLanguage?: string;
  pageTitle?: string;
  sort?: VocabularySort;
  direction?: VocabularyDirection;
  cursor?: VocabularyCursor | null;
}

interface VocabularyPage {
  items: VocabularyListItem[];
  nextCursor: VocabularyCursor | null;
}

interface VocabularyPageTitles {
  items: string[];
  nextCursor: VocabularyCursor | null;
}

interface VocabularyLocation {
  term: string;
  sourceLanguage: string;
  pageUrl: string;
  videoTimeSeconds: number;
}

interface VocabularyMatch {
  alreadySaved: boolean;
  id: string | null;
  exampleId: string | null;
  error?: string;
}

type VocabularyExampleUpdate = Partial<Pick<VocabularyExample, "translation" | "context" | "url" | "pageTitle" | "videoTimeSeconds">>;
type FirebaseUser = { uid: string; email?: string };

interface TermInfo {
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
interface TranscriptState {
  trackId: string;
  currentIndex: number;
  sourceLanguage: string;
  cues?: { start: number; text: string }[];
}

interface TranscriptCueContext {
  context: string;
  videoTimeSeconds: number;
  sourceLanguage: string;
  targetLanguage: string;
  pageUrl: string;
  pageTitle: string;
}

type SubtitleNavigation = "previous-subtitle" | "replay-subtitle" | "next-subtitle";

type FrameMessage =
  | { type: "navigateSubtitle"; action: SubtitleNavigation }
  | { type: "loadSubs"; text: string; name: string }
  | { type: "pickSub"; id: string | null }
  | { type: "getTranscript"; knownTrackId?: string }
  | { type: "getTranscriptCue"; trackId: string; index: number }
  | { type: "seekTranscript"; trackId: string; index: number };
type PageSubtitleMessage = { kind: "sub" | "yt"; url: string } | { kind: "subtext"; url: string; text: string };

interface BackgroundMessages {
  translate: [{ text: string; source: string; target: string }, { result: string }];
  termInfo: [{ term: string }, { info: TermInfo }];
  fetchText: [{ url: string }, { text: string }];
  firebaseSignIn: [{ googleIdToken: string }, FirebaseUser];
  firebaseLocalSignIn: [{ email: string; password: string; createAccount: boolean }, FirebaseUser];
  firebaseOAuthConfig: [unknown, { googleClientId?: string; useEmulators: boolean }];
  firebaseSignOut: [unknown, { signedOut: boolean }];
  firebaseDeleteAccount: [{ uid: string }, { deleted: boolean }];
  firebaseSession: [unknown, { user: FirebaseUser | null }];
  findVocabularyExample: [VocabularyLocation, VocabularyMatch];
  saveVocabularyTerm: [VocabularyLocation & { translation: string; context: string; pageTitle: string }, VocabularyMatch];
  openVocabulary: [{ term: string; sourceLanguage: string }, unknown];
  listVocabulary: [{ params: VocabularyQuery }, VocabularyPage];
  listVocabularyPageTitles: [{ sourceLanguage: string; cursor: VocabularyCursor | null }, VocabularyPageTitles];
  updateVocabulary: [{
    id: string;
    update: { term?: string; example?: VocabularyExampleUpdate & { id: string } };
  }, { entry: VocabularyEntry }];
  updateVocabularyExample: [{ entryId: string; exampleId: string; update: VocabularyExampleUpdate }, { example: VocabularyExample }];
  deleteVocabularyExample: [{ entryId: string | null; exampleId: string }, { removed: boolean }];
  deleteVocabulary: [{ id: string }, { removed: boolean }];
}

type BackgroundRequest<K extends keyof BackgroundMessages = keyof BackgroundMessages> = {
  [T in K]: { type: T } & BackgroundMessages[T][0];
}[K];
type BackgroundSuccess<K extends keyof BackgroundMessages> = { ok: true } & BackgroundMessages[K][1];
type BackgroundReply<K extends keyof BackgroundMessages> = BackgroundSuccess<K> | { ok: false; error?: string };
