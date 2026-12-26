import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { messageOf } from "./vocabulary";
import type { Occurrence, OccurrenceEdit, Results, SavedWord, VocabularyStore } from "./vocabulary";
import { EntryModal } from "./vocabulary-ui/EntryModal";
import type { EntryDialog } from "./vocabulary-ui/EntryModal";
import { VocabularyFilterModal } from "./vocabulary-ui/VocabularyFilterModal";
import type { VocabularyFilter } from "./vocabulary-ui/VocabularyFilterModal";
import { VocabularyList } from "./vocabulary-ui/VocabularyList";
import { useTheme } from "./vocabulary-ui/styles";

export default function VocabularyScreen({ store }: { store: VocabularyStore }) {
  const { styles } = useTheme();
  const [results, setResults] = useState<Results>({ items: [], pageTitles: [], totalPages: 1, totalCount: 0 });
  const [category, setCategory] = useState("en");
  const [search, setSearch] = useState("");
  const [selectedPageTitle, setSelectedPageTitle] = useState("");
  const [filter, setFilter] = useState<VocabularyFilter | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<SavedWord["id"] | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<EntryDialog | null>(null);
  const requestId = useRef(0);

  const loadWords = useCallback(async (refresh = false) => {
    const id = ++requestId.current;
    setRefreshing(refresh);
    setLoading(!refresh);
    setError("");
    try {
      const result = await store.list({ search, sourceLanguage: category, pageTitle: selectedPageTitle, page }, refresh);
      if (id !== requestId.current) return;
      if (selectedPageTitle && !result.pageTitles.includes(selectedPageTitle)) {
        setSelectedPageTitle("");
        setPage(1);
        return;
      }
      setResults(result);
      if (page > result.totalPages) setPage(result.totalPages);
    } catch (loadError) {
      if (id === requestId.current) setError(messageOf(loadError));
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [store, category, search, page, selectedPageTitle]);

  useEffect(() => {
    setLoading(true);
    const timeout = setTimeout(() => void loadWords(), 180);
    return () => {
      clearTimeout(timeout);
      requestId.current++;
    };
  }, [loadWords]);

  function changeSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  function selectFilter(value: string) {
    if (filter === "language") {
      setCategory(value);
      setSelectedPageTitle("");
    } else {
      setSelectedPageTitle(value);
    }
    setPage(1);
    setFilter(null);
  }

  function deleteWord(item: SavedWord) {
    Alert.alert("Delete saved word?", "Remove “" + item.word + "” and all its occurrences?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusyId(item.id);
          try {
            await store.deleteWord(item.id);
            setResults((current) => ({ ...current, items: current.items.filter((entry) => entry.id !== item.id) }));
            void loadWords(true);
          } catch (error) {
            Alert.alert("Could not delete word", messageOf(error));
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  }

  function deleteOccurrence(item: SavedWord, occurrence: Occurrence) {
    Alert.alert("Delete occurrence?", "Remove this occurrence of “" + item.word + "”?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const operationId = `${item.id}:${occurrence.id}`;
          setBusyId(operationId);
          try {
            const updated = await store.deleteOccurrence(item, occurrence.id);
            setResults((current) => ({
              ...current,
              items: updated
                ? current.items.map((entry) => entry.id === item.id ? updated : entry)
                : current.items.filter((entry) => entry.id !== item.id),
              totalCount: updated ? current.totalCount : Math.max(0, current.totalCount - 1),
            }));
            void loadWords(true);
          } catch (error) {
            Alert.alert("Could not delete occurrence", messageOf(error));
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  }

  async function updateOccurrence(item: SavedWord, occurrenceId: Occurrence["id"], edit: OccurrenceEdit) {
    setBusyId(`${item.id}:${occurrenceId}`);
    try {
      const updated = await store.updateOccurrence(item, occurrenceId, edit);
      setResults((current) => ({
        ...current,
        items: current.items.map((entry) => entry.id === item.id ? updated : entry),
      }));
      void loadWords(true);
      return true;
    } catch (error) {
      Alert.alert("Could not update occurrence", messageOf(error));
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function refresh() {
    void loadWords(true);
  }

  function refreshAfterAdd() {
    changeSearch("");
    setSelectedPageTitle("");
    refresh();
  }

  return (
    <View style={styles.screen}>
      <VocabularyList items={results.items} category={category} selectedPageTitle={selectedPageTitle}
        search={search} page={page} totalPages={results.totalPages} totalCount={results.totalCount}
        loading={loading} refreshing={refreshing} error={error} busyId={busyId} refresh={refresh}
        changeSearch={changeSearch} changePage={setPage} openFilter={setFilter} deleteWord={deleteWord}
        updateOccurrence={updateOccurrence} deleteOccurrence={deleteOccurrence}
        startAdding={() => setDialog({ mode: "add" })}
        startEditingWord={(entry) => setDialog({ mode: "edit", entry })} />
      {dialog ? (
        <EntryModal dialog={dialog} language={category} store={store} onClose={() => setDialog(null)}
          onChange={refresh} onAdd={refreshAfterAdd} />
      ) : null}
      {filter ? (
        <VocabularyFilterModal filter={filter} pageTitles={results.pageTitles}
          selection={filter === "language" ? category : selectedPageTitle}
          onSelect={selectFilter} onClose={() => setFilter(null)} />
      ) : null}
    </View>
  );
}
