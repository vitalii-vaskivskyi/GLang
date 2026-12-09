const rows = document.getElementById("rows")!;
const msg = document.getElementById("msg")!;
const count = document.getElementById("count")!;
const search = document.querySelector<HTMLInputElement>("input#search")!;
const pageTitleFilter = document.querySelector<HTMLSelectElement>("select#pageTitleFilter")!;
const detailsDialog = document.querySelector<HTMLDialogElement>("dialog#detailsDialog")!;
const detailsContent = document.getElementById("detailsContent")!;
const languageFilter = document.querySelector<HTMLSelectElement>("select#languageFilter")!;
const previousPage = document.querySelector<HTMLButtonElement>("button#previousPage")!;
const nextPage = document.querySelector<HTMLButtonElement>("button#nextPage")!;
const pageLabel = document.getElementById("pageLabel")!;
let selectedLanguage = "en";
let page = 1;
let totalPages = 1;
let currentUser: FirebaseUser | null = null;
const authPanel = document.getElementById("authPanel")!;
const libraryContent = document.getElementById("libraryContent")!;
const accountEmail = document.getElementById("accountEmail")!;
const authMsg = document.getElementById("authMsg")!;
const signInButton = document.querySelector<HTMLButtonElement>("button#signIn")!;
const signOutButton = document.querySelector<HTMLButtonElement>("button#signOut")!;
const localAuthForm = document.getElementById("localAuthForm")!;
const localEmail = document.querySelector<HTMLInputElement>("input#localEmail")!;
const localPassword = document.querySelector<HTMLInputElement>("input#localPassword")!;
const localSignInButton = document.querySelector<HTMLButtonElement>("button#localSignIn")!;
const localCreateButton = document.querySelector<HTMLButtonElement>("button#localCreateAccount")!;
let useFirebaseEmulators = false;
const requestedLanguage = new URLSearchParams(location.search).get("sourceLanguage");
if (isMyMemoryLanguage(requestedLanguage)) selectedLanguage = requestedLanguage;
populateMyMemoryLanguageSelect(languageFilter, selectedLanguage);
selectedLanguage = languageFilter.value;

function bg<K extends keyof BackgroundMessages>(message: { type: K } & BackgroundRequest<K>) {
  return new Promise<BackgroundSuccess<K>>((resolve, reject) => chrome.runtime.sendMessage(message, (response) => {
    const transportError = chrome.runtime.lastError;
    if (transportError) return reject(new Error(transportError.message));
    if (!response?.ok) return reject(new Error(response?.error || "Firebase request failed."));
    resolve(response);
  }));
}

function fmtTime(sec: number) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0"),
    ss = String(s).padStart(2, "0");
  return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
}

// YouTube links can jump to the moment; for other sites the time is just shown next to the link
function linkWithTime(url: string, sec: number) {
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) u.searchParams.set("t", Math.floor(sec) + "s");
    return u.href;
  } catch (e) {
    return url;
  }
}

function cell(text: string, cls?: string) {
  const td = document.createElement("td");
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
}

function makeButton(label: string, className: string, onClick: (event: MouseEvent) => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  if (className.includes("occurrence-toggle")) {
    button.title = "Show occurrences";
    button.setAttribute("aria-label", button.title);
  }
  button.addEventListener("click", onClick);
  return button;
}

const iconPaths = {
  view: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"],
  delete: ["M3 6h18", "M8 6V4h8v2", "m19 6-1 14H6L5 6", "M10 11v5", "M14 11v5"],
  down: ["m6 9 6 6 6-6"],
  up: ["m6 15 6-6 6 6"],
  close: ["m18 6-12 12", "m6 6 12 12"],
  save: ["m5 12 4 4L19 6"],
};

function renderIcon(button: HTMLButtonElement, name: keyof typeof iconPaths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", width: "17", height: "17", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(key, value);
  for (const d of iconPaths[name] || []) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  button.replaceChildren(svg);
}

