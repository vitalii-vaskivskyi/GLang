# Firebase setup for GLang

The extension stores typed Firestore documents under `users/{Firebase UID}`. Terms are in
`vocabularyTerms`, their subtitle examples are in `vocabularyExamples`, and
`vocabularyKeys` connects each term and language to its stable entry ID. Google sign-in
supplies the Firebase ID token used for Firestore requests. Mobile uses the separate
`vocabulary` collection.

Firestore rules require a non-blank term of up to 100 characters and a source language.
Each subtitle example requires a non-blank translation of up to 500 characters, a source URL of
up to 2,048 characters, a nonnegative video time, and a server-assigned timestamp. Subtitle context
and page title may be empty and have limits of 1,000 and 300 characters respectively.

## Configure Firebase

1. In Firebase Console, create or select a project. When creating its Cloud Firestore database,
   select Warsaw (`europe-central2`).
2. In Authentication, enable the Google provider.
3. In Project settings, copy the project ID and Web API key.
4. Create a Google OAuth 2.0 client ID of type **Web application**. Add the extension redirect URI
   `https://<extension-id>.chromiumapp.org/` as an authorized redirect URI. Find the extension ID
   at `chrome://extensions` after loading the unpacked extension. If its ID changes, update the URI.
5. Set the project ID, Web API key, and Google OAuth client ID in `ChromeExtension/src/firebase-config.ts`.
   From the repository root, run `npm ci --prefix ChromeExtension` to install the build dependencies,
   then run `ChromeExtension\build-prod.cmd` to rebuild
   `ChromeExtension/build/prod/glang-chrome-<version>.zip`. For unpacked testing, extract the ZIP and use **Load unpacked** on
   the extracted folder. Open **Vocabulary** and choose **Continue with Google**.
6. Deploy the Firestore rules and indexes before distributing the extension build.

## Deploy Firestore on Spark

The extension reads a page of 50 terms at a time from Firestore. The index supports language,
exact page title, term or translation prefix, and sorting by creation time, term, or translation.
Translation search and sorting use the first translation displayed for a term.
The page-title dropdown reads distinct titles for the selected language from `vocabularyPageTitles`.
The extension records pending index updates with each vocabulary change and finishes any
interrupted updates when the vocabulary page is opened. Firestore runs the filter, sort, and
pagination queries against the resulting index documents.

With the Firebase CLI installed, run the following from the repository root. Replace
`YOUR_PROJECT_ID` with the project ID used by the extension.

```powershell
firebase.cmd deploy --only firestore --project YOUR_PROJECT_ID
```

Wait for the composite indexes to finish building in the Firebase console before releasing the
extension. Vocabulary reads, writes, and deletes count against the project's Spark quota.
[Firestore free quota](https://firebase.google.com/docs/firestore/quotas)

### Account deletion

Deploy the current Firestore rules before distributing builds with **Delete account**.
Both clients use the signed-in user's credentials and require a recent sign-in. They
block concurrent writes, remove the account's legacy and indexed vocabulary, then
delete the Firebase Authentication user. An interrupted deletion can be retried.

The `accountDeletions` collection holds the account ID and an expiry time to block
writes with older tokens. Expired records no longer affect access. Project
administrators can remove expired records as part of routine maintenance. Projects
with billing can optionally configure [Firestore TTL](https://firebase.google.com/docs/firestore/ttl)
on `accountDeletions.expiresAt` to prune these records automatically.

Google's OAuth consent configuration and Firebase's Google provider must use compatible client
configuration. The values in `ChromeExtension/src/firebase-config.ts` are public client identifiers and are visible in
the installed extension. Do not put a service account key or other privileged credential there.
Firestore security rules and Firebase Authentication provide the data access boundary.
