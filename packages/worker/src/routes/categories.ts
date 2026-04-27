// 分类 API 路由
import { Hono } from 'hono'
import type { KVNamespace } from '@cloudflare/workers-types'
import { getAllNotes, putNote } from '../kv/notes'
import { getAllCategories, getCategory, putCategory, deleteCategory as deleteCat, getCategoriesIndex, putCategoriesIndex } from '../kv/categories'
import type { Category } from '../kv/categories'

type Bindings = { NOTES_KV: KVNamespace; ADMIN_KEY: string }

const app = new Hono<{ Bindings: Bindings }>()

function genId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 10)
}

// GET /api/categories - 分类列表（附带 count）
app.get('/', async (c) => {
  const kv = c.env.NOTES_KV
  const categories = await getAllCategories(kv)
  const notes = await getAllNotes(kv)

  // 计算每个分类的便签数
  const catCounts: Record<string, number> = {}
  for (const n of notes) {
    if (n.categoryId) catCounts[n.categoryId] = (catCounts[n.categoryId] || 0) + 1
  }

  const result = categories.map(cat => ({
    ...cat,
    count: catCounts[cat.id] || 0,
  }))

  return c.json(result)
})

// POST /api/categories - 创建分类
app.post('/', async (c) => {
  const body = await c.req.json()
  const kv = c.env.NOTES_KV

  const category: Category = {
    id: genId(),
    name: body.name || '未命名',
    color: body.color || '#94a3b8',
  }

  await putCategory(kv, category)

  // 更新索引
  const ids = await getCategoriesIndex(kv)
  ids.push(category.id)
  await putCategoriesIndex(kv, ids)

  return c.json(category, 201)
})

// PUT /api/categories/:id - 更新分类
app.put('/:id', async (c) => {
  const kv = c.env.NOTES_KV
  const cat = await getCategory(kv, c.req.param('id'))
  if (!cat) return c.json({ error: 'Category not found' }, 404)

  const body = await c.req.json()
  if (body.name !== undefined) cat.name = body.name
  if (body.color !== undefined) cat.color = body.color

  await putCategory(kv, cat)
  return c.json(cat)
})

// DELETE /api/categories/:id - 删除分类
app.delete('/:id', async (c) => {
  const kv = c.env.NOTES_KV
  const catId = c.req.param('id')
  const cat = await getCategory(kv, catId)
  if (!cat) return c.json({ error: 'Category not found' }, 404)

  // 删除分类
  await deleteCat(kv, catId)

  // 从索引中移除
  const ids = await getCategoriesIndex(kv)
  await putCategoriesIndex(kv, ids.filter(id => id !== catId))

  // 将该分类下所有便签的 categoryId 置为 null
  const notes = await getAllNotes(kv)
  const changed = notes.filter(n => n.categoryId === catId)
  if (changed.length > 0) {
    await Promise.all(
      changed.map(n => {
        n.categoryId = null
        return putNote(kv, n)
      })
    )
  }

  return c.json(cat)
})

export default app
