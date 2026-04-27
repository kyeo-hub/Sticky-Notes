// 便签 API 路由
import { Hono } from 'hono'
import type { KVNamespace } from '@cloudflare/workers-types'
import { batchGetNotes, getNote, putNote, deleteNote, getNotesIndex, putNotesIndex, getMaxOrder, updateCatCount, getAllNotes } from '../kv/notes'
import type { Note } from '../kv/notes'
import { getAllCategories, deleteCategory as deleteCat, putCategoriesIndex } from '../kv/categories'
import { checkRateLimit } from '../middleware/rate-limit'
import { isAdmin, getAuthorId } from '../middleware/admin-auth'

type Bindings = { NOTES_KV: KVNamespace; ADMIN_KEY: string }

const app = new Hono<{ Bindings: Bindings }>()

// 生成短 ID（取 UUID 前 10 位）
function genId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 10)
}

// GET /api/notes - 便签列表
app.get('/', async (c) => {
  const { q, cat, pinned, limit, offset, hidden } = c.req.query()
  const kv = c.env.NOTES_KV

  let notes = await getAllNotes(kv)

  // 非管理员默认隐藏被举报的内容
  if (!isAdmin(c.req.raw, c.env.ADMIN_KEY) && hidden !== 'true') {
    notes = notes.filter(n => !n.hidden)
  }
  // 显式请求隐藏便签时，只返回隐藏的
  if (hidden === 'true') {
    notes = notes.filter(n => n.hidden)
  }

  if (q) {
    const keyword = q.toLowerCase()
    notes = notes.filter(n =>
      n.title.toLowerCase().includes(keyword) ||
      n.content.toLowerCase().includes(keyword)
    )
  }
  if (cat) {
    notes = notes.filter(n => n.categoryId === cat)
  }
  if (pinned !== undefined) {
    const isPinned = pinned === 'true'
    notes = notes.filter(n => n.pinned === isPinned)
  }

  notes.sort((a, b) => {
    if (a.pinned !== b.pinned) return b.pinned - a.pinned
    const orderA = a.order ?? 0
    const orderB = b.order ?? 0
    if (orderA !== orderB) return orderA - orderB
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  })

  const total = notes.length
  const lim = Math.min(parseInt(limit) || 20, 100)
  const off = parseInt(offset) || 0
  notes = notes.slice(off, off + lim)

  return c.json({ data: notes, total })
})

// POST /api/notes - 创建便签
app.post('/', async (c) => {
  const body = await c.req.json()
  const kv = c.env.NOTES_KV

  const aid = body.authorId || 'anonymous'
  if (!(await checkRateLimit(kv, aid))) {
    return c.json({ error: '操作太频繁，请稍后再试' }, 429)
  }

  const allNotes = await getAllNotes(kv)
  const now = new Date().toISOString()
  const maxOrder = allNotes.length > 0 ? await getMaxOrder(kv, allNotes) : -1

  const note: Note = {
    id: genId(),
    title: body.title || '无标题',
    content: body.content || '',
    image: body.image || null,
    video: body.video || null,
    categoryId: body.categoryId || null,
    color: body.color || '#fef08a',
    pinned: !!body.pinned,
    order: maxOrder + 1,
    authorId: body.authorId || null,
    reportedCount: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  }

  await putNote(kv, note)

  // 更新索引
  const ids = await getNotesIndex(kv)
  ids.push(note.id)
  await putNotesIndex(kv, ids)

  // 更新分类计数
  if (note.categoryId) {
    await updateCatCount(kv, note.categoryId, 1)
  }

  return c.json(note, 201)
})

// GET /api/notes/reorder 不存在，PUT 在下面
// 但 Hono 中 GET /:id 会先匹配，所以 reorder 需要在 :id 路由之前
// 注意：Hono 路由注册顺序很重要

// PUT /api/notes/reorder - 批量排序
app.put('/reorder', async (c) => {
  const { ids } = await c.req.json()
  if (!Array.isArray(ids)) return c.json({ error: 'ids array required' }, 400)

  const kv = c.env.NOTES_KV
  const notes = await batchGetNotes(kv, ids)
  const idOrderMap = new Map<string, number>()
  ids.forEach((id: string, i: number) => idOrderMap.set(id, i))

  // 更新每个 note 的 order 并写入
  await Promise.all(
    notes.map(note => {
      const order = idOrderMap.get(note.id)
      if (order !== undefined) {
        note.order = order
        return putNote(kv, note)
      }
      return Promise.resolve()
    })
  )

  // 更新索引（按新的 ids 顺序）
  await putNotesIndex(kv, ids)

  return c.json({ ok: true })
})

