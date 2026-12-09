# Firebase setup for GLang

The extension stores vocabulary entries and all subtitle occurrences in Firestore at
`users/{Firebase UID}/vocabulary/{entry ID}`. Google sign-in supplies a Firebase ID token;
the extension sends Firestore requests with that token. No changes to the Saved Words API
backend are required.

## Configure Firebase

1. In Firebase Console, create or select a project and create its Cloud Firestore database.
2. In Authentication, enable the Google provider.
3. In Project settings, copy the project ID and Web API key.
4. Create a Google OAuth 2.0 client ID of type **Web application**. Add the extension redirect URI
   `https://<extension-id>.chromiumapp.org/` as an authorized redirect URI. Find the extension ID
   at `chrome://extensions` after loading the unpacked extension. If its ID changes, update the URI.
5. Set the project ID, Web API key, and Google OAuth client ID in `ChromeExtension/firebase-config.ts`.
   From the repository root, run `npm ci --prefix ChromeExtension` to install the build dependencies,
   then run `ChromeExtension\build-prod.cmd` to rebuild
   `ChromeExtension/glang.zip`. For unpacked testing, extract the ZIP and use **Load unpacked** on
   the extracted folder. Open **Vocabulary** and choose **Continue with Google**.
6. Publish the repository root's `firestore.rules` in Firebase Console under Firestore Database → Rules.
   These rules scope all vocabulary reads and writes to the authenticated user's UID.

Google's OAuth consent configuration and Firebase's Google provider must use compatible client
configuration. The values in `ChromeExtension/firebase-config.ts` are public client identifiers and are visible in
the installed extension. Do not put a service account key or other privileged credential there.
Firestore security rules and Firebase Authentication provide the data access boundary.
