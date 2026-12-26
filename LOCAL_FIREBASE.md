# GLang local Firebase testing

This setup runs Firebase Authentication and Cloud Firestore on your machine, with a separate
unpacked extension build that points only at the emulators. It uses a demo project ID and local
test accounts. Optional Google sign-in contacts Google for OAuth, then exchanges the credential
with the local Auth emulator; Firestore data stays local.

## Prerequisites

- Node.js 22
- Java JDK 21 (recommended for the current Firestore emulator)
- Chrome or another Chromium browser

The Firebase CLI was not installed when this setup was prepared. Install it once:

```powershell
npm install -g firebase-tools
```

The emulator suite can use a `demo-` project ID without logging in to Firebase. A demo project
keeps requests within the emulators and avoids accidental use of live Firebase resources.

## Start the emulators

From the repository root, run:

```bat
start-local-firebase.cmd
```

The launcher starts the Auth emulator on `127.0.0.1:9099`, Firestore on `127.0.0.1:8080`,
and the Emulator UI on `127.0.0.1:4000`. The Firestore emulator loads the same owner-only rules used by the app from
`firestore.rules` at the repository root. On shutdown, the script exports local accounts and data to the
git-ignored `.firebase-emulator-data` folder and imports them on the next run.

## Build and load the local extension

Install the extension's build dependencies from the repository root with `npm ci --prefix ChromeExtension`.
In a second PowerShell window, from the repository root, run:

```bat
ChromeExtension\build-local.cmd
```

In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and
select `ChromeExtension/build/local`. This build has an emulator-only configuration and a local
email/password test-account form. The production extension and its ZIP package keep their normal Firebase
configuration. Each build compiles its Firebase configuration from the corresponding TypeScript
file in `ChromeExtension/src`.

To regenerate the production package, run `ChromeExtension\build-prod.cmd` from the repository root.
It writes `ChromeExtension\build\prod\glang-<version>.zip` and excludes the local emulator config and build.

For Google sign-in tests, find the local build's extension ID on `chrome://extensions` and add
`https://<local-extension-id>.chromiumapp.org/` as an authorized redirect URI on its Google OAuth
client. The browser still contacts Google for sign-in, but GLang exchanges that ID token with the
local Auth emulator; Firestore writes stay local. For fully offline Auth testing, use the local
email/password test-account form instead.

Open the extension's **Vocabulary** page and choose **Create test user**. Use **Sign out**, then
create a second test user to check per-user isolation: each account should see only the entries
saved while signed into that account.

Open `http://127.0.0.1:4000` to inspect Auth users, Firestore documents, and rule evaluation traces.
Chrome terms appear under `users/{uid}/vocabularyTerms/{entryId}`. Their subtitle examples
are in the sibling `vocabularyExamples` collection. Stop the emulators with Ctrl+C;
the script exports state for the next run.

Subtitle and popup translations use MyMemory over the network. The emulator setup applies to
Firebase Authentication and Firestore.

## References

- [Install and configure the Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure)
- [Connect to the Authentication emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)
- [Connect to the Firestore emulator](https://firebase.google.com/docs/emulator-suite/connect_firestore)
- [Firebase CLI installation](https://firebase.google.com/docs/cli)
