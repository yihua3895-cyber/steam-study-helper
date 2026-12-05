# steam学习助手 · 学生端 v0.1

面向高中生的错题整理应用。学生可以拍照上传错题并自动识别题目，用 LaTeX 记录题干、答案和订正过程，按状态、知识点和关键词筛选，并在复习时先遮住答案自己重做。

当前仓库实现的是可本地运行的 **v0.1 学生端**，包括登录注册、错题本、错题图片、LaTeX 公式、个人资料和错题统计，以及一条可本地模拟的“讲解/识别任务 → worker 处理 → 结果回传”链路。默认 worker 不调用真实模型，只生成明确标记的模拟讲解和模拟识别结果。方案文档中提到的 Word 试卷导入、正式教学提示、变式训练、教师审核台和 3D 动画尚未完整实现。

## 1. 如何打开

### 环境要求

- Node.js 20 或更高版本
- npm
- 首次安装依赖时需要可用的网络

本项目使用 Wrangler 在本地模拟 Cloudflare D1 和 R2，因此**本地运行不需要 Cloudflare 账号**。

### 第一次运行

在 PowerShell 中执行：

```powershell
cd "C:\Users\huangyh\Documents\ChatGPT\web development\app"
npm install
npm run db:init
npm start
```

然后打开：

```text
http://127.0.0.1:8788
```

`db:init` 会创建本地数据库并写入演示数据，通常只需要执行一次。它会重复执行 `seed/seed.sql`，但种子数据使用 `INSERT OR IGNORE`，不会重复插入同名记录。

演示账号：

| 用户名 | 密码 | 说明 |
|---|---|---|
| `xiaoming` | `demo-xm-2026` | 高一 3 班 |
| `xiaohong` | `demo-xh-2026` | 高一 5 班，可用于验证账号间的数据隔离 |

也可以在登录页直接注册新账号。用户名为 3～20 位字母、数字或下划线，密码至少 8 位。

### 日常开发

```powershell
npm run dev
```

打开：

```text
http://localhost:5173
```

开发模式会同时启动两个进程：

- Vite：`5173` 端口，提供前端页面和热更新。
- Wrangler Pages：`8788` 端口，提供静态构建产物和 `/api` 接口。

Vite 会把 `/api` 请求代理到 `http://127.0.0.1:8788`，所以浏览器里始终使用相对路径 `/api/...`。

### 常用命令

| 命令 | 作用 |
|---|---|
| `npm install` | 安装依赖 |
| `npm run db:init` | 对本地 D1 执行迁移，并写入演示数据 |
| `npm start` | 构建前端后，在 `127.0.0.1:8788` 运行完整应用 |
| `npm run dev` | 启动 Vite 热更新和 Wrangler 接口服务 |
| `npm run build` | 用 Vite 构建前端到 `dist/` |
| `npm run ai:worker` | 启动本地任务 worker，处理讲解和照片识别；默认使用模拟模型 |
| `npm run typecheck` | 分别检查前端和 Functions/Server 的 TypeScript 类型 |

项目当前没有自动化测试套件。修改后至少应运行：

```powershell
npm run typecheck
npm run build
```

### 本地模拟完整 AI 流程

准备两个 PowerShell 窗口。

窗口一启动网站：

```powershell
cd "C:\Users\huangyh\Documents\ChatGPT\web development\app"
npm start
```

窗口二启动 worker：

```powershell
cd "C:\Users\huangyh\Documents\ChatGPT\web development\app"
npm run ai:worker
```

然后打开 `http://127.0.0.1:8788`，登录或注册，进入任意错题的详情页：

1. 点击“生成思路讲解”。
2. 页面创建 `pending` 任务并开始轮询。
3. 本地 worker 领取任务，状态变为 `processing`。
4. 默认模拟模型生成一段讲解，worker 把结果回传为 `done`。
5. 页面自动显示“已完成”；点击“显示答案”后展示讲解正文。

自动识别题目的流程：

