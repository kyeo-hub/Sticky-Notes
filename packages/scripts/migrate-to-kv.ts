/**
 * 数据迁移脚本：JSON 文件 → KV
 *
 * 使用方式：
 *   npx wrangler kv key put --binding=NOTES_KV "notes_index" '{"ids":[]}'  # 初始化索引
 *   然后运行此脚本批量写入数据
 *
 * 或者使用 wrangler kv:bulk put 命令：
 *   生成一个 _bulk.json 文件，然后 npx wrangler kv:bulk put --binding=NOTES_KV _bulk.json
 */

import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'

interface Note {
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

interface Category {
  id: string
  name: string
  color: string
}

const DATA_DIR = join(__dirname, '../../data')

function main() {
  // 读取数据
  if (!existsSync(join(DATA_DIR, 'notes.json'))) {
    console.error('notes.json 不存在，请确认路径')
    process.exit(1)
  }
  if (!existsSync(join(DATA_DIR, 'categories.json'))) {
    console.error('categories.json 不存在，请确认路径')
    process.exit(1)
  }

  const notes: Note[] = JSON.parse(readFileSync(join(DATA_DIR, 'notes.json'), 'utf-8'))
  const categories: Category[] = JSON.parse(readFileSync(join(DATA_DIR, 'categories.json'), 'utf-8'))

  // 构建 wrangler kv:bulk put 格式的 JSON
  const bulkData: Array<{ key: string; value: string }> = []

  // 便签数据
  for (const note of notes) {
    bulkData.push({
      key: `note:${note.id}`,
      value: JSON.stringify(note),
    })
  }

  // 便签索引（按 order 排序）
  const sortedIds = [...notes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(n => n.id)
  bulkData.push({
    key: 'notes_index',
    value: JSON.stringify({ ids: sortedIds }),
  })

  // 分类数据
  for (const cat of categories) {
    bulkData.push({
      key: `cat:${cat.id}`,
      value: JSON.stringify(cat),
    })
  }

  // 分类索引
  bulkData.push({
    key: 'cats_index',
    value: JSON.stringify({ ids: categories.map(c => c.id) }),
  })

  // 分类计数
  const catCounts: Record<string, number> = {}
  for (const note of notes) {
    if (note.categoryId) {
      catCounts[note.categoryId] = (catCounts[note.categoryId] || 0) + 1
    }
  }
  for (const [catId, count] of Object.entries(catCounts)) {
    bulkData.push({
      key: `meta:cat_count:${catId}`,
      value: String(count),
    })
  }

  // 写入 _bulk.json
  const outputPath = join(__dirname, '_bulk.json')
  writeFileSync(outputPath, JSON.stringify(bulkData, null, 2), 'utf-8')

  console.log(`迁移数据已生成: ${outputPath}`)
  console.log(`- 便签: ${notes.length} 条`)
  console.log(`- 分类: ${categories.length} 条`)
  console.log(`- KV entries: ${bulkData.length} 个`)
  console.log(`\n执行以下命令导入 KV:`)
  console.log(`  cd packages/worker && npx wrangler kv:bulk put --binding=NOTES_KV ${outputPath}`)
}

main()
