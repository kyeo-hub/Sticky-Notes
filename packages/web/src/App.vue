<template>
  <div class="app">
    <!-- 移动端顶部栏 -->
    <header class="mobile-header">
      <button class="menu-btn" @click="sidebarOpen = !sidebarOpen">☰</button>
      <h1 class="mobile-logo">📌 毛毡板</h1>
      <button class="btn btn-add-mobile" @click="openNewNote">+</button>
    </header>

    <!-- Sidebar 遮罩 -->
    <div v-if="sidebarOpen" class="sidebar-overlay" @click="sidebarOpen = false"></div>

    <!-- Sidebar -->
    <aside class="sidebar" :class="{ open: sidebarOpen, collapsed: sidebarCollapsed }">
      <div class="sidebar-header">
        <h1 class="logo">📌 毛毡板</h1>
        <button class="collapse-btn" @click="sidebarCollapsed = !sidebarCollapsed">
          {{ sidebarCollapsed ? '»' : '«' }}
        </button>
      </div>
      <div v-if="!sidebarCollapsed" class="search-box">
        <input
          v-model="searchQuery"
          placeholder="搜索便签..."
          @input="debouncedSearch"
        />
      </div>
      <div class="categories">
        <div
          class="cat-item"
          :class="{ active: !filterCategory }"
          @click="filterCategory = null; loadNotes(); sidebarOpen = false"
          :title="!filterCategory ? '全部' : ''"
        >
          <span v-if="sidebarCollapsed" class="cat-dot" style="background: #a0845c"></span>
          <template v-else>全部（{{ totalNotes }}）</template>
        </div>
        <div
          v-for="cat in categories"
          :key="cat.id"
          class="cat-item"
          :class="{ active: filterCategory === cat.id }"
          @click="filterCategory = cat.id; loadNotes(); sidebarOpen = false"
          :title="cat.name"
        >
          <span class="cat-dot" :style="{ background: cat.color }"></span>
          <span v-if="!sidebarCollapsed" class="cat-name">{{ cat.name }}（{{ cat.count || 0 }}）</span>
          <button v-if="!sidebarCollapsed" class="cat-del-btn" @click.stop="deleteCategory(cat)" title="删除分类">✕</button>
        </div>
      </div>
      <div v-if="!sidebarCollapsed" class="sidebar-actions">
        <button class="btn btn-add" @click="openNewNote">+ 新便签</button>
        <button class="btn btn-cat" @click="showCatForm = true">+ 新分类</button>
      </div>
      <!-- Category form -->
      <div v-if="showCatForm" class="cat-form">
        <input v-model="newCatName" placeholder="分类名称" />
        <input v-model="newCatColor" type="color" class="color-input" />
        <button class="btn btn-sm" @click="addCategory">确定</button>
        <button class="btn btn-sm btn-cancel" @click="showCatForm = false">取消</button>
      </div>
    </aside>

    <!-- Main board -->
    <main class="board" ref="boardRef" @scroll="onScroll">
      <div class="notes-grid">
        <div
          v-for="note in notes"
          :key="note.id"
          class="sticky-note"
          :class="{ dragging: dragId === note.id, 'drag-over': dragOverId === note.id }"
          :style="noteStyle(note)"
          draggable="true"
          @dragstart="onDragStart($event, note)"
          @dragend="onDragEnd"
          @dragover.prevent="onDragOver($event, note)"
          @drop="onDrop($event, note)"
          @click="openNote(note)"
        >
          <div class="pin">📍</div>
          <div class="note-title">{{ note.title }}</div>
          <div v-if="note.image" class="note-image">
            <img :src="note.image" :alt="note.title" loading="lazy" @click.stop />
          </div>
          <div v-if="note.video" class="note-video">
            <video :src="note.video" controls preload="none" @click.stop></video>
          </div>
          <div class="note-preview">{{ note.content.substring(0, 80) }}</div>
          <div class="note-footer">
            <span v-if="note.pinned" class="pinned-badge">📌</span>
            <button
              v-if="note.authorId !== authorId"
              class="report-btn"
              @click.stop="reportNote(note)"
              title="举报"
            >⚠️</button>
          </div>
        </div>
        <div v-if="loading" class="loading-hint">加载中...</div>
        <div v-else-if="notes.length === 0" class="empty-hint">
          还没有便签，点击左侧"+ 新便签"开始吧
        </div>
      </div>
      <div v-if="noMore && notes.length > 0" class="no-more-hint">已显示全部便签</div>
    </main>

    <!-- Modal -->
    <div v-if="editingNote" class="modal-overlay" @click.self="closeModal">
      <div class="modal" :style="{ borderColor: editingNote.color }">
        <div class="modal-header">
          <input
            v-model="editingNote.title"
            class="modal-title-input"
            placeholder="标题"
          />
          <button class="close-btn" @click="closeModal">✕</button>
        </div>
        <textarea
          v-model="editingNote.content"
          class="modal-content"
          placeholder="写下你的想法..."
        ></textarea>
        <div class="modal-media">
          <input
            v-model="editingNote.image"
            class="media-input"
            placeholder="图片链接（可选）"
            @click.stop
          />
          <input
            v-model="editingNote.video"
            class="media-input"
            placeholder="视频链接（可选）"
            @click.stop
          />
        </div>
        <div class="modal-footer">
          <label class="color-picker-label">
            颜色
            <input v-model="editingNote.color" type="color" class="color-input" />
          </label>
          <select v-model="editingNote.categoryId" class="cat-select">
            <option :value="null">无分类</option>
            <option v-for="cat in categories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
          </select>
          <button class="btn btn-pin" @click="editingNote.pinned = !editingNote.pinned">
            {{ editingNote.pinned ? '取消置顶' : '置顶' }}
          </button>
          <button class="btn btn-save" @click="saveNote">保存</button>
          <button v-if="!isNew" class="btn btn-delete" @click="deleteNote">删除</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { ref, onMounted, nextTick } from 'vue'