1. 点击“上传错题”，只选择题目照片，保持勾选“保存后自动识别题目”，直接保存。
2. 页面保存错题和照片，创建 `kind=ocr` 的任务，并转到这道题的编辑页。
3. worker 领取任务，通过 `GET /api/agent/jobs/:id/images/:imageId` 读取照片，交给视觉模型识别。
4. 识别结果以 JSON 草稿回传；编辑页自动把题目来源、题干、我的答案、正确答案和推荐知识点填进**空白项**，不覆盖已经手写的内容。
5. 对照照片核对“需要核对”提示里的分式、上下标等内容，再点击“保存修改”。

编辑页的“自动识别”卡片也可以对已保存的照片重新识别，并选择“填入空白项”或“全部覆盖”。没有配置模型密钥时，识别结果是明确标记的模拟题干，不会读取照片内容。

worker 的日志会显示领取和完成任务。任务表是 D1 中的 `ai_jobs`，所以网站和 worker 即使分开运行，也能通过同一个本地数据库交换状态。

默认只在 `127.0.0.1`/`localhost` 允许本地 worker 令牌 `local`。设置了 `AGENT_TOKEN` 后则以环境变量为准；非本地请求未配置 `AGENT_TOKEN` 时，任务代理接口会拒绝访问。

#### 切换到真实模型

worker 默认使用明确标记的本地模拟结果。要调用真实模型，复制配置示例：

```powershell
Copy-Item .dev.vars.example .dev.vars
```

然后在 `.dev.vars` 中填写：

```dotenv
AI_API_KEY=你的服务商密钥
AI_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
AI_MODEL=qwen-plus
AI_VISION_MODEL=qwen-vl-max
```

重新启动 `npm run ai:worker`。只要设置了 `AI_API_KEY`，worker 就会向 `${AI_BASE_URL}/chat/completions` 发请求：讲解使用 `AI_MODEL`，照片识别使用支持图片输入的 `AI_VISION_MODEL`（默认 `qwen-vl-max`），照片以 base64 data URL 发送。这里使用 OpenAI 兼容接口；具体模型名、可用地域、计费和合规要求需要以服务商当前文档为准。

模型密钥只由本地 worker 读取，不会进入浏览器包，也不会写入 D1。启用真实模型后，错题内容和题目照片会被发送给服务商，需要先确认隐私和授权要求。

### 本地数据在哪里

Wrangler 会把本地 D1 和 R2 模拟数据放在：

```text
app/.wrangler/state/
```

该目录以及 `dist/`、`node_modules/` 都是生成物，不是源代码。清空本地数据库时可以删除 `.wrangler/state/`，再重新执行 `npm run db:init`。

## 2. 技术栈和语言

| 层 | 技术 |
|---|---|
| 前端 | React 19、React Router 7、Vite 6 |
| 公式 | KaTeX |
| 接口 | Cloudflare Pages Functions |
| 本地接口运行器 | Wrangler 4 |
| 数据库 | Cloudflare D1（SQLite） |
| 图片存储 | Cloudflare R2 |
| 本地 worker | Node.js 20 |
| 类型系统 | TypeScript 5 |
| 样式 | 原生 CSS |

项目使用的主要语言：

- **TypeScript / TSX**：前端页面、组件、认证状态、接口客户端，以及 Pages Functions 和共用的服务端逻辑。
- **JavaScript（`.mjs`）**：本地任务 worker 和模拟模型。
- **SQL**：D1 建表迁移和演示数据。
- **CSS**：设计令牌、组件样式和响应式布局。
- **HTML**：Vite 页面骨架。
- **TOML / JSON**：Wrangler、TypeScript、npm 等配置。

前端与 Pages Functions 使用的是 TypeScript，部署或运行时由 Vite/Wrangler 转换为 JavaScript；本地 worker 直接使用 Node.js 运行 `.mjs`。

## 3. 整体架构

这是一个“React 单页应用 + Cloudflare Pages Functions + D1/R2”的结构：

```text
┌──────────────────────────────────────────────┐
│ 浏览器                                        │
│ React SPA                                     │
│ 页面路由 / 表单 / KaTeX / fetch('/api/...')    │
└──────────────────────┬───────────────────────┘
                       │ HTTP
                       ▼
┌──────────────────────────────────────────────┐
│ Cloudflare Pages（本地由 Wrangler 模拟）       │
│                                              │
│ dist/              静态前端资源               │
│ functions/api/     按文件路径生成的 API 路由   │
│ _middleware.ts     登录校验和用户注入          │
└──────────────┬───────────────────┬───────────┘
               │                   │
               ▼                   ▼
        ┌────────────┐      ┌────────────┐
        │ D1/SQLite  │      │ R2 对象存储 │
        │ 用户、会话  │      │ 错题图片    │
        │ 错题、统计  │      │            │
        └────────────┘      └────────────┘
```

