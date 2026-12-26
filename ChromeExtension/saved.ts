const rows = document.getElementById("rows")!;
const msg = document.getElementById("msg")!;
const count = document.getElementById("count")!;
const search = document.querySelector<HTMLInputElement>("input#search")!;
const pageTitleFilter = document.querySelector<HTMLSelectElement>("select#pageTitleFilter")!;
const pageTitleAction = new Option();
const editDialog = document.querySelector<HTMLDialogElement>("#editDialog")!;
const editForm = document.querySelector<HTMLFormElement>("#editForm")!;
const editTerm = document.querySelector<HTMLInputElement>("#editTerm")!;
const editTermRow = document.getElementById("editTermRow")!;
const editTermLabel = document.getElementById("editTermLabel")!;
const editTitle = document.getElementById("editTitle")!;
const editEntryName = document.getElementById("editEntryName")!;
const editTranslation = document.querySelector<HTMLTextAreaElement>("#editTranslation")!;
const editContext = document.querySelector<HTMLTextAreaElement>("#editContext")!;
const editUrl = document.querySelector<HTMLInputElement>("#editUrl")!;
const editPageTitle = document.querySelector<HTMLInputElement>("#editPageTitle")!;
const editVideoTime = document.querySelector<HTMLInputElement>("#editVideoTime")!;
const editExample = document.querySelector<HTMLFieldSetElement>("#editExample")!;
const editError = document.getElementById("editError")!;
const saveEdit = document.querySelector<HTMLButtonElement>("#saveEdit")!;
const cancelEdit = document.querySelector<HTMLButtonElement>("#cancelEdit")!;
cancelEdit.addEventListener("click", () => editDialog.close());
editDialog.addEventListener("cancel", (event) => {
  if (saveEdit.disabled) event.preventDefault();
});
const languageFilter = document.querySelector<HTMLSelectElement>("select#languageFilter")!;
const sortOrder = document.querySelector<HTMLSelectElement>("select#sortOrder")!;
const previousPage = document.querySelector<HTMLButtonElement>("button#previousPage")!;
const nextPage = document.querySelector<HTMLButtonElement>("button#nextPage")!;
const pageLabel = document.getElementById("pageLabel")!;
let selectedLanguage = "en";
let selectedPageTitle = "";
let pageTitlesCursor: VocabularyCursor | null = null;
let pageTitlesVersion = 0;
let page = 1;
let pageCursors: (VocabularyCursor | null)[] = [null];
let nextCursor: VocabularyCursor | null = null;
let loadVersion = 0;
let currentUser: FirebaseUser | null = null;
const authPanel = document.getElementById("authPanel")!;
const libraryContent = document.getElementById("libraryContent")!;
const accountEmail = document.getElementById("accountEmail")!;
const authMsg = document.getElementById("authMsg")!;
const signInButton = document.querySelector<HTMLButtonElement>("button#signIn")!;
const signOutButton = document.querySelector<HTMLButtonElement>("button#signOut")!;
const accountMenu = document.querySelector<HTMLDetailsElement>("#accountMenu")!;
const deleteAccountButton = document.querySelector<HTMLButtonElement>("#deleteAccount")!;
const deleteAccountDialog = document.querySelector<HTMLDialogElement>("#deleteAccountDialog")!;
const deleteAccountForm = document.querySelector<HTMLFormElement>("#deleteAccountForm")!;
const deleteAccountDescription = document.getElementById("deleteAccountDescription")!;
const deleteAccountStatus = document.getElementById("deleteAccountStatus")!;
const deleteAccountError = document.getElementById("deleteAccountError")!;
const accountDeleted = document.getElementById("accountDeleted")!;
const cancelAccountDeletion = document.querySelector<HTMLButtonElement>("#cancelAccountDeletion")!;
const confirmAccountDeletion = document.querySelector<HTMLButtonElement>("#confirmAccountDeletion")!;
let deletionUid = "";
const localAuthForm = document.getElementById("localAuthForm")!;
const localEmail = document.querySelector<HTMLInputElement>("input#localEmail")!;
const localPassword = document.querySelector<HTMLInputElement>("input#localPassword")!;
const localSignInButton = document.querySelector<HTMLButtonElement>("button#localSignIn")!;
const localCreateButton = document.querySelector<HTMLButtonElement>("button#localCreateAccount")!;
let useFirebaseEmulators = false;
const initialParams = new URLSearchParams(location.search);
const requestedLanguage = initialParams.get("sourceLanguage");
if (isVocabularyLanguage(requestedLanguage)) selectedLanguage = requestedLanguage;
populateLanguageSelect(languageFilter, selectedLanguage);
selectedLanguage = languageFilter.value;
const requestedSort = initialParams.get("sort");
if (requestedSort && Array.from(sortOrder.options).some((option) => option.value === requestedSort)) {
  sortOrder.value = requestedSort;
}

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
  if (className.includes("example-toggle")) {
    button.title = "Show examples";
    button.setAttribute("aria-label", button.title);
  }
  button.addEventListener("click", onClick);
  return button;
}

