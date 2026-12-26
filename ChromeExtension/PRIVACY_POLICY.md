# GLang Privacy Policy

**Last updated: December 7, 2026**

GLang is a Chrome extension for learning languages from video subtitles. This policy explains what the extension processes, where it is sent, and how the features use it. It applies to the GLang Chrome extension.

## Information processed

- **Subtitle translations:** GLang reads subtitles for the overlay. With cue translation enabled, pausing the video or opening a word or phrase lookup sends the current cue and selected languages to MyMemory. A lookup also sends the selected word or phrase for translation.
- **Word lookups:** When the user requests a lookup, the selected English word is sent to DictionaryAPI.dev for available definitions and pronunciation.
- **Personal vocabulary:** When the user chooses to save a term while signed in, GLang saves the term, language, translation, subtitle example, source page title and URL, video position, and save time to Firebase Cloud Firestore. The signed-in Firebase account identifier associates the entry with that user's vocabulary.
- **Sign-in information:** When the user chooses Google sign-in, Google and Firebase Authentication process the sign-in flow. GLang receives the account email and authentication tokens needed to access that user's vocabulary. Tokens are held in Chrome session storage for the active browser session.
- **Preferences:** GLang stores selected settings with Chrome storage sync, which may synchronize them through the user's Chrome account according to Chrome's sync settings.

GLang does not send a browsing-history feed or general page contents to its operators. It reads subtitle data to provide the overlay. Dictionary lookups send the selected English word to DictionaryAPI.dev. Vocabulary and source details are saved to Firebase only when the user chooses to save a term while signed in.

## Service providers and sharing

GLang shares only the data needed for the requested feature with these providers:

- **MyMemory:** receives the requested cue, word, or phrase, the selected languages, and GLang’s support email.
- **DictionaryAPI.dev:** the requested English word for dictionary lookup.
- **Google and Firebase Authentication:** sign-in and account information for the optional account feature.
- **Firebase Cloud Firestore:** saved vocabulary and its associated examples and source details, scoped to the signed-in user's account by Firebase security rules.
- **Google Chrome Sync:** extension preferences, when Chrome sync is enabled by the user.

GLang does not sell personal information and does not use this information for advertising. Each provider processes requests under its own applicable terms and privacy policy.

## Storage, access, and deletion

Saved vocabulary is stored in the GLang Firebase project and is intended to be accessible only to the signed-in account that saved it. Users can view, edit, and delete vocabulary examples in the extension's Vocabulary page. Signing out clears the extension's active authentication session. To delete the GLang account and all vocabulary shared with the mobile app, sign in and open **Vocabulary → Account → Delete account**. A recent sign-in is required. A deletion record containing the account ID and an expiration time temporarily prevents older sessions from restoring deleted data. For help, use the support contact published with the Chrome Web Store listing.

Extension preferences are held in Chrome storage sync. Removing the extension or changing Chrome sync settings manages those local/synced preferences through Chrome.

## Security and policy

GLang uses HTTPS for its production network requests and Firebase authentication for account-scoped vocabulary access. The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Contact

For privacy requests or questions, contact: **grozerthebest@gmail.com**.
