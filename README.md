# GLang

[Install GLang from the Chrome Web Store](https://chromewebstore.google.com/detail/glang/bhdjcppcngpjodjpdhgggbbciocbcdep)

GLang helps you learn languages while watching videos in Chrome. It displays the original subtitles during playback and translates the current cue when you pause or open a lookup. Hover over a word to look it up, or drag across words in a subtitle and release to translate the phrase. English lookups can also show definitions and pronunciation.

Choose the subtitle and translation languages in the extension popup. GLang can detect available subtitle tracks or load a local `.srt` or `.vtt` file. Sign in to save words and phrases with their subtitle context, source page, and playback position. The Vocabulary page lets you search, filter, sort, and edit saved entries.

With a timed subtitle track loaded, press **Alt+Shift+Left** for the previous subtitle, **Alt+Shift+Down** to replay the current subtitle, or **Alt+Shift+Right** for the next subtitle. These shortcuts also work while the transcript side panel has focus. Between subtitles, replay starts the last line. Previous and next keep the player's current play or pause state.

Press **Alt+Shift+Up** (Option+Shift+Up on macOS) or choose **Open transcript** in the extension popup to search the current subtitle track in Chrome’s side panel. On Chrome 142 or later, press the same shortcut again or choose **Close transcript** in the popup to close it. Click a timestamp to jump to that line, or click a word to look it up. Drag across several words in a line and release to translate the phrase. Save either lookup with the original subtitle and timestamp. The full transcript highlights and centers the current line as the video plays. Turn off **Follow playback** to read earlier subtitles, then use **Go to current cue** to return to the current line.

Translation uses MyMemory and English dictionary lookups use DictionaryAPI.dev. Both require an internet connection.

## Run the Chrome extension locally

Use Chrome and Node.js 22. To test sign-in and saved vocabulary locally, install the Firebase CLI and a Java JDK as described in the [emulator setup guide](LOCAL_FIREBASE.md).

Run these commands from the repository root in PowerShell:

```powershell
npm ci --prefix ChromeExtension
.\start-local-firebase.cmd
.\ChromeExtension\build-local.cmd
```

In Chrome, open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select `ChromeExtension/build/local`. Open **Vocabulary** to create a local test account. After rebuilding, reload the unpacked extension and refresh the video page.

## Build the extension for release

```powershell
npm ci --prefix ChromeExtension
.\ChromeExtension\build-prod.cmd
```

The script writes `ChromeExtension/build/prod/glang-chrome-<version>.zip` using the production Firebase configuration. The extension version is set in the [Chrome manifest](ChromeExtension/src/manifest.json). For release instructions, see the [Firebase setup guide](ChromeExtension/FIREBASE.md) and [Chrome Web Store listing draft](ChromeExtension/STORE_PUBLISHING.md).

## Mobile app

The Expo companion app manages vocabulary. The Chrome extension and mobile app use the same Firebase project and sign-in accounts. The clients currently store vocabulary in separate Firestore collections.

```powershell
cd MobileApp
npm ci
npm run typecheck
```

See the [mobile app guide](MobileApp/README.md) for native builds, Google sign-in, and local emulator accounts.

## Project layout

| Path | Contents |
| --- | --- |
| [ChromeExtension](ChromeExtension/) | Manifest V3 extension, subtitle overlay, popup, and Vocabulary page |
| [MobileApp](MobileApp/) | Expo vocabulary companion app |
| [Firestore rules](firestore.rules) and [indexes](firestore.indexes.json) | Firebase access controls and vocabulary query indexes |
| [index.html](index.html) | Public product page |
| [Api](Api/README.md) | Standalone ASP.NET saved-words API |

## Privacy and account deletion

To delete your GLang account and saved vocabulary, sign in again if prompted and confirm deletion from **Vocabulary → Account → Delete account** in Chrome or **Privacy and account → Account deletion → Delete account** in the mobile app.

[Chrome extension privacy policy](ChromeExtension/privacy-policy.html) · [Android privacy policy](MobileApp/privacy-policy.html) · [Email GLang support](mailto:grozerthebest@gmail.com)