const iconPaths = {
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"],
  delete: ["M3 6h18", "M8 6V4h8v2", "m19 6-1 14H6L5 6", "M10 11v5", "M14 11v5"],
  down: ["m6 9 6 6 6-6"],
  up: ["m6 15 6-6 6 6"],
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

function toggleVocabularyExamples(entry: VocabularyListItem, row: HTMLTableRowElement) {
  const existing = row.nextElementSibling;
  if (existing?.classList.contains("example-row")) {
    existing.remove();
    return;
  }
  const examples = entry.examples || [];
  const detailRow = document.createElement("tr");
  detailRow.className = "example-row";
  const detailCell = document.createElement("td");
  detailCell.colSpan = 8;
  const table = document.createElement("table");
  table.className = "example-table";
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const label of ["Translation", "Subtitle context", "Page", "Time", "Saved", "Actions"]) {
    const th = document.createElement("th");
    th.textContent = label;
    headRow.append(th);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  for (const example of examples) {
    const itemRow = document.createElement("tr");
    const sourceCell = document.createElement("td");
    sourceCell.className = "page-cell";
    const source = document.createElement(example.url ? "a" : "span");
    if (source instanceof HTMLAnchorElement) {
      source.href = linkWithTime(example.url, example.videoTimeSeconds);
      source.target = "_blank";
      source.rel = "noreferrer";
    }
    source.textContent = example.pageTitle || example.url || "";
    sourceCell.append(source);
    const translationCell = cell(example.translation || "");
    const contextCell = cell(example.context || "", "context-cell");
    const actionCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "action-buttons";
    const editButton = makeIconButton("edit", "Edit example", "edit-btn", () => beginEdit(entry, example));
    const removeButton = makeIconButton("delete", "Remove example", "delete-btn", async (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      button.disabled = true;
      msg.textContent = "";
      try {
        await bg({ type: "deleteVocabularyExample", entryId: entry.id, exampleId: example.id });
        await load();
      } catch (error) {
        msg.textContent = error instanceof Error ? error.message : "Could not remove example.";
        button.disabled = false;
      }
    });
    actions.append(editButton, removeButton);
    actionCell.append(actions);
    itemRow.append(translationCell, contextCell, sourceCell, cell(fmtTime(example.videoTimeSeconds), "small"), cell(new Date(example.savedAtUtc).toLocaleString(), "small"), actionCell);
    body.append(itemRow);
  }
  table.append(head, body);
  detailCell.append(table);
  detailRow.append(detailCell);
  row.after(detailRow);
}

function readExampleUpdate(example: VocabularyExample): VocabularyExampleUpdate | undefined {
  const update: VocabularyExampleUpdate = {};
  const translation = editTranslation.value.trim();
  const context = editContext.value.trim();
  const pageTitle = editPageTitle.value.trim();
  const sourceText = editUrl.value.trim();
  const source = new URL(sourceText);
  if (source.protocol !== "http:" && source.protocol !== "https:") {
    throw new Error("Enter an HTTP or HTTPS source URL.");
  }
  if (source.href.length > 2048) throw new Error("Source URL must be at most 2048 characters.");

  if (translation !== example.translation) update.translation = translation;
  if (context !== example.context) update.context = context;
  if (pageTitle !== example.pageTitle) update.pageTitle = pageTitle;
  if (sourceText !== example.url && source.href !== example.url) update.url = source.href;

  const time = editVideoTime.value.trim();
  if (time !== fmtTime(example.videoTimeSeconds)) {
    const parts = time.split(":");
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) {
      throw new Error("Use MM:SS or H:MM:SS for video time.");
    }
    const seconds = Number(parts.at(-1));
    const minutes = Number(parts.at(-2));
    const hours = parts.length === 3 ? Number(parts[0]) : 0;
    const total = hours * 3600 + minutes * 60 + seconds;
    if (seconds > 59 || (parts.length === 3 && minutes > 59) || !Number.isSafeInteger(total)) {
      throw new Error("Enter a valid video time in MM:SS or H:MM:SS.");
    }
    if (total !== example.videoTimeSeconds) update.videoTimeSeconds = total;
  }
  return Object.keys(update).length ? update : undefined;
}

