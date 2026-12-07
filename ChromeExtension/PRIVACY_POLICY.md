# GLang Privacy Policy

**Last updated: December 7, 2026**

GLang is a Chrome extension for learning languages from video subtitles. This policy explains what the extension processes, where it is sent, and how the features use it. It applies to the GLang Chrome extension.

## Information processed

- **Subtitle content:** When GLang is enabled on a page, it looks for subtitle tracks and subtitle files so it can display them. When a translation is requested, the subtitle text and selected source and target languages are sent to MyMemory Translation API to return a translation. If the user loads a subtitle file, its contents are processed for the same feature.
- **Dictionary lookups:** When the user requests information for an English word, that word is sent to DictionaryAPI.dev to retrieve available definitions and pronunciation data.
- **Saved vocabulary:** If the user signs in and chooses to save a word, GLang sends the word, language, translation, subtitle context, source page URL and title, video position, and save time to the GLang Firebase/Cloud Firestore project. The signed-in user's Firebase account identifier associates the records with that user's vocabulary.
- **Sign-in information:** When the user chooses Google sign-in, Google and Firebase Authentication process the sign-in flow. GLang receives the account email and authentication tokens needed to access that user's vocabulary. Tokens are held in Chrome session storage for the active browser session.
- **Preferences:** GLang stores selected settings with Chrome storage sync, which may synchronize them through the user's Chrome account according to Chrome's sync settings.

GLang does not send a browsing history feed or page contents to its operators. Source page details are stored with a vocabulary record only when the user chooses to save a word. Subtitle text is sent to MyMemory only when a translation is requested. English words are sent to DictionaryAPI.dev when the user requests a word lookup.

## Service providers and sharing

GLang shares only the data needed for the requested feature with these providers:

- **MyMemory Translation API:** subtitle text and source/target languages for translation.
- **DictionaryAPI.dev:** the requested English word for dictionary lookup.
- **Google and Firebase Authentication:** sign-in and account information for the optional account feature.
- **Firebase Cloud Firestore:** saved vocabulary and its associated examples and source details, scoped to the signed-in user's account by Firebase security rules.
- **Google Chrome Sync:** extension preferences, when Chrome sync is enabled by the user.

GLang does not sell personal information and does not use this information for advertising. Each provider processes requests under its own applicable terms and privacy policy.

## Storage, access, and deletion

Saved vocabulary is stored in the GLang Firebase project and is intended to be accessible only to the signed-in account that saved it. Users can view, edit, and delete vocabulary occurrences in the extension's Vocabulary page. Signing out clears the extension's active authentication session, but does not delete saved cloud vocabulary. The current extension does not provide an account-wide deletion control; contact the publisher using the support contact published with the Chrome Web Store listing to request account data deletion.

Extension preferences are held in Chrome storage sync. Removing the extension or changing Chrome sync settings manages those local/synced preferences through Chrome.

## Security and policy

GLang uses HTTPS for its production network requests and Firebase authentication for account-scoped vocabulary access. The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Contact

For privacy requests or questions, contact: **smjthebest@gmail.com**.
