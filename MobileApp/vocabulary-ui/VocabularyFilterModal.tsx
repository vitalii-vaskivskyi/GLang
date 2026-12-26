import React, { useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { languages } from "../vocabularyConfig";
import { useTheme } from "./styles";

export type VocabularyFilter = "page" | "language";

type Props = {
  filter: VocabularyFilter;
  pageTitles: string[];
  selection: string;
  onClose: () => void;
  onSelect: (value: string) => void;
};

export function VocabularyFilterModal({ filter, pageTitles, selection, onClose, onSelect }: Props) {
  const { styles } = useTheme();
  const [filterSearch, setFilterSearch] = useState("");
  const filterOptions = filter === "language"
    ? languages
    : [["", "All page titles"], ...pageTitles.map((title) => [title, title])];
  const query = filterSearch.trim().toLocaleLowerCase();

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.modalCard, styles.pageTitleModal]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{filter === "language" ? "Word language" : "Filter by page title"}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close filter" style={styles.modalClose} onPress={onClose}>
              <Text style={styles.modalCloseText}>×</Text>
            </Pressable>
          </View>
          <TextInput value={filterSearch} onChangeText={setFilterSearch}
            placeholder={filter === "language" ? "Find a language" : "Find a page title"}
            accessibilityLabel={filter === "language" ? "Find a language" : "Find a page title"} style={styles.modalInput} />
          <FlatList
            style={styles.pageTitleOptions}
            keyboardShouldPersistTaps="handled"
            data={filterOptions.filter(([, label]) => label.toLocaleLowerCase().includes(query))}
            keyExtractor={([value]) => value}
            ListEmptyComponent={<Text style={styles.emptyMessage}>No matching options.</Text>}
            renderItem={({ item: [value, label] }) => {
              const selected = value === selection;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onSelect(value)}
                  style={[styles.pageTitleOption, selected && styles.pageTitleOptionSelected]}>
                  <Text style={[styles.pageTitleOptionText, selected && styles.pageTitleOptionTextSelected]}>{label}</Text>
                  {selected ? <Text style={styles.pageTitleCheck}>Selected</Text> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