const API = '/api'
const NOTE_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#fed7aa']

function randomRotation() {
  return (Math.random() - 0.5) * 6
}

function getOrCreateAuthorId() {
  const key = 'corkboard_author_id'
  let id = localStorage.getItem(key)
  if (!id) {
    id = 'anon_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36)
    localStorage.setItem(key, id)
  }
  return id
}

const authorId = getOrCreateAuthorId()

export default {
  name: 'App',
  setup() {
    const notes = ref([])
    const totalNotes = ref(0)
    const categories = ref([])
    const dragId = ref(null)
    const dragOverId = ref(null)
    const searchQuery = ref('')
    const filterCategory = ref(null)
    const editingNote = ref(null)
    const isNew = ref(false)
    const showCatForm = ref(false)
    const newCatName = ref('')
    const newCatColor = ref('#94a3b8')
    const sidebarOpen = ref(false)
    const sidebarCollapsed = ref(false)
    const boardRef = ref(null)
    const loading = ref(false)
    const noMore = ref(false)
    const PAGE_SIZE = 20
    let currentOffset = 0

    let searchTimer = null
    const debouncedSearch = () => {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(() => loadNotes(false), 300)
    }

    async function loadNotes(append = false) {
      if (loading.value) return
      loading.value = true
      const params = new URLSearchParams()
      if (searchQuery.value) params.set('q', searchQuery.value)
      if (filterCategory.value) params.set('cat', filterCategory.value)
      if (!append) currentOffset = 0
      params.set('limit', PAGE_SIZE)
      params.set('offset', currentOffset)
      const qs = params.toString() ? `?${params}` : ''
      const res = await fetch(`${API}/notes${qs}`)
      const result = await res.json()
      if (append) {
        notes.value = [...notes.value, ...result.data]
      } else {
        notes.value = result.data
      }
      noMore.value = notes.value.length >= result.total
      totalNotes.value = result.total
      currentOffset = notes.value.length
      loading.value = false
      // 等待浏览器完成布局后再判断是否需要继续填充
      await nextTick()
      await new Promise(r => setTimeout(r, 50))
      if (noMore.value || loading.value) return
      const el = boardRef.value
      if (el && el.scrollHeight - el.clientHeight < 10) {
        loadNotes(true)
      }
    }

    function onDragStart(e, note) {
      dragId.value = note.id
      e.dataTransfer.effectAllowed = 'move'
    }

    function onDragEnd() {
      dragId.value = null
      dragOverId.value = null
    }

    function onDragOver(e, note) {
      if (!dragId.value || dragId.value === note.id) return
      // 禁止跨组拖拽（置顶↔非置顶）
      const dragNote = notes.value.find(n => n.id === dragId.value)
      if (!dragNote || dragNote.pinned !== note.pinned) return
      dragOverId.value = note.id
    }

    async function onDrop(e, targetNote) {
      e.preventDefault()
      dragOverId.value = null
      const fromId = dragId.value
      if (!fromId || fromId === targetNote.id) return
      // 禁止跨组拖拽
      const dragNote = notes.value.find(n => n.id === fromId)
      if (!dragNote || dragNote.pinned !== targetNote.pinned) { dragId.value = null; return }
      dragId.value = null

      // 调整顺序
      const list = [...notes.value]
      const fromIdx = list.findIndex(n => n.id === fromId)
      const toIdx = list.findIndex(n => n.id === targetNote.id)
      if (fromIdx === -1 || toIdx === -1) return
      const [moved] = list.splice(fromIdx, 1)
      list.splice(toIdx, 0, moved)
      notes.value = list

      // 按置顶分组保存排序
      const pinnedIds = list.filter(n => n.pinned).map(n => n.id)
      const unpinnedIds = list.filter(n => !n.pinned).map(n => n.id)
      await fetch(`${API}/notes/reorder`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [...pinnedIds, ...unpinnedIds] }),
      })
    }

    function onScroll() {
      const el = boardRef.value
      if (!el || loading.value || noMore.value) return
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 200) {
        loadNotes(true)
      }
    }

    async function loadCategories() {
      const res = await fetch(`${API}/categories`)
      categories.value = await res.json()
    }

    function noteStyle(note) {
      return {
        '--note-color': note.color,
        transform: `rotate(${randomRotation()}deg)`,
      }
    }

    function openNewNote() {
      isNew.value = true
      editingNote.value = {
        title: '',
        content: '',
        image: '',
        video: '',
        categoryId: filterCategory.value,
        color: NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)],
        pinned: false,
      }
    }

    function openNote(note) {
      isNew.value = false
      editingNote.value = { ...note }
    }

    function closeModal() {
      editingNote.value = null
    }

    async function saveNote() {
      const n = editingNote.value
      if (!n.title.trim()) n.title = '无标题'

      if (isNew.value) {
        const res = await fetch(`${API}/notes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Author-Id': authorId },
          body: JSON.stringify({ ...n, authorId }),
        })
        const created = await res.json()
        notes.value.unshift(created)
      } else {
        const res = await fetch(`${API}/notes/${n.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'X-Author-Id': authorId },
          body: JSON.stringify(n),
        })
        const updated = await res.json()
        const idx = notes.value.findIndex(x => x.id === updated.id)
        if (idx !== -1) notes.value[idx] = updated
      }
      closeModal()
    }

    async function reportNote(note) {
      if (!confirm('确定举报这条内容吗？')) return
      try {
        const res = await fetch(`${API}/notes/${note.id}/report`, { method: 'POST' })
        const result = await res.json()
        if (result.hidden) {
          notes.value = notes.value.filter(n => n.id !== note.id)
          alert('该内容已被隐藏')
        } else {
          alert('举报成功')
        }
      } catch (e) {
        alert('举报失败')
      }
    }

    async function deleteNote() {
      if (!confirm('确定删除这个便签吗？')) return
      const id = editingNote.value.id
      await fetch(`${API}/notes/${id}`, {
        method: 'DELETE',
        headers: { 'X-Author-Id': authorId },
      })
      notes.value = notes.value.filter(n => n.id !== id)
      closeModal()
    }

    async function addCategory() {
      if (!newCatName.value.trim()) return
      const res = await fetch(`${API}/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCatName.value, color: newCatColor.value }),
      })
      const cat = await res.json()
      categories.value.push(cat)
      newCatName.value = ''
      showCatForm.value = false
    }

    async function deleteCategory(cat) {
      const count = notes.value.filter(n => n.categoryId === cat.id).length
      if (count > 0) {
        alert(`分类「${cat.name}」下还有 ${count} 条便签，请先移除便签的分类`)
        return
      }
      if (!confirm(`确定删除分类「${cat.name}」吗？`)) return
      await fetch(`${API}/categories/${cat.id}`, { method: 'DELETE' })
      categories.value = categories.value.filter(c => c.id !== cat.id)
      if (filterCategory.value === cat.id) {
        filterCategory.value = null
        loadNotes()
      }
    }

    onMounted(() => {
      loadNotes()
      loadCategories()
    })

    return {
      notes, totalNotes, categories, searchQuery, filterCategory,
      editingNote, isNew, showCatForm, newCatName, newCatColor,
      sidebarOpen, sidebarCollapsed, boardRef, loading, noMore, dragId, dragOverId,
      debouncedSearch, loadNotes, onScroll, noteStyle,
      onDragStart, onDragEnd, onDragOver, onDrop,
      openNewNote, openNote, closeModal, saveNote, deleteNote, addCategory, deleteCategory, reportNote,
    }
  }
}
</script>

<style>
* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  font-family: 'Segoe UI', system-ui, sans-serif;
  background: #2c1810;
  min-height: 100vh;
}

.app {
  display: flex;
  height: 100vh;
  overflow: hidden;
}

/* --- Sidebar --- */
.sidebar {
  width: 240px;
  background: #1a0f08;
  color: #e8dcc8;
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex-shrink: 0;
  transition: width 0.2s ease;
  overflow: hidden;
}
.sidebar.collapsed {
  width: 56px;
  padding: 24px 8px;
}

.sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sidebar.collapsed .sidebar-header {
  flex-direction: column;
  gap: 4px;
}

.collapse-btn {
  background: none;
  border: none;
  color: #8b7355;
  font-size: 16px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}
.collapse-btn:hover {
  background: #3d2a1a;
  color: #e8dcc8;
}

.logo {
  font-size: 24px;
  font-weight: 700;
  font-family: 'Caveat', cursive;
}

.search-box input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid #3d2a1a;
  border-radius: 6px;
  background: #2c1810;
  color: #e8dcc8;
  font-size: 14px;
  outline: none;
}
.search-box input:focus {
  border-color: #a0845c;
}

.categories {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cat-item {
  padding: 6px 10px;
  border-radius: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  transition: background 0.15s;
}
.cat-item:hover { background: #3d2a1a; }
.cat-item.active { background: #4a3525; font-weight: 600; }
  .sidebar.collapsed .cat-item {
  justify-content: center;
  padding: 8px;
}

.cat-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cat-del-btn {
  background: none;
  border: none;
  color: #8b7355;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
  flex-shrink: 0;
}
.cat-del-btn:hover {
  color: #c0392b;
}

.cat-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex-shrink: 0;
}

.sidebar-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
}

.btn {
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  transition: opacity 0.15s;
}
.btn:hover { opacity: 0.85; }
.btn-add { background: #a0845c; color: #fff; }
.btn-cat { background: #3d2a1a; color: #e8dcc8; }
.btn-sm { padding: 4px 8px; font-size: 12px; background: #a0845c; color: #fff; }
.btn-cancel { background: #666; }
.btn-pin { background: #e8dcc8; color: #2c1810; }
.btn-save { background: #a0845c; color: #fff; }
.btn-delete { background: #c0392b; color: #fff; }

.cat-form {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.cat-form input {
  padding: 4px 8px;
  border: 1px solid #3d2a1a;
  border-radius: 4px;
  background: #2c1810;
  color: #e8dcc8;
  font-size: 12px;
}

/* --- Board --- */
.board {
  flex: 1;
  padding: 32px;
  /* Cork board texture via CSS */
  background:
    repeating-linear-gradient(
      0deg,
      transparent,
      transparent 2px,
      rgba(139, 90, 43, 0.03) 2px,
      rgba(139, 90, 43, 0.03) 4px
    ),
    repeating-linear-gradient(
      90deg,
      transparent,
      transparent 2px,
      rgba(139, 90, 43, 0.02) 2px,
      rgba(139, 90, 43, 0.02) 4px
    ),
    linear-gradient(135deg, #4a3525 0%, #3d2a1a 50%, #4a3525 100%);
  overflow-y: auto;
}

.notes-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  align-content: flex-start;
}

/* --- Sticky Note --- */
.sticky-note {
  width: 220px;
  min-height: 180px;
  padding: 28px 16px 16px;
  background: var(--note-color, #fef08a);
  border-radius: 2px;
  box-shadow:
    2px 3px 8px rgba(0,0,0,0.3),
    inset 0 0 30px rgba(255,255,255,0.1);
  cursor: pointer;
  position: relative;
  transition: transform 0.2s, box-shadow 0.2s, z-index 0s;
  z-index: 1;
}
.sticky-note:hover {
  transform: rotate(0deg) scale(1.08) !important;
  box-shadow:
    4px 6px 16px rgba(0,0,0,0.4),
    inset 0 0 30px rgba(255,255,255,0.15);
  z-index: 10;
}
.sticky-note.dragging {
  opacity: 0.4;
  z-index: 20;
}
.sticky-note.drag-over {
  transform: scale(1.05) !important;
  box-shadow: 0 0 0 3px #a0845c, 4px 6px 16px rgba(0,0,0,0.4);
  z-index: 15;
}

.pin {
  position: absolute;
  top: -6px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 20px;
  filter: drop-shadow(0 1px 2px rgba(0,0,0,0.3));
}

.note-title {
  font-family: 'Caveat', cursive;
  font-size: 22px;
  font-weight: 700;
  color: #2c1810;
  margin-bottom: 6px;
  word-break: break-word;
}

.note-preview {
  font-size: 13px;
  color: #4a3525;
  line-height: 1.4;
  word-break: break-word;
}

.note-image {
  margin: 6px 0;
  border-radius: 4px;
  overflow: hidden;
  max-height: 120px;
}
.note-image img {
  width: 100%;
  height: auto;
  max-height: 120px;
  object-fit: cover;
  display: block;
}
.note-video {
  margin: 6px 0;
}
.note-video video {
  width: 100%;
  max-height: 120px;
  border-radius: 4px;
}
.note-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 4px;
}
.pinned-badge {
  font-size: 14px;
}
.report-btn {
  background: none;
  border: none;
  font-size: 12px;
  cursor: pointer;
  opacity: 0.5;
  padding: 0 2px;
}
.report-btn:hover {
  opacity: 1;
}

.empty-hint {
  color: #8b7355;
  font-size: 16px;
  padding: 60px 20px;
  text-align: center;
}

.loading-hint,
.no-more-hint {
  color: #8b7355;
  font-size: 14px;
  text-align: center;
  padding: 20px;
  width: 100%;
}

/* --- Modal --- */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal {
  background: #fff;
  border-radius: 8px;
  width: 90%;
  max-width: 560px;
  padding: 24px;
  box-shadow: 0 8px 32px rgba(0,0,0,0.4);
  border-top: 4px solid;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.modal-title-input {
  font-family: 'Caveat', cursive;
  font-size: 28px;
  font-weight: 700;
  border: none;
  outline: none;
  flex: 1;
  background: transparent;
  color: #2c1810;
}

.close-btn {
  background: none;
  border: none;
  font-size: 20px;
  cursor: pointer;
  color: #999;
  padding: 4px 8px;
}
.close-btn:hover { color: #333; }

.modal-content {
  width: 100%;
  min-height: 200px;
  border: 1px solid #eee;
  border-radius: 6px;
  padding: 12px;
  font-size: 15px;
  line-height: 1.6;
  resize: vertical;
  outline: none;
  font-family: inherit;
}
.modal-content:focus { border-color: #a0845c; }

.modal-media {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}
.media-input {
  width: 100%;
  padding: 6px 10px;
  border: 1px solid #eee;
  border-radius: 4px;
  font-size: 13px;
  outline: none;
  color: #666;
}
.media-input:focus {
  border-color: #a0845c;
}

.modal-footer {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-top: 16px;
  flex-wrap: wrap;
}

.color-picker-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #666;
}

.color-input {
  width: 28px;
  height: 28px;
  border: 1px solid #ddd;
  border-radius: 4px;
  cursor: pointer;
  padding: 1px;
}

.cat-select {
  padding: 6px 8px;
  border: 1px solid #ddd;
  border-radius: 4px;
  font-size: 13px;
  background: #fff;
}

/* --- 移动端顶部栏 --- */
.mobile-header {
  display: none;
}

/* --- 侧边栏遮罩 --- */
.sidebar-overlay {
  display: none;
}

/* --- 新增便签按钮（移动端） --- */
.btn-add-mobile {
  display: none;
}

/* === 移动端适配 (<=640px) === */
@media (max-width: 640px) {
  .app {
    flex-direction: column;
  }

  .collapse-btn {
    display: none;
  }

  /* 顶部栏 */
  .mobile-header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    background: #1a0f08;
    color: #e8dcc8;
    position: sticky;
    top: 0;
    z-index: 50;
  }
  .menu-btn {
    background: none;
    border: none;
    color: #e8dcc8;
    font-size: 22px;
    cursor: pointer;
    padding: 4px;
  }
  .mobile-logo {
    font-size: 20px;
    font-weight: 700;
    font-family: 'Caveat', cursive;
    flex: 1;
  }
  .btn-add-mobile {
    display: block;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #a0845c;
    color: #fff;
    border: none;
    font-size: 20px;
    cursor: pointer;
    line-height: 1;
    padding: 0;
  }

  /* 侧边栏抽屉 */
  .sidebar-overlay {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.5);
    z-index: 60;
  }
  .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    width: 260px;
    z-index: 70;
    transform: translateX(-100%);
    transition: transform 0.25s ease;
    overflow-y: auto;
    padding-top: 20px;
  }
  .sidebar.open {
    transform: translateX(0);
  }

  /* 便签板 */
  .board {
    padding: 16px;
  }
  .notes-grid {
    gap: 16px;
  }

  /* 便签卡片自适应 */
  .sticky-note {
    width: 100%;
    min-height: 140px;
    padding: 24px 14px 14px;
  }

  /* 弹窗 */
  .modal {
    width: 95%;
    padding: 16px;
    max-height: 90vh;
    overflow-y: auto;
    border-radius: 12px 12px 0 0;
    position: fixed;
    bottom: 0;
    max-width: none;
  }
  .modal-overlay {
    align-items: flex-end;
  }
  .modal-title-input {
    font-size: 22px;
  }
  .modal-content {
    min-height: 150px;
  }
  .modal-footer {
    gap: 8px;
  }
}
</style>
