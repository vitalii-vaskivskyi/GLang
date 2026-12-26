import { fetchWithTimeout } from "./vocabulary";
import { authOrigin, config, firestoreOrigin } from "./vocabularyConfig";

export async function deleteGlangAccount(uid: string, idToken: string) {
  const root = `projects/${config.projectId}/databases/(default)/documents`;
  const documentsUrl = `${firestoreOrigin}/v1/${root}`;
  const accountUrl = `${documentsUrl}/users/${encodeURIComponent(uid)}`;
  const accountName = `${root}/users/${uid}`;
  const headers = { Authorization: "Bearer " + idToken, "Content-Type": "application/json" };
  const collections = [
    "vocabulary", "vocabularyTerms", "vocabularyKeys", "vocabularyExamples",
    "vocabularyIndex", "vocabularyPageTitles", "vocabularyIndexJobs",
  ];

  function deleteDocuments(names: string[]) {
    return fetchWithTimeout(documentsUrl + ":commit", {
      method: "POST",
      headers,
      body: JSON.stringify({ writes: names.map((name) => ({ delete: name })) }),
    });
  }

  // Keep other sessions from writing while the vocabulary is being deleted.
  const marker = await fetchWithTimeout(documentsUrl + "/accountDeletions/" + encodeURIComponent(uid), {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      fields: { expiresAt: { timestampValue: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString() } },
    }),
  });
  if (marker.status === 401 || marker.status === 403) {
    throw new Error("Sign out, sign back in to the same GLang account, and try deleting it again.");
  }
  if (!marker.ok) throw new Error("Account deletion could not start. Please try again.");

  for (const collection of collections) {
    const url = `${accountUrl}/${collection}?pageSize=100&mask.fieldPaths=entryId`;
    const prefix = `${accountName}/${collection}/`;
    let pageToken = "";
    while (true) {
      const page = await fetchWithTimeout(url + (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""), { headers });
      if (!page.ok) throw new Error("Could not read all saved vocabulary. Try deleting the account again.");
      const { documents = [], nextPageToken } = await page.json() as {
        documents?: { name?: unknown }[];
        nextPageToken?: string;
      };
      if (!documents.length) {
        if (!nextPageToken) break;
        pageToken = nextPageToken;
        continue;
      }

      const names = documents.map(({ name }) => {
        if (typeof name !== "string" || !name.startsWith(prefix) ||
            !name.slice(prefix.length) || name.slice(prefix.length).includes("/")) {
          throw new Error("Firebase returned an unexpected vocabulary record. Account deletion stopped.");
        }
        return name;
      });
      const deleted = await deleteDocuments(names);
      if (!deleted.ok) throw new Error("Could not remove all saved vocabulary. Try deleting the account again.");
      // Start at the first page after removing records.
      pageToken = "";
    }
  }

  const profile = await deleteDocuments([accountName]);
  if (!profile.ok) throw new Error("Could not remove the account profile. Try deleting the account again.");

  const response = await fetchWithTimeout(`${authOrigin}/v1/accounts:delete?key=${encodeURIComponent(config.apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (response.ok) return;
  const result = await response.json().catch(() => null);
  const code = result?.error?.message;
  if (code === "USER_NOT_FOUND") return;
  if (response.status === 401 || ["CREDENTIAL_TOO_OLD_LOGIN_AGAIN", "INVALID_ID_TOKEN", "TOKEN_EXPIRED"].includes(code)) {
    throw new Error("Your saved vocabulary was removed. Sign out, sign back in, and delete your account again to finish.");
  }
  throw new Error("Your saved vocabulary was removed, but the account could not be deleted. Try again.");
}
