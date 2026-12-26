import React, { useState } from "react";
import { Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { messageOf, parseVideoDuration, sourceAddress, validateTerm } from "../vocabulary";
import type { SavedWord, VocabularyStore } from "../vocabulary";
import { EntryForm } from "./EntryForm";
import type { TermDraft } from "./EntryForm";
import { useTheme } from "./styles";

export type EntryDialog = { mode: "add" } | { mode: "edit"; entry: SavedWord };

type Props = {
  dialog: EntryDialog;
  language: string;
  store: VocabularyStore;
  onClose: () => void;
  onChange: () => void;
  onAdd: () => void;
};

export function EntryModal({ dialog, language, store, onClose, onChange, onAdd }: Props) {
  const { styles } = useTheme();
  const entry = dialog.mode === "edit" ? dialog.entry : null;
  const [saving, setSaving] = useState(false);

  function close() {
    if (!saving) onClose();
  }

  async function add(draft: TermDraft) {
    if (saving) return;
    Keyboard.dismiss();
    setSaving(true);
    try {
      const videoTimeSeconds = parseVideoDuration(draft.duration);
      const { alreadySaved } = await store.addOccurrence({
        word: validateTerm(draft.word),
        sourceLanguage: language,
        translation: draft.translation,
        context: draft.context,
        url: sourceAddress(draft.url)?.href ?? "",
        pageTitle: draft.pageTitle,
        videoTimeSeconds,
      });
      onAdd();
      onClose();
      if (alreadySaved) Alert.alert("Already saved", "This term is already saved at that point in the video.");
    } catch (error) {
      Alert.alert("Could not save term", messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  async function mutate(action: () => Promise<SavedWord>, title: string) {
    if (saving) return false;
    setSaving(true);
    Keyboard.dismiss();
    try {
      await action();
      onChange();
      onClose();
      return true;
    } catch (error) {
      Alert.alert(title, messageOf(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  function save(draft: TermDraft) {
    if (!entry) {
      void add(draft);
      return;
    }
    let word: string;
    try {
      word = validateTerm(draft.word);
    } catch (error) {
      Alert.alert("Check the term", messageOf(error));
      return;
    }
    const latest = entry.latestOccurrence;
    const updatesSingleOccurrence = entry.occurrenceCount === 1 && !!latest;
    let videoTimeSeconds: number | undefined;
    if (updatesSingleOccurrence) {
      try {
        videoTimeSeconds = parseVideoDuration(draft.duration);
      } catch (error) {
        Alert.alert("Check video duration", messageOf(error));
        return;
      }
    }
    const updatedFields = latest && (
      draft.translation !== (latest.translation ?? "") ||
      draft.context !== (latest.context ?? "") ||
      (updatesSingleOccurrence && (
        draft.pageTitle !== (latest.pageTitle ?? "") ||
        draft.url !== (latest.url ?? "") ||
        videoTimeSeconds !== latest.videoTimeSeconds
      ))
    )
      ? {
          ...latest,
          translation: draft.translation,
          context: draft.context,
          ...(updatesSingleOccurrence ? { pageTitle: draft.pageTitle, url: draft.url, videoTimeSeconds: videoTimeSeconds! } : {}),
        }
      : undefined;
    void mutate(() => store.updateWord(entry.id, word, updatedFields), "Could not update word");
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text style={styles.modalTitle}>{entry ? "Edit word" : "Add term"}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.modalClose}
              disabled={saving} onPress={close}>
              <Text style={styles.modalCloseText}>×</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
            <EntryForm entry={entry} language={language} saving={saving} onSave={save}
              onCancel={close} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
