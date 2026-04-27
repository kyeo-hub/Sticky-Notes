// 管理员验证路由
import { Hono } from 'hono'

type Bindings = { ADMIN_KEY: string }

const app = new Hono<{ Bindings: Bindings }>()

app.post('/verify', async (c) => {
  const { key } = await c.req.json()
  if (key === c.env.ADMIN_KEY) {
    return c.json({ ok: true })
  }
  return c.json({ error: '密码错误' }, 403)
})

export default app
