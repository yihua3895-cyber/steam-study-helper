# steam学习助手 · 学生端 v0.1（本地运行）

登录、上传错题（照片 + LaTeX 题干/答案）、错题本（按状态、知识点筛选和搜索，遮住答案重做）、个人资料（资料、改密码、错题统计）。

技术栈与 `docs/report-v1.md` §9 一致：Vite + React + TypeScript + KaTeX 前端，Cloudflare Pages Functions 接口，D1 数据库，R2 存图片。本地运行时 wrangler 在 `.wrangler/state` 里模拟 D1 和 R2，**不需要 Cloudflare 账号**。

## 运行

需要 Node.js 20 以上。

```powershell
cd app
npm install
npm run db:init   # 建表 + 写入演示账号和知识点（只需一次）
npm start         # 构建后在 http://127.0.0.1:8788 运行
```

开发时用 `npm run dev`：打开 http://localhost:5173，改前端代码会热更新（接口仍由 8788 提供）。

演示账号见 [seed/README.md](seed/README.md)，也可以在登录页注册。

## 目录

| 路径 | 内容 |
|---|---|
| `src/` | 前端页面；设计令牌在 `src/styles/tokens.css`（来自 DESIGN-claude.md） |
| `functions/api/` | 接口，按文件路径路由；`_middleware.ts` 统一检查登录 |
| `server/` | 接口共用的密码哈希、会话、错题读写 |
| `migrations/` | D1 建表脚本 |
| `seed/` | 本地演示数据 |

## 安全要点

- 密码用 PBKDF2-SHA256（10 万次）加盐存储；会话令牌只存哈希，cookie 为 HttpOnly + SameSite=Lax，14 天过期。
- 错题和图片按用户隔离，访问别人的返回 404；图片响应不缓存，避免同一台电脑换账号后看到别人的图片。
- 图片仅支持 JPG/PNG/WebP，单张 ≤ 5MB，每题最多 6 张。

## 以后部署到 Cloudflare

注册账号后：`npx wrangler d1 create steam-db`，把返回的 `database_id` 填进 `wrangler.toml`；`npx wrangler r2 bucket create steam-files`；`npx wrangler d1 migrations apply steam-db --remote`；`npx wrangler pages deploy`。
