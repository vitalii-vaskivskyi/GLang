import React, { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTheme, type Palette } from "./vocabulary-ui/styles";
import { config } from "./vocabularyConfig";

const supportEmail = "grozerthebest@gmail.com";

export function PrivacyModal({ visible, onClose, onDeleteAccount }: { visible: boolean; onClose: () => void; onDeleteAccount?: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [showDeletion, setShowDeletion] = useState(false);
  useEffect(() => {
    if (!visible) setShowDeletion(false);
  }, [visible]);
  function confirmDeletion() {
    if (!onDeleteAccount) return;
    Alert.alert(
      "Delete your GLang account?",
      "This permanently deletes your GLang account and all vocabulary shared by the Chrome extension and mobile app.",
      [{ text: "Cancel", style: "cancel" }, { text: "Delete account", style: "destructive", onPress: onDeleteAccount }],
    );
  }
  function requestDeletion() {
    const subject = encodeURIComponent("GLang account deletion");
    void Linking.openURL(`mailto:${supportEmail}?subject=${subject}`).catch(() => {
      Alert.alert("Request account deletion", `Email ${supportEmail} from the address you use for GLang.`);
    });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Privacy and account</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
              <Text style={styles.buttonText}>Close</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.content}>
            <Text style={styles.paragraph}>Google and Firebase process your sign-in. GLang uses your email and Firebase account ID to identify your account and stores your session on this device using its secure storage.</Text>
            <Text style={styles.paragraph}>Your saved terms, translations, context, source details, and timestamps are stored in Cloud Firestore and shared with the Chrome extension when you use the same account. You can edit or delete individual entries in Vocabulary. Signing out clears your local session.</Text>
            <Text style={styles.paragraph}>Opening a saved source hands the link to your browser or to the app that handles that address.</Text>
            {config.privacyPolicyUrl ? (
              <Pressable accessibilityRole="link" style={styles.action} onPress={() => {
                if (config.privacyPolicyUrl) {
                  void Linking.openURL(config.privacyPolicyUrl).catch(() => {
                    Alert.alert("Could not open privacy policy", "Please try again later.");
                  });
                }
              }}>
                <Text style={styles.buttonText}>Read the full privacy policy</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDeletion }}
              onPress={() => setShowDeletion(!showDeletion)} style={[styles.button, styles.action]}>
              <Text style={styles.buttonText}>Account deletion {showDeletion ? "▴" : "▾"}</Text>
            </Pressable>
            {showDeletion ? (
              <>
                {onDeleteAccount ? (
                  <Pressable accessibilityRole="button" onPress={confirmDeletion} style={[styles.button, styles.action, styles.destructive]}>
                    <Text style={styles.destructiveText}>Delete account</Text>
                  </Pressable>
                ) : null}
                <Text style={styles.paragraph}>For help deleting your GLang account and saved vocabulary, email us from the address you use for GLang.</Text>
                <Pressable accessibilityRole="button" onPress={requestDeletion} style={[styles.button, styles.action]}>
                  <Text style={styles.buttonText}>Request account deletion</Text>
                </Pressable>
                <Text selectable style={styles.paragraph}>{supportEmail}</Text>
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: "rgba(18, 20, 38, 0.48)" },
  card: { width: "100%", maxWidth: 480, maxHeight: "85%", alignSelf: "center", backgroundColor: colors.surface, borderRadius: 20, padding: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16, gap: 12 },
  title: { flex: 1, fontSize: 22, fontWeight: "800", color: colors.ink },
  content: { flexShrink: 1 },
  paragraph: { color: colors.muted, fontSize: 14, lineHeight: 21, marginBottom: 12 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 13, borderRadius: 10, backgroundColor: colors.accentSoft },
  buttonText: { color: colors.accent, fontWeight: "700" },
  destructive: { backgroundColor: colors.redSoft },
  destructiveText: { color: colors.red, fontWeight: "700" },
  action: { alignSelf: "flex-start", marginBottom: 10 },
});