function beginEdit(entry: VocabularyListItem, selectedExample?: VocabularyExample) {
  const example = selectedExample ?? (entry.exampleCount === 1 ? entry.latestExample : null);
  const exampleOnly = !!selectedExample;
  editTitle.textContent = exampleOnly ? "Edit example" : "Edit vocabulary entry";
  editEntryName.textContent = exampleOnly ? entry.term : "";
  editEntryName.hidden = !exampleOnly;
  editTermRow.hidden = exampleOnly;
  editTermLabel.textContent = languageName(entry.sourceLanguage) + " term";
  editTerm.disabled = exampleOnly;
  editTerm.value = entry.term;
  editTranslation.value = example?.translation ?? "";
  editContext.value = example?.context ?? "";
  editUrl.value = example?.url ?? "";
  editPageTitle.value = example?.pageTitle ?? "";
  editVideoTime.value = example ? fmtTime(example.videoTimeSeconds) : "";
  editExample.hidden = !example;
  editExample.disabled = !example;
  editError.textContent = "";

  editForm.onsubmit = async (event) => {
    event.preventDefault();
    if (saveEdit.disabled) return;
    editTerm.value = editTerm.value.trim();
    editTranslation.value = editTranslation.value.trim();
    if (!editForm.reportValidity()) return;

    editError.textContent = "";
    let update: VocabularyExampleUpdate | undefined;
    try {
      if (example) update = readExampleUpdate(example);
    } catch (error) {
      editError.textContent = error instanceof Error ? error.message : "Check the example fields.";
      return;
    }
    const term = editTerm.value;
    if (!update && (exampleOnly || term === entry.term)) {
      editDialog.close();
      return;
    }

    saveEdit.disabled = cancelEdit.disabled = true;
    editTerm.readOnly = true;
    editExample.disabled = true;
    try {
      if (selectedExample && update) {
        await bg({ type: "updateVocabularyExample", entryId: entry.id, exampleId: selectedExample.id, update });
      } else {
        await bg({
          type: "updateVocabulary",
          id: entry.id,
          update: { term, example: example && update ? { id: example.id, ...update } : undefined },
        });
      }
      editDialog.close();
      await load();
      if (document.activeElement === document.body) search.focus();
    } catch (error) {
      editError.textContent = error instanceof Error ? error.message : "Could not update vocabulary.";
    } finally {
      saveEdit.disabled = cancelEdit.disabled = false;
      editTerm.readOnly = false;
      editExample.disabled = !example;
    }
  };
  editDialog.showModal();
  (exampleOnly ? editTranslation : editTerm).focus();
}

