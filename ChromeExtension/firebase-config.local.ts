// Shared by the local Chrome extension build and MobileApp's Firebase emulator mode.
var FIREBASE_CONFIG: Readonly<FirebaseConfig> = Object.freeze({
  projectId: "demo-glang-local",
  apiKey: "fake-api-key",
  googleClientId: "363289805256-6fsfsj6qqe6ejcr9nsb2j22aopoq9u6d.apps.googleusercontent.com",
  useEmulators: true,
  authEmulatorUrl: "http://127.0.0.1:9099",
  firestoreEmulatorUrl: "http://127.0.0.1:8080",
});
