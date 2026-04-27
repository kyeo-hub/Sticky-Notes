// KV 频率限制（替代内存 Map）

const RATE_LIMIT_WINDOW = 60_000 // 60秒
const RATE_LIMIT_MAX = 5

export async function checkRateLimit(kv: KVNamespace, authorId: string): Promise<boolean> {
  const key = `rate:${authorId}`
  const record = await kv.get(key)
  const now = Date.now()

  if (!record) {
    await kv.put(key, JSON.stringify({ count: 1, resetAt: now }), {
      expirationTtl: 120, // 2分钟后自动清理
    })
    return true
  }

  const data = JSON.parse(record)
  if (now - data.resetAt > RATE_LIMIT_WINDOW) {
    await kv.put(key, JSON.stringify({ count: 1, resetAt: now }), {
      expirationTtl: 120,
    })
    return true
  }

  if (data.count >= RATE_LIMIT_MAX) return false
  data.count++
  await kv.put(key, JSON.stringify(data), { expirationTtl: 120 })
  return true
}