function makeIconButton(icon: keyof typeof iconPaths, label: string, className: string, onClick: (event: MouseEvent) => void) {
  const button = makeButton("", `icon-button ${className || ""}`, onClick);
  button.title = label;
  button.setAttribute("aria-label", label);
  renderIcon(button, icon);
  return button;
}

function toggleOccurrences(word: VocabularyListItem, row: HTMLTableRowElement) {
  const existing = row.nextElementSibling;
  if (existing?.classList.contains("occurrence-row")) {
    existing.remove();
    return;
  }
  const occurrences = word.occurrences || [];
  const detailRow = document.createElement("tr");
  detailRow.className = "occurrence-row";
  const detailCell = document.createElement("td");
  detailCell.colSpan = 8;
  const table = document.createElement("table");
  table.className = "occurrence-table";
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of ["Translation", "Subtitle context", "Page", "Time", "Saved", "Actions"]) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.append(th);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  for (const occurrence of occurrences) {
    const itemRow = document.createElement("tr");
    const sourceCell = document.createElement("td");
    sourceCell.className = "page-cell";
    const source = document.createElement(occurrence.url ? "a" : "span");
    if (source instanceof HTMLAnchorElement) {
      source.href = linkWithTime(occurrence.url, occurrence.videoTimeSeconds);
      source.target = "_blank";
      source.rel = "noreferrer";
    }
    source.textContent = occurrence.pageTitle || occurrence.url || "";
    sourceCell.append(source);
    const translationCell = cell(occurrence.translation || "");
    const contextCell = cell(occurrence.context || "", "context-cell");
    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "action-buttons";
    const editButton = makeIconButton("edit", "Edit occurrence", "edit-btn", () => {
      const translationInput = document.createElement("input");
      translationInput.className = "edit-field";
      translationInput.maxLength = 500;
      translationInput.value = occurrence.translation || "";
      const contextInput = document.createElement("textarea");
      contextInput.className = "edit-field";
      contextInput.maxLength = 1000;
      contextInput.value = occurrence.context || "";
      const saveButton = makeIconButton("save", "Save occurrence", "save-btn", async () => {
        saveButton.disabled = true;
        try {
          const { occurrence: updated } = await bg({ type: "updateOccurrence", id: word.id, occurrenceId: occurrence.id, update: { translation: translationInput.value, context: contextInput.value } });
          Object.assign(occurrence, updated);
          word.occurrences = word.occurrences.map((entry) => entry.id === updated.id ? updated : entry);
          word.latestOccurrence = word.occurrences[0] || null;
          translationCell.textContent = occurrence.translation || "";
          contextCell.textContent = occurrence.context || "";
          row.cells[2].textContent = [...new Set(word.occurrences.map((entry) => entry.translation).filter(Boolean))].join(", ");
          actions.replaceChildren(editButton);
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not update occurrence.";
          saveButton.disabled = false;
        }
      });
      const cancelButton = makeIconButton("close", "Cancel editing", "cancel-btn", () => {
        translationCell.textContent = occurrence.translation || "";
        contextCell.textContent = occurrence.context || "";
        actions.replaceChildren(editButton);
      });
      translationCell.replaceChildren(translationInput);
      contextCell.replaceChildren(contextInput);
      actions.replaceChildren(saveButton, cancelButton);
    });
    const removeButton = makeIconButton("delete", "Remove occurrence", "delete-btn", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      msg.textContent = "";
      try {
        await bg({ type: "deleteOccurrence", id: word.id, occurrenceId: occurrence.id });
        await load();
      } catch (error) {
        msg.textContent = error instanceof Error ? error.message : "Could not remove occurrence.";
        button.disabled = false;
      }
    });
    actions.append(editButton, removeButton);
    actionCell.append(actions);
    itemRow.append(translationCell, contextCell, sourceCell, cell(fmtTime(occurrence.videoTimeSeconds), "small"), cell(new Date(occurrence.savedAtUtc).toLocaleString(), "small"), actionCell);
    body.append(itemRow);
  }
  table.append(head, body);
  detailCell.append(table);
  detailRow.append(detailCell);
  row.after(detailRow);
}

