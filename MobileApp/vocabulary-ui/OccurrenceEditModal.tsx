import React, { useState } from "react";
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { parseVideoDuration } from "../vocabulary";
import type { Occurrence, OccurrenceEdit } from "../vocabulary";
import { formatTime } from "./source";
import { useTheme } from "./styles";

type Props = {
  word: string;
  occurrence: Occurrence;
  saving: boolean;
  onClose: () => void;
  onSave: (edit: OccurrenceEdit) => void;
};

export function OccurrenceEditModal({ word, occurrence, saving, onClose, onSave }: Props) {
  const { colors, styles } = useTheme();
  const [pageTitle, setPageTitle] = useState(occurrence.pageTitle ?? "");
  const [url, setUrl] = useState(occurrence.url ?? "");
  const [translation, setTranslation] = useState(occurrence.translation ?? "");
  const [context, setContext] = useState(occurrence.context ?? "");
  const [duration, setDuration] = useState(formatTime(occurrence.videoTimeSeconds));

  function save() {
    let videoTimeSeconds: number;
    try {
      videoTimeSeconds = parseVideoDuration(duration);
    } catch (error) {
      Alert.alert("Check video duration", error instanceof Error ? error.message : "Use MM:SS or H:MM:SS.");
      return;
    }
    Keyboard.dismiss();
    onSave({ pageTitle, url, translation, context, videoTimeSeconds });
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.modalHeadingCopy}>
              <Text style={styles.modalTitle}>Edit occurrence</Text>
              <Text style={styles.subtitle}>{word}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.modalClose}
              disabled={saving} onPress={onClose}>
              <Text style={styles.modalCloseText}>×</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
            <Text style={styles.modalLabel}>Translation</Text>
            <TextInput value={translation} onChangeText={setTranslation} maxLength={500} style={styles.modalInput}
              placeholder="Translation" placeholderTextColor={colors.placeholder} />
            <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Subtitle context</Text>
            <TextInput value={context} onChangeText={setContext} maxLength={1000} multiline
              style={[styles.modalInput, styles.contextInput]} placeholder="Subtitle context"
              placeholderTextColor={colors.placeholder} textAlignVertical="top" />
            <Text style={styles.modalLabel}>Page title (optional)</Text>
            <TextInput value={pageTitle} onChangeText={setPageTitle} maxLength={300} style={styles.modalInput}
              placeholder="Page title" placeholderTextColor={colors.placeholder} />
            <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Source URL (optional)</Text>
            <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url"
              style={styles.modalInput} placeholder="https://…" placeholderTextColor={colors.placeholder} />
            <Text style={[styles.modalLabel, styles.modalLabelSpaced]}>Video duration</Text>
            <TextInput value={duration} onChangeText={setDuration} keyboardType="numbers-and-punctuation" maxLength={12}
              style={styles.modalInput} placeholder="MM:SS or H:MM:SS" placeholderTextColor={colors.placeholder} />
            <View style={styles.modalActions}>
              <Pressable style={styles.modalSecondaryButton} disabled={saving} onPress={onClose}>
                <Text style={styles.modalSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.modalPrimaryButton, saving && styles.disabledButton]} disabled={saving} onPress={save}>
                {saving ? <ActivityIndicator size="small" color="white" /> : <Text style={styles.modalPrimaryText}>Save</Text>}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
