#!/usr/bin/env node
const { Command } = require('commander');
const http = require('http');
const { spawn } = require('child_process');

const program = new Command();

const API_BASE = process.env.STICKY_API || 'http://localhost:3000';

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, data: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// --- Note commands ---
const noteCmd = new Command('note').description('管理便签');

noteCmd
  .command('add <title>')
  .description('创建便签')
  .option('-c, --content <text>', '便签内容')
  .option('--category <id>', '分类ID')
  .option('--color <hex>', '便签颜色')
  .option('--json', 'JSON输出')
  .action(async (title, opts) => {
    const res = await request('POST', '/api/notes', { title, ...opts });
    if (res.status !== 201) { console.error('Error:', res.data); process.exit(1); }
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else console.log(`✓ 便签已创建: ${res.data.id} — ${res.data.title}`);
  });

noteCmd
  .command('list')
  .description('列出便签')
  .option('-q, --query <keyword>', '搜索关键词')
  .option('--category <id>', '按分类筛选')
  .option('--json', 'JSON输出')
  .action(async (opts) => {
    const params = new URLSearchParams();
    if (opts.query) params.set('q', opts.query);
    if (opts.category) params.set('cat', opts.category);
    const qs = params.toString() ? `?${params}` : '';
    const res = await request('GET', `/api/notes${qs}`);
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else {
      if (res.data.length === 0) { console.log('暂无便签'); return; }
      for (const n of res.data) {
        const pin = n.pinned ? '📌 ' : '  ';
        const content = n.content ? `: ${n.content.substring(0, 50)}` : '';
        console.log(`${pin}${n.id}  ${n.title}${content}`);
      }
    }
  });

noteCmd
  .command('get <id>')
  .description('查看便签详情')
  .option('--json', 'JSON输出')
  .action(async (id, opts) => {
    const res = await request('GET', `/api/notes/${id}`);
    if (res.status !== 200) { console.error('Error:', res.data); process.exit(1); }
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else {
      const n = res.data;
      console.log(`标题: ${n.title}`);
      console.log(`ID: ${n.id}`);
      if (n.categoryId) console.log(`分类: ${n.categoryId}`);
      console.log(`颜色: ${n.color}`);
      console.log(`置顶: ${n.pinned ? '是' : '否'}`);
      console.log(`创建: ${n.createdAt}`);
      console.log(`更新: ${n.updatedAt}`);
      console.log(`---\n${n.content}`);
    }
  });

noteCmd
  .command('update <id>')
  .description('更新便签')
  .option('-t, --title <title>', '标题')
  .option('-c, --content <text>', '内容')
  .option('--category <id>', '分类ID')
  .option('--color <hex>', '颜色')
  .option('--pin', '置顶')
  .option('--unpin', '取消置顶')
  .option('--json', 'JSON输出')
  .action(async (id, opts) => {
    const body = {};
    if (opts.title !== undefined) body.title = opts.title;
    if (opts.content !== undefined) body.content = opts.content;
    if (opts.category !== undefined) body.categoryId = opts.category;
    if (opts.color !== undefined) body.color = opts.color;
    if (opts.pin) body.pinned = true;
    if (opts.unpin) body.pinned = false;
    const res = await request('PUT', `/api/notes/${id}`, body);
    if (res.status !== 200) { console.error('Error:', res.data); process.exit(1); }
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else console.log(`✓ 便签已更新: ${res.data.id} — ${res.data.title}`);
  });

noteCmd
  .command('delete <id>')
  .description('删除便签')
  .action(async (id) => {
    const res = await request('DELETE', `/api/notes/${id}`);
    if (res.status !== 200) { console.error('Error:', res.data); process.exit(1); }
    console.log(`✓ 便签已删除: ${res.data.id} — ${res.data.title}`);
  });

// --- Category commands ---
const catCmd = new Command('cat').description('管理分类');

catCmd
  .command('list')
  .description('列出分类')
  .option('--json', 'JSON输出')
  .action(async (opts) => {
    const res = await request('GET', '/api/categories');
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else {
      if (res.data.length === 0) { console.log('暂无分类'); return; }
      for (const c of res.data) {
        console.log(`${c.id}  ${c.name}  (${c.color})`);
      }
    }
  });

catCmd
  .command('add <name>')
  .description('创建分类')
  .option('--color <hex>', '分类颜色')
  .option('--json', 'JSON输出')
  .action(async (name, opts) => {
    const res = await request('POST', '/api/categories', { name, ...opts });
    if (res.status !== 201) { console.error('Error:', res.data); process.exit(1); }
    if (opts.json) console.log(JSON.stringify(res.data, null, 2));
    else console.log(`✓ 分类已创建: ${res.data.id} — ${res.data.name}`);
  });

catCmd
  .command('delete <id>')
  .description('删除分类')
  .action(async (id) => {
    const res = await request('DELETE', `/api/categories/${id}`);
    if (res.status !== 200) { console.error('Error:', res.data); process.exit(1); }
    console.log(`✓ 分类已删除: ${res.data.id} — ${res.data.name}`);
  });

// --- Serve command ---
program
  .command('serve')
  .description('启动后端服务')
  .option('-p, --port <number>', '端口号', '3000')
  .action((opts) => {
    const serverPath = require.resolve('@sticky-note/server/src/index.js');
    const child = spawn('node', [serverPath], {
      stdio: 'inherit',
      env: { ...process.env, PORT: opts.port },
    });
    child.on('error', err => { console.error('启动失败:', err); process.exit(1); });
    process.on('SIGINT', () => { child.kill(); process.exit(); });
  });

program
  .name('sticky')
  .description('毛毡板 CLI 工具')
  .version('1.0.0');

program.addCommand(noteCmd);
program.addCommand(catCmd);

program.parse();
