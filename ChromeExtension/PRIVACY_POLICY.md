# GLang Privacy Policy

**Last updated: December 27, 2026**

GLang is a Chrome extension for learning languages from video subtitles. This policy explains what the extension processes, where it is sent, and how the features use it. It applies to the GLang Chrome extension.

## Information processed

- **Subtitle tracks:** GLang reads subtitles from detected tracks or a subtitle file you choose to display the overlay and searchable transcript. It may fetch subtitle files from the video site or its subtitle provider. Chrome session storage holds temporary track information, such as track labels and the active track, during the browser session.
- **Subtitle translations:** When cue translation is enabled, pausing the video or opening a lookup can send the current subtitle and selected languages to MyMemory. Looking up a word or phrase sends the selected text and languages for translation.
- **Word lookups:** GLang sends a selected English word to DictionaryAPI.dev for definitions and pronunciation. If you play a pronunciation recording, GLang requests the audio from the host listed in the dictionary result.
- **Personal vocabulary:** When the user chooses to save a term while signed in, GLang saves the term, language, translation, subtitle example, source page title and URL, video position, and save time to Firebase Cloud Firestore. The signed-in Firebase account identifier associates the entry with that user's vocabulary.
- **Sign-in information:** When the user chooses Google sign-in, Google and Firebase Authentication process the sign-in flow. GLang receives your account email, Firebase account ID, and the authentication tokens needed to access your vocabulary. Tokens are held in Chrome session storage for the active browser session.
- **Preferences:** GLang stores settings such as language and subtitle display preferences with Chrome storage sync. Chrome may sync them through your Chrome account. The transcript’s Follow playback setting is stored locally in Chrome.

GLang saves source page titles, links, and video positions in Firebase when you save a vocabulary example while signed in. GLang does not collect a general browsing history.

## Service providers and sharing

GLang shares only the data needed for the requested feature with these providers:

- **MyMemory:** receives the requested cue, word, or phrase, the selected languages, and GLang’s support email.
- **DictionaryAPI.dev:** the requested English word for dictionary lookup.
- **Google and Firebase Authentication:** sign-in and account information for the optional account feature.
- **Firebase Cloud Firestore:** saved vocabulary and its associated examples and source details, scoped to the signed-in user's account by Firebase security rules.
- **Google Chrome Sync:** extension preferences, when Chrome sync is enabled by the user.

GLang does not sell personal information and does not use this information for advertising. Each provider processes requests under its own applicable terms and privacy policy.

## Storage, access, and deletion

Saved vocabulary is stored in the GLang Firebase project and is intended to be accessible only to the signed-in account that saved it. Users can view, edit, and delete vocabulary examples in the extension's Vocabulary page. Signing out clears the extension's active authentication session.

## Delete your GLang account

To delete your GLang account and saved vocabulary, sign in and open **Vocabulary → Account → Delete account**. A recent sign-in is required. If the process is interrupted, sign in and try again.

A deletion record containing your account ID and an expiration time blocks older sessions from restoring deleted vocabulary until the record expires. If you cannot access the extension, [request account deletion by email](mailto:grozerthebest@gmail.com?subject=GLang%20account%20deletion) from the address you use for GLang.

## Security and policy

GLang connects to Firebase, MyMemory, and DictionaryAPI.dev over HTTPS. Firebase authentication and Firestore rules restrict access to vocabulary by account. The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## Contact

For privacy requests or questions, contact: **grozerthebest@gmail.com**.
