const DEFAULT_SERVER = "http://localhost:5080";
const rows = document.getElementById("rows");
const msg = document.getElementById("msg");
const count = document.getElementById("count");
const search = document.getElementById("search");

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

async function load() {
  msg.textContent = "";
  let res;
  try {
    res = await api("/api/saved-words?search=" + encodeURIComponent(search.value.trim()));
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
  const list = await res.json();
  count.textContent = list.length + " saved";
  rows.textContent = "";
  for (const w of list) {
    const tr = document.createElement("tr");
    tr.append(cell(w.word, "word"), cell(w.translation || ""));

    const page = document.createElement("td");
    const a = document.createElement("a");
    a.href = linkWithTime(w.url, w.videoTimeSeconds);
    a.target = "_blank";
    a.rel = "noreferrer";
    a.textContent = w.pageTitle || w.url.replace(/^https?:\/\//, "");
    a.title = w.url;
    page.append(a);
    tr.append(page, cell(fmtTime(w.videoTimeSeconds), "small"), cell(new Date(w.savedAtUtc).toLocaleString(), "small"));

    const del = document.createElement("td");
    const btn = document.createElement("button");
    btn.textContent = "Delete";
    btn.onclick = async () => {
      btn.disabled = true;
      await api("/api/saved-words/" + w.id, { method: "DELETE" });
      load();
    };
    del.append(btn);
    tr.append(del);
    rows.append(tr);
  }
}

let timer;
const initialSearch = new URLSearchParams(location.search).get("search") ||
  new URLSearchParams(location.search).get("word");
if (initialSearch) {
  search.value = initialSearch;
}
search.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(load, 250);
});
load();
