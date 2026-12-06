// Runs in the page's own context (MAIN world) in every frame.
// Finds subtitle files the site loads: by URL, and by sniffing the response content
// (WebVTT / SRT / ASS / TTML / HLS subtitle playlists), whatever the URL looks like.
(() => {
  const SUB_URL = /\.(vtt|srt|ass|ssa|ttml|dfxp|webvtt)(\?|#|$)/i;
  const TEXTISH = /text|json|octet|vtt|srt|subrip|xml|ttml|dfxp|mpegurl|plain|^$/i;
  const MAX = 3e6;
  const seen = new Set();

  const post = (data) => {
    try {
      window.postMessage({ source: "dualsubs", ...data }, "*");
    } catch (e) {}
  };

  const looksLikeSubtitles = (head, whole) =>
    /^\uFEFF?WEBVTT/.test(head) ||
    /\d{1,2}:\d{2}[.,]\d{2,3}\s*-->\s*\d{1,2}:\d{2}[.,]\d{2,3}/.test(head) ||
    /\[Script Info\]|^Dialogue:/m.test(head) ||
    (/<tt[\s>]/.test(head) && /begin=/.test(head)) ||
    (/^#EXTM3U/.test(head) && /TYPE=SUBTITLES|\.(vtt|webvtt|srt)/i.test(whole));

  const check = (url, text) => {
    try {
      if (typeof text !== "string" || !text || text.length > MAX) return;
      if (!looksLikeSubtitles(text.slice(0, 4000), text)) return;
      post({ kind: "subtext", url, text });
    } catch (e) {}
  };

  const absolute = (u) => {
    try {
      return new URL(u, location.href).href;
    } catch (e) {
      return "";
    }
  };

  const notifyUrl = (url) => {
    const abs = absolute(url);
    if (!abs) return;
    if (abs.includes("/api/timedtext")) post({ kind: "yt", url: abs });
    else if (SUB_URL.test(abs)) post({ kind: "sub", url: abs });
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (...args) {
      const r = args[0];
      notifyUrl(typeof r === "string" ? r : r && r.url);
      const p = origFetch.apply(this, args);
      p.then((res) => {
        const ct = res.headers.get("content-type") || "";
        const len = Number(res.headers.get("content-length")) || 0;
        if (!TEXTISH.test(ct) || len > MAX || seen.has(res.url)) return;
        seen.add(res.url);
        res.clone().text().then((t) => check(res.url, t)).catch(() => {});
      }).catch(() => {});
      return p;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    notifyUrl(String(url));
    this.addEventListener("load", () => {
      try {
        const u = this.responseURL || absolute(String(url));
        const ct = this.getResponseHeader("content-type") || "";
        if (!TEXTISH.test(ct) || seen.has(u)) return;
        if (this.responseType === "" || this.responseType === "text") {
          seen.add(u);
          check(u, this.responseText);
        } else if (this.responseType === "arraybuffer" && this.response && this.response.byteLength < MAX) {
          seen.add(u);
          check(u, new TextDecoder("utf-8").decode(this.response));
        }
      } catch (e) {}
    });
    return origOpen.call(this, method, url, ...rest);
  };
})();
