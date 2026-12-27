# GLang Chrome Web Store publishing

Use this guide to prepare the store listing, complete Privacy practices, and submit a Chrome extension release.

## Store listing

[Published GLang listing](https://chromewebstore.google.com/detail/glang/bhdjcppcngpjodjpdhgggbbciocbcdep)

- **Name:** GLang
- **Category:** Education
- **Language:** English
- **Summary:** Translate video subtitles, look up words, and save vocabulary with GLang. This text comes from the [manifest](src/manifest.json).
- **Description:**

  GLang helps you learn languages while watching videos in Chrome. It displays the original subtitles during playback and can translate the current line when you pause or open a lookup.

  - Hover over a word or select a phrase to translate it. English word lookups can also show definitions and pronunciation.
  - Open the searchable transcript in Chrome's side panel, follow along as the video plays, and click a timestamp to jump to that line.
  - Use keyboard shortcuts to jump to the previous or next subtitle or replay the current one.
  - Choose the subtitle and translation languages in the popup. Load a local SRT or WebVTT file when the player does not expose a subtitle track.
  - Sign in with Google to save words and phrases with their translation, subtitle example, source page title and link, and playback position. Search, edit, or delete saved examples in Vocabulary.

  Translation and dictionary lookups require an internet connection. Saving vocabulary requires a GLang account.

- **Support contact:** grozerthebest@gmail.com
- **Website URL:** Use the public URL of the [GLang product page](../index.html).
- **Privacy policy URL:** Use the public URL of the [Chrome extension privacy policy](privacy-policy.html).

## Privacy practices

- **Single purpose:** Help users learn languages from video subtitles through translation, transcript navigation, word lookups, and saved vocabulary.
- **`storage`:** Saves extension preferences, including subtitle and translation settings and whether the transcript follows playback. It also keeps sign-in tokens and temporary subtitle track information in Chrome session storage.
- **`identity`:** Starts Google sign-in when the user chooses to sign in to save or manage their vocabulary.
- **`sidePanel`:** Displays the video transcript in Chrome's side panel and lets users select a subtitle cue to jump to that point in the video.
- **Host access:** Uses `<all_urls>` to detect subtitle tracks and display subtitles on video pages and in embedded player frames across sites. Uses `identitytoolkit.googleapis.com` for Google sign-in to Firebase and GLang account deletion, `securetoken.googleapis.com` to refresh Firebase sign-in tokens, and `firestore.googleapis.com` to read, save, edit, and delete the signed-in user's vocabulary and examples.
- **Remote code:** Select **No**. GLang runs JavaScript packaged with the extension. It uses remote services for translations, dictionary results, sign-in, and vocabulary data.
- **Data usage:** Disclose personally identifiable information (Google account email and Firebase account ID), authentication information (session tokens), website content (subtitle lines and selected words or phrases), and web history (the source page URL and title attached to a saved example). The saved example also includes the playback position and save time. Check these disclosures against the current dashboard labels and the published policy before certifying them.
- **Service providers:** MyMemory receives the text requested for translation, the selected languages, and GLang's support email. DictionaryAPI.dev receives the requested English word. Google and Firebase Authentication handle sign-in. Cloud Firestore stores account-scoped vocabulary and source details. Chrome Sync may synchronize preferences when enabled.
- **Account deletion:** In **Vocabulary → Account → Delete account**, a recently signed-in user can delete the GLang account and saved vocabulary, including vocabulary associated with the same account in the mobile app. The deletion record uses an account ID and an expiry time to block older sessions from restoring deleted data. See the [Firebase setup guide](FIREBASE.md#account-deletion) for the production rules and deletion record retention.

## Store assets

- **Store icon:** [icon128.png](src/icons/icon128.png), 128 × 128.
- **Screenshots:** [Popup](screenshots/popup.png) and [Vocabulary](screenshots/vcabulary.png) are both 1280 × 800. The store accepts one to five screenshots at 1280 × 800 or 640 × 400.
- **Small promo tile:** [banner.jpg](screenshots/banner.jpg), 440 × 280, optional.
- **Marquee promo tile:** 1400 × 560, optional.

See [Chrome Web Store listing requirements](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#graphic-assets).

## Build and submit an update

1. Bump `version` in [src/manifest.json](src/manifest.json). When the version increase is pushed to the default branch, the [Chrome extension release workflow](../.github/workflows/release-chrome-extension.yml) creates a GitHub release tagged `chrome-v<version>` with `glang-chrome-<version>.zip` attached. For a version already on the default branch, run **Chrome extension release** manually from the **Actions** tab.
2. To build the same ZIP locally, run these commands from the repository root. The package is written to `ChromeExtension/build/prod/glang-chrome-<version>.zip`.

   ```powershell
   npm ci --prefix ChromeExtension
   .\ChromeExtension\build-prod.cmd
   ```

3. Confirm the production Firebase rules and indexes are deployed. Test the subtitle overlay, transcript, sign-in, vocabulary, and account deletion with a disposable test account. [Firebase setup guide](FIREBASE.md)
4. In the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole), open the existing GLang item and choose **Package → Upload new package**. Upload the ZIP and check the draft version.
5. Check the listing and distribution settings. Open the public privacy policy URL while signed out and verify that it matches the package's data handling. Review the broad host access against the current feature requirements and confirm the support address is monitored. [Chrome Web Store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)
6. Complete any missing **Privacy practices** fields, including a justification for each permission, and save the draft. Click **Submit for review** and choose automatic or manual publishing after approval. If the button is disabled, check the dashboard message for any remaining required fields. [Chrome Web Store update guide](https://developer.chrome.com/docs/webstore/update)
