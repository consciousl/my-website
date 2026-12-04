# 知野 · Knowledge Blog

一个可以直接部署到云服务器的知识博客：**Node.js 原生 HTTP 后端 + 原生 HTML/CSS/JS 前端 + JSON 文件存储**。没有 npm 依赖，没有构建步骤，适合用来完整走一遍「ECS → systemd → Nginx → 域名 → HTTPS」的部署流程。

![首页预览](docs/home-desktop.png)

## 特性

- 文章列表、详情、标签筛选、全文搜索、相关推荐
- Markdown 正文渲染（标题、列表、引用、代码块、链接），服务端转义，避免 XSS
- 深浅色主题、响应式布局、阅读进度、文章目录、代码复制
- 管理后台：口令登录、新建/编辑/删除、草稿/发布、封面色选择
- 零第三方依赖，服务器上不需要 `npm install`
- JSON 原子写入，数据可直接备份和迁移
- systemd + Nginx 部署模板，附带完整的阿里云部署文档

## 页面预览

| 文章页 | 写作台 |
| --- | --- |
| ![文章页](docs/post-desktop.png) | ![写作台](docs/admin-dashboard.png) |

移动端与关于页：

| 移动端首页 | 关于页 |
| --- | --- |
| ![移动端首页](docs/home-mobile.png) | ![关于页](docs/about-desktop.png) |

## 架构

```text
浏览器
  │  HTTPS / 443
  ▼
Nginx  ──→  public/ 静态页面
  │
  │  /api/* 反向代理
  ▼
Node.js 127.0.0.1:3000  ──→  data/posts.json
```

- **Nginx**：静态文件、反向代理、HTTPS
- **Node.js**：`/api/*` 接口、管理鉴权、Markdown 渲染
- **JSON**：首次启动时从 `content/*.md` 生成种子文章，之后由后台写入 `data/posts.json`

> `content/*.md` 只在数据文件不存在时用于初始化。想恢复演示数据，先备份或删除 `data/posts.json`，再重启服务。

## 本地运行

要求 Node.js **18.17+**（推荐 20 或 22 LTS）。

```bash
cd knowledge-blog
node server.js
```

打开：

- 首页：<http://127.0.0.1:3000>
- 写作台：<http://127.0.0.1:3000/admin.html>
- 健康检查：<http://127.0.0.1:3000/api/health>

未配置 `.env` 时，本地演示默认管理口令是 `demo-admin`。

### 自定义配置（可选）

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

编辑 `.env` 中的 `ADMIN_TOKEN`，然后重启服务。生产环境必须使用随机口令，并设置 `NODE_ENV=production`。

### npm 脚本

```bash
npm start        # 启动
npm run dev      # Node --watch 自动重启
npm test         # 运行 Node 内置测试（Node 20+）
```

> 本项目没有依赖，`npm install` 不是必需的。测试使用 Node 内置的 `node:test` 和 `fetch`。

## 写作台怎么用

1. 打开 `/admin.html`
2. 输入 `.env` 中的 `ADMIN_TOKEN`（本地默认 `demo-admin`）
3. 新建文章，填写标题、摘要、标签、正文，保存
4. 勾选「立即发布」后，首页即可看到

链接别名（slug）只能用小写字母、数字和连字符。中文标题可以手动填写英文 slug，留空时会自动生成 `note-日期-随机串`。

正文支持这些 Markdown 语法：

````markdown
## 二级标题
### 三级标题

普通段落，**粗体**，*斜体*，`行内代码`。

- 无序列表
- 第二项

1. 有序列表
2. 第二项

> 引用

[链接](https://example.com)

```bash
echo "代码块"
```
````

## 目录结构

```text
knowledge-blog/
├─ server.js                 # 启动入口：读取环境变量、监听端口
├─ lib/
│  ├─ app.js                 # HTTP 服务、路由、鉴权、静态文件
│  ├─ store.js               # JSON 数据读写与原子替换
│  ├─ markdown.js            # 安全的 Markdown 渲染
│  ├─ seed-posts.js          # 种子文章元数据
│  └─ env.js                 # 读取 .env
├─ content/                  # 6 篇种子文章的 Markdown
├─ public/                   # 前端页面、样式、脚本、图标
├─ data/                     # 运行时生成 data/posts.json
├─ deploy/
│  ├─ nginx.http.conf        # 首次部署（HTTP）
│  ├─ nginx.https.conf       # 使用自有证书时（HTTPS）
│  ├─ knowledge-blog.service # systemd 服务
│  └─ backup.sh              # 数据备份脚本
├─ test/                     # API 与 Markdown 测试
├─ docs/                     # 预览截图
└─ DEPLOY.md                 # 阿里云部署完整步骤
```

## API 一览

| 方法 | 路径 | 说明 | 鉴权 |
| --- | --- | --- | --- |
| GET | `/api/health` | 健康检查 | 否 |
| GET | `/api/posts?q=&tag=` | 文章列表、搜索、标签筛选 | 否 |
| GET | `/api/posts/:slug` | 文章详情（HTML + 目录 + 相关推荐） | 否 |
| GET | `/api/admin/posts` | 全部文章（含草稿） | 是 |
| POST | `/api/posts` | 新建文章 | 是 |
| PUT | `/api/posts/:id` | 更新文章 | 是 |
| DELETE | `/api/posts/:id` | 删除文章 | 是 |

管理接口使用 `Authorization: Bearer <ADMIN_TOKEN>`。未配置 `ADMIN_TOKEN` 时接口返回 `503`，不会使用空口令放行。

## 部署到阿里云

详细步骤见 **[DEPLOY.md](DEPLOY.md)**，包括：

- 安全组、SSH、普通用户
- Ubuntu / Alibaba Cloud Linux 安装 Node.js 与 Nginx
- 上传代码、配置 `.env`、systemd 守护进程
- 域名 A 记录、ICP 备案说明
- Certbot / 阿里云免费证书、HTTPS 跳转
- 更新、回滚、备份与 502/403/401 排查

最短路径：

```bash
# 服务器上（项目已上传到 /opt/knowledge-blog）
sudo cp deploy/knowledge-blog.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now knowledge-blog
curl http://127.0.0.1:3000/api/health

# 配置 Nginx（Ubuntu 路径）
sudo cp deploy/nginx.http.conf /etc/nginx/sites-available/knowledge-blog
sudo sed -i 's/example\.com/你的域名/g' /etc/nginx/sites-available/knowledge-blog
sudo ln -s /etc/nginx/sites-available/knowledge-blog /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## 安全说明

这是一个**部署练习项目**，不是生产级 CMS：

- 管理后台只有一个共享口令，没有多用户、审计和找回密码
- 数据存储在单个 JSON 文件中，不适合高并发写入
- 没有图片上传、评论、富文本编辑器
- 请务必使用强 `ADMIN_TOKEN`、HTTPS，并且不要对公网开放 3000 端口

如果继续演进，可以把 JSON 换成 SQLite/PostgreSQL，把鉴权换成正式账号体系，并接入对象存储。

## 许可证

仅用于学习与演示。你可以自由修改，用于自己的笔记站点。