### 一次请求怎么走

1. `src/main.tsx` 挂载 React 应用并注册页面路由。
2. `src/auth.tsx` 启动时请求 `GET /api/auth/me`，恢复当前登录用户。
3. 需要登录的页面由 `RequireAuth` 保护；未登录会跳转到 `/login`。
4. 业务组件通过 `src/api.ts` 的 `api()` 请求 `/api/...`。
5. `functions/api/_middleware.ts` 读取会话 Cookie，查询 `sessions` 和 `users`，把当前用户放到 `data.user`。
6. 具体接口文件处理业务，并通过 `env.DB` 访问 D1、通过 `env.FILES` 访问 R2。
7. 任意登录接口返回 `401` 时，前端会清空当前用户并回到登录流程。

### 两种启动模式

**完整模式：`npm start`**

```text
vite build
  → 生成 dist/
  → wrangler pages dev
  → 8788 同时提供 dist/ 和 functions/api/
```

适合验收本地完整应用，但没有前端热更新。

**开发模式：`npm run dev`**

```text
vite build（先生成一次 dist/）
  ├─ Vite dev server :5173  → 前端热更新
  └─ Wrangler       :8788  → Pages Functions + D1 + R2
```

浏览器访问 `5173`，前端发往 `/api` 的请求由 Vite 代理到 `8788`。

### AI 任务链路

```text
错题详情页（讲解）/ 错题表单（识别）
  → POST /api/jobs { mistake_id, kind: explain | ocr }
  → D1: ai_jobs(kind, status=pending)
  → 本地 worker 轮询 GET /api/agent/next
  → 原子领取并改为 processing
  → ocr 任务：GET /api/agent/jobs/:id/images/:imageId 读取照片
  → 模拟模型或真实模型生成 result（讲解为文本，识别为 JSON 草稿）
  → PUT /api/agent/jobs/:id
  → D1: done / failed
  → 页面通过 useAiJob 轮询 GET /api/jobs/:id 并显示或填入结果
```

任务代理使用独立的 `AGENT_TOKEN`，不复用学生 Cookie。本地默认令牌是 `local`，只在本机地址生效。

## 4. `app/` 目录结构与文件职责

```text
app/
├─ index.html
├─ package.json
├─ package-lock.json
├─ vite.config.ts
├─ tsconfig.json
├─ tsconfig.functions.json
├─ wrangler.toml
├─ .dev.vars.example
├─ public/
│  └─ favicon.svg
├─ src/
│  ├─ main.tsx
│  ├─ api.ts
│  ├─ auth.tsx
│  ├─ useAiJob.ts
│  ├─ components/
│  │  ├─ Layout.tsx
│  │  └─ MathText.tsx
│  ├─ pages/
│  │  ├─ Login.tsx
│  │  ├─ MistakeList.tsx
│  │  ├─ MistakeForm.tsx
│  │  ├─ MistakeDetail.tsx
│  │  └─ Profile.tsx
│  └─ styles/
│     ├─ tokens.css
│     └─ app.css
├─ functions/
│  └─ api/
│     ├─ _middleware.ts
│     ├─ auth/
│     ├─ mistakes/
│     ├─ images/
│     ├─ profile/
│     ├─ jobs/
│     ├─ agent/
│     ├─ knowledge-points.ts
│     └─ stats.ts
├─ server/
│  ├─ lib.ts
│  ├─ mistakes.ts
│  ├─ jobs.ts
│  └─ images.ts
├─ migrations/
│  ├─ 0001_init.sql
│  └─ 0002_ai_jobs.sql
├─ worker/
│  └─ ai-worker.mjs
└─ seed/
   ├─ README.md
   └─ seed.sql
```

### 根目录和构建配置

