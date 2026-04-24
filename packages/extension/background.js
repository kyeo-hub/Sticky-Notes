const API = 'http://localhost:3000/api';

// Right-click menu: save selected text as note
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'save-as-note',
    title: '保存为便签',
    contexts: ['selection'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId === 'save-as-note') {
    const text = info.selectionText;
    if (!text) return;
    const title = text.substring(0, 30) + (text.length > 30 ? '...' : '');
    try {
      await fetch(`${API}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content: text }),
      });
      chrome.action.setBadgeText({ text: '+1' });
      chrome.action.setBadgeBackgroundColor({ color: '#a0845c' });
      setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2000);
    } catch (err) {
      console.error('Failed to save note:', err);
    }
  }
});
