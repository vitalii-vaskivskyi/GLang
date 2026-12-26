interface ExtensionAccountDeletionOptions {
  uid: string;
  idToken: string;
  documentsUrl: string;
  deleteAccountUrl: string;
  request: (url: string, init?: RequestInit) => Promise<Response>;
}

async function deleteGlangAccount({
  uid, idToken, documentsUrl, deleteAccountUrl, request,
}: ExtensionAccountDeletionOptions) {
  const accountPath = "/users/" + encodeURIComponent(uid);
  const accountName = documentsUrl.slice(documentsUrl.indexOf("/v1/") + 4) + "/users/" + uid;
  const collections = [
    "vocabulary", "vocabularyTerms", "vocabularyKeys", "vocabularyExamples",
    "vocabularyIndex", "vocabularyPageTitles", "vocabularyIndexJobs",
  ];
  const headers = { Authorization: "Bearer " + idToken, "Content-Type": "application/json" };

  async function commit(writes: { delete: string }[]) {
    return request(documentsUrl + ":commit", {
      method: "POST", headers, body: JSON.stringify({ writes }),
    });
  }

  // Block writes from other sessions before reading the first page.
  const marker = await request(documentsUrl + "/accountDeletions/" + encodeURIComponent(uid), {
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
    const url = documentsUrl + accountPath + "/" + collection + "?pageSize=100&mask.fieldPaths=entryId";
    let pageToken = "";
    while (true) {
      const page = await request(url + (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""), { headers });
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
      const prefix = accountName + "/" + collection + "/";
      const writes = documents.map(({ name }) => {
        if (typeof name !== "string" || !name.startsWith(prefix) ||
            !name.slice(prefix.length) || name.slice(prefix.length).includes("/")) {
          throw new Error("Firebase returned an unexpected vocabulary record. Account deletion stopped.");
        }
        return { delete: name };
      });
      const response = await commit(writes);
      if (!response.ok) throw new Error("Could not remove all saved vocabulary. Try deleting the account again.");
      // Start from the first page after deleting records so none are skipped.
      pageToken = "";
    }
  }

  const profile = await commit([{ delete: accountName }]);
  if (!profile.ok) throw new Error("Could not remove the account profile. Try deleting the account again.");

  const response = await request(deleteAccountUrl, {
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