function showDetails(word: VocabularyListItem) {
  detailsContent.textContent = "";

  const heading = document.createElement("div");
  heading.className = "detail-heading";
  const title = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "Vocabulary entry";
  const wordTitle = document.createElement("h2");
  wordTitle.id = "detailsWord";
  wordTitle.textContent = word.word;
  title.append(eyebrow, wordTitle);
  heading.append(title, makeIconButton("close", "Close", "detail-close", () => detailsDialog.close()));

  const grid = document.createElement("div");
  grid.className = "detail-grid";
  const addField = (label: string, value: string | undefined, wide = false, link = false) => {
    const field = document.createElement("div");
    field.className = "detail-field" + (wide ? " wide" : "");
    const fieldLabel = document.createElement("span");
    fieldLabel.className = "detail-label";
    fieldLabel.textContent = label;
    const fieldValue = document.createElement("div");
    fieldValue.className = "detail-value";
    if (link && value) {
      const anchor = document.createElement("a");
      anchor.href = value;
      anchor.target = "_blank";
      anchor.rel = "noreferrer";
      anchor.textContent = value;
      fieldValue.append(anchor);
    } else {
      fieldValue.textContent = value || "";
    }
    field.append(fieldLabel, fieldValue);
    grid.append(field);
  };

  const latest = word.latestOccurrence;
  const translations = [...new Set((word.occurrences || []).map((occurrence) => occurrence.translation).filter(Boolean))].join(", ");
  addField("Translation", translations);
  addField("Word language", myMemoryLanguageName(word.sourceLanguage));
  if (word.occurrenceCount <= 1) {
    addField("Subtitle context", latest?.context, true);
    addField("Video time", fmtTime(latest?.videoTimeSeconds || 0));
    addField("Source page", latest?.pageTitle || "", true);
  }
  if (word.occurrenceCount <= 1) addField("Source URL", latest?.url, true, true);
  if (word.occurrenceCount > 1) addField("Occurrences", String(word.occurrenceCount), true);
  const list = document.createElement("section");
  list.className = "detail-grid";
  const headingRow = document.createElement("h3");
  headingRow.textContent = "Every occurrence";
  if (word.occurrenceCount > 1) list.append(headingRow);
  for (const occurrence of word.occurrences || []) {
      const item = document.createElement("div");
      item.className = "detail-field wide";
      const source = document.createElement(occurrence.url ? "a" : "span");
      if (source instanceof HTMLAnchorElement) {
        source.href = linkWithTime(occurrence.url, occurrence.videoTimeSeconds);
        source.target = "_blank";
        source.rel = "noreferrer";
      }
      source.textContent = [occurrence.pageTitle, occurrence.url || occurrence.videoTimeSeconds ? fmtTime(occurrence.videoTimeSeconds) : ""]
        .filter(Boolean).join(" · ");
      const context = document.createElement("p");
      context.textContent = [occurrence.translation, occurrence.context].filter(Boolean).join(" — ");
      const actions = document.createElement("div");
      actions.className = "action-buttons";
      const edit = makeIconButton("edit", "Edit occurrence", "edit-btn", () => {
        const translation = document.createElement("input");
        translation.className = "edit-field";
        translation.maxLength = 500;
        translation.placeholder = "Translation";
        translation.value = occurrence.translation || "";
        const subtitle = document.createElement("textarea");
        subtitle.className = "edit-field";
        subtitle.maxLength = 1000;
        subtitle.placeholder = "Subtitle context";
        subtitle.value = occurrence.context || "";
        const save = makeButton("Save", "save-btn", async () => {
          save.disabled = true;
          try {
            const { occurrence: updated } = await bg({ type: "updateOccurrence", id: word.id, occurrenceId: occurrence.id, update: { translation: translation.value, context: subtitle.value } });
            word.occurrences = word.occurrences.map((entry) => entry.id === updated.id ? updated : entry);
            word.latestOccurrence = word.occurrences[0] || null;
            detailsDialog.close();
            showDetails(word);
            await load();
          } catch (error) {
            save.disabled = false;
            msg.textContent = error instanceof Error ? error.message : "Could not update occurrence.";
          }
        });
        const cancel = makeButton("Cancel", "cancel-btn", () => showDetails(word));
        item.replaceChild(translation, context);
        item.insertBefore(subtitle, actions);
        actions.replaceChildren(save, cancel, remove);
      });
      const remove = makeIconButton("delete", "Remove occurrence", "cancel-btn", async () => {
        await bg({ type: "deleteOccurrence", id: word.id, occurrenceId: occurrence.id });
        word.occurrences = word.occurrences.filter((item) => item.id !== occurrence.id);
        word.occurrenceCount = word.occurrences.length;
        detailsDialog.close();
        await load();
        showDetails(word);
      });
      actions.append(edit, remove);
      item.append(source, context, actions);
      list.append(item);
  }
  detailsContent.append(heading, grid);
  if (word.occurrenceCount > 1) detailsContent.append(list);
  detailsDialog.showModal();
}