| 文件 | 写的是什么 |
|---|---|
| `index.html` | Vite 的 HTML 入口，包含页面挂载点 `#root`、站点标题和 favicon。 |
| `package.json` | 项目名称、依赖、版本和 `dev`/`start`/`build`/`db:init`/`typecheck` 脚本。 |
| `package-lock.json` | npm 依赖树的锁文件，用于复现安装结果。 |
| `vite.config.ts` | 启用 React 插件；开发端口设为 `5173`，把 `/api` 代理到 `8788`。 |
| `tsconfig.json` | 前端 TypeScript 配置，检查 `src/` 和 Vite 配置，使用浏览器 DOM 类型。 |
| `tsconfig.functions.json` | 后端 TypeScript 配置，检查 `functions/` 和 `server/`，使用 Cloudflare Workers 类型。 |
| `wrangler.toml` | Pages 输出目录 `dist`；绑定 D1 `DB` 和 R2 `FILES`。当前 `database_id` 是本地占位值。 |
| `.dev.vars.example` | 本地 worker 的可选配置示例；调用真实模型时可复制为 `.dev.vars` 并填写密钥。 |
| `public/favicon.svg` | 浏览器标签页图标，构建时原样复制到 `dist/`。 |

### 前端 `src/`

#### 入口与共享逻辑

| 文件 | 写的是什么 |
|---|---|
| `src/main.tsx` | React 入口。注册 `/login`、`/mistakes`、`/mistakes/new`、`/mistakes/:id`、`/mistakes/:id/edit`、`/profile` 路由；未知路径重定向到错题本；`RequireAuth` 负责登录保护。 |
| `src/api.ts` | 前端 API 类型和请求封装。定义错题、知识点、资料、统计、AI 任务和识别草稿等数据结构，统一处理 JSON、错误响应和 `401`，并提供识别结果解析、日期格式化和图片 URL。 |
| `src/auth.tsx` | 认证上下文。维护当前用户和加载状态，提供登录、注册、退出、刷新用户信息，并在启动时调用 `/auth/me`。 |
| `src/useAiJob.ts` | AI 任务 hook：读取某道错题最近一次指定类型的任务，任务未结束时自动轮询，并提供创建任务的方法；讲解和识别共用。 |

#### 组件

| 文件 | 写的是什么 |
|---|---|
| `src/components/Layout.tsx` | 登录后的整体布局：顶部导航、移动端菜单、用户昵称、退出按钮、页面 `Outlet` 和页脚。 |
| `src/components/MathText.tsx` | 将普通文本转义后，把 `$...$` 和 `$$...$$` 片段交给 KaTeX 渲染；关闭 KaTeX 的 `trust`，避免执行不可信命令。 |

#### 页面

| 文件 | 写的是什么 |
|---|---|
| `src/pages/Login.tsx` | 登录/注册切换、表单校验提示、注册昵称、登录后跳回来源页面。 |
| `src/pages/MistakeList.tsx` | 错题列表；按状态标签、知识点和关键词筛选；搜索输入有 300ms 防抖；展示缩略图、错因和知识点。 |
| `src/pages/MistakeForm.tsx` | 新建和编辑共用表单；支持点击/拖放上传图片，限制 JPG/PNG/WebP、单张 5MB、每题 6 张；有照片时可不填题目直接保存，并自动创建识别任务；编辑页展示识别草稿，可填入空白项或全部覆盖；提供 LaTeX 实时预览、错因、知识点和状态选择。 |
| `src/pages/MistakeDetail.tsx` | 错题详情；展示图片、题干、我的答案、错因和知识点；创建和轮询讲解任务；默认遮住正确答案、订正过程和讲解正文；可快捷切换状态、编辑或删除。 |
| `worker/ai-worker.mjs` | 本地任务 worker：轮询并领取任务，按 `kind` 分派讲解或照片识别；默认生成本地模拟结果，或调用 OpenAI 兼容的文本/视觉模型接口；识别结果只保留约定字段和有效知识点，最后回传。 |
| `src/pages/Profile.tsx` | 个人资料编辑、修改密码、错题总数、各状态数量和出错最多的 5 个知识点。 |

#### 样式

