const rows = document.getElementById("rows")!;
const msg = document.getElementById("msg")!;
const count = document.getElementById("count")!;
const search = document.querySelector<HTMLInputElement>("input#search")!;
const pageTitleFilter = document.querySelector<HTMLSelectElement>("select#pageTitleFilter")!;
const pageTitleAction = new Option();
const detailsDialog = document.querySelector<HTMLDialogElement>("dialog#detailsDialog")!;
const detailsContent = document.getElementById("detailsContent")!;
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
  if (className.includes("example-toggle")) {
    button.title = "Show examples";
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
    const editButton = makeIconButton("edit", "Edit example", "edit-btn", () => {
      const translationInput = document.createElement("input");
      translationInput.className = "edit-field";
      translationInput.maxLength = 500;
      translationInput.required = true;
      translationInput.setAttribute("aria-label", "Translation");
      translationInput.value = example.translation || "";
      const contextInput = document.createElement("textarea");
      contextInput.className = "edit-field";
      contextInput.maxLength = 1000;
      contextInput.value = example.context || "";
      const saveButton = makeIconButton("save", "Save example", "save-btn", async () => {
        translationInput.value = translationInput.value.trim();
        if (!translationInput.reportValidity()) return;
        saveButton.disabled = true;
        try {
          const { example: updated } = await bg({ type: "updateVocabularyExample", entryId: entry.id, exampleId: example.id, update: { translation: translationInput.value, context: contextInput.value } });
          Object.assign(example, updated);
          entry.examples = entry.examples.map((item) => item.id === updated.id ? updated : item);
          entry.latestExample = entry.examples[0] || null;
          translationCell.textContent = example.translation || "";
          contextCell.textContent = example.context || "";
          row.cells[2].textContent = [...new Set(entry.examples.map((item) => item.translation).filter(Boolean))].join(", ");
          actions.replaceChildren(editButton);
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not update example.";
          saveButton.disabled = false;
        }
      });
      const cancelButton = makeIconButton("close", "Cancel editing", "cancel-btn", () => {
        translationCell.textContent = example.translation || "";
        contextCell.textContent = example.context || "";
        actions.replaceChildren(editButton);
      });
      translationCell.replaceChildren(translationInput);
      contextCell.replaceChildren(contextInput);
      actions.replaceChildren(saveButton, cancelButton);
    });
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

function showDetails(entry: VocabularyListItem) {
  detailsContent.textContent = "";

  const heading = document.createElement("div");
  heading.className = "detail-heading";
  const title = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "Vocabulary entry";
  const termTitle = document.createElement("h2");
  termTitle.id = "detailsTerm";
  termTitle.textContent = entry.term;
  title.append(eyebrow, termTitle);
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

  const latest = entry.latestExample;
  const translations = [...new Set((entry.examples || []).map((example) => example.translation).filter(Boolean))].join(", ");
  addField("Translation", translations);
  addField("Term language", myMemoryLanguageName(entry.sourceLanguage));
  if (entry.exampleCount <= 1) {
    addField("Subtitle context", latest?.context, true);
    addField("Video time", fmtTime(latest?.videoTimeSeconds || 0));
    addField("Source page", latest?.pageTitle || "", true);
  }
  if (entry.exampleCount <= 1) addField("Source URL", latest?.url, true, true);
  if (entry.exampleCount > 1) addField("Examples", String(entry.exampleCount), true);
  const list = document.createElement("section");
  list.className = "detail-grid";
  const headingRow = document.createElement("h3");
  headingRow.textContent = "Every example";
  if (entry.exampleCount > 1) list.append(headingRow);
  for (const example of entry.examples || []) {
      const item = document.createElement("div");
      item.className = "detail-field wide";
      const source = document.createElement(example.url ? "a" : "span");
      if (source instanceof HTMLAnchorElement) {
        source.href = linkWithTime(example.url, example.videoTimeSeconds);
        source.target = "_blank";
        source.rel = "noreferrer";
      }
      source.textContent = [example.pageTitle, example.url || example.videoTimeSeconds ? fmtTime(example.videoTimeSeconds) : ""]
        .filter(Boolean).join(" · ");
      const context = document.createElement("p");
      context.textContent = [example.translation, example.context].filter(Boolean).join(" — ");
      const actions = document.createElement("div");
      actions.className = "action-buttons";
      const edit = makeIconButton("edit", "Edit example", "edit-btn", () => {
        const translation = document.createElement("input");
        translation.className = "edit-field";
        translation.maxLength = 500;
        translation.required = true;
        translation.placeholder = "Translation";
        translation.setAttribute("aria-label", "Translation");
        translation.value = example.translation || "";
        const subtitle = document.createElement("textarea");
        subtitle.className = "edit-field";
        subtitle.maxLength = 1000;
        subtitle.placeholder = "Subtitle context";
        subtitle.value = example.context || "";
        const save = makeButton("Save", "save-btn", async () => {
          translation.value = translation.value.trim();
          if (!translation.reportValidity()) return;
          save.disabled = true;
          try {
            const { example: updated } = await bg({ type: "updateVocabularyExample", entryId: entry.id, exampleId: example.id, update: { translation: translation.value, context: subtitle.value } });
            entry.examples = entry.examples.map((item) => item.id === updated.id ? updated : item);
            entry.latestExample = entry.examples[0] || null;
            detailsDialog.close();
            showDetails(entry);
            await load();
          } catch (error) {
            save.disabled = false;
            msg.textContent = error instanceof Error ? error.message : "Could not update example.";
          }
        });
        const cancel = makeButton("Cancel", "cancel-btn", () => showDetails(entry));
        item.replaceChild(translation, context);
        item.insertBefore(subtitle, actions);
        actions.replaceChildren(save, cancel, remove);
      });
      const remove = makeIconButton("delete", "Remove example", "cancel-btn", async () => {
        await bg({ type: "deleteVocabularyExample", entryId: entry.id, exampleId: example.id });
        entry.examples = entry.examples.filter((item) => item.id !== example.id);
        entry.exampleCount = entry.examples.length;
        detailsDialog.close();
        await load();
        showDetails(entry);
      });
      actions.append(edit, remove);
      item.append(source, context, actions);
      list.append(item);
  }
  detailsContent.append(heading, grid);
  if (entry.exampleCount > 1) detailsContent.append(list);
  detailsDialog.showModal();
}

function beginEdit(entry: VocabularyListItem, row: HTMLTableRowElement) {
  const termCell = row.cells[1];
  const translationCell = row.cells[2];
  const contextCell = row.cells[3];
  const actionsCell = row.cells[7];
  const termInput = document.createElement("input");
  termInput.className = "edit-field";
  termInput.maxLength = 100;
  termInput.value = entry.term;
  termInput.setAttribute("aria-label", "Vocabulary term");

  const translationInput = document.createElement("input");
  translationInput.className = "edit-field";
  translationInput.maxLength = 500;
  translationInput.required = !!entry.latestExample;
  translationInput.value = entry.latestExample?.translation || "";
  translationInput.setAttribute("aria-label", "Translation");

  const contextInput = document.createElement("textarea");
  contextInput.className = "edit-field";
  contextInput.maxLength = 1000;
  contextInput.value = entry.latestExample?.context || "";
  contextInput.setAttribute("aria-label", "Subtitle context");

  termCell.textContent = "";
  termCell.append(termInput);
  translationCell.textContent = "";
  translationCell.append(translationInput);
  contextCell.textContent = "";
  contextCell.append(contextInput);
  actionsCell.textContent = "";
  const actions = document.createElement("div");
  actions.className = "action-buttons";
  const saveButton = makeButton("Save", "save-btn", async () => {
    const updatedTerm = termInput.value.trim();
    if (!updatedTerm) {
      msg.textContent = "Term is required.";
      termInput.focus();
      return;
    }
    translationInput.value = translationInput.value.trim();
    if (!translationInput.reportValidity()) return;
    saveButton.disabled = true;
    cancelButton.disabled = true;
    msg.textContent = "";
    try {
      const { entry: updatedEntry } = await bg({ type: "updateVocabulary", id: entry.id, update: { term: updatedTerm } });
      if (entry.latestExample) {
        await bg({ type: "updateVocabularyExample", entryId: updatedEntry.id, exampleId: entry.latestExample.id, update: { translation: translationInput.value, context: contextInput.value } });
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
  termInput.focus();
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
  let result;
  try {
    result = await bg({ type: "listVocabulary", params: {
      search: search.value, sourceLanguage: selectedLanguage, pageTitle: selectedPageTitle,
      sort, direction, cursor: pageCursors[page - 1],
    } });
  } catch (e) {
    if (version !== loadVersion) return;
    rows.textContent = "";
    count.textContent = "";
    msg.textContent = e instanceof Error ? e.message : "Could not load your vocabulary.";
    previousPage.disabled = page <= 1;
    return;
  }
  if (version !== loadVersion) return;
  const { items: list } = result;
  if (!list.length && !result.nextCursor && page > 1) {
    page -= 1;
    await load();
    return;
  }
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
      const exampleButton = makeIconButton("down", "Show examples", "details-btn example-toggle", async (event) => {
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
      makeIconButton("view", "View details", "details-btn", () => showDetails(w)),
      makeIconButton("edit", "Edit term", "edit-btn", () => beginEdit(w, tr)),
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

function resetPaging() {
  loadVersion += 1;
  page = 1;
  pageCursors = [null];
  nextCursor = null;
  previousPage.disabled = true;
  nextPage.disabled = true;
}

function resetPageTitles() {
  pageTitlesVersion += 1;
  pageTitlesCursor = null;
  selectedPageTitle = "";
  pageTitleFilter.replaceChildren(new Option("All page titles", ""));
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
    for (const title of result.items) pageTitleFilter.add(new Option(title, title));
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
languageFilter.addEventListener("change", () => {
  selectedLanguage = languageFilter.value;
  resetPageTitles();
  resetPaging();
  loadPageTitles();
  load();
});
const initialSearch = new URLSearchParams(location.search).get("search") ||
  new URLSearchParams(location.search).get("term");
if (initialSearch) {
  search.value = initialSearch;
}
function scheduleFilter() {
  resetPaging();
  clearTimeout(timer);
  timer = setTimeout(load, 250);
}
search.addEventListener("input", scheduleFilter);
pageTitleFilter.addEventListener("change", () => {
  if (pageTitleFilter.selectedOptions[0] === pageTitleAction) {
    pageTitleFilter.value = selectedPageTitle;
    loadPageTitles();
    return;
  }
  selectedPageTitle = pageTitleFilter.value;
  resetPaging();
  load();
});
sortOrder.addEventListener("change", () => {
  resetPaging();
  load();
});
previousPage.addEventListener("click", () => { if (page > 1) { page -= 1; load(); } });
nextPage.addEventListener("click", () => {
  if (!nextCursor) return;
  pageCursors[page] = nextCursor;
  page += 1;
  load();
});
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
    resetPageTitles();
    authPanel.classList.remove("auth-hidden");
    libraryContent.classList.add("auth-hidden");
    authMsg.textContent = error instanceof Error ? error.message : "Could not check your Firebase session.";
    return;
  }
  currentUser = user;
  resetPageTitles();
  resetPaging();
  authPanel.classList.toggle("auth-hidden", !!user);
  libraryContent.classList.toggle("auth-hidden", !user);
  signOutButton.classList.toggle("auth-hidden", !user);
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
showAccount();