function beginEdit(word: VocabularyListItem, row: HTMLTableRowElement) {
  const wordCell = row.cells[1];
  const translationCell = row.cells[2];
  const contextCell = row.cells[3];
  const actionsCell = row.cells[7];
  const wordInput = document.createElement("input");
  wordInput.className = "edit-field";
  wordInput.maxLength = 100;
  wordInput.value = word.word;
  wordInput.setAttribute("aria-label", "Vocabulary term");

  const translationInput = document.createElement("input");
  translationInput.className = "edit-field";
  translationInput.maxLength = 500;
  translationInput.value = word.latestOccurrence?.translation || "";
  translationInput.setAttribute("aria-label", "Translation");

  const contextInput = document.createElement("textarea");
  contextInput.className = "edit-field";
  contextInput.maxLength = 1000;
  contextInput.value = word.latestOccurrence?.context || "";
  contextInput.setAttribute("aria-label", "Subtitle context");

  wordCell.textContent = "";
  wordCell.append(wordInput);
  translationCell.textContent = "";
  translationCell.append(translationInput);
  contextCell.textContent = "";
  contextCell.append(contextInput);
  actionsCell.textContent = "";
  const actions = document.createElement("div");
  actions.className = "action-buttons";
  const saveButton = makeButton("Save", "save-btn", async () => {
    const updatedWord = wordInput.value.trim();
    if (!updatedWord) {
      msg.textContent = "Term is required.";
      wordInput.focus();
      return;
    }
    saveButton.disabled = true;
    cancelButton.disabled = true;
    msg.textContent = "";
    try {
      const { entry: updatedEntry } = await bg({ type: "updateVocabulary", id: word.id, update: { word: updatedWord } });
      if (word.latestOccurrence) {
        await bg({ type: "updateOccurrence", id: updatedEntry.id, occurrenceId: word.latestOccurrence.id, update: { translation: translationInput.value, context: contextInput.value } });
      }
      load();
    } catch (error) {
      msg.textContent = error instanceof Error ? error.message : "Could not update vocabulary entry.";
      saveButton.disabled = false;
      cancelButton.disabled = false;
    }
  });
  const cancelButton = makeButton("Cancel", "cancel-btn", () => load());
  actions.append(saveButton, cancelButton);
  actionsCell.append(actions);
  wordInput.focus();
}