async function load() {
  if (!currentUser) return;
  clearTimeout(timer);
  const version = ++loadVersion;
  const [sortField, sortDirection] = sortOrder.value.split("-");
  const sort = sortField === "term" || sortField === "translation" ? sortField : "createdAt";
  const direction = sortDirection === "asc" ? "asc" : "desc";
  previousPage.disabled = true;
  nextPage.disabled = true;
  count.textContent = "Loading…";
  msg.textContent = "";
  let requestedPage = page;
  let loadedPage = Math.min(requestedPage, pageCursors.length);
  let result;
  try {
    while (true) {
      result = await bg({ type: "listVocabulary", params: {
        search: search.value, sourceLanguage: selectedLanguage, pageTitle: selectedPageTitle,
        sort, direction, cursor: pageCursors[loadedPage - 1],
      } });
      if (version !== loadVersion) return;
      if (!result.items.length && !result.nextCursor && loadedPage > 1) {
        loadedPage -= 1;
        requestedPage = loadedPage;
        pageCursors.length = loadedPage;
        continue;
      }
      if (loadedPage === requestedPage || !result.nextCursor) break;
      // Rebuild missing cursors when opening a URL for a later page.
      pageCursors[loadedPage] = result.nextCursor;
      loadedPage += 1;
    }
  } catch (e) {
    if (version !== loadVersion) return;
    rows.textContent = "";
    count.textContent = "";
    msg.textContent = e instanceof Error ? e.message : "Could not load your vocabulary.";
    previousPage.disabled = page <= 1;
    return;
  }
  const { items: list } = result;
  page = loadedPage;
  updateVocabularyUrl({ page: String(page) });
  nextCursor = result.nextCursor;
  count.textContent = list.length ? list.length + " on this page" : "No matching vocabulary";
  pageLabel.textContent = "Page " + page;
  previousPage.disabled = page <= 1;
  nextPage.disabled = !nextCursor;
  rows.textContent = "";
  for (const w of list) {
    const tr = document.createElement("tr");
    const latest = w.latestExample;
    const exampleCell = document.createElement("td");
    if (w.exampleCount > 1) {
      const exampleButton = makeIconButton("down", "Show examples", "example-toggle", async (event) => {
        const button = event.currentTarget as HTMLButtonElement;
        button.disabled = true;
        try {
          await toggleVocabularyExamples(w, tr);
          const expanded = tr.nextElementSibling?.classList.contains("example-row");
          button.title = expanded ? "Hide examples" : "Show examples";
          button.setAttribute("aria-label", button.title);
          renderIcon(button, expanded ? "up" : "down");
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not load examples.";
        } finally {
          button.disabled = false;
        }
      });
      exampleCell.append(exampleButton);
    }
    tr.append(exampleCell);
    const translations = [...new Set((w.examples || []).map((example) => example.translation).filter(Boolean))].join(", ");
    tr.append(cell(w.term, "term"), cell(translations), cell(w.exampleCount > 1 ? "" : latest?.context || "", "context-cell"));

    const page = document.createElement("td");
    page.className = "page-cell";
    const a = document.createElement("a");
    if (latest?.url) {
      a.href = linkWithTime(latest.url, latest?.videoTimeSeconds || 0);
      a.target = "_blank";
      a.rel = "noreferrer";
    }
    a.textContent = w.exampleCount > 1 ? "" : latest?.pageTitle || (latest?.url || "").replace(/^https?:\/\//, "");
    a.title = latest?.url || "";
    page.append(a);
    tr.append(page, cell(w.exampleCount > 1 ? "" : fmtTime(latest?.videoTimeSeconds || 0), "small"), cell(new Date(w.createdAtUtc).toLocaleString(), "small"));

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "action-buttons";
    actions.append(
      makeIconButton("edit", "Edit vocabulary entry", "edit-btn", () => beginEdit(w)),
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

function resetPaging(requestedPage = 1) {
  loadVersion += 1;
  page = requestedPage;
  pageCursors = [null];
  nextCursor = null;
  previousPage.disabled = true;
  nextPage.disabled = true;
}

function resetPageTitles(pageTitle = "") {
  pageTitlesVersion += 1;
  pageTitlesCursor = null;
  selectedPageTitle = pageTitle;
  pageTitleFilter.replaceChildren(new Option("All page titles", ""));
  if (pageTitle) pageTitleFilter.add(new Option(pageTitle, pageTitle, false, true));
}

async function loadPageTitles() {
  if (!currentUser) return;
  const version = ++pageTitlesVersion;
  pageTitleAction.disabled = true;
  pageTitleAction.text = "Loading page titles…";
  pageTitleFilter.append(pageTitleAction);
  try {
    const result = await bg({ type: "listVocabularyPageTitles", sourceLanguage: selectedLanguage, cursor: pageTitlesCursor });
    if (version !== pageTitlesVersion) return;
    pageTitlesCursor = result.nextCursor;
    pageTitleAction.remove();
    const listedTitles = new Set(Array.from(pageTitleFilter.options, (option) => option.value));
    for (const title of result.items) {
      if (listedTitles.has(title)) continue;
      pageTitleFilter.add(new Option(title, title));
      listedTitles.add(title);
    }
    if (pageTitlesCursor) {
      pageTitleAction.text = "Load more page titles…";
      pageTitleAction.disabled = false;
      pageTitleFilter.append(pageTitleAction);
    }
  } catch {
    if (version !== pageTitlesVersion) return;
    pageTitleAction.text = "Retry loading page titles";
    pageTitleAction.disabled = false;
  }
}

let timer: number | undefined;
function updateVocabularyUrl(changes: Record<string, string>) {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(name, value);
    else if (url.searchParams.has(name)) url.searchParams.delete(name);
  }
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}

languageFilter.addEventListener("change", () => {
  selectedLanguage = languageFilter.value;
  resetPageTitles();
  updateVocabularyUrl({ sourceLanguage: selectedLanguage, pageTitle: "", page: "1" });
  resetPaging();
  loadPageTitles();
  load();
});
const initialSearch = initialParams.get("search") || initialParams.get("term");
if (initialSearch) {
  search.value = initialSearch;
}
function scheduleFilter() {
  resetPaging();
  clearTimeout(timer);
  timer = window.setTimeout(load, 250);
}
search.addEventListener("input", () => {
  updateVocabularyUrl({ search: search.value.trim(), term: "", page: "1" });
  scheduleFilter();
});
pageTitleFilter.addEventListener("change", () => {
  if (pageTitleFilter.selectedOptions[0] === pageTitleAction) {
    pageTitleFilter.value = selectedPageTitle;
    loadPageTitles();
    return;
  }
  selectedPageTitle = pageTitleFilter.value;
  updateVocabularyUrl({ pageTitle: selectedPageTitle, page: "1" });
  resetPaging();
  load();
});
sortOrder.addEventListener("change", () => {
  updateVocabularyUrl({ sort: sortOrder.value, page: "1" });
  resetPaging();
  load();
});
function goToPage(newPage: number) {
  page = newPage;
  updateVocabularyUrl({ page: String(page) });
  void load();
}

previousPage.addEventListener("click", () => { if (page > 1) goToPage(page - 1); });
nextPage.addEventListener("click", () => {
  if (!nextCursor) return;
  pageCursors[page] = nextCursor;
  goToPage(page + 1);
});
async function showAccount() {
  accountDeleted.hidden = true;
  let user;
  try {
    const config = await bg({ type: "firebaseOAuthConfig" });
    useFirebaseEmulators = !!config.useEmulators;
    signInButton.classList.toggle("auth-hidden", !config.googleClientId);
    localAuthForm.classList.toggle("auth-hidden", !useFirebaseEmulators);
    ({ user } = await bg({ type: "firebaseSession" }));
  } catch (error) {
    currentUser = null;
    resetPageTitles();
    authPanel.classList.remove("auth-hidden");
    libraryContent.classList.add("auth-hidden");
    accountMenu.classList.add("auth-hidden");
    authMsg.textContent = error instanceof Error ? error.message : "Could not check your Firebase session.";
    return;
  }
  currentUser = user;
  const params = new URLSearchParams(location.search);
  resetPageTitles(params.get("pageTitle") || "");
  const requestedPage = Number(params.get("page"));
  resetPaging(Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1);
  authPanel.classList.toggle("auth-hidden", !!user);
  libraryContent.classList.toggle("auth-hidden", !user);
  accountMenu.open = false;
  accountMenu.classList.toggle("auth-hidden", !user);
  accountEmail.textContent = user?.email || "";
  authMsg.textContent = "";
  if (user) await Promise.all([load(), loadPageTitles()]);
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
  resetPageTitles();
  resetPaging();
  rows.textContent = "";
  count.textContent = "";
  await showAccount();
});
deleteAccountButton.addEventListener("click", () => {
  if (!currentUser) return;
  deletionUid = currentUser.uid;
  deleteAccountError.textContent = "";
  deleteAccountDescription.textContent = (currentUser.email ? currentUser.email + " — " : "") +
    "This permanently deletes your GLang account and all vocabulary shared by the Chrome extension and mobile app.";
  accountMenu.open = false;
  accountMenu.querySelector("summary")?.focus();
  deleteAccountDialog.showModal();
});
document.addEventListener("click", (event) => {
  if (event.target instanceof Node && !accountMenu.contains(event.target)) accountMenu.open = false;
});
accountMenu.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !accountMenu.open) return;
  accountMenu.open = false;
  accountMenu.querySelector("summary")?.focus();
});
cancelAccountDeletion.addEventListener("click", () => deleteAccountDialog.close());
deleteAccountDialog.addEventListener("cancel", (event) => {
  if (confirmAccountDeletion.disabled) event.preventDefault();
});
deleteAccountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (confirmAccountDeletion.disabled || !deletionUid) return;
  cancelAccountDeletion.disabled = confirmAccountDeletion.disabled = true;
  deleteAccountError.textContent = "";
  deleteAccountStatus.textContent = "Deleting your account and saved vocabulary…";
  try {
    await bg({ type: "firebaseDeleteAccount", uid: deletionUid });
    deleteAccountDialog.close();
    currentUser = null;
    rows.textContent = count.textContent = "";
    await showAccount();
    accountDeleted.hidden = false;
  } catch (error) {
    deleteAccountError.textContent = error instanceof Error ? error.message : "Could not delete the account.";
  } finally {
    deleteAccountStatus.textContent = "";
    cancelAccountDeletion.disabled = confirmAccountDeletion.disabled = false;
  }
});
showAccount();
