# GLang (Expo)

Manage the vocabulary you save with the GLang Chrome extension. Sign in with the same Google account to see words, phrases, and every saved occurrence. Choose a word language, search terms and translations, filter by page title, or open a source video at its saved timestamp. You can also add a term with a source link, edit a term or an occurrence, and remove individual occurrences or whole entries.

The app and extension use the same Firebase project, owner-only rules, and vocabulary format. On mobile, select the word language before choosing **Add term**. A source URL is optional; you can also add a page title, video duration (`MM:SS` or `H:MM:SS`), translation, and context.

## Google sign-in

Install the dependencies from `MobileApp`.

```sh
npm ci
```

- Enable the Google provider for the [extension’s Firebase project](../ChromeExtension/FIREBASE.md).
- For Android, register an Android OAuth client for `com.glang` with the SHA-1 fingerprint of the certificate that signs the build. Register each signing certificate used by development and release builds.
- For iOS, register an iOS OAuth client for `com.glang` and set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` to that client ID before building. The Expo config adds its callback scheme.
- The mobile app reads its Firebase settings and Google web client ID from `firebase-config.js` (or `firebase-config.local.js` when using emulators). These files are separate from the Chrome extension configs, while both apps can continue using the same Firebase project and per-user data.

Build and run with `npx expo run:android` or `npx expo run:ios` (macOS with Xcode). Google sign-in requires a native build with these OAuth settings. Rebuild when changing the mobile Firebase or OAuth config. See [Expo’s Google sign-in setup](https://docs.expo.dev/guides/google-authentication/).

## Android production build

Run EAS commands from `MobileApp` in the full repository. Expo reads the mobile Firebase configuration from this directory and the shared language list from the parent directory.

1. Run `npm ci` and `npm run typecheck`.
2. Run `npx eas-cli@latest login` and `npx eas-cli@latest init`. Link the app to the intended Expo account and project. If EAS prints a project ID for manual configuration, add it as `expo.extra.eas.projectId` in `app.json`.
3. Use `npx eas-cli@latest credentials --platform android` to configure the upload keystore for `com.glang`. Use the existing upload key if this package already has a Play listing. If a listing already has a version code, initialize EAS to that version with `npx eas-cli@latest build:version:set --platform android`.
4. Register the Android OAuth client for the signing certificate installed on the device. Use the EAS keystore SHA-1 for a directly installed preview APK and the Play **app signing** SHA-1 for builds installed from Google Play. Both registrations use `com.glang` in the same Google Cloud project as Firebase.

```sh
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform android --profile production
```

The preview profile builds an installable APK. Use it to test Google sign-in, vocabulary sync with the extension, editing, and sign-out on a device. The production profile builds a signed AAB and increments the Android version code in EAS. Both profiles select the production Firebase backend. [Expo Android build formats](https://docs.expo.dev/build-reference/apk/)

### Before submitting to Google Play

Publish [the Android privacy policy](privacy-policy.html) at a public HTTPS URL and set that URL as `EXPO_PUBLIC_PRIVACY_POLICY_URL` in the EAS production environment before building. Use the published URL in the listing and its `#account-deletion` section for the account deletion resource. Confirm the support mailbox is monitored and that the publisher can verify requests and remove both Firebase Authentication accounts and their saved Firestore vocabulary. The app’s **Privacy and account** screen lets users request deletion by email.

Complete the Play Console Data safety form for the app’s actual data handling, upload the AAB to an internal test track, and verify Google sign-in again on the Play-installed build. [Google Play user data policy](https://support.google.com/googleplay/android-developer/answer/10144311)

## Local Firebase accounts

Start the [local Firebase emulators](../LOCAL_FIREBASE.md), then start Expo with emulator mode enabled. In PowerShell from `MobileApp`:

```powershell
$env:EXPO_PUBLIC_FIREBASE_EMULATORS = "1"
npm start
```

Open the app and choose **Create test user**, or sign in with the same test email and password used in the local extension. Email/password test accounts work in Expo Go and native builds. Emulator mode uses `10.0.2.2` on an Android emulator and `127.0.0.1` on an iOS simulator. For a physical device, set `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST` to your computer’s LAN IP before starting Expo, and bind the Auth and Firestore emulators to a LAN-accessible interface on a trusted network. Restart Expo when switching between local and production Firebase.
