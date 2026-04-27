<template>
  <div class="app" @click="ctxMenu.show = false" @contextmenu.prevent>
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
        </div>
      </div>
      <div v-if="!sidebarCollapsed" class="sidebar-actions">
        <button class="btn btn-add" @click="openNewNote">+ 新便签</button>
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
          @contextmenu.prevent="onNoteContext($event, note)"
        >
          <div class="pin">📍</div>
          <div class="note-title">{{ note.title }}</div>
          <div v-if="note.image" class="note-image">
            <img :src="note.image" :alt="note.title" loading="lazy" />
          </div>
          <div v-if="note.video" class="note-video">
            <iframe
              v-if="parseVideoEmbed(note.video)"
              :src="parseVideoEmbed(note.video)"
              class="note-video-iframe"
              allow="fullscreen"
              allowfullscreen
              frameborder="0"
              referrerpolicy="no-referrer"
            ></iframe>
            <video v-else :src="note.video" controls preload="none"></video>
          </div>
          <div class="note-preview">{{ note.content.substring(0, 80) }}</div>
          <div v-if="note.pinned" class="pinned-badge">📌</div>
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
            @paste="onVideoPaste"
          />
        </div>
        <div class="modal-footer">
          <label class="color-picker-label">
            颜色
            <input v-model="editingNote.color" type="color" class="color-input" />
          </label>
          <div class="cat-combo">
            <select v-model="editingNote.categoryId" class="cat-select" :disabled="!!newCatInput">
              <option :value="null">无分类</option>
              <option v-for="cat in categories" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
              <option value="__new__">+ 新建分类...</option>
            </select>
            <input
              v-if="editingNote.categoryId === '__new__' || newCatInput"
              v-model="newCatInput"
              class="cat-new-input"
              placeholder="输入新分类名称"
              @blur="onNewCatBlur"
              @keydown.enter="$event.target.blur()"
              ref="newCatRef"
            />
          </div>
          <button class="btn btn-save" @click="saveNote">保存</button>
          <button v-if="!isNew" class="btn btn-delete" @click="deleteNote">删除</button>
        </div>
      </div>
    </div>

    <!-- 只读查看弹窗（别人的便签） -->
    <div v-if="viewingNote" class="modal-overlay" @click.self="viewingNote = null">
      <div class="modal modal-view flip-animate" :class="viewFlip" :style="viewCardStyle(viewingNote)">
        <div class="modal-header">
          <span class="modal-title-text">{{ viewingNote.title }}</span>
          <button class="close-btn" @click="viewingNote = null">✕</button>
        </div>
        <div class="view-body">
          <div v-if="viewingNote.image" class="view-media">
            <img :src="viewingNote.image" :alt="viewingNote.title" @click="openImagePreview(viewingNote.image)" class="view-image" />
          </div>
          <div v-if="viewingNote.video" class="view-media">
            <template v-if="parseVideoEmbed(viewingNote.video)">
              <iframe :src="parseVideoEmbed(viewingNote.video)" class="view-iframe" allow="fullscreen" allowfullscreen frameborder="0" referrerpolicy="no-referrer"></iframe>
            </template>
            <template v-else-if="isB23Url(viewingNote.video)">
              <template v-if="resolvedB23Url">
                <iframe :src="parseVideoEmbed(resolvedB23Url)" class="view-iframe" allow="fullscreen" allowfullscreen frameborder="0" referrerpolicy="no-referrer"></iframe>
              </template>
              <a v-else-if="b23Failed" :href="viewingNote.video" target="_blank" rel="noopener" class="view-b23-link">{{ viewingNote.video }}</a>
              <div v-else class="view-b23-loading">解析链接中...</div>
            </template>
            <video v-else :src="viewingNote.video" controls class="view-video"></video>
          </div>
          <div class="modal-content modal-content-readonly">{{ viewingNote.content }}</div>
        </div>
        <div class="modal-footer">
          <button class="flip-btn flip-prev" @click="viewPrev" :disabled="notes.findIndex(n=>n.id===viewingNote.id)===0">‹</button>
          <span class="view-page-hint">{{ notes.findIndex(n=>n.id===viewingNote.id) + 1 }} / {{ notes.length }}</span>
          <button class="flip-btn flip-next" @click="viewNext" :disabled="notes.findIndex(n=>n.id===viewingNote.id)>=notes.length-1">›</button>
        </div>
      </div>
    </div>

    <!-- 右键菜单 -->
    <div v-if="ctxMenu.show" class="ctx-menu" :style="{ left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' }" @click.stop>
      <button class="ctx-item" @click="ctxAction('edit')" v-if="ctxMenu.isOwn">编辑</button>
      <button class="ctx-item" @click="ctxAction('report')" v-if="!ctxMenu.isOwn">举报</button>
    </div>

    <!-- 图片预览 -->
    <div v-if="previewImage" class="image-preview-overlay" @click="previewImage = null">
      <img :src="previewImage" class="image-preview" />
    </div>
  </div>
