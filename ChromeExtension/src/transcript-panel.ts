function transcriptPanelKey(windowId: number) {
  return `transcriptPanel:${windowId}`;
}

const canToggleTranscript = typeof chrome.sidePanel?.close === "function" && Boolean(chrome.sidePanel.onOpened && chrome.sidePanel.onClosed);

function toggleTranscriptPanel(windowId: number): Promise<void> {
  if (!canToggleTranscript) return chrome.sidePanel.open({ windowId });

  const key = transcriptPanelKey(windowId);
  return new Promise((resolve) => {
    // Chrome preserves the user's gesture through the API callback.
    chrome.storage.session.get(key, (state) => {
      const isOpen = !chrome.runtime.lastError && state[key] === true;
      resolve(isOpen ? chrome.sidePanel.close({ windowId }) : chrome.sidePanel.open({ windowId }));
    });
  });
}
