import React from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import type { Occurrence, OccurrenceEdit, SavedWord } from "../vocabulary";
import { languageName } from "../vocabularyConfig";
import { useTheme } from "./styles";
import type { VocabularyFilter } from "./VocabularyFilterModal";
import { WordCard } from "./WordCard";

type Props = {
  items: SavedWord[];
  category: string;
  selectedPageTitle: string;
  search: string;
  page: number;
  totalPages: number;
  totalCount: number;
  loading: boolean;
  refreshing: boolean;
  error: string;
  busyId: SavedWord["id"] | null;
  refresh: () => void;
  changeSearch: (value: string) => void;
  changePage: (page: number) => void;
  openFilter: (filter: VocabularyFilter) => void;
  startAdding: () => void;
  startEditingWord: (item: SavedWord) => void;
  deleteWord: (item: SavedWord) => void;
  updateOccurrence: (item: SavedWord, occurrenceId: Occurrence["id"], edit: OccurrenceEdit) => Promise<boolean>;
  deleteOccurrence: (item: SavedWord, occurrence: Occurrence) => void;
};

export function VocabularyList({
  items, category, selectedPageTitle, search, page, totalPages, totalCount, loading, refreshing, error,
  busyId, refresh, changeSearch, changePage, openFilter, startAdding, startEditingWord, deleteWord, updateOccurrence, deleteOccurrence,
}: Props) {
  const { colors, styles } = useTheme();
  return (
    <FlatList
      data={loading || error ? [] : items}
      renderItem={({ item }) => <WordCard item={item} busyId={busyId} startEditingWord={startEditingWord}
          deleteWord={deleteWord} updateOccurrence={updateOccurrence} deleteOccurrence={deleteOccurrence} />}
      keyExtractor={(item) => String(item.id)}
      ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.surface} />}
      ListHeaderComponent={
        <View>
          <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={styles.heading}>Vocabulary</Text>
            <Pressable accessibilityRole="button" onPress={startAdding} style={styles.modalPrimaryButton}>
              <Text style={styles.modalPrimaryText}>Add term</Text>
            </Pressable>
          </View>
          <Text style={styles.subtitle}>{loading ? "Loading vocabulary…" : totalCount + " saved " + (totalCount === 1 ? "term" : "terms")}</Text>
          <View style={styles.pageTitleFilterWrap}>
            <Text style={styles.filterLabel}>WORD LANGUAGE</Text>
            <Pressable accessibilityRole="button" onPress={() => openFilter("language")} style={styles.pageTitleFilter}>
              <Text style={styles.pageTitleFilterText}>{languageName(category)}</Text>
              <Text style={styles.pageTitleFilterArrow}>⌄</Text>
            </Pressable>
          </View>
          <View style={styles.pageTitleFilterWrap}>
            <Text style={styles.filterLabel}>FILTER BY PAGE TITLE</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Page title filter: ${selectedPageTitle || "All page titles"}`}
              onPress={() => openFilter("page")}
              style={({ pressed }) => [styles.pageTitleFilter, pressed && styles.pressed]}
            >
              <Text numberOfLines={1} style={styles.pageTitleFilterText}>{selectedPageTitle || "All page titles"}</Text>
              <Text style={styles.pageTitleFilterArrow}>⌄</Text>
            </Pressable>
          </View>
  
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>⌕</Text>
            <TextInput
              value={search}
              onChangeText={changeSearch}
              placeholder="Search words and translations"
              placeholderTextColor={colors.placeholder}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search saved words"
            />
            {search.length > 0 ? (
              <Pressable onPress={() => changeSearch("")} hitSlop={8}><Text style={styles.clearSearch}>×</Text></Pressable>
            ) : null}
          </View>
  
          {error ? (
            <View style={styles.errorCard}>
              <View style={styles.errorBadge}><Text style={styles.errorBadgeText}>!</Text></View>
              <View style={styles.errorCopy}>
                <Text style={styles.errorTitle}>Could not load vocabulary</Text>
                <Text style={styles.errorMessage}>{error}</Text>
                <Pressable onPress={refresh} hitSlop={8}><Text style={styles.retryText}>Try again</Text></Pressable>
              </View>
            </View>
          ) : null}
  
          {loading && !refreshing ? (
            <View style={styles.loadingState}><ActivityIndicator color={colors.accent} /><Text style={styles.loadingText}>Loading your words...</Text></View>
          ) : !error && items.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>{search ? "No matching words" : "No saved terms"}</Text>
              <Text style={styles.emptyMessage}>
                {search ? "Try a different search." : "Add a term or save one in the GLang extension."}
              </Text>
              {search ? <Pressable onPress={() => changeSearch("")}><Text style={styles.retryText}>Clear search</Text></Pressable> : null}
            </View>
          ) : null}
        </View>
      }
      ListFooterComponent={(
        <View style={styles.listFooter}>
          <View style={styles.paginationRow}>
            <Pressable disabled={page <= 1} onPress={() => changePage(page - 1)} style={({ pressed }) => [styles.pageButton, page <= 1 && styles.pageButtonDisabled, pressed && styles.pressed]}>
              <Text style={styles.pageButtonText}>Previous</Text>
            </Pressable>
            <Text style={styles.pageLabel}>Page {page} of {totalPages}</Text>
            <Pressable disabled={page >= totalPages} onPress={() => changePage(page + 1)} style={({ pressed }) => [styles.pageButton, page >= totalPages && styles.pageButtonDisabled, pressed && styles.pressed]}>
              <Text style={styles.pageButtonText}>Next</Text>
            </Pressable>
          </View>
          <Text style={styles.footer}>Pull down to refresh · Tap a source to jump back in</Text>
        </View>
      )}
    />
  );
}