</template>

<script>
import { ref, onMounted, nextTick, watch } from 'vue'

const API = '/api'
const NOTE_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#fed7aa']

function randomRotation() {
  return (Math.random() - 0.5) * 8
}

// 为每张便签生成稳定的随机角度和微偏移（避免重渲染时抖动）
const noteStyleCache = new Map()
function getNoteStyle(note) {
  if (noteStyleCache.has(note.id)) return noteStyleCache.get(note.id)
  const style = {
    '--note-color': note.color,
    transform: `rotate(${(Math.random() - 0.5) * 8}deg) translateY(${(Math.random() - 0.5) * 6}px)`,
    '--fold-skew': `${(Math.random() > 0.5 ? 1 : -1) * (2 + Math.random() * 3)}deg`,
  }
  noteStyleCache.set(note.id, style)
  return style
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

// 解析视频嵌入：B站链接转 iframe，其他返回 null
function parseVideoEmbed(url) {
  if (!url) return null
  try {
    const u = new URL(url)
    // 直接就是嵌入地址
    if (u.host === 'player.bilibili.com') return url
    // 标准链接 bilibili.com/video/BVxxxxx 或 /video/avxxxxx
    if (u.host.includes('bilibili.com')) {
      const bvMatch = u.pathname.match(/\/video\/(BV[a-zA-Z0-9]+)/)
      if (bvMatch) return `https://player.bilibili.com/player.html?isOutside=true&bvid=${bvMatch[1]}&high_quality=1&autoplay=0`
      const avMatch = u.pathname.match(/\/video\/av(\d+)/)
      if (avMatch) return `https://player.bilibili.com/player.html?isOutside=true&aid=${avMatch[1]}&high_quality=1&autoplay=0`
    }
  } catch {}
  return null
}

// 判断是否为 b23.tv 短链接
function isB23Url(url) {
  try {
    const u = new URL(url)
    return u.host === 'b23.tv'
  } catch {}
  return false
}

// 从粘贴文本中提取视频链接（兼容B站分享剪贴板格式如 "标题 https://..."）
function extractVideoUrl(text) {
  const urlMatch = text.match(/(https?:\/\/[^\s<>"']+)/)
  if (urlMatch) return urlMatch[1].trim()
  return null
}

function onVideoPaste(e) {
  const text = (e.clipboardData || window.clipboardData).getData('text')
  const url = extractVideoUrl(text)
  if (url && url !== text.trim()) {
    e.preventDefault()
    e.target.value = url
    editingNote.value.video = url
  }
}

export default {
  name: 'App',
  setup() {
    const notes = ref([])
    const totalNotes = ref(0)
    const categories = ref([])
    const dragId = ref(null)
    const dragOverId = ref(null)
    const previewImage = ref(null)
    const viewingNote = ref(null)
    const ctxMenu = ref({ show: false, x: 0, y: 0, isOwn: false, note: null })
    const resolvedB23Url = ref(null)
    const b23Failed = ref(false)
    const searchQuery = ref('')
    const filterCategory = ref(null)
    const editingNote = ref(null)
    const isNew = ref(false)
    const newCatInput = ref('')
    const newCatRef = ref(null)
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

    function openImagePreview(src) {
      previewImage.value = src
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
      return getNoteStyle(note)
    }

    // 翻页器：在查看弹窗中切换上/下一条
    const viewFlip = ref('none') // 'prev' | 'next' | 'none'
    function viewCardStyle(note) {
      return {
        borderColor: note.color,
        '--paper-color': note.color,
      }
    }
    function viewPrev() {
      const idx = notes.value.findIndex(n => n.id === viewingNote.value.id)
      if (idx > 0) {
        viewFlip.value = 'prev'
        setTimeout(() => {
          viewingNote.value = { ...notes.value[idx - 1] }
          resolveB23Video(viewingNote.value.video)
          viewFlip.value = 'none'
        }, 200)
      }
    }
    function viewNext() {
      const idx = notes.value.findIndex(n => n.id === viewingNote.value.id)
      if (idx < notes.value.length - 1) {
        viewFlip.value = 'next'
        setTimeout(() => {
          viewingNote.value = { ...notes.value[idx + 1] }
          resolveB23Video(viewingNote.value.video)
          viewFlip.value = 'none'
        }, 200)
      }
    }

    function openNewNote() {
      isNew.value = true
      newCatInput.value = ''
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
      viewingNote.value = { ...note }
      resolveB23Video(viewingNote.value.video)
    }

    function onNoteContext(e, note) {
      ctxMenu.value = { show: true, x: e.clientX, y: e.clientY, isOwn: note.authorId === authorId, note }
    }

    function ctxAction(action) {
      const note = ctxMenu.value.note
      ctxMenu.value.show = false
      if (!note) return
      if (action === 'edit') {
        isNew.value = false
        newCatInput.value = ''
        editingNote.value = { ...note }
      } else if (action === 'report') {
        reportNote(note)
      }
    }

    // 解析 b23.tv 短链接为真实B站链接
    async function resolveB23Video(videoUrl) {
      resolvedB23Url.value = null
      b23Failed.value = false
      if (!videoUrl || !isB23Url(videoUrl)) return
      try {
        const res = await fetch(`/api/resolve-url?url=${encodeURIComponent(videoUrl)}`)
        const data = await res.json()
        if (data.url && parseVideoEmbed(data.url)) {
          resolvedB23Url.value = data.url
        } else {
          b23Failed.value = true
        }
      } catch {
        b23Failed.value = true
      }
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
        notes.value.push(created)
        totalNotes.value += 1
        // 更新分类计数
        if (created.categoryId) {
          const cat = categories.value.find(c => c.id === created.categoryId)
          if (cat) cat.count = (cat.count || 0) + 1
        }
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
      const oldCatId = editingNote.value.categoryId
      await fetch(`${API}/notes/${id}`, {
        method: 'DELETE',
        headers: { 'X-Author-Id': authorId },
      })
      // 本地移除，不重新加载列表
      notes.value = notes.value.filter(n => n.id !== id)
      // 如果当前筛选的分类下已无便签，切回全部分类
      if (oldCatId && !notes.value.some(n => n.categoryId === oldCatId)) {
        if (filterCategory.value === oldCatId) filterCategory.value = null
        categories.value = categories.value.filter(c => c.id !== oldCatId)
        totalNotes.value -= 1
      }
      closeModal()
    }

    async function addCategory(name) {
      if (!name.trim()) return null
      const colors = ['#94a3b8', '#fb923c', '#a78bfa', '#34d399', '#f472b6', '#60a5fa']
      const res = await fetch(`${API}/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), color: colors[categories.value.length % colors.length] }),
      })
      const cat = await res.json()
      categories.value.push(cat)
      return cat
    }

    function onNewCatBlur() {
      const name = newCatInput.value.trim()
      if (name) {
        const exists = categories.value.find(c => c.name === name)
        if (exists) {
          editingNote.value.categoryId = exists.id
        } else {
          addCategory(name).then(cat => {
            if (cat) editingNote.value.categoryId = cat.id
          })
        }
      } else {
        editingNote.value.categoryId = null
      }
      newCatInput.value = ''
    }

    function closeModal() {
      editingNote.value = null
      newCatInput.value = ''
    }

    // 选中"新建分类"时自动聚焦输入框
    watch(() => editingNote.value?.categoryId, (val) => {
      if (val === '__new__') {
        newCatInput.value = ''
        nextTick(() => newCatRef.value?.focus())
      }
    })

    onMounted(() => {
      loadNotes()
      loadCategories()
    })

    return {
      notes, totalNotes, categories, searchQuery, filterCategory,
      editingNote, isNew, newCatInput, newCatRef,
      sidebarOpen, sidebarCollapsed, boardRef, loading, noMore, dragId, dragOverId, previewImage, viewingNote,
      resolvedB23Url, b23Failed, ctxMenu,
      debouncedSearch, loadNotes, onScroll, noteStyle, viewPrev, viewNext, viewFlip, viewCardStyle,
      onDragStart, onDragEnd, onDragOver, onDrop,
      openNewNote, openNote, closeModal, saveNote, deleteNote, addCategory, reportNote, onNoteContext, ctxAction,
      openImagePreview, onNewCatBlur, parseVideoEmbed, onVideoPaste,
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
  padding: 32px 16px 16px;
  background:
    linear-gradient(
      var(--fold-skew, 2deg),
      transparent 44%,
      rgba(0,0,0,0.04) 44.5%,
      rgba(0,0,0,0.02) 46%,
      transparent 46.5%
    ),
    repeating-linear-gradient(
      transparent 0px, transparent 27px, rgba(0,0,0,0.03) 27px, rgba(0,0,0,0.03) 28px
    ),
    var(--note-color, #fef08a);
  border-radius: 1px;
  box-shadow:
    2px 3px 10px rgba(0,0,0,0.35),
    4px 6px 20px rgba(0,0,0,0.15),
    inset 0 0 40px rgba(255,255,255,0.08);
  cursor: pointer;
  position: relative;
  transition: transform 0.2s, box-shadow 0.2s, z-index 0s;
  z-index: 1;
  /* 纸张边缘效果 */
  background-size: 100% 100%, 100% 100%, 100% 100%;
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
.note-video-iframe {
  width: 100%;
  height: 120px;
  border-radius: 4px;
  border: none;
  display: block;
}
.pinned-badge {
  font-size: 14px;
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

/* --- 只读查看弹窗（纸张卡片） --- */
.modal-view {
  width: 420px;
  max-width: 95vw;
  max-height: 85vh;
  min-height: 480px;
  display: flex;
  flex-direction: column;
  padding: 0;
  border-radius: 3px;
  border-top: none;
  overflow: hidden;
  background:
    repeating-linear-gradient(
      transparent 0px, transparent 27px, rgba(0,0,0,0.03) 27px, rgba(0,0,0,0.03) 28px
    ),
    var(--paper-color, #fff);
  box-shadow:
    0 4px 6px rgba(0,0,0,0.15),
    0 12px 40px rgba(0,0,0,0.25),
    2px 2px 0 rgba(0,0,0,0.04);
  border-left: 3px solid;
}
.modal-view .modal-header {
  padding: 20px 20px 0;
  margin-bottom: 8px;
}
.modal-title-text {
  font-family: 'Caveat', cursive;
  font-size: 26px;
  font-weight: 700;
  color: #2c1810;
  flex: 1;
  word-break: break-word;
}
.view-body {
  flex: 1;
  overflow-y: auto;
  padding: 0 20px;
}
.view-media {
  margin-bottom: 12px;
}
.view-image {
  width: 100%;
  max-height: 240px;
  object-fit: cover;
  border-radius: 4px;
  cursor: zoom-in;
  display: block;
}
.video-badge {
  font-size: 12px;
  color: #a0845c;
  background: rgba(0,0,0,0.06);
  padding: 2px 8px;
  border-radius: 3px;
  display: inline-block;
}
.view-iframe {
  width: 100%;
  height: 240px;
  border-radius: 4px;
  border: none;
  display: block;
}
.view-b23-link {
  display: block;
  padding: 12px;
  background: rgba(0,0,0,0.04);
  border-radius: 6px;
  color: #a0845c;
  text-decoration: none;
  font-size: 13px;
  word-break: break-all;
}
.view-b23-link:hover {
  background: rgba(0,0,0,0.08);
}
.view-b23-loading {
  padding: 12px;
  text-align: center;
  color: #999;
  font-size: 13px;
}
.view-video {
  width: 100%;
  max-height: 240px;
  border-radius: 4px;
  display: block;
}
.modal-content-readonly {
  min-height: auto;
  border: none;
  background: transparent;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 28px;
  font-size: 15px;
  color: #333;
  padding: 0;
}
.modal-view .modal-footer {
  padding: 12px 20px;
  border-top: 1px solid rgba(0,0,0,0.06);
  background: rgba(0,0,0,0.02);
  margin-top: 0;
  gap: 8px;
}
.btn-report {
  background: transparent;
  color: #999;
  border: 1px solid #ddd;
  margin-left: auto;
}
.btn-report:hover {
  background: #fef2f2;
  color: #c0392b;
  border-color: #fca5a5;
}
.ctx-menu {
  position: fixed;
  z-index: 1000;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.12);
  padding: 4px 0;
  min-width: 80px;
}
.ctx-item {
  display: block;
  width: 100%;
  padding: 8px 16px;
  border: none;
  background: none;
  font-size: 14px;
  color: #333;
  cursor: pointer;
  text-align: left;
}
.ctx-item:hover {
  background: #f5f5f5;
}

/* --- 翻页器 --- */
.flip-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid #ddd;
  background: #fff;
  color: #666;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
  line-height: 1;
  flex-shrink: 0;
}
.flip-btn:hover:not(:disabled) {
  background: #f5f5f5;
  border-color: #a0845c;
  color: #2c1810;
}
.flip-btn:disabled {
  opacity: 0.3;
  cursor: default;
}
.flip-animate {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.flip-animate.flip-prev {
  transform: translateX(20px);
  opacity: 0;
}
.flip-animate.flip-next {
  transform: translateX(-20px);
  opacity: 0;
}
.view-page-hint {
  font-size: 12px;
  color: #aaa;
  user-select: none;
}

.cat-select {
  padding: 6px 8px;
  border: 1px solid #ddd;
  border-radius: 4px;
  font-size: 13px;
  background: #fff;
}
.cat-combo {
  display: flex;
  gap: 6px;
  align-items: center;
}
.cat-new-input {
  padding: 6px 10px;
  border: 1px solid #a0845c;
  border-radius: 4px;
  font-size: 13px;
  outline: none;
  flex: 1;
  min-width: 0;
}

/* --- 图片预览 --- */
.image-preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.85);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 200;
  cursor: zoom-out;
}
.image-preview {
  max-width: 90vw;
  max-height: 90vh;
  border-radius: 4px;
  box-shadow: 0 4px 32px rgba(0,0,0,0.5);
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
  .modal-title-text {
    font-size: 22px;
  }
  .modal-view {
    width: 95%;
    min-height: 0;
    max-height: 90vh;
  }
  .modal-content {
    min-height: 150px;
  }
  .modal-footer {
    gap: 8px;
  }
}
</style>