| 文件 | 写的是什么 |
|---|---|
| `src/styles/tokens.css` | 设计令牌：暖奶油背景、珊瑚色主按钮、深色卡片、字体、圆角、间距和内容宽度。 |
| `src/styles/app.css` | 全局布局、导航、表单、按钮、卡片、错题网格、详情、个人资料、页脚，以及 1024px/767px 两档响应式规则。 |

### 接口 `functions/api/`

Cloudflare Pages Functions 按文件路径映射 URL，并通过导出的 `onRequestGet`、`onRequestPost`、`onRequestPut`、`onRequestDelete` 处理方法。

| 文件 | 方法和路径 | 职责 |
|---|---|---|
| `_middleware.ts` | 所有 `/api/*` | 放行登录和注册；其他接口检查会话，读取当前用户；捕获未处理异常并返回统一错误。 |
| `auth/login.ts` | `POST /api/auth/login` | 校验用户名和密码，创建 14 天会话，写入 HttpOnly Cookie。 |
| `auth/register.ts` | `POST /api/auth/register` | 校验用户名和密码，创建用户与默认资料，自动登录。 |
| `auth/me.ts` | `GET /api/auth/me` | 返回当前用户及其昵称。 |
| `auth/logout.ts` | `POST /api/auth/logout` | 删除数据库会话并清除 Cookie。 |
| `knowledge-points.ts` | `GET /api/knowledge-points` | 返回全部知识点，供筛选和错题表单使用。 |
| `mistakes/index.ts` | `GET /api/mistakes` | 返回当前用户的错题；支持 `status`、`kp`、`q` 查询参数，最多 200 条。 |
| `mistakes/index.ts` | `POST /api/mistakes` | 新建错题，并关联知识点。 |
| `mistakes/[id]/index.ts` | `GET /api/mistakes/:id` | 返回本人指定错题；不存在或不属于本人时返回 404。 |
| `mistakes/[id]/index.ts` | `PUT /api/mistakes/:id` | 更新整道错题；请求中只有 `status` 时，走详情页的快捷状态更新。 |
| `mistakes/[id]/index.ts` | `DELETE /api/mistakes/:id` | 删除本人错题、知识点关联、图片记录和 R2 对象。 |
| `mistakes/[id]/images.ts` | `POST /api/mistakes/:id/images` | 接收 `multipart/form-data` 图片，校验类型、大小和数量，写入 R2 与数据库。 |
| `images/[id].ts` | `GET /api/images/:id` | 仅向图片所有者返回 R2 图片，并设置 `private, no-store`。 |
| `images/[id].ts` | `DELETE /api/images/:id` | 删除本人图片及其 R2 对象。 |
| `profile/index.ts` | `GET /api/profile` | 返回用户名、昵称、学校、年级和班级。 |
| `profile/index.ts` | `PUT /api/profile` | 更新个人资料，字段有长度限制。 |
| `profile/password.ts` | `PUT /api/profile/password` | 验证旧密码后，用 PBKDF2 重新哈希并保存新密码。 |
| `stats.ts` | `GET /api/stats` | 返回当前用户错题总数、三种状态数量和排名前 5 的知识点。 |
| `jobs/index.ts` | `GET /api/jobs?mistake_id=&kind=` | 返回当前用户某道错题最近一次的指定任务；`kind` 为 `explain`（默认）或 `ocr`。 |
| `jobs/index.ts` | `POST /api/jobs` | 为本人错题创建讲解或识别任务；识别要求已有照片；同类任务排队中或处理中时直接返回它。 |
| `jobs/[id].ts` | `GET /api/jobs/:id` | 返回本人任务的状态和结果，供详情页轮询。 |
| `agent/next.ts` | `GET /api/agent/next` | 本地 worker 原子领取最早的待处理任务，并附带错题内容；识别任务还附带知识点列表。 |
| `agent/jobs/[id].ts` | `PUT /api/agent/jobs/:id` | worker 回传 `done` 或 `failed` 以及结果或错误。 |
| `agent/jobs/[id]/images/[imageId].ts` | `GET /api/agent/jobs/:id/images/:imageId` | worker 读取正在处理的识别任务所属错题的照片。 |

除 `POST /api/auth/login`、`POST /api/auth/register` 和 `/api/agent/*` 外，其余 `/api` 路由都需要登录。`/api/agent/*` 使用独立的 Bearer token，并在中间件中校验。

