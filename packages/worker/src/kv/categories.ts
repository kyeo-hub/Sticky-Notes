// KV 分类数据操作层

export interface Category {
  id: string
  name: string
  color: string
}

// 获取单条分类
export async function getCategory(kv: KVNamespace, id: string): Promise<Category | null> {
  const val = await kv.get(`cat:${id}`, 'json')
  return val as Category | null
}

// 写入单条分类
export async function putCategory(kv: KVNamespace, cat: Category): Promise<void> {
  await kv.put(`cat:${cat.id}`, JSON.stringify(cat))
}

// 删除单条分类
export async function deleteCategory(kv: KVNamespace, id: string): Promise<void> {
  await kv.delete(`cat:${id}`)
  // 清理分类计数
  await kv.delete(`meta:cat_count:${id}`)
}

// 获取分类 ID 索引
export async function getCategoriesIndex(kv: KVNamespace): Promise<string[]> {
  const val = await kv.get('cats_index', 'json')
  return val ? (val as { ids: string[] }).ids : []
}

// 更新分类 ID 索引
export async function putCategoriesIndex(kv: KVNamespace, ids: string[]): Promise<void> {
  await kv.put('cats_index', JSON.stringify({ ids }))
}

// 获取所有分类
export async function getAllCategories(kv: KVNamespace): Promise<Category[]> {
  const ids = await getCategoriesIndex(kv)
  const results: Category[] = []
  for (const id of ids) {
    const cat = await getCategory(kv, id)
    if (cat) results.push(cat)
  }
  return results
}
