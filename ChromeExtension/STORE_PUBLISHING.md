# GLang Chrome Web Store listing

Draft listing text and privacy disclosures for the Chrome Web Store Developer Dashboard. Review the release blockers at the end before submitting.

## Store listing

- **Name:** GLang
- **Category:** Education
- **Language:** English (add localized listing text separately if desired)
- **Summary (under 132 characters):** Learn languages from video subtitles with translations, word definitions, pronunciation, and a personal vocabulary.
- **Description:**

  GLang helps you learn languages while watching videos in Chrome. It finds available subtitle tracks, displays translations, and lets you explore individual words without leaving the video.

  - Translate the current subtitle by pausing or opening a word or phrase lookup.
  - Hover over a word to see dictionary definitions and pronunciation when available.
  - Load a subtitle file from your device when a player does not expose a subtitle track.
  - Save terms with their translation, subtitle context, page title, video position, and source page to your private GLang vocabulary.
  - Sign in with Google to view, search, edit, and delete saved vocabulary across sessions.
  - Adjust subtitle and language settings from the extension popup.

  Translation and dictionary lookups require an internet connection. Saving and syncing vocabulary requires signing in to a GLang account. GLang reads subtitle data on pages where it is enabled to provide the subtitle overlay.

- **Single purpose (Privacy practices):** Help users learn languages from video subtitles by displaying translations and word information and letting users save vocabulary.
- **Support contact:** grozerthebest@gmail.com. Add it as the dashboard support contact; provide a public support URL if the dashboard requires one.
- **Website URL:** Publisher project/product page, if available.
- **Privacy policy URL:** Host `PRIVACY_POLICY.md` as a public web page and enter that URL in the dedicated dashboard field.

## Privacy practices dashboard notes

- **Remote code:** MyMemory and dictionary responses contain data. The extension packages its JavaScript.
- **`storage`:** Stores user-selected extension preferences using Chrome storage. Preferences include enablement and language/subtitle options.
- **`identity`:** Starts the user-requested Google sign-in flow for the optional cloud vocabulary feature.
- **`sidePanel`:** Displays the video transcript in Chrome's side panel and lets users select a subtitle cue to jump to that point in the video.
- **Host access:** The extension injects subtitle detection and display code into pages and frames so it can find video subtitle tracks and render the overlay. MyMemory receives the requested subtitle cue, word, or phrase, along with the selected languages. This is broad access and should be narrowed to optional host permissions if feasible before submission.
- **Data types to declare:** Website content (subtitle text and saved subtitle context); personal information (Google account email); authentication information (session tokens); user activity (saved source-page URL/title and video position, only as part of a saved vocabulary example); user-generated content (saved terms/notes/context if applicable). Match these labels to the current dashboard checkbox wording.
- **Third-party sharing:** MyMemory receives the requested text, languages, and GLang’s support email. DictionaryAPI.dev receives the looked-up English word. Firebase Authentication/Google receives sign-in requests and account identifiers; Cloud Firestore stores vocabulary data for the signed-in user. Chrome Sync may sync extension preferences under the user's Chrome account settings.
- **Purpose:** These transfers provide translation, dictionary, sign-in, and user-requested vocabulary sync features. Do not certify any data category or Limited Use declaration unless the publisher's practices and provider configuration support it.
- **Permission justifications:** `storage` is used to persist extension preferences; `identity` is used only when the user chooses Google sign-in for vocabulary sync. Host access is used to read subtitles and show the user-requested overlay on video pages.

## Assets and package checklist

- Store icon: use `src/icons/icon128.png` (128 × 128).
- Screenshots: prepare at least one, up to five, at 1280 × 800 or 640 × 400. Show the real overlay on a video, a word definition card, the popup settings, and the vocabulary page. Use product UI only and avoid implying endorsement by video platforms.
- Small promotional tile: optional, 440 × 280. Marquee image: optional, 1400 × 560.
- From the repository root, install the build dependencies with `npm ci --prefix ChromeExtension`.
- Run `ChromeExtension\build-prod.cmd` and upload the generated `ChromeExtension/build/prod/glang-<version>.zip`.
- Confirm the uploaded package version, permissions, and behavior match these claims.

## Release blockers to resolve

1. Publish the privacy policy at a stable public URL and put the same URL in the dashboard.
2. Confirm publisher identity and that grozerthebest@gmail.com is monitored for support and privacy requests.
3. Capture store screenshots; none are included in the repository.
4. Review the broad `<all_urls>` page access. The extension supports video subtitle discovery on arbitrary sites, but Chrome Web Store policy expects the narrowest permissions that can provide the feature.
5. Confirm the provider-side privacy/retention terms for MyMemory, dictionaryapi.dev, Google sign-in, and Firebase. The policy describes what GLang sends but does not make claims about those providers' retention practices.
6. There is no account-wide deletion control in the current extension. Users can delete saved vocabulary entries/examples individually; decide whether that is sufficient for the service and explain any account deletion route before release.