async function load() {
  if (!currentUser) return;
  msg.textContent = "";
  let result;
  try {
    result = await bg({ type: "listVocabulary", params: { search: search.value.trim(), sourceLanguage: selectedLanguage, page: String(page), pageSize: "50", pageTitle: pageTitleFilter.value } });
  } catch (e) {
    rows.textContent = "";
    count.textContent = "";
    msg.textContent = e instanceof Error ? e.message : "Could not load your vocabulary.";
    return;
  }
  const list = result.items;
  totalPages = result.totalPages;
  if (page > totalPages) {
    page = totalPages;
    load();
    return;
  }
  count.textContent = result.totalCount + " " + myMemoryLanguageName(selectedLanguage) + " saved";
  pageLabel.textContent = "Page " + page + " of " + totalPages;
  previousPage.disabled = page <= 1;
  nextPage.disabled = page >= totalPages;
  rows.textContent = "";
  for (const w of list) {
    const tr = document.createElement("tr");
    const latest = w.latestOccurrence;
    const occurrenceCell = document.createElement("td");
    if (w.occurrenceCount > 1) {
      const occurrenceButton = makeIconButton("down", "Show occurrences", "details-btn occurrence-toggle", async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.disabled = true;
        try {
          await toggleOccurrences(w, tr);
          const expanded = tr.nextElementSibling?.classList.contains("occurrence-row");
          button.title = expanded ? "Hide occurrences" : "Show occurrences";
          button.setAttribute("aria-label", button.title);
          renderIcon(button, expanded ? "up" : "down");
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not load occurrences.";
        } finally {
          button.disabled = false;
        }
      });
      occurrenceCell.append(occurrenceButton);
    }
    tr.append(occurrenceCell);
    const translations = [...new Set((w.occurrences || []).map((occurrence) => occurrence.translation).filter(Boolean))].join(", ");
    tr.append(cell(w.word, "word"), cell(translations), cell(w.occurrenceCount > 1 ? "" : latest?.context || "", "context-cell"));

    const page = document.createElement("td");
    page.className = "page-cell";
    const a = document.createElement("a");
    if (latest?.url) {
      a.href = linkWithTime(latest.url, latest?.videoTimeSeconds || 0);
      a.target = "_blank";
      a.rel = "noreferrer";
    }
    a.textContent = w.occurrenceCount > 1 ? "" : latest?.pageTitle || (latest?.url || "").replace(/^https?:\/\//, "");
    a.title = latest?.url || "";
    page.append(a);
    tr.append(page, cell(w.occurrenceCount > 1 ? "" : fmtTime(latest?.videoTimeSeconds || 0), "small"), cell(new Date(w.lastSavedAtUtc).toLocaleString(), "small"));

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "action-buttons";
    actions.append(
      makeIconButton("view", "View details", "details-btn", () => showDetails(w)),
      makeIconButton("edit", "Edit word", "edit-btn", () => beginEdit(w, tr)),
      makeIconButton("delete", "Delete vocabulary entry", "delete-btn", async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.disabled = true;
        try {
          await bg({ type: "deleteVocabulary", id: w.id });
          load();
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not delete vocabulary entry.";
          button.disabled = false;
        }
      }),
    );
    actionsCell.append(actions);
    tr.append(actionsCell);
    rows.append(tr);
  }
}

async function loadPageTitles() {
  const { items: titles } = await bg({ type: "listVocabularyPageTitles", sourceLanguage: selectedLanguage });
  const previousSelection = pageTitleFilter.value;
  pageTitleFilter.textContent = "";
  const allOption = document.createElement("option");
  allOption.value = "";
  allOption.textContent = "All page titles";
  pageTitleFilter.append(allOption);
  for (const title of titles) {
    const option = document.createElement("option");
    option.value = title;
    option.textContent = title;
    pageTitleFilter.append(option);
  }
  pageTitleFilter.value = titles.includes(previousSelection) ? previousSelection : "";
}

let timer: number | undefined;
languageFilter.addEventListener("change", () => {
    selectedLanguage = languageFilter.value;
    page = 1;
    pageTitleFilter.value = "";
    loadPageTitles().then(load).catch((error) => {
      msg.textContent = error instanceof Error ? error.message : "Could not load page title filters.";
    });
});
const initialSearch = new URLSearchParams(location.search).get("search") ||
  new URLSearchParams(location.search).get("word");