// GET /api/notes/:id - 获取单条便签
app.get('/:id', async (c) => {
  const note = await getNote(c.env.NOTES_KV, c.req.param('id'))
  if (!note) return c.json({ error: 'Note not found' }, 404)
  return c.json(note)
})

// PUT /api/notes/:id - 更新便签
app.put('/:id', async (c) => {
  const kv = c.env.NOTES_KV
  const id = c.req.param('id')
  const body = await c.req.json()
  const note = await getNote(kv, id)
  if (!note) return c.json({ error: 'Note not found' }, 404)

  const oldCatId = note.categoryId
  const updates = ['title', 'content', 'image', 'video', 'categoryId', 'color'] as const
  for (const key of updates) {
    if (body[key] !== undefined) (note as Record<string, unknown>)[key] = body[key]
  }
  // pinned 只能管理员修改
  if (isAdmin(c.req.raw, c.env.ADMIN_KEY) && body.pinned !== undefined) {
    note.pinned = body.pinned
  }
  note.updatedAt = new Date().toISOString()

  await putNote(kv, note)

  // 如果分类变了，更新计数
  if (note.categoryId !== oldCatId) {
    if (oldCatId) await updateCatCount(kv, oldCatId, -1)
    if (note.categoryId) await updateCatCount(kv, note.categoryId, 1)
  }

  return c.json(note)
})

// DELETE /api/notes/:id - 删除便签
app.delete('/:id', async (c) => {
  const kv = c.env.NOTES_KV
  const id = c.req.param('id')
  const note = await getNote(kv, id)
  if (!note) return c.json({ error: 'Note not found' }, 404)

  const authorId = getAuthorId(c.req.raw)
  // 权限检查：作者本人或管理员可删除
  if (note.authorId && note.authorId !== authorId && !isAdmin(c.req.raw, c.env.ADMIN_KEY)) {
    return c.json({ error: '无权删除此便签' }, 403)
  }

  await deleteNote(kv, id)

  // 从索引中移除
  const ids = await getNotesIndex(kv)
  await putNotesIndex(kv, ids.filter(nid => nid !== id))

  // 更新分类计数
  if (note.categoryId) {
    await updateCatCount(kv, note.categoryId, -1)

    // 自动清理该便签所属分类（如果分类下已无便签）
    const countVal = await kv.get(`meta:cat_count:${note.categoryId}`)
    const count = parseInt(countVal || '0', 10)
    if (count <= 0) {
      const cats = await getAllCategories(kv)
      if (cats.some(cat => cat.id === note.categoryId)) {
        await deleteCat(kv, note.categoryId)
        const catIds = cats.map(cat => cat.id).filter(cid => cid !== note.categoryId)
        await putCategoriesIndex(kv, catIds)
      }
    }
  }

  return c.json(note)
})

// POST /api/notes/:id/report - 举报便签
app.post('/:id/report', async (c) => {
  const kv = c.env.NOTES_KV
  const note = await getNote(kv, c.req.param('id'))
  if (!note) return c.json({ error: 'Note not found' }, 404)

  note.reportedCount = (note.reportedCount || 0) + 1
  // 3次举报自动隐藏
  if (note.reportedCount >= 3) {
    note.hidden = true
  }

  await putNote(kv, note)
  return c.json({ reported: note.reportedCount, hidden: note.hidden })
})

// POST /api/notes/:id/restore - 管理员恢复便签
app.post('/:id/restore', async (c) => {
  if (!isAdmin(c.req.raw, c.env.ADMIN_KEY)) {
    return c.json({ error: '无管理员权限' }, 403)
  }

  const kv = c.env.NOTES_KV
  const note = await getNote(kv, c.req.param('id'))
  if (!note) return c.json({ error: 'Note not found' }, 404)

  note.hidden = false
  note.reportedCount = 0
  await putNote(kv, note)
  return c.json(note)
})

export default app
