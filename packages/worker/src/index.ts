// Cloudflare Worker 入口
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import notesRoutes from './routes/notes'
import categoriesRoutes from './routes/categories'
import adminRoutes from './routes/admin'
import resolveUrlRoutes from './routes/resolve-url'

type Bindings = {
  NOTES_KV: KVNamespace
  ADMIN_KEY: string
}

const app = new Hono<{ Bindings: Bindings }>()

// 中间件
app.use('*', logger())
app.use('/api/*', cors())

// API 路由
app.route('/api/notes', notesRoutes)
app.route('/api/categories', categoriesRoutes)
app.route('/api/admin', adminRoutes)
app.route('/api', resolveUrlRoutes)

// /admin 重定向到 /admin.html
app.get('/admin', (c) => c.redirect('/admin.html'))

// SPA fallback 和静态文件由 Cloudflare [assets] 自动处理

export default app
