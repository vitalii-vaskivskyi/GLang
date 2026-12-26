import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import type { SavedWord } from "../vocabulary";
import { languageName } from "../vocabularyConfig";
import { formatTime } from "./source";
import { useTheme } from "./styles";

export type TermDraft = {
  word: string;
  translation: string;
  context: string;
  url: string;
  pageTitle: string;
  duration: string;
};

type Props = {
  entry: SavedWord | null;
  language: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (draft: TermDraft) => void;
};

export function EntryForm({ entry, language, saving, onCancel, onSave }: Props) {
  const { colors, styles } = useTheme();
  const [draft, setDraft] = useState<TermDraft>({
    word: entry?.word ?? "",
    translation: entry?.latestOccurrence?.translation ?? "",
    context: entry?.latestOccurrence?.context ?? "",
    url: entry?.latestOccurrence?.url ?? "",
    pageTitle: entry?.latestOccurrence?.pageTitle ?? "",
    duration: entry?.latestOccurrence ? formatTime(entry.latestOccurrence.videoTimeSeconds) : "",
  });
  const showOccurrenceFields = entry === null || entry.occurrenceCount === 1;

  function change(field: keyof TermDraft) {
    return (value: string) => setDraft((current) => ({ ...current, [field]: value }));
  }

  return (
    <View>
      <Text style={styles.modalLabel}>{languageName(entry?.sourceLanguage ?? language)} term</Text>
      <TextInput value={draft.word} onChangeText={change("word")} maxLength={100}
        autoCapitalize="none" autoCorrect={false} style={styles.modalInput}
        placeholder="Word or phrase" placeholderTextColor={colors.placeholder} />
      {showOccurrenceFields ? (
        <>
          <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Translation</Text>
          <TextInput value={draft.translation} onChangeText={change("translation")} maxLength={500} multiline
            style={[styles.modalInput, styles.translationInput]} placeholder="Add or edit translation"
            placeholderTextColor={colors.placeholder} textAlignVertical="top" />
          <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Subtitle context</Text>
          <TextInput value={draft.context} onChangeText={change("context")} maxLength={1000} multiline
            style={[styles.modalInput, styles.contextInput]} placeholder="The subtitle where this word appeared"
            placeholderTextColor={colors.placeholder} textAlignVertical="top" />
          <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Source URL (optional)</Text>
          <TextInput value={draft.url} onChangeText={change("url")} accessibilityLabel="Source URL"
            autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.modalInput} placeholder="https://…" />
          <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Page title (optional)</Text>
          <TextInput value={draft.pageTitle} onChangeText={change("pageTitle")} accessibilityLabel="Page title"
            maxLength={300} style={styles.modalInput} />
          <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>
            Video duration{entry === null ? " (optional)" : ""}
          </Text>
          <TextInput value={draft.duration} onChangeText={change("duration")} accessibilityLabel="Video duration"
            keyboardType="numbers-and-punctuation" maxLength={12} style={styles.modalInput} placeholder="MM:SS or H:MM:SS" />
        </>
      ) : null}
      <View style={styles.modalActions}>
        <Pressable style={({ pressed }) => [styles.modalSecondaryButton, pressed && styles.pressed]}
          onPress={onCancel} disabled={saving}>
          <Text style={styles.modalSecondaryText}>Cancel</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [styles.modalPrimaryButton, saving && styles.disabledButton, pressed && !saving && styles.pressed]}
          onPress={() => onSave(draft)} disabled={saving}>
          {saving ? <ActivityIndicator size="small" color="white" /> :
            <Text style={styles.modalPrimaryText}>{entry ? "Save changes" : "Save term"}</Text>}
        </Pressable>
      </View>
    </View>
  );
}
