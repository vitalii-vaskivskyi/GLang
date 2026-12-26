function attachSubtitlePhraseDrag(root: HTMLElement, handlers: {
  onPhrase: (word: HTMLElement, phrase: string) => void;
  onRangeStart?: () => void;
  onDragEnd?: () => void;
}) {
  let pointer: { id: number; anchor: HTMLElement; group: HTMLElement; moved: boolean } | undefined;
  let range: { group: HTMLElement; end: HTMLElement; text: string } | undefined;
  let ignorePointerClick = false;

  function clearRange() {
    for (const word of range?.group.querySelectorAll("[data-phrase-selected]") ?? []) {
      word.removeAttribute("data-phrase-selected");
    }
    range = undefined;
  }

  function cancel() {
    if (pointer?.moved) ignorePointerClick = true;
    pointer = undefined;
    clearRange();
  }

  root.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.pointerType === "touch" || pointer) return;
    ignorePointerClick = false;
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLElement>("[data-word]");
    const group = anchor?.parentElement;
    if (!anchor || !group || !root.contains(group)) return;
    pointer = { id: event.pointerId, anchor, group, moved: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const end = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-word]");
    const { anchor, group } = pointer;
    if (!end || end.parentElement !== group || end === range?.end) return;
    if (end === anchor) {
      clearRange();
      return;
    }

    pointer.moved = true;
    if (!range) handlers.onRangeStart?.();
    clearRange();
    const first = Math.min(Number(anchor.dataset.wordStart), Number(end.dataset.wordStart));
    const last = Math.max(Number(anchor.dataset.wordEnd), Number(end.dataset.wordEnd));
    for (const word of group.querySelectorAll<HTMLElement>("[data-word]")) {
      if (Number(word.dataset.wordStart) >= first && Number(word.dataset.wordEnd) <= last) {
        word.setAttribute("data-phrase-selected", "");
      }
    }
    range = { group, end, text: group.textContent?.slice(first, last) ?? "" };
  }, true);
  window.addEventListener("pointerup", (event) => {
    if (pointer?.id !== event.pointerId) return;
    const selection = range;
    cancel();
    if (selection?.text) handlers.onPhrase(selection.end, selection.text);
    handlers.onDragEnd?.();
  }, true);
  window.addEventListener("pointercancel", (event) => {
    if (pointer?.id !== event.pointerId) return;
    cancel();
    handlers.onDragEnd?.();
  }, true);
  window.addEventListener("blur", () => {
    if (!pointer) return;
    cancel();
    handlers.onDragEnd?.();
  });
  root.addEventListener("click", (event) => {
    if (!ignorePointerClick || event.detail === 0) return;
    ignorePointerClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  return { get active() { return !!pointer; }, cancel };
}
