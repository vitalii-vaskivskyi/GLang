const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function configConstant(directory, file, name) {
  const script = fs.readFileSync(path.join(directory, file), "utf8");
  return vm.runInNewContext(script + "\n" + name);
}

module.exports = ({ config }) => {
  const emulators = process.env.EXPO_PUBLIC_FIREBASE_EMULATORS === "1";
  const firebase = configConstant(__dirname, emulators ? "firebase-config.local.js" : "firebase-config.js", "FIREBASE_CONFIG");
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  const iosUrlScheme = iosClientId?.split(".").reverse().join(".");
  const privacyPolicyUrl = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim();
  if (privacyPolicyUrl && new URL(privacyPolicyUrl).protocol !== "https:") {
    throw new Error("EXPO_PUBLIC_PRIVACY_POLICY_URL must be an HTTPS address.");
  }

  return {
    ...config,
    ...(emulators ? {
      ios: {
        ...config.ios,
        infoPlist: {
          ...config.ios?.infoPlist,
          NSLocalNetworkUsageDescription: "GLang connects to Firebase emulators on your local network.",
          NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
        },
      },
    } : {}),
    plugins: [
      ...(config.plugins ?? []),
      ...(emulators ? [["expo-build-properties", { android: { usesCleartextTraffic: true } }]] : []),
      ...(iosUrlScheme ? [["@react-native-google-signin/google-signin", { iosUrlScheme }]] : []),
      "expo-secure-store",
    ],
    extra: {
      ...config.extra,
      vocabulary: {
        projectId: firebase.projectId,
        apiKey: firebase.apiKey,
        googleWebClientId: firebase.googleClientId,
        iosClientId,
        privacyPolicyUrl,
        emulators,
        emulatorHost: process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim(),
        languages: configConstant(path.join(__dirname, ".."), "languages.js", "VOCABULARY_LANGUAGES"),
      },
    },
  };
};