### 后端共享代码 `server/`

| 文件 | 写的是什么 |
|---|---|
| `server/lib.ts` | 后端基础设施：`Env`/`User` 类型、JSON 和错误响应、请求 JSON 读取、PBKDF2 密码哈希/验证、SHA-256、会话创建/读取/清除、当前用户查询、状态和错因白名单、字符串截断。 |
| `server/mistakes.ts` | 错题领域逻辑：请求校验、知识点列表、知识点去重与关联、为错题批量补知识点和图片 ID、按用户查询单条错题。 |
| `server/jobs.ts` | AI 任务逻辑：任务类型校验、按类型创建或复用活动任务、查询本人任务和处理中任务、原子领取待处理任务、超时任务重新排队、回传完成/失败状态。 |
| `server/images.ts` | 从 R2 读取图片并生成不缓存的图片响应，供学生和 worker 两个图片接口共用。 |

`functions/` 只负责 HTTP 路由和响应；密码、会话、错题校验等可复用逻辑集中在 `server/`。

### 数据库和种子数据

| 文件 | 写的是什么 |
|---|---|
| `migrations/0001_init.sql` | 初次建表：用户、会话、个人资料、知识点、错题、错题-知识点关联、错题图片，以及必要索引。 |
| `migrations/0002_ai_jobs.sql` | AI 任务表 `ai_jobs`，记录所属用户、错题、任务类型、状态、结果、错误、领取和完成时间。 |
| `seed/seed.sql` | 本地演示账号、个人资料和 10 个知识点。 |
| `seed/README.md` | 演示账号说明。 |

数据表关系：

```text
users
  ├─ sessions          token_hash → user_id
  ├─ profiles          1:1
  ├─ mistakes          1:N
  │   ├─ mistake_kps   多对多 → knowledge_points
  │   └─ mistake_images
  ├─ ai_jobs           用户和错题上的异步讲解/识别任务
  └─ mistake_images    图片也直接记录 user_id，便于所有权校验
```

关键设计：

- `sessions` 只保存会话令牌的 SHA-256 哈希，不保存浏览器里的原始令牌。
- `mistakes` 和 `mistake_images` 都带 `user_id`，所有读写都按当前用户过滤。
- `mistake_kps` 是错题和知识点的多对多关系。
- `error_causes` 在 SQLite 中保存为 JSON 字符串，读取时由 `server/mistakes.ts` 解析为数组。
- `ai_jobs.kind` 为 `explain`（讲解，结果是文本）或 `ocr`（识别，结果是 JSON 草稿）；识别结果不会直接写入错题，需学生在表单中核对并保存。
- `ai_jobs.status` 只能是 `pending`、`processing`、`done`、`failed`；`processing` 超过 5 分钟会被下一次领取自动重新排队。

## 5. 功能范围

已实现：

- 注册、登录、退出；登录状态保持 14 天。
- 新建、查看、编辑、删除本人错题。
- 按待订正、已订正、待复习三种状态管理错题。
- 上传、查看、删除错题图片；同一道题最多 6 张。
- 只上传照片即可保存错题，自动识别题目来源、题干、答案和推荐知识点，核对后保存。
- 题干、答案、订正过程使用 `$...$` / `$$...$$` 写 LaTeX 并实时预览。
- 按状态、知识点筛选错题，按来源、题干、错因说明搜索。
- 详情页默认遮住答案和订正过程。
- 个人资料、修改密码、错题状态统计和高频知识点统计。
- 异步讲解和识别任务、worker 领取/回传、页面自动轮询和结果展示。
- 默认本地模拟模型，以及可选的 OpenAI 兼容真实模型调用。

尚未实现：

- Word 试卷导入、整张试卷自动切题；照片识别的准确率评测和易混符号高亮。
- 正式教学提示的分级、答案校验、变式题和教师审核。
- 知识点掌握状态的完整规则。
- 3D 动画、组卷、导出、班级/教师端。

更完整的后续规划见 `../docs/report-v1.md` 和 `../docs/proposal-claude.md`。这些文档描述的是产品方案，不代表 `app/` 当前已经具备对应功能。

