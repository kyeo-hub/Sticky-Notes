# 📌 便签贴

简洁的便签贴应用，记录你的想法和待办事项。

## 功能

- 便签墙：多色便签卡片，随机微旋转效果
- 分类管理：创建、删除分类，按分类筛选
- 搜索：支持标题和内容关键词搜索
- 拖拽排序：拖拽调整便签顺序，置顶便签始终在最上方
- 懒加载：分页加载，滚动到底部自动追加
- 侧边栏折叠：可折叠侧边栏，腾出更多便签空间
- 移动端适配：抽屉式侧边栏、底部弹窗编辑
- PWA：支持添加到主屏幕，离线缓存静态资源
- Chrome 扩展：右键菜单快速保存网页内容为便签
- CLI 工具：命令行查看便签

## 项目结构

```
├── packages/
│   ├── web/          # Vue 3 + Vite 前端
│   ├── server/       # Express 后端 API
│   ├── shared/       # 共享数据模型
│   ├── extension/    # Chrome 扩展
│   ├── cli/          # 命令行工具
│   └── data/         # JSON 数据存储（不提交）
```

## 快速开始

```bash
# 安装依赖
npm install

# 启动开发服务
npm run dev --workspace=packages/server
npm run dev --workspace=packages/web

# 构建前端
npm run build --workspace=packages/web
```

服务启动后访问 http://localhost:3000

## 技术栈

- 前端：Vue 3、Vite
- 后端：Express
- 数据存储：JSON 文件
- 样式：纯 CSS（Flexbox、CSS 变量、渐变纹理）

## API

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/notes` | 获取便签列表（支持 `q`/`cat`/`limit`/`offset`） |
| POST | `/api/notes` | 创建便签 |
| GET | `/api/notes/:id` | 获取单个便签 |
| PUT | `/api/notes/:id` | 更新便签 |
| DELETE | `/api/notes/:id` | 删除便签 |
| PUT | `/api/notes/reorder` | 批量更新排序 |
| GET | `/api/categories` | 获取分类列表（含便签数） |
| POST | `/api/categories` | 创建分类 |
| PUT | `/api/categories/:id` | 更新分类 |
| DELETE | `/api/categories/:id` | 删除分类 |
