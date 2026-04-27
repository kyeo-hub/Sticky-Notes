const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs/promises');
const { nanoid } = require('nanoid');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'corkboard2026';

app.use(cors());
app.use(express.json());

// Serve static files for web frontend
app.use((req, res, next) => {
  if (req.path === '/admin.html') {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
  express.static(path.join(__dirname, '../../web/dist'))(req, res, next);
});

// --- Data Layer ---
const DATA_DIR = path.join(__dirname, '../../data');
const NOTES_FILE = path.join(DATA_DIR, 'notes.json');
const CATEGORIES_FILE = path.join(DATA_DIR, 'categories.json');

// Simple write lock using a pending promise
let writeLock = Promise.resolve();

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  for (const file of [NOTES_FILE, CATEGORIES_FILE]) {
    try {
      await fs.access(file);
    } catch {
      await fs.writeFile(file, '[]', 'utf-8');
    }
  }
}

async function readJSON(filePath) {
  const data = await fs.readFile(filePath, 'utf-8');
  return JSON.parse(data);
}

async function writeJSON(filePath, data) {
  // Chain writes to avoid concurrent writes
  writeLock = writeLock.then(async () => {
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
  });
  await writeLock;
}

// --- Notes API ---

app.get('/api/notes', async (req, res, next) => {
  try {
    const { q, cat, pinned, limit, offset, hidden } = req.query;
    const adminKey = req.headers['x-admin-key'];
    let notes = await readJSON(NOTES_FILE);

    // 非管理员默认隐藏被举报的内容
    if (adminKey !== ADMIN_KEY && hidden !== 'true') {
      notes = notes.filter(n => !n.hidden);
    }
    // 显式请求隐藏便签时，只返回隐藏的
    if (hidden === 'true') {
      notes = notes.filter(n => n.hidden);
    }

    if (q) {
      const keyword = q.toLowerCase();
      notes = notes.filter(n =>
        n.title.toLowerCase().includes(keyword) ||
        n.content.toLowerCase().includes(keyword)
      );
    }
    if (cat) {
      notes = notes.filter(n => n.categoryId === cat);
    }
    if (pinned !== undefined) {
      const isPinned = pinned === 'true';
      notes = notes.filter(n => n.pinned === isPinned);
    }

    notes.sort((a, b) => {
      if (a.pinned !== b.pinned) return b.pinned - a.pinned;
      const orderA = a.order ?? 0;
      const orderB = b.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    });

    const total = notes.length;
    const lim = Math.min(parseInt(limit) || 20, 100);
    const off = parseInt(offset) || 0;
    notes = notes.slice(off, off + lim);

    res.json({ data: notes, total });
  } catch (err) {
    next(err);
  }
});

// 频率限制：同一 authorId 每分钟最多 5 条
const rateLimitMap = new Map();
function checkRateLimit(authorId) {
  const now = Date.now();
  const record = rateLimitMap.get(authorId);
  if (!record || now - record.resetAt > 60000) {
    rateLimitMap.set(authorId, { count: 1, resetAt: now });
    return true;
  }
  if (record.count >= 5) return false;
  record.count++;
  return true;
}
// 每小时清理一次过期记录
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of rateLimitMap) {
    if (now - val.resetAt > 60000) rateLimitMap.delete(key);
  }
}, 3600000);

app.post('/api/notes', async (req, res, next) => {
  try {
    const aid = req.body.authorId || req.ip;
    if (!checkRateLimit(aid)) {
      return res.status(429).json({ error: '操作太频繁，请稍后再试' });
    }
    const notes = await readJSON(NOTES_FILE);
    const now = new Date().toISOString();
    const note = {
      id: nanoid(10),
      title: req.body.title || '无标题',
      content: req.body.content || '',
      image: req.body.image || null,
      video: req.body.video || null,
      categoryId: req.body.categoryId || null,
      color: req.body.color || '#fef08a',
      pinned: !!req.body.pinned,
      order: notes.length > 0 ? Math.max(...notes.map(n => n.order ?? 0)) + 1 : 0,
      authorId: req.body.authorId || null,
      reportedCount: 0,
      hidden: false,
      createdAt: now,
      updatedAt: now,
    };
    notes.push(note);
    await writeJSON(NOTES_FILE, notes);
    res.status(201).json(note);
  } catch (err) {
    next(err);
  }
});

