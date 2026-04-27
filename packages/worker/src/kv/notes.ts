// KV 便签数据操作层

export interface Note {
  id: string
  title: string
  content: string
  image: string | null
  video: string | null
  categoryId: string | null
  color: string
  pinned: boolean
  order: number
  authorId: string | null
  reportedCount: number
  hidden: boolean
  createdAt: string
  updatedAt: string
}

// 批量获取便签（每批最多 100 个 key）
export async function batchGetNotes(kv: KVNamespace, ids: string[]): Promise<Note[]> {
  const results: Note[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    const values = await Promise.all(
      batch.map(id => kv.get(`note:${id}`, 'json'))
    )
    for (let j = 0; j < values.length; j++) {
      if (values[j]) results.push(values[j] as Note)
    }
  }
  return results
}

// 获取单条便签
export async function getNote(kv: KVNamespace, id: string): Promise<Note | null> {
  const val = await kv.get(`note:${id}`, 'json')
  return val as Note | null
}

// 写入单条便签
export async function putNote(kv: KVNamespace, note: Note): Promise<void> {
  await kv.put(`note:${note.id}`, JSON.stringify(note))
}

// 删除单条便签
export async function deleteNote(kv: KVNamespace, id: string): Promise<void> {
  await kv.delete(`note:${id}`)
}

// 获取便签 ID 索引
export async function getNotesIndex(kv: KVNamespace): Promise<string[]> {
  const val = await kv.get('notes_index', 'json')
  return val ? (val as { ids: string[] }).ids : []
}

// 更新便签 ID 索引
export async function putNotesIndex(kv: KVNamespace, ids: string[]): Promise<void> {
  await kv.put('notes_index', JSON.stringify({ ids }))
}

// 获取最大 order 值
export async function getMaxOrder(kv: KVNamespace, notes: Note[]): Promise<number> {
  if (notes.length === 0) return -1
  return Math.max(...notes.map(n => n.order ?? 0))
}

// 更新分类计数
export async function updateCatCount(kv: KVNamespace, catId: string | null, delta: number): Promise<void> {
  if (!catId) return
  const key = `meta:cat_count:${catId}`
  const current = parseInt(await kv.get(key) || '0', 10)
  const newVal = Math.max(0, current + delta)
  await kv.put(key, String(newVal))
}

// 获取所有便签（通过索引）
export async function getAllNotes(kv: KVNamespace): Promise<Note[]> {
  const ids = await getNotesIndex(kv)
  return batchGetNotes(kv, ids)
}