if (initialSearch) {
  search.value = initialSearch;
}
search.addEventListener("input", () => {
  clearTimeout(timer);
  page = 1;
  timer = setTimeout(load, 250);
});
pageTitleFilter.addEventListener("change", () => { page = 1; load(); });
previousPage.addEventListener("click", () => { if (page > 1) { page -= 1; load(); } });
nextPage.addEventListener("click", () => { if (page < totalPages) { page += 1; load(); } });
async function showAccount() {
  let user;
  try {
    const config = await bg({ type: "firebaseOAuthConfig" });
    useFirebaseEmulators = !!config.useEmulators;
    signInButton.classList.toggle("auth-hidden", !config.googleClientId);
    localAuthForm.classList.toggle("auth-hidden", !useFirebaseEmulators);
    ({ user } = await bg({ type: "firebaseSession" }));
  } catch (error) {
    currentUser = null;
    authPanel.classList.remove("auth-hidden");
    libraryContent.classList.add("auth-hidden");
    authMsg.textContent = error instanceof Error ? error.message : "Could not check your Firebase session.";
    return;
  }
  currentUser = user;
  authPanel.classList.toggle("auth-hidden", !!user);
  libraryContent.classList.toggle("auth-hidden", !user);
  signOutButton.classList.toggle("auth-hidden", !user);
  accountEmail.textContent = user?.email || "";
  authMsg.textContent = "";
  if (user) {
    try { await loadPageTitles().then(load); }
    catch (error) { msg.textContent = error instanceof Error ? error.message : "Could not load your vocabulary."; }
  }
}

signInButton.addEventListener("click", async () => {
  signInButton.disabled = true;
  authMsg.textContent = "Opening Google sign-in…";
  try {
    const config = await bg({ type: "firebaseOAuthConfig" });
    if (!config.googleClientId) throw new Error("Firebase Google sign-in is not configured.");
    const redirectUri = chrome.identity.getRedirectURL();
    const nonceBytes = crypto.getRandomValues(new Uint8Array(24));
    const nonce = btoa(String.fromCharCode(...nonceBytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const params = new URLSearchParams({ client_id: config.googleClientId, response_type: "id_token", redirect_uri: redirectUri, scope: "openid email profile", nonce, prompt: "select_account" });
    const resultUrl = await chrome.identity.launchWebAuthFlow({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + params, interactive: true });
    const fragment = new URLSearchParams(new URL(resultUrl!).hash.slice(1));
    const googleIdToken = fragment.get("id_token");
    if (!googleIdToken) throw new Error(fragment.get("error_description") || fragment.get("error") || "Google sign-in did not return an ID token.");
    const tokenPayload = JSON.parse(atob(googleIdToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (tokenPayload.nonce !== nonce || tokenPayload.aud !== config.googleClientId || tokenPayload.exp * 1000 <= Date.now()) throw new Error("Google sign-in response could not be verified.");
    await bg({ type: "firebaseSignIn", googleIdToken });
    await showAccount();
  } catch (error) {
    authMsg.textContent = error instanceof Error ? error.message : "Google sign-in failed.";
  } finally {
    signInButton.disabled = false;
  }
});
async function localSignIn(createAccount: boolean) {
  if (!localEmail.value.trim() || !localPassword.value) {
    authMsg.textContent = "Enter a test email and password (at least 6 characters).";
    return;
  }
  localSignInButton.disabled = true;
  localCreateButton.disabled = true;
  authMsg.textContent = createAccount ? "Creating local test account…" : "Signing in to local Firebase…";
  try {
    await bg({ type: "firebaseLocalSignIn", email: localEmail.value, password: localPassword.value, createAccount });
    localPassword.value = "";
    await showAccount();
  } catch (error) {
    authMsg.textContent = error instanceof Error ? error.message : "Local Firebase sign-in failed.";
  } finally {
    localSignInButton.disabled = false;
    localCreateButton.disabled = false;
  }
}
localSignInButton.addEventListener("click", () => localSignIn(false));
localCreateButton.addEventListener("click", () => localSignIn(true));
signOutButton.addEventListener("click", async () => {
  await bg({ type: "firebaseSignOut" });
  currentUser = null;
  rows.textContent = "";
  count.textContent = "";
  await showAccount();
});
showAccount();