app.get('/api/notes/:id', async (req, res, next) => {
  try {
    const notes = await readJSON(NOTES_FILE);
    const note = notes.find(n => n.id === req.params.id);
    if (!note) return res.status(404).json({ error: 'Note not found' });
    res.json(note);
  } catch (err) {
    next(err);
  }
});

// 批量更新便签排序（必须在 /api/notes/:id 之前）
app.put('/api/notes/reorder', async (req, res, next) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids array required' });
    const notes = await readJSON(NOTES_FILE);
    const idOrderMap = {};
    ids.forEach((id, i) => { idOrderMap[id] = i; });
    for (const note of notes) {
      if (idOrderMap[note.id] !== undefined) {
        note.order = idOrderMap[note.id];
      }
    }
    await writeJSON(NOTES_FILE, notes);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.put('/api/notes/:id', async (req, res, next) => {
  try {
    const notes = await readJSON(NOTES_FILE);
    const idx = notes.findIndex(n => n.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Note not found' });

    const note = notes[idx];
    const adminKey = req.headers['x-admin-key'];
    const updates = ['title', 'content', 'image', 'video', 'categoryId', 'color'];
    for (const key of updates) {
      if (req.body[key] !== undefined) note[key] = req.body[key];
    }
    // pinned 只能管理员修改
    if (adminKey === ADMIN_KEY && req.body.pinned !== undefined) {
      note.pinned = req.body.pinned;
    }
    note.updatedAt = new Date().toISOString();

    await writeJSON(NOTES_FILE, notes);
    res.json(note);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/notes/:id', async (req, res, next) => {
  try {
    const notes = await readJSON(NOTES_FILE);
    const idx = notes.findIndex(n => n.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Note not found' });

    const note = notes[idx];
    const authorId = req.headers['x-author-id'];
    const adminKey = req.headers['x-admin-key'];
    // 权限检查：作者本人或管理员可删除
    if (note.authorId && note.authorId !== authorId && adminKey !== ADMIN_KEY) {
      return res.status(403).json({ error: '无权删除此便签' });
    }

    const [removed] = notes.splice(idx, 1);
    await writeJSON(NOTES_FILE, notes);

    // 自动清理该便签所属分类（如果分类下已无便签）
    if (removed.categoryId) {
      const remaining = notes.filter(n => n.categoryId === removed.categoryId);
      if (remaining.length === 0) {
        const categories = await readJSON(CATEGORIES_FILE);
        await writeJSON(CATEGORIES_FILE, categories.filter(c => c.id !== removed.categoryId));
      }
    }

    res.json(removed);
  } catch (err) {
    next(err);
  }
});

// 举报便签
app.post('/api/notes/:id/report', async (req, res, next) => {
  try {
    const notes = await readJSON(NOTES_FILE);
    const idx = notes.findIndex(n => n.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Note not found' });

    notes[idx].reportedCount = (notes[idx].reportedCount || 0) + 1;
    // 3次举报自动隐藏
    if (notes[idx].reportedCount >= 3) {
      notes[idx].hidden = true;
    }
    await writeJSON(NOTES_FILE, notes);
    res.json({ reported: notes[idx].reportedCount, hidden: notes[idx].hidden });
  } catch (err) {
    next(err);
  }
});

// 管理员恢复便签
app.post('/api/notes/:id/restore', async (req, res, next) => {
  try {
    const adminKey = req.headers['x-admin-key'];
    if (adminKey !== ADMIN_KEY) return res.status(403).json({ error: '无管理员权限' });

    const notes = await readJSON(NOTES_FILE);
    const idx = notes.findIndex(n => n.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Note not found' });

    notes[idx].hidden = false;
    notes[idx].reportedCount = 0;
    await writeJSON(NOTES_FILE, notes);
    res.json(notes[idx]);
  } catch (err) {
    next(err);
  }
});

// 解析短链接（如 b23.tv）获取真实 URL
app.get('/api/resolve-url', async (req, res, next) => {
  try {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: '缺少 url 参数' });

    const parsed = new URL(url);
    // 仅允许解析 b23.tv 短链接
    if (parsed.host !== 'b23.tv') {
      return res.json({ url });
    }

    const resolved = await new Promise((resolve, reject) => {
      const mod = parsed.protocol === 'https:' ? require('https') : require('http');
      const req = mod.get(url, {
        timeout: 5000,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      }, (resp) => {
        // 302 重定向 → 取 location header
        if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
          resolve(resp.headers.location);
          resp.resume();
          return;
        }
        // 读取 body，兼容多种返回格式
        let body = '';
        resp.on('data', chunk => body += chunk);
        resp.on('end', () => {
          // JSON 格式：{ code: 0, data: "real_url" }
          try {
            const data = JSON.parse(body);
            if (data.code === 0 && data.data) {
              resolve(data.data);
              return;
            }
          } catch {}
          // HTML 格式：<a href="real_url">Found</a>
          const hrefMatch = body.match(/href="(https?:\/\/[^"]+)"/);
          if (hrefMatch) {
            resolve(hrefMatch[1]);
            return;
          }
          resolve(url);
        });
      }).on('error', reject);
      req.on('timeout', () => { req.destroy(); resolve(url); });
    });

    res.json({ url: resolved });
  } catch (err) {
    next(err);
  }
});

// 管理员验证
app.post('/api/admin/verify', (req, res) => {
  if (req.body.key === ADMIN_KEY) {
    res.json({ ok: true });
  } else {
    res.status(403).json({ error: '密码错误' });
  }
});

// --- Categories API ---

app.get('/api/categories', async (_req, res, next) => {
  try {
    const categories = await readJSON(CATEGORIES_FILE);
    const notes = await readJSON(NOTES_FILE);
    const catCounts = {};
    for (const n of notes) {
      if (n.categoryId) catCounts[n.categoryId] = (catCounts[n.categoryId] || 0) + 1;
    }
    const result = categories.map(c => ({ ...c, count: catCounts[c.id] || 0 }));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.post('/api/categories', async (req, res, next) => {
  try {
    const categories = await readJSON(CATEGORIES_FILE);
    const category = {
      id: nanoid(10),
      name: req.body.name || '未命名',
      color: req.body.color || '#94a3b8',
    };
    categories.push(category);
    await writeJSON(CATEGORIES_FILE, categories);
    res.status(201).json(category);
  } catch (err) {
    next(err);
  }
});

app.put('/api/categories/:id', async (req, res, next) => {
  try {
    const categories = await readJSON(CATEGORIES_FILE);
    const idx = categories.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Category not found' });

    const cat = categories[idx];
    if (req.body.name !== undefined) cat.name = req.body.name;
    if (req.body.color !== undefined) cat.color = req.body.color;

    await writeJSON(CATEGORIES_FILE, categories);
    res.json(cat);
  } catch (err) {
    next(err);
  }
});

app.delete('/api/categories/:id', async (req, res, next) => {
  try {
    const categories = await readJSON(CATEGORIES_FILE);
    const idx = categories.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Category not found' });

    const [removed] = categories.splice(idx, 1);
    await writeJSON(CATEGORIES_FILE, categories);

    const notes = await readJSON(NOTES_FILE);
    let changed = false;
    for (const note of notes) {
      if (note.categoryId === req.params.id) {
        note.categoryId = null;
        changed = true;
      }
    }
    if (changed) await writeJSON(NOTES_FILE, notes);

    res.json(removed);
  } catch (err) {
    next(err);
  }
});

// /admin 重定向到 /admin.html
app.get('/admin', (_req, res) => {
  res.redirect('/admin.html');
});

app.use((_req, res) => {
  res.sendFile(path.join(__dirname, '../../web/dist/index.html'));
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message });
});

// --- Start ---
async function main() {
  await ensureDataDir();
  app.listen(PORT, () => {
    console.log(`Sticky Note server running at http://localhost:${PORT}`);
  });
}

main().catch(err => {
  console.error('Failed to start:', err);
  process.exit(1);
});
