import Constants, { ExecutionEnvironment } from "expo-constants";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { FirebaseAuth } from "./firebaseAuth";
import type { Account } from "./firebaseAuth";
import { firestoreVocabulary } from "./firestoreVocabulary";
import { PrivacyModal } from "./PrivacyModal";
import { messageOf } from "./vocabulary";
import { useTheme, type Palette } from "./vocabulary-ui/styles";
import { config } from "./vocabularyConfig";
import VocabularyScreen from "./VocabularyScreen";

const expoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

async function prepareGoogle() {
  if (Platform.OS === "ios" && !config.iosClientId) {
    throw new Error("Set EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID and rebuild to enable iOS Google sign-in.");
  }
  const google = await import("@react-native-google-signin/google-signin");
  google.GoogleSignin.configure({ webClientId: config.googleWebClientId, iosClientId: config.iosClientId });
  return google;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [auth] = useState(() => new FirebaseAuth(setAccount));

  const store = useMemo(() => account ? firestoreVocabulary(auth, account.uid) : null, [account, auth]);

  useEffect(() => {
    auth.restore().catch((error) => setAccountError(messageOf(error))).finally(() => setReady(true));
  }, [auth]);

  async function accountAction(action: () => Promise<void>) {
    Keyboard.dismiss();
    setBusy(true);
    setAccountError("");
    try {
      await action();
    } catch (error) {
      setAccountError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  function signInWithGoogle() {
    void accountAction(async () => {
      const { GoogleSignin, isSuccessResponse } = await prepareGoogle();
      if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) return;
      if (!response.data.idToken) throw new Error("Google did not return an ID token. Check the OAuth web client ID.");
      await auth.signInWithGoogle(response.data.idToken);
    });
  }

  function signInLocally(create: boolean) {
    void accountAction(async () => {
      if (!email.trim() || password.length < 6) throw new Error("Enter a test email and a password of at least six characters.");
      await auth.signInLocally(email, password, create);
      setPassword("");
    });
  }

  function signOut() {
    void accountAction(async () => {
      await auth.signOut();
      if (account?.provider === "google" && googleAvailable) {
        const { GoogleSignin } = await prepareGoogle();
        await GoogleSignin.signOut();
      }
    });
  }

  const googleAvailable = !expoGo && (Platform.OS === "android" || Platform.OS === "ios");

  function deleteAccount() {
    if (!account || busy) return;
    setShowPrivacy(false);
    void accountAction(async () => {
      await auth.deleteAccount(account.uid);
      if (account.provider === "google" && googleAvailable) {
        await prepareGoogle().then(({ GoogleSignin }) => GoogleSignin.signOut()).catch(() => undefined);
      }
      Alert.alert("Account deleted", "Your GLang account and saved vocabulary were deleted.");
    });
  }


  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="auto" />
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          <Image source={require("./assets/icon.png")} style={styles.brandIcon} accessible={false} />
          <Text style={styles.brand}>GLang</Text>
        </View>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setShowPrivacy(true)} style={styles.button}>
          <Text style={styles.buttonText}>Privacy and account</Text>
        </Pressable>
      </View>
      {!ready ? (
        <ActivityIndicator style={styles.spinner} color={colors.accent} accessibilityLabel="Checking account" />
      ) : account && store ? (
        <>
          <View style={styles.accountBar}>
            <Text style={styles.label} numberOfLines={1}>{account.email || "Signed in"}</Text>
            {busy ? <ActivityIndicator color={colors.accent} accessibilityLabel="Updating your account" /> : null}
            <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={signOut}>
              <Text style={styles.buttonText}>Sign out</Text>
            </Pressable>
          </View>
          {accountError ? <Text style={[styles.error, styles.panel]} accessibilityRole="alert">{accountError}</Text> : null}
          <VocabularyScreen key={account.uid} store={store} />
        </>
      ) : (
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.signIn}>
            <Text style={styles.heading}>Vocabulary</Text>
            <Text style={styles.description}>{config.emulators
              ? "Connect to the local Firebase emulators with a test account."
              : "Use the same Google account as the GLang extension to see your saved words and phrases."}</Text>
            {googleAvailable ? (
              <Pressable accessibilityRole="button" disabled={busy} style={styles.primary} onPress={signInWithGoogle}>
                <Text style={styles.primaryText}>Continue with Google</Text>
              </Pressable>
            ) : !config.emulators ? (
              <Text style={styles.description}>Google sign-in requires an Android or iOS development build.</Text>
            ) : null}
            {config.emulators ? (
              <>
                <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Test email" placeholderTextColor={colors.placeholder}
                  keyboardType="email-address" autoCapitalize="none" autoCorrect={false} accessibilityLabel="Test email" />
                <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.placeholder}
                  secureTextEntry accessibilityLabel="Test password" onSubmitEditing={() => signInLocally(false)} />
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" disabled={busy} style={styles.primary} onPress={() => signInLocally(false)}>
                    <Text style={styles.primaryText}>Sign in to emulator</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => signInLocally(true)}>
                    <Text style={styles.buttonText}>Create test user</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
            {busy ? <ActivityIndicator color={colors.accent} accessibilityLabel="Signing in" /> : null}
            {accountError ? <Text style={styles.error} accessibilityRole="alert">{accountError}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <PrivacyModal visible={showPrivacy} onClose={() => setShowPrivacy(false)} onDeleteAccount={account ? deleteAccount : undefined} />
    </SafeAreaView>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  screen: { flex: 1 },
  topBar: { paddingHorizontal: 22, paddingVertical: 10, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandIcon: { width: 29, height: 29, borderRadius: 7 },
  brand: { fontSize: 20, fontWeight: "800", color: colors.ink },
  accountBar: { paddingHorizontal: 22, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { flex: 1, color: colors.muted, fontSize: 13 },
  button: { minHeight: 40, justifyContent: "center", paddingHorizontal: 13, borderRadius: 10, backgroundColor: colors.accentSoft },
  buttonText: { color: colors.accent, fontWeight: "700" },
  primary: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", alignItems: "center", borderRadius: 10, backgroundColor: colors.primary },
  primaryText: { color: "white", fontWeight: "700" },
  signIn: { padding: 22, paddingTop: 32, gap: 14, width: "100%", maxWidth: 480, alignSelf: "center" },
  heading: { color: colors.ink, fontSize: 34, fontWeight: "800", letterSpacing: -1.2 },
  description: { color: colors.muted, lineHeight: 21, fontSize: 14 },
  panel: { paddingHorizontal: 22 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: 12, color: colors.ink },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  error: { color: colors.red, fontSize: 13, lineHeight: 19 },
  spinner: { marginTop: 32 },
});
