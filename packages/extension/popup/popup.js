const API = 'http://localhost:3000/api';
const listEl = document.getElementById('note-list');
const inputEl = document.getElementById('quick-input');
const addBtn = document.getElementById('quick-add');

async function loadNotes() {
  try {
    const res = await fetch(`${API}/notes`);
    const notes = await res.json();
    renderNotes(notes);
  } catch {
    listEl.innerHTML = '<div class="error">无法连接到服务器，请确保后端已启动</div>';
  }
}

function renderNotes(notes) {
  if (notes.length === 0) {
    listEl.innerHTML = '<div class="empty">暂无便签</div>';
    return;
  }
  listEl.innerHTML = notes.slice(0, 20).map(n => `
    <div class="note-item">
      <div class="note-title">${esc(n.title)}</div>
      <div class="note-content">${esc(n.content)}</div>
    </div>
  `).join('');
}

async function addNote() {
  const text = inputEl.value.trim();
  if (!text) return;
  inputEl.value = '';
  try {
    await fetch(`${API}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: text.substring(0, 50), content: text }),
    });
    loadNotes();
  } catch {
    // silently fail
  }
}

function esc(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

addBtn.addEventListener('click', addNote);
inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') addNote(); });

loadNotes();
