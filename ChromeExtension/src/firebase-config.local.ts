// Shared by the local Chrome extension build and MobileApp's Firebase emulator mode.
var FIREBASE_CONFIG: Readonly<FirebaseConfig> = Object.freeze({
  projectId: "glang-40521",
  apiKey: "AIzaSyCHlj6vYppjBwhibsE3TBu_vr_3Ck8DcYI",
  googleClientId: "363289805256-6fsfsj6qqe6ejcr9nsb2j22aopoq9u6d.apps.googleusercontent.com",
  useEmulators: false,
  authEmulatorUrl: "http://127.0.0.1:9099",
  firestoreEmulatorUrl: "http://127.0.0.1:8080",
});
