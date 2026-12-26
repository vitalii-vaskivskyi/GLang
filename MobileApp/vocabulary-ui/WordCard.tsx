import React, { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { Occurrence, OccurrenceEdit, SavedWord } from "../vocabulary";
import { formatTime, openSource } from "./source";
import { useTheme } from "./styles";
import { OccurrenceEditModal } from "./OccurrenceEditModal";

type Props = {
  item: SavedWord;
  busyId: SavedWord["id"] | null;
  startEditingWord: (item: SavedWord) => void;
  deleteWord: (item: SavedWord) => void;
  updateOccurrence: (item: SavedWord, occurrenceId: Occurrence["id"], edit: OccurrenceEdit) => Promise<boolean>;
  deleteOccurrence: (item: SavedWord, occurrence: Occurrence) => void;
};

export function WordCard({ item, busyId, startEditingWord, deleteWord, updateOccurrence, deleteOccurrence }: Props) {
  const { colors, styles } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [editingOccurrence, setEditingOccurrence] = useState<Occurrence | null>(null);
  const [savingOccurrence, setSavingOccurrence] = useState(false);
  const translations = [...new Set(item.occurrences.map((occurrence) => occurrence.translation).filter(Boolean))].join(", ");
  const source = item.occurrenceCount === 1 ? item.latestOccurrence : null;

  async function saveOccurrence(edit: OccurrenceEdit) {
    if (!editingOccurrence || savingOccurrence) return;
    setSavingOccurrence(true);
    try {
      if (await updateOccurrence(item, editingOccurrence.id, edit)) setEditingOccurrence(null);
    } finally {
      setSavingOccurrence(false);
    }
  }

  return (
    <View style={styles.wordCard}>
      <View style={styles.wordHeader}>
        <Text style={styles.wordTitle}>{item.word}</Text>
        <View style={styles.wordIconActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit word" style={styles.iconAction}
            onPress={() => startEditingWord(item)}>
            <PencilIcon />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete word"
            style={[styles.iconAction, styles.deleteAction]} onPress={() => deleteWord(item)} disabled={busyId !== null}>
            {busyId === item.id ? <ActivityIndicator size="small" color={colors.red} /> : <TrashIcon />}
          </Pressable>
        </View>
      </View>
      {translations ? <Text style={styles.translation}>{translations}</Text> : null}
      {source?.context ? <Text style={styles.contextPreview} numberOfLines={2}>“{source.context}”</Text> : null}
      {source?.url && !expanded ? (
        <Pressable accessibilityRole="link" onPress={() => void openSource(source)} style={styles.source}>
          <View style={styles.sourceIcon}><Text style={styles.sourceIconText}>↗</Text></View>
          <View style={styles.sourceCopy}>
            <Text numberOfLines={1} style={styles.sourceTitle}>{source.pageTitle || "Open source video"}</Text>
            <Text numberOfLines={1} style={styles.sourceUrl}>{source.url.replace(/^https?:\/\//, "")}</Text>
          </View>
          <Text style={styles.timePill}>{formatTime(source.videoTimeSeconds)}</Text>
        </Pressable>
      ) : null}
      {expanded && item.occurrenceCount > 1 ? (
        <View style={styles.occurrenceList}>
          {item.occurrences.map((occurrence) => (
            <View key={occurrence.id} style={styles.occurrenceItem}>
              <View style={styles.occurrenceTranslationRow}>
                <Text numberOfLines={1} style={styles.occurrenceTranslation}>{occurrence.translation || ""}</Text>
                <View style={styles.occurrenceActions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Edit occurrence"
                    style={styles.occurrenceEditAction} onPress={() => setEditingOccurrence(occurrence)}>
                    <PencilIcon />
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Delete occurrence"
                    style={[styles.occurrenceEditAction, styles.deleteAction]} disabled={busyId !== null}
                    onPress={() => deleteOccurrence(item, occurrence)}>
                    {busyId === `${item.id}:${occurrence.id}` ? <ActivityIndicator size="small" color={colors.red} /> : <TrashIcon />}
                  </Pressable>
                </View>
              </View>
              {occurrence.context ? <Text style={styles.occurrenceContext}>“{occurrence.context}”</Text> : null}
              {occurrence.url ? (
                <Pressable accessibilityRole="link" onPress={() => void openSource(occurrence)} style={styles.source}>
                  <View style={styles.sourceIcon}><Text style={styles.sourceIconText}>↗</Text></View>
                  <View style={styles.sourceCopy}>
                    {occurrence.pageTitle ? <Text numberOfLines={1} style={styles.sourceTitle}>{occurrence.pageTitle}</Text> : null}
                    <Text numberOfLines={1} style={styles.sourceUrl}>{occurrence.url.replace(/^https?:\/\//, "")}</Text>
                  </View>
                  <Text style={styles.timePill}>{formatTime(occurrence.videoTimeSeconds)}</Text>
                </Pressable>
              ) : occurrence.pageTitle ? <Text style={styles.occurrenceTitle}>{occurrence.pageTitle}</Text> : null}
              <Text style={styles.occurrenceMeta}>{new Date(occurrence.savedAtUtc).toLocaleString()}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.occurrenceSummaryRow}>
        {item.occurrenceCount > 1 ? (
          <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Hide occurrences" : "Show occurrences"}
            accessibilityState={{ expanded }} style={styles.expandIconAction} onPress={() => setExpanded((value) => !value)}>
            <View style={[styles.expandChevron, expanded && styles.expandChevronOpen]} />
          </Pressable>
        ) : null}
        {item.occurrenceCount > 1 ? (
          <Text style={styles.occurrenceCountAfterIcon}>
            {item.occurrenceCount} occurrences
          </Text>
        ) : null}
        <View style={styles.occurrenceSummarySpacer} />
        <Text style={styles.wordSavedDate}>{new Date(item.lastSavedAtUtc).toLocaleString()}</Text>
      </View>
      {editingOccurrence ? (
        <OccurrenceEditModal key={editingOccurrence.id} word={item.word} occurrence={editingOccurrence}
          saving={savingOccurrence} onClose={() => setEditingOccurrence(null)} onSave={saveOccurrence} />
      ) : null}
    </View>
  );
}

function PencilIcon() {
  const { styles } = useTheme();
  return (
    <View style={styles.pencilIcon}>
      <View style={styles.pencilBody} />
      <View style={styles.pencilTip} />
    </View>
  );
}

function TrashIcon() {
  const { styles } = useTheme();
  return (
    <View style={styles.trashIcon}>
      <View style={styles.trashHandle} />
      <View style={styles.trashLid} />
      <View style={styles.trashBody}>
        <View style={styles.trashLine} />
        <View style={styles.trashLine} />
        <View style={styles.trashLine} />
      </View>
    </View>
  );
}
