const DEFAULT_SERVER = "http://localhost:5080";
const rows = document.getElementById("rows");
const msg = document.getElementById("msg");
const count = document.getElementById("count");
const search = document.getElementById("search");
const pageTitleFilter = document.getElementById("pageTitleFilter");
const detailsDialog = document.getElementById("detailsDialog");
const detailsContent = document.getElementById("detailsContent");
const categoryButtons = [...document.querySelectorAll(".category-btn")];
const previousPage = document.getElementById("previousPage");
const nextPage = document.getElementById("nextPage");
const pageLabel = document.getElementById("pageLabel");
let selectedLanguage = "en";
let page = 1;
let totalPages = 1;
const requestedLanguage = new URLSearchParams(location.search).get("sourceLanguage");
if (requestedLanguage === "en" || requestedLanguage === "pl") selectedLanguage = requestedLanguage;
categoryButtons.forEach((button) => {
  const active = button.dataset.language === selectedLanguage;
  button.classList.toggle("active", active);
  button.setAttribute("aria-selected", String(active));
});

async function api(path, options) {
  const { serverUrl } = await chrome.storage.sync.get({ serverUrl: DEFAULT_SERVER });
  return fetch((serverUrl || DEFAULT_SERVER).replace(/\/+$/, "") + path, options);
}

function fmtTime(sec) {
  sec = Math.floor(sec);
  const h = Math.floor(sec / 3600),
    m = Math.floor((sec % 3600) / 60),
    s = sec % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0"),
    ss = String(s).padStart(2, "0");
  return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
}

// YouTube links can jump to the moment; for other sites the time is just shown next to the link
function linkWithTime(url, sec) {
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$/.test(u.hostname)) u.searchParams.set("t", Math.floor(sec) + "s");
    return u.href;
  } catch (e) {
    return url;
  }
}

function cell(text, cls) {
  const td = document.createElement("td");
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function showDetails(word) {
  detailsContent.textContent = "";

  const heading = document.createElement("div");
  heading.className = "detail-heading";
  const title = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "Saved word details";
  const wordTitle = document.createElement("h2");
  wordTitle.id = "detailsWord";
  wordTitle.textContent = word.word;
  title.append(eyebrow, wordTitle);
  heading.append(title, makeButton("Close", "detail-close", () => detailsDialog.close()));

  const grid = document.createElement("div");
  grid.className = "detail-grid";
  const addField = (label, value, wide = false, link = false) => {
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
      fieldValue.textContent = value || "—";
    }
    field.append(fieldLabel, fieldValue);
    grid.append(field);
  };

  addField("Translation", word.translation);
  addField("Word language", word.sourceLanguage === "pl" ? "Polish" : "English");
  addField("Subtitle context", word.context, true);
  addField("Video time", fmtTime(word.videoTimeSeconds));
  addField("Source page", word.pageTitle || "Untitled", true);
  addField("Source URL", word.url, true, true);
  addField("Saved", new Date(word.savedAtUtc).toLocaleString(), true);
  detailsContent.append(heading, grid);
  detailsDialog.showModal();
}

function beginEdit(word, row) {
  const wordCell = row.cells[0];
  const translationCell = row.cells[1];
  const contextCell = row.cells[2];
  const actionsCell = row.cells[6];
  const wordInput = document.createElement("input");
  wordInput.className = "edit-field";
  wordInput.maxLength = 100;
  wordInput.value = word.word;
  wordInput.setAttribute("aria-label", "English word");

  const translationInput = document.createElement("input");
  translationInput.className = "edit-field";
  translationInput.maxLength = 500;
  translationInput.value = word.translation || "";
  translationInput.setAttribute("aria-label", "Translation");

  const contextInput = document.createElement("textarea");
  contextInput.className = "edit-field";
  contextInput.maxLength = 1000;
  contextInput.value = word.context || "";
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
      msg.textContent = "Word is required.";
      wordInput.focus();
      return;
    }
    saveButton.disabled = true;
    cancelButton.disabled = true;
    msg.textContent = "";
    try {
      const response = await api("/api/saved-words/" + word.id, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: updatedWord, translation: translationInput.value, context: contextInput.value }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || `Server error ${response.status}`);
      }
      load();
    } catch (error) {
      msg.textContent = error instanceof Error ? error.message : "Could not update saved word.";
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
  msg.textContent = "";
  let res;
  try {
    const params = new URLSearchParams({
      search: search.value.trim(),
      sourceLanguage: selectedLanguage,
      page: String(page),
      pageSize: "50",
    });
    if (pageTitleFilter.value) params.set("pageTitle", pageTitleFilter.value);
    res = await api("/api/saved-words?" + params);
  } catch (e) {
    rows.textContent = "";
    count.textContent = "";
    msg.textContent = "Server not reachable. Start the SavedWordsApi project and check the Server address in the extension popup.";
    return;
  }
  if (!res.ok) {
    msg.textContent = "Server error " + res.status;
    return;
  }
  const result = await res.json();
  const list = result.items;
  totalPages = result.totalPages;
  if (page > totalPages) {
    page = totalPages;
    load();
    return;
  }
  count.textContent = result.totalCount + (selectedLanguage === "pl" ? " Polish saved" : " English saved");
  pageLabel.textContent = "Page " + page + " of " + totalPages;
  previousPage.disabled = page <= 1;
  nextPage.disabled = page >= totalPages;
  rows.textContent = "";
  for (const w of list) {
    const tr = document.createElement("tr");
    tr.append(cell(w.word, "word"), cell(w.translation || ""), cell(w.context || "", "context-cell"));

    const page = document.createElement("td");
    const a = document.createElement("a");
    a.href = linkWithTime(w.url, w.videoTimeSeconds);
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = w.pageTitle || w.url.replace(/^https?:\/\//, "");
    a.title = w.url;
    page.append(a);
    tr.append(page, cell(fmtTime(w.videoTimeSeconds), "small"), cell(new Date(w.savedAtUtc).toLocaleString(), "small"));

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "action-buttons";
    actions.append(
      makeButton("Details", "details-btn", () => showDetails(w)),
      makeButton("Edit", "edit-btn", () => beginEdit(w, tr)),
      makeButton("Delete", "", async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const response = await api("/api/saved-words/" + w.id, { method: "DELETE" });
          if (!response.ok && response.status !== 404) throw new Error(`Server error ${response.status}`);
          load();
        } catch (error) {
          msg.textContent = error instanceof Error ? error.message : "Could not delete saved word.";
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
  const params = new URLSearchParams({ sourceLanguage: selectedLanguage });
  const response = await api("/api/saved-words/page-titles?" + params);
  if (!response.ok) throw new Error("Could not load page title filters.");
  const titles = await response.json();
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

let timer;
categoryButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectedLanguage = button.dataset.language;
    page = 1;
    pageTitleFilter.value = "";
    categoryButtons.forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    loadPageTitles().then(load).catch((error) => {
      msg.textContent = error instanceof Error ? error.message : "Could not load page title filters.";
    });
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
loadPageTitles().then(load).catch((error) => {
  msg.textContent = error instanceof Error ? error.message : "Could not load page title filters.";
  load();
});