## 6. 安全和数据限制

- 密码使用 PBKDF2 搭配 SHA-256、10 万次迭代和 16 字节随机盐保存。
- 会话令牌是 32 字节随机值；数据库只存哈希；Cookie 为 `HttpOnly`、`SameSite=Lax`，HTTPS 下加 `Secure`。
- 登录以外的接口统一经过 `_middleware.ts`。
- `/api/agent/*` 使用独立 Bearer token；本地默认令牌只对 `127.0.0.1`/`localhost` 生效，生产环境未配置 `AGENT_TOKEN` 时会关闭任务代理。
- worker 只能读取处于 `processing` 状态的识别任务所属错题的照片；任务结束后该接口返回 404。
- 错题和图片按用户隔离；访问不属于当前用户的资源统一按 404 处理。
- 图片只允许 JPG、PNG、WebP，单张不超过 5MB，每题最多 6 张；响应使用 `private, no-store`。
- 普通文本进入 KaTeX 前会进行 HTML 转义，KaTeX 的 `trust` 为关闭状态。
- 输入长度由 `server/lib.ts` 和 `server/mistakes.ts` 截断或校验。

当前限制：

- 错题列表最多返回 200 条，没有分页。
- 搜索只覆盖来源、题干和错因说明，不搜索答案或订正过程。
- R2 图片删除与数据库更新不是跨存储事务；极端失败时可能留下孤立对象或记录。
- 这是本地试点版本，不应直接使用演示账号和占位配置上线。

## 7. 开发和扩展位置

### 新增一个页面

1. 在 `src/pages/` 新建页面组件。
2. 在 `src/main.tsx` 注册路由；需要登录的页面放进 `AppLayout` 子路由。
3. 在 `src/api.ts` 增加请求和响应类型。
4. 在 `src/styles/app.css` 增加样式，优先复用现有设计令牌和通用类。

### 新增一个接口

1. 在 `functions/api/` 按 URL 路径新建文件。
2. 导出对应的方法函数，例如 `onRequestGet` 或 `onRequestPost`。
3. 通过 `requireUser(data)` 获取当前用户，并始终按 `user.id` 限制数据库读写。
4. 可复用逻辑放进 `server/`，HTTP 响应统一使用 `json()` 和 `error()`。

### 修改数据库结构

不要直接修改已经执行过的迁移。应在 `migrations/` 增加新的编号迁移，例如 `0002_add_xxx.sql`，然后重新执行本地迁移。

### 类型检查边界

前端使用 `tsconfig.json`，后端使用 `tsconfig.functions.json`，两套环境不同：

- 前端可用 DOM API，但不应直接使用 D1/R2 类型。
- 后端可用 Cloudflare Workers 类型，但没有浏览器的 `document`、`window`。

`npm run typecheck` 会同时检查两边，提交前应保持通过。

## 8. 本地数据与重置

本地 D1 和 R2 状态由 Wrangler 保存在 `.wrangler/state/`。如需回到干净状态：

1. 停止正在运行的开发服务器。
2. 删除 `app/.wrangler/state/`。
3. 运行 `npm run db:init`。
4. 运行 `npm start` 或 `npm run dev`。

不要删除 `migrations/` 或 `seed/` 中的源文件。

## 9. Cloudflare 部署提示

`wrangler.toml` 中的 D1 `database_id` 当前是占位值，因此默认配置只适合本地模拟。部署到 Cloudflare 前至少需要：

1. 创建真实的 D1 数据库，并把返回的 `database_id` 写入 `wrangler.toml`。
2. 创建 R2 bucket，并确认 `FILES` 绑定的 bucket 名称。
3. 对远程 D1 执行迁移。
4. 移除或替换演示账号，检查隐私、数据存放地域和未成年人信息处理要求。
5. 构建并部署 Pages 项目。

部署前建议重新核对 Cloudflare 当前命令和套餐限制，不要把本地演示配置直接用于公开服务。

如果部署后仍使用本地 worker，需要通过 `wrangler pages secret put AGENT_TOKEN` 设置任务代理令牌，并让 worker 使用同一个 `AGENT_TOKEN` 和部署后的 `APP_URL`。真实模型密钥仍只放在 worker 所在机器。
