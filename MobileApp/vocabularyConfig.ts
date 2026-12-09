import Constants from "expo-constants";
import { Platform } from "react-native";

type PublicConfig = {
  projectId: string;
  apiKey: string;
  googleWebClientId: string;
  iosClientId?: string;
  privacyPolicyUrl?: string;
  emulators: boolean;
  emulatorHost?: string;
  languages: [string, string][];
};

export const config = Constants.expoConfig?.extra?.vocabulary as PublicConfig;
export const languages = config.languages;
export const languageName = (code: string) => languages.find(([id]) => id === code)?.[1] ?? code;

const emulatorHost = config.emulatorHost || (Platform.OS === "android" ? "10.0.2.2" : "127.0.0.1");
export const authOrigin = config.emulators ? `http://${emulatorHost}:9099/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
export const tokenOrigin = config.emulators ? `http://${emulatorHost}:9099/securetoken.googleapis.com` : "https://securetoken.googleapis.com";
export const firestoreOrigin = config.emulators ? `http://${emulatorHost}:8080` : "https://firestore.googleapis.com";
