import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  FlatList,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

type SavedWordOccurrence = {
  id: number;
  translation: string | null;
  context: string | null;
  pageTitle: string | null;
  url: string;
  videoTimeSeconds: number;
  savedAtUtc: string;
};

type SavedWord = {
  id: number;
  word: string;
  sourceLanguage?: "en" | "pl";
  occurrenceCount: number;
  latestOccurrence: SavedWordOccurrence | null;
  lastSavedAtUtc: string;
  occurrences: SavedWordOccurrence[];
};

const STORAGE_KEY = "dual-subs-api-url";
const DEFAULT_API = Platform.OS === "android" ? "http://10.0.2.2:5080" : "http://localhost:5080";

function normalizeBaseUrl(value: string) {
  return value.trim().replace(/\/+$/, "");
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${minutes}:${String(secs).padStart(2, "0")}`;
}

function sourceUrl(item: SavedWordOccurrence) {
  try {
    const url = new URL(item.url);
    if (/(^|\.)youtube\.com$/.test(url.hostname) || url.hostname === "youtu.be") {
      url.searchParams.set("t", `${Math.floor(item.videoTimeSeconds)}s`);
    }
    return url.toString();
  } catch {
    return item.url;
  }
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Could not reach the saved words API.";
}

export default function App() {
  const [apiUrl, setApiUrl] = useState(DEFAULT_API);
  const [urlDraft, setUrlDraft] = useState(DEFAULT_API);
  const [showSettings, setShowSettings] = useState(false);
  const [items, setItems] = useState<SavedWord[]>([]);
  const [category, setCategory] = useState<"en" | "pl">("en");
  const [search, setSearch] = useState("");
  const [pageTitles, setPageTitles] = useState<string[]>([]);
  const [selectedPageTitle, setSelectedPageTitle] = useState("");
  const [showPageTitleFilter, setShowPageTitleFilter] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [selectedWord, setSelectedWord] = useState<SavedWord | null>(null);
  const [occurrences, setOccurrences] = useState<SavedWordOccurrence[]>([]);
  const [editingOccurrenceId, setEditingOccurrenceId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [wordDraft, setWordDraft] = useState("");
  const [translationDraft, setTranslationDraft] = useState("");
  const [contextDraft, setContextDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((savedUrl) => {
        if (savedUrl) {
          const normalized = normalizeBaseUrl(savedUrl);
          setApiUrl(normalized);
          setUrlDraft(normalized);
        }
      })
      .catch(() => undefined);
  }, []);

  const loadWords = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const base = normalizeBaseUrl(apiUrl);
      if (!/^https?:\/\//i.test(base)) {
        throw new Error("Enter a server address that starts with http:// or https://");
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let response: Response;
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "30", search: search.trim(), sourceLanguage: category });
        if (selectedPageTitle) params.set("pageTitle", selectedPageTitle);
        response = await fetch(`${base}/api/saved-words?${params}`, { signal: controller.signal });
      } finally {
        clearTimeout(timeout);
      }
      if (!response.ok) throw new Error(`Server returned ${response.status}.`);
      const data: unknown = await response.json();
      if (!data || typeof data !== "object" || !("items" in data) || !Array.isArray(data.items))
        throw new Error("The server returned an unexpected response.");
      const result = data as { items: SavedWord[]; totalPages: number; totalCount: number };
      setItems(result.items);
      setTotalPages(result.totalPages);
      setTotalCount(result.totalCount);
      if (page > result.totalPages) setPage(result.totalPages);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, category, search, page, selectedPageTitle]);

  useEffect(() => {
    void loadWords();
  }, [loadWords]);

  useEffect(() => {
    let active = true;
    const loadPageTitles = async () => {
      try {
        const params = new URLSearchParams({ sourceLanguage: category });
        const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-words/page-titles?${params}`);
        if (!response.ok) throw new Error(`Server returned ${response.status}.`);
        const data: unknown = await response.json();
        if (!Array.isArray(data) || data.some((title) => typeof title !== "string"))
          throw new Error("The server returned an unexpected page title list.");
        if (active) {
          setPageTitles(data as string[]);
          if (selectedPageTitle && !data.includes(selectedPageTitle)) setSelectedPageTitle("");
        }
      } catch (loadError) {
        if (active) setError(errorMessage(loadError));
      }
    };
    void loadPageTitles();
    return () => { active = false; };
  }, [apiUrl, category, selectedPageTitle]);

  const visibleItems = items;

  const saveServerAddress = async () => {
    const normalized = normalizeBaseUrl(urlDraft);
    if (!/^https?:\/\//i.test(normalized)) {
      Alert.alert("Check the address", "Use a full address such as http://192.168.1.20:5080");
      return;
    }
    Keyboard.dismiss();
    await AsyncStorage.setItem(STORAGE_KEY, normalized);
    setApiUrl(normalized);
    setShowSettings(false);
  };

  const openWordDetails = (item: SavedWord) => {
    setSelectedWord(item);
    setOccurrences(item.occurrences || []);
    setEditMode(false);
    setWordDraft(item.word);
    setTranslationDraft(item.latestOccurrence?.translation || "");
    setContextDraft(item.latestOccurrence?.context || "");
  };

  const startEditingWord = (item: SavedWord) => {
    setSelectedWord(item);
    setWordDraft(item.word);
    setTranslationDraft(item.latestOccurrence?.translation || "");
    setContextDraft(item.latestOccurrence?.context || "");
    setEditMode(true);
  };

  const saveWordEdits = async () => {
    if (!selectedWord) return;
    const updatedWord = wordDraft.trim();
    if (!updatedWord) {
      Alert.alert("Word required", `Enter the ${selectedWord.sourceLanguage === "pl" ? "Polish" : "English"} word before saving.`);
      return;
    }
    Keyboard.dismiss();
    setSavingEdit(true);
    try {
      const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-words/${selectedWord.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: updatedWord, translation: translationDraft, context: contextDraft }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || `Server returned ${response.status}.`);
      }
      let updatedOccurrence = selectedWord.latestOccurrence;
      if (selectedWord.latestOccurrence) {
        const occurrenceResponse = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-word-occurrences/${selectedWord.latestOccurrence.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ translation: translationDraft, context: contextDraft }),
        });
        if (!occurrenceResponse.ok) throw new Error(`Could not update occurrence (${occurrenceResponse.status}).`);
        updatedOccurrence = await occurrenceResponse.json() as SavedWordOccurrence;
      }
      const updated = await response.json() as SavedWord;
      const currentUpdated = { ...updated, latestOccurrence: updatedOccurrence };
      setItems((current) => current.map((item) => item.id === updated.id ? currentUpdated : item));
      setSelectedWord(currentUpdated);
      setEditMode(false);
    } catch (saveError) {
      Alert.alert("Could not update word", errorMessage(saveError));
    } finally {
      setSavingEdit(false);
    }
  };

  const saveOccurrenceEdits = async (occurrenceId: number) => {
    try {
      const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-word-occurrences/${occurrenceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ translation: translationDraft, context: contextDraft }),
      });
      if (!response.ok) throw new Error(`Server returned ${response.status}.`);
      const updated = await response.json() as SavedWordOccurrence;
      const nextOccurrences = occurrences.map((occurrence) => occurrence.id === occurrenceId ? updated : occurrence);
      setOccurrences(nextOccurrences);
      setItems((current) => current.map((item) => item.id === selectedWord?.id
        ? { ...item, occurrences: nextOccurrences,
            latestOccurrence: nextOccurrences[0] || null }
        : item));
      if (selectedWord) setSelectedWord({ ...selectedWord, occurrences: nextOccurrences, latestOccurrence: nextOccurrences[0] || null });
      setEditingOccurrenceId(null);
    } catch (saveError) {
      Alert.alert("Could not update occurrence", errorMessage(saveError));
    }
  };

  const deleteWord = (item: SavedWord) => {
    Alert.alert("Delete saved word?", `Remove “${item.word}” from your list?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusyId(item.id);
          try {
            const response = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-words/${item.id}`, {
              method: "DELETE",
            });
            if (!response.ok && response.status !== 404) {
              throw new Error(`Server returned ${response.status}.`);
            }
            setItems((current) => current.filter((word) => word.id !== item.id));
          } catch (deleteError) {
            Alert.alert("Could not delete", errorMessage(deleteError));
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  };

  const openSource = async (item: SavedWord) => {
    try {
      await Linking.openURL(sourceUrl(item));
    } catch {
      Alert.alert("Could not open link", "This source link could not be opened on your device.");
    }
  };

  const renderItem = ({ item, index }: { item: SavedWord; index: number }) => (
    <View style={styles.wordCard}>
      <View style={styles.cardTop}>
        <View style={styles.wordTitleWrap}>
          <Text style={styles.wordIndex}>{String(index + 1).padStart(2, "0")}</Text>
          <Text style={styles.wordTitle}>{item.word}</Text>
        </View>
      </View>

      {item.occurrences.map((occurrence) => occurrence.translation).filter((value): value is string => !!value).filter((value, index, values) => values.indexOf(value) === index).length > 0
        ? <Text style={styles.translation}>{item.occurrences.map((occurrence) => occurrence.translation).filter((value): value is string => !!value).filter((value, index, values) => values.indexOf(value) === index).join(", ")}</Text>
        : null}
      {item.occurrenceCount === 1 && item.latestOccurrence?.context ? <Text style={styles.contextPreview} numberOfLines={2}>“{item.latestOccurrence.context}”</Text> : null}
      <Text style={styles.savedDate}>{item.occurrenceCount} occurrence{item.occurrenceCount === 1 ? "" : "s"}</Text>

      {item.occurrenceCount === 1 ? <Pressable
        accessibilityRole="link"
        onPress={() => item.latestOccurrence && void openSource(item.latestOccurrence)}
        style={({ pressed }) => [styles.source, pressed && styles.sourcePressed]}
      >
        <View style={styles.sourceIcon}><Text style={styles.sourceIconText}>↗</Text></View>
        <View style={styles.sourceCopy}>
          <Text numberOfLines={1} style={styles.sourceTitle}>{item.latestOccurrence?.pageTitle || "Open source video"}</Text>
          <Text numberOfLines={1} style={styles.sourceUrl}>{item.latestOccurrence?.url.replace(/^https?:\/\//, "") || ""}</Text>
        </View>
        <Text style={styles.timePill}>{formatTime(item.latestOccurrence?.videoTimeSeconds || 0)}</Text>
      </Pressable> : null}
      <Text style={styles.savedDate}>
        Saved {new Date(item.lastSavedAtUtc).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
      </Text>
      <View style={styles.cardActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="View saved word details" style={({ pressed }) => [styles.cardAction, pressed && styles.pressed]} onPress={() => openWordDetails(item)}>
          <Text style={styles.cardActionText}>◉  Details</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Edit saved word" style={({ pressed }) => [styles.cardAction, pressed && styles.pressed]} onPress={() => startEditingWord(item)}>
          <Text style={styles.cardActionText}>✎  Edit</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Delete saved word" style={({ pressed }) => [styles.cardAction, styles.deleteAction, pressed && styles.pressed]} onPress={() => deleteWord(item)} disabled={busyId === item.id}>
          {busyId === item.id ? <ActivityIndicator size="small" color={colors.red} /> : <Text style={styles.deleteActionText}>⌫  Delete</Text>}
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.screen}>
        <FlatList
          data={visibleItems}
          renderItem={renderItem}
          keyExtractor={(item) => String(item.id)}
          ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadWords(true)} tintColor={colors.accent} />}
          ListHeaderComponent={
            <View>
          <View style={styles.topBar}>
            <View style={styles.brand}>
              <View style={styles.brandMark}><Text style={styles.brandMarkText}>Aa</Text></View>
              <Text style={styles.brandName}>DUAL SUBS</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Server settings"
              style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}
              onPress={() => {
                setUrlDraft(apiUrl);
                setShowSettings((current) => !current);
              }}
            >
          <Text style={styles.settingsGlyph}>⚙</Text>
          <Text style={styles.settingsLabel}>Server</Text>
            </Pressable>
          </View>

          <View style={styles.headingBlock}>
            <Text style={styles.eyebrow}>YOUR PERSONAL VOCABULARY</Text>
            <Text style={styles.heading}>Saved words</Text>
            <Text style={styles.subtitle}>Words you’ve picked up while watching.</Text>
          </View>

          {showSettings ? (
            <View style={styles.settingsPanel}>
              <Text style={styles.settingsTitle}>API server address</Text>
              <Text style={styles.settingsHint}>For a physical phone, use your computer’s local network IP.</Text>
              <View style={styles.addressRow}>
                <TextInput
                  value={urlDraft}
                  onChangeText={setUrlDraft}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="http://192.168.1.20:5080"
                  placeholderTextColor={colors.placeholder}
                  selectTextOnFocus
                  style={styles.addressInput}
                  returnKeyType="done"
                  onSubmitEditing={() => void saveServerAddress()}
                />
                <Pressable style={({ pressed }) => [styles.saveAddressButton, pressed && styles.pressed]} onPress={() => void saveServerAddress()}>
                  <Text style={styles.saveAddressText}>Save</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={styles.statsRow}>
            <View>
              <Text style={styles.count}>{loading ? "—" : totalCount}</Text>
              <Text style={styles.countLabel}>{search.trim() ? "MATCHING WORDS" : "WORDS COLLECTED"}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.languageTag}><View style={styles.languageDot} /><Text style={styles.languageText}>{category.toUpperCase()}  →  UK</Text></View>
          </View>

          <View style={styles.categoryTabs}>
            {(["en", "pl"] as const).map((language) => {
              const active = category === language;
              return (
                <Pressable
                  key={language}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => { setCategory(language); setSelectedPageTitle(""); setPage(1); }}
                  style={({ pressed }) => [styles.categoryTab, active && styles.categoryTabActive, pressed && styles.pressed]}
                >
                  <Text style={[styles.categoryTabText, active && styles.categoryTabTextActive]}>
                    {language === "en" ? "English" : "Polish"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.pageTitleFilterWrap}>
            <Text style={styles.filterLabel}>FILTER BY PAGE TITLE</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Page title filter: ${selectedPageTitle || "All page titles"}`}
              onPress={() => setShowPageTitleFilter(true)}
              style={({ pressed }) => [styles.pageTitleFilter, pressed && styles.pressed]}
            >
              <Text numberOfLines={1} style={styles.pageTitleFilterText}>{selectedPageTitle || "All page titles"}</Text>
              <Text style={styles.pageTitleFilterArrow}>v</Text>
            </Pressable>
          </View>

          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>⌕</Text>
            <TextInput
              value={search}
              onChangeText={(value) => { setSearch(value); setPage(1); }}
              placeholder="Search words, translations, sources..."
              placeholderTextColor={colors.placeholder}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search saved words"
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch("")} hitSlop={8}><Text style={styles.clearSearch}>×</Text></Pressable>
            ) : null}
          </View>

          {error ? (
            <View style={styles.errorCard}>
              <View style={styles.errorBadge}><Text style={styles.errorBadgeText}>!</Text></View>
              <View style={styles.errorCopy}>
                <Text style={styles.errorTitle}>Can’t connect to your server</Text>
                <Text style={styles.errorMessage}>{error}</Text>
                {Platform.OS === "ios" ? (
                  <Text style={styles.errorHint}>
                    On a physical iPhone, use your computer’s LAN IP instead of localhost. Allow Expo Go under Settings → Privacy &amp; Security → Local Network, and keep both devices on the same Wi-Fi.
                  </Text>
                ) : null}
                <Pressable
                  style={({ pressed }) => [styles.configureButton, pressed && styles.pressed]}
                  onPress={() => {
                    setUrlDraft(apiUrl);
                    setShowSettings(true);
                  }}
                >
                  <Text style={styles.configureButtonText}>Set server address</Text>
                </Pressable>
                <Pressable onPress={() => void loadWords()} hitSlop={8}><Text style={styles.retryText}>Try again  ↗</Text></Pressable>
              </View>
            </View>
          ) : null}

          {loading && !refreshing ? (
            <View style={styles.loadingState}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Loading your words...</Text></View>
          ) : !error && visibleItems.length === 0 ? (
            <View style={styles.emptyState}>
              <View style={styles.emptyArt}><Text style={styles.emptyArtText}>Aa</Text></View>
              <Text style={styles.emptyTitle}>{search ? "No matching words" : "Your list is waiting"}</Text>
              <Text style={styles.emptyMessage}>
                {search ? "Try a different search." : "Save a word from a video with the Dual Subs extension, and it will show up here."}
              </Text>
              {search ? <Pressable onPress={() => setSearch("")}><Text style={styles.retryText}>Clear search</Text></Pressable> : null}
            </View>
          ) : null}

            </View>
          }
          ListFooterComponent={(
            <View style={styles.listFooter}>
              <View style={styles.paginationRow}>
                <Pressable disabled={page <= 1} onPress={() => setPage((current) => Math.max(1, current - 1))} style={({ pressed }) => [styles.pageButton, page <= 1 && styles.pageButtonDisabled, pressed && styles.pressed]}>
                  <Text style={styles.pageButtonText}>Previous</Text>
                </Pressable>
                <Text style={styles.pageLabel}>Page {page} of {totalPages}</Text>
                <Pressable disabled={page >= totalPages} onPress={() => setPage((current) => Math.min(totalPages, current + 1))} style={({ pressed }) => [styles.pageButton, page >= totalPages && styles.pageButtonDisabled, pressed && styles.pressed]}>
                  <Text style={styles.pageButtonText}>Next</Text>
                </Pressable>
              </View>
              <Text style={styles.footer}>Pull down to refresh · Tap a source to jump back in</Text>
            </View>
          )}
        />
      </View>
      <Modal
        visible={selectedWord !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedWord(null)}
      >
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {selectedWord ? (
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeadingCopy}>
                  <Text style={styles.eyebrow}>{editMode ? "EDIT SAVED WORD" : "SAVED WORD DETAILS"}</Text>
                  <Text style={styles.modalTitle}>{editMode ? "Edit entry" : selectedWord.word}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.modalClose} onPress={() => setSelectedWord(null)}>
                  <Text style={styles.modalCloseText}>x</Text>
                </Pressable>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              {editMode ? (
                <View>
                  <Text style={styles.modalLabel}>{selectedWord.sourceLanguage === "pl" ? "Polish word" : "English word"}</Text>
                  <TextInput
                    value={wordDraft}
                    onChangeText={setWordDraft}
                    maxLength={100}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.modalInput}
                    placeholder="Word or phrase"
                    placeholderTextColor={colors.placeholder}
                  />
                  <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Translation</Text>
                  <TextInput
                    value={translationDraft}
                    onChangeText={setTranslationDraft}
                    maxLength={500}
                    multiline
                    style={[styles.modalInput, styles.translationInput]}
                    placeholder="Add or edit translation"
                    placeholderTextColor={colors.placeholder}
                    textAlignVertical="top"
                  />
                  <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Subtitle context</Text>
                  <TextInput
                    value={contextDraft}
                    onChangeText={setContextDraft}
                    maxLength={1000}
                    multiline
                    style={[styles.modalInput, styles.contextInput]}
                    placeholder="The subtitle where this word appeared"
                    placeholderTextColor={colors.placeholder}
                    textAlignVertical="top"
                  />
                  <View style={styles.modalActions}>
                    <Pressable
                      style={({ pressed }) => [styles.modalSecondaryButton, pressed && styles.pressed]}
                      onPress={() => {
                        setWordDraft(selectedWord.word);
                        setTranslationDraft(selectedWord.latestOccurrence?.translation || "");
                        setContextDraft(selectedWord.latestOccurrence?.context || "");
                        setEditMode(false);
                      }}
                      disabled={savingEdit}
                    >
                      <Text style={styles.modalSecondaryText}>Cancel</Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [styles.modalPrimaryButton, savingEdit && styles.disabledButton, pressed && !savingEdit && styles.pressed]}
                      onPress={() => void saveWordEdits()}
                      disabled={savingEdit}
                    >
                      {savingEdit ? <ActivityIndicator size="small" color="white" /> : <Text style={styles.modalPrimaryText}>Save changes</Text>}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Translation</Text>
                    <Text style={styles.modalDetailValue}>{[...new Set(occurrences.map((occurrence) => occurrence.translation).filter(Boolean))].join(", ") || "—"}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Subtitle context</Text>
                    <Text style={styles.modalDetailValue}>{selectedWord.occurrenceCount > 1 ? "" : selectedWord.latestOccurrence?.context || "No subtitle context saved"}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Source page</Text>
                    <Text style={styles.modalDetailValue}>{selectedWord.occurrenceCount > 1 ? "" : selectedWord.latestOccurrence?.pageTitle || "Untitled page"}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Source URL</Text>
                    <Text style={[styles.modalDetailValue, styles.modalLink]} selectable onPress={() => selectedWord.occurrenceCount === 1 && selectedWord.latestOccurrence && void openSource(selectedWord.latestOccurrence)}>{selectedWord.occurrenceCount > 1 ? "" : selectedWord.latestOccurrence?.url || "—"}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Video time</Text>
                    <Text style={styles.modalDetailValue}>{selectedWord.occurrenceCount > 1 ? "" : formatTime(selectedWord.latestOccurrence?.videoTimeSeconds || 0)}</Text>
                  </View>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalLabel}>Saved</Text>
                    <Text style={styles.modalDetailValue}>{new Date(selectedWord.lastSavedAtUtc).toLocaleString()} · {selectedWord.occurrenceCount} total</Text>
                  </View>
                  {occurrences.map((occurrence) => (
                    <View key={occurrence.id} style={styles.modalDetailRow}>
                      <Text style={styles.modalLabel}>{occurrence.pageTitle || "Untitled page"} · {formatTime(occurrence.videoTimeSeconds)}</Text>
                      {editingOccurrenceId === occurrence.id ? (
                        <View>
                          <TextInput value={translationDraft} onChangeText={setTranslationDraft} style={styles.modalInput} placeholder="Translation" placeholderTextColor={colors.placeholder} />
                          <TextInput value={contextDraft} onChangeText={setContextDraft} style={[styles.modalInput, styles.contextInput]} placeholder="Subtitle context" placeholderTextColor={colors.placeholder} multiline textAlignVertical="top" />
                        </View>
                      ) : <Text style={styles.modalDetailValue}>{occurrence.translation || "—"}{occurrence.context ? `\n“${occurrence.context}”` : ""}</Text>}
                      <View style={styles.modalActions}>
                        <Pressable style={styles.modalSecondaryButton} onPress={() => void openSource(occurrence)}><Text style={styles.modalSecondaryText}>Open source</Text></Pressable>
                        {editingOccurrenceId === occurrence.id ? (
                          <Pressable style={styles.modalSecondaryButton} onPress={() => void saveOccurrenceEdits(occurrence.id)}><Text style={styles.modalSecondaryText}>Save</Text></Pressable>
                        ) : (
                          <Pressable style={styles.modalSecondaryButton} onPress={() => {
                            setTranslationDraft(occurrence.translation || "");
                            setContextDraft(occurrence.context || "");
                            setEditingOccurrenceId(occurrence.id);
                          }}><Text style={styles.modalSecondaryText}>✎ Edit</Text></Pressable>
                        )}
                        <Pressable style={styles.modalSecondaryButton} onPress={async () => {
                          const result = await fetch(`${normalizeBaseUrl(apiUrl)}/api/saved-word-occurrences/${occurrence.id}`, { method: "DELETE" });
                          if (!result.ok && result.status !== 404) { Alert.alert("Could not remove occurrence"); return; }
                          const remaining = occurrences.filter((item) => item.id !== occurrence.id);
                          setOccurrences(remaining);
                          setItems((current) => current.map((item) => item.id === selectedWord.id
                            ? { ...item, occurrences: remaining, occurrenceCount: remaining.length,
                                latestOccurrence: remaining[0] || null,
                                lastSavedAtUtc: remaining[0]?.savedAtUtc || item.lastSavedAtUtc }
                            : item));
                          if (!remaining.length) { setSelectedWord(null); setItems((current) => current.filter((item) => item.id !== selectedWord.id)); }
                        }}><Text style={styles.modalSecondaryText}>Remove</Text></Pressable>
                      </View>
                    </View>
                  ))}
                  <View style={styles.modalActions}>
                    <Pressable
                      style={({ pressed }) => [styles.modalSecondaryButton, pressed && styles.pressed]}
                      onPress={() => setSelectedWord(null)}
                    >
                      <Text style={styles.modalSecondaryText}>Close</Text>
                    </Pressable>
                    <Pressable
                      style={({ pressed }) => [styles.modalPrimaryButton, pressed && styles.pressed]}
                      onPress={() => startEditingWord(selectedWord)}
                    >
                      <Text style={styles.modalPrimaryText}>Edit word</Text>
                    </Pressable>
                  </View>
                </View>
              )}
              </ScrollView>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>
      <Modal
        visible={showPageTitleFilter}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPageTitleFilter(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowPageTitleFilter(false)} />
          <View style={[styles.modalCard, styles.pageTitleModal]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filter by page title</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close filter" style={styles.modalClose} onPress={() => setShowPageTitleFilter(false)}>
                <Text style={styles.modalCloseText}>x</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.pageTitleOptions}>
              {["", ...pageTitles].map((title, index) => {
                const selected = title === selectedPageTitle;
                return (
                  <Pressable
                    key={title || `all-${index}`}
                    onPress={() => { setSelectedPageTitle(title); setPage(1); setShowPageTitleFilter(false); }}
                    style={({ pressed }) => [styles.pageTitleOption, selected && styles.pageTitleOptionSelected, pressed && styles.pressed]}
                  >
                    <Text style={[styles.pageTitleOptionText, selected && styles.pageTitleOptionTextSelected]}>
                      {title || "All page titles"}
                    </Text>
                    {selected ? <Text style={styles.pageTitleCheck}>Selected</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <NativeStatusBar barStyle="dark-content" />
    </SafeAreaView>
  );
}

const colors = {
  background: "#f6f7fb",
  surface: "#ffffff",
  ink: "#20243a",
  muted: "#85899d",
  faint: "#aeb2c1",
  placeholder: "#a4a8b7",
  line: "#eceef4",
  accent: "#6957d9",
  accentLight: "#efedff",
  mint: "#e4f6ed",
  red: "#c85b61",
  redLight: "#fff0ef",
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background, paddingTop: Platform.OS === "android" ? NativeStatusBar.currentHeight : 0 },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 22, paddingBottom: 36 },
  topBar: { height: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandMark: { width: 31, height: 31, borderRadius: 10, backgroundColor: colors.accent, justifyContent: "center", alignItems: "center" },
  brandMarkText: { color: "white", fontSize: 13, fontWeight: "800", letterSpacing: -1 },
  brandName: { color: colors.ink, fontSize: 11, fontWeight: "800", letterSpacing: 1.8 },
  settingsButton: { minWidth: 88, height: 38, paddingHorizontal: 11, borderRadius: 13, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  settingsGlyph: { fontSize: 15, color: colors.muted },
  settingsLabel: { color: colors.ink, fontSize: 12, fontWeight: "700" },
  pressed: { opacity: 0.72 },
  headingBlock: { marginTop: 23, marginBottom: 24 },
  eyebrow: { color: colors.accent, fontSize: 10, fontWeight: "800", letterSpacing: 1.6, marginBottom: 9 },
  heading: { color: colors.ink, fontSize: 32, lineHeight: 38, fontWeight: "800", letterSpacing: -1.1 },
  subtitle: { marginTop: 7, color: colors.muted, fontSize: 14 },
  settingsPanel: { padding: 16, borderRadius: 16, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, marginBottom: 18 },
  settingsTitle: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  settingsHint: { color: colors.muted, fontSize: 12, marginTop: 5, marginBottom: 12, lineHeight: 17 },
  addressRow: { flexDirection: "row", gap: 8 },
  addressInput: { flex: 1, minWidth: 0, height: 44, borderRadius: 11, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, color: colors.ink, fontSize: 13 },
  saveAddressButton: { height: 44, borderRadius: 11, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.accent },
  saveAddressText: { color: "white", fontSize: 13, fontWeight: "700" },
  statsRow: { height: 68, flexDirection: "row", alignItems: "center", marginBottom: 16, gap: 16 },
  count: { color: colors.ink, fontSize: 23, lineHeight: 27, fontWeight: "800", fontVariant: ["tabular-nums"] },
  countLabel: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.1, marginTop: 3 },
  statDivider: { height: 33, width: 1, backgroundColor: "#dfe1e9" },
  languageTag: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: colors.mint, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 20 },
  languageDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#37a977" },
  languageText: { color: "#34825f", fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
  categoryTabs: { flexDirection: "row", gap: 8, marginBottom: 14 },
  categoryTab: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  categoryTabActive: { backgroundColor: colors.accentLight, borderColor: colors.accent },
  categoryTabText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  categoryTabTextActive: { color: colors.accent },
  pageTitleFilterWrap: { marginBottom: 13 },
  filterLabel: { color: colors.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1, marginBottom: 6 },
  pageTitleFilter: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 11, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 13 },
  pageTitleFilterText: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: "600" },
  pageTitleFilterArrow: { color: colors.muted, fontSize: 21, marginLeft: 8 },
  pageTitleModal: { maxHeight: "75%" },
  pageTitleOptions: { flexGrow: 0 },
  pageTitleOption: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.line, paddingHorizontal: 8 },
  pageTitleOptionSelected: { backgroundColor: colors.accentLight },
  pageTitleOptionText: { flex: 1, color: colors.ink, fontSize: 13 },
  pageTitleOptionTextSelected: { color: colors.accent, fontWeight: "700" },
  pageTitleCheck: { color: colors.accent, fontWeight: "800", marginLeft: 8 },
  listFooter: { paddingTop: 16, alignItems: "center" },
  paginationRow: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  pageButton: { minWidth: 84, minHeight: 36, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
  pageButtonDisabled: { opacity: 0.4 },
  pageButtonText: { color: colors.accent, fontSize: 12, fontWeight: "700" },
  pageLabel: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  searchBox: { minHeight: 51, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, marginBottom: 16 },
  searchIcon: { color: colors.muted, fontSize: 24, lineHeight: 27, marginRight: 9 },
  searchInput: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 13, paddingVertical: 12 },
  clearSearch: { color: colors.muted, fontSize: 23, paddingLeft: 8 },
  itemSeparator: { height: 11 },
  wordCard: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 17, paddingHorizontal: 16, paddingTop: 15, paddingBottom: 13 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  wordTitleWrap: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  wordIndex: { color: "#b0b4c3", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  wordTitle: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: "700", letterSpacing: -0.3, flexShrink: 1 },
  translation: { color: colors.accent, fontSize: 14, fontWeight: "600", marginLeft: 29, marginTop: 2, marginBottom: 12 },
  contextPreview: { color: "#686d81", fontSize: 12, fontStyle: "italic", lineHeight: 17, marginLeft: 29, marginTop: -7, marginBottom: 11 },
  source: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderTopColor: "#f0f1f5", paddingTop: 11, gap: 9 },
  sourcePressed: { opacity: 0.65 },
  sourceIcon: { width: 29, height: 29, borderRadius: 9, backgroundColor: colors.accentLight, alignItems: "center", justifyContent: "center" },
  sourceIconText: { color: colors.accent, fontSize: 16, fontWeight: "700" },
  sourceCopy: { flex: 1, minWidth: 0 },
  sourceTitle: { color: "#565a6d", fontSize: 11, fontWeight: "700" },
  sourceUrl: { color: colors.faint, fontSize: 9, marginTop: 2 },
  timePill: { color: colors.accent, backgroundColor: colors.accentLight, overflow: "hidden", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5, fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
  savedDate: { color: colors.faint, fontSize: 10, marginLeft: 38, marginTop: 9 },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 11, marginLeft: 38 },
  cardAction: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "#f2f0ff" },
  cardActionText: { color: colors.accent, fontSize: 10, fontWeight: "700" },
  deleteAction: { backgroundColor: colors.redLight },
  deleteActionText: { color: colors.red, fontSize: 10, fontWeight: "700" },
  loadingState: { alignItems: "center", justifyContent: "center", paddingVertical: 48, gap: 11 },
  loadingText: { color: colors.muted, fontSize: 13 },
  emptyState: { alignItems: "center", paddingHorizontal: 27, paddingTop: 24, paddingBottom: 34 },
  emptyArt: { width: 75, height: 75, borderRadius: 25, backgroundColor: colors.accentLight, justifyContent: "center", alignItems: "center", transform: [{ rotate: "-5deg" }] },
  emptyArtText: { color: colors.accent, fontSize: 28, fontWeight: "800", letterSpacing: -2 },
  emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: "700", marginTop: 17 },
  emptyMessage: { color: colors.muted, textAlign: "center", fontSize: 13, lineHeight: 20, marginTop: 7 },
  errorCard: { flexDirection: "row", backgroundColor: colors.redLight, borderColor: "#f9d8d6", borderWidth: 1, borderRadius: 15, padding: 14, gap: 11 },
  errorBadge: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#f8d7d4", alignItems: "center", justifyContent: "center" },
  errorBadgeText: { color: colors.red, fontSize: 14, fontWeight: "800" },
  errorCopy: { flex: 1 },
  errorTitle: { color: "#7d3739", fontSize: 13, fontWeight: "700" },
  errorMessage: { color: "#9b6665", fontSize: 11, lineHeight: 17, marginTop: 4 },
  errorHint: { color: "#7d3739", fontSize: 11, lineHeight: 17, marginTop: 7 },
  configureButton: { alignSelf: "flex-start", marginTop: 10, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, backgroundColor: colors.accent },
  configureButtonText: { color: "white", fontSize: 11, fontWeight: "700" },
  modalBackdrop: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: "rgba(18, 20, 38, 0.48)" },
  modalCard: { width: "100%", maxWidth: 480, maxHeight: "90%", alignSelf: "center", padding: 20, borderRadius: 20, backgroundColor: colors.surface, shadowColor: "#17182b", shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
  modalScroll: { flexShrink: 1 },
  modalScrollContent: { paddingBottom: 2 },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 },
  modalHeadingCopy: { flex: 1, minWidth: 0 },
  modalTitle: { color: colors.ink, fontSize: 23, lineHeight: 29, fontWeight: "800" },
  modalClose: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "#f2f3f7" },
  modalCloseText: { color: colors.muted, fontSize: 24, lineHeight: 28 },
  modalLabel: { color: colors.muted, fontSize: 10, fontWeight: "800", letterSpacing: 0.9, marginBottom: 6 },
  modalLabelSpaced: { marginTop: 14 },
  modalInput: { minHeight: 46, borderWidth: 1, borderColor: colors.line, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, backgroundColor: "#fbfbfd", fontSize: 14 },
  translationInput: { minHeight: 82 },
  contextInput: { minHeight: 90 },
  modalDetailRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  modalDetailValue: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  modalLink: { color: colors.accent },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 9, marginTop: 18 },
  modalSecondaryButton: { minHeight: 42, justifyContent: "center", paddingHorizontal: 14, borderRadius: 11, backgroundColor: "#f1f2f6" },
  modalSecondaryText: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  modalPrimaryButton: { minHeight: 42, minWidth: 104, justifyContent: "center", alignItems: "center", paddingHorizontal: 15, borderRadius: 11, backgroundColor: colors.accent },
  modalPrimaryText: { color: "white", fontSize: 13, fontWeight: "700" },
  disabledButton: { opacity: 0.6 },
  retryText: { color: colors.accent, fontSize: 12, fontWeight: "700", marginTop: 9 },
  footer: { color: colors.faint, fontSize: 10, textAlign: "center", marginTop: 22 },
});
