// b23.tv 短链接解析路由
import { Hono } from 'hono'

const app = new Hono()

app.get('/', async (c) => {
  const url = c.req.query('url')
  if (!url) return c.json({ error: '缺少 url 参数' }, 400)

  const parsed = new URL(url)
  // 仅允许解析 b23.tv 短链接
  if (parsed.host !== 'b23.tv') {
    return c.json({ url })
  }

  try {
    const resp = await fetch(url, {
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    })

    // 3xx 重定向 → 取 location header
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location')
      if (location) return c.json({ url: location })
    }

    // 读取 body，兼容多种返回格式
    const body = await resp.text()
    // JSON 格式：{ code: 0, data: "real_url" }
    try {
      const data = JSON.parse(body)
      if (data.code === 0 && data.data) {
        return c.json({ url: data.data })
      }
    } catch {
      // 非 JSON，继续尝试 HTML
    }
    // HTML 格式：<a href="real_url">Found</a>
    const hrefMatch = body.match(/href="(https?:\/\/[^"]+)"/)
    if (hrefMatch) {
      return c.json({ url: hrefMatch[1] })
    }

    return c.json({ url })
  } catch {
    return c.json({ url })
  }
})

export default app
