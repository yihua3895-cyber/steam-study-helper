# steam学习助手（STEAM Study Helper）

面向高中生的 **AI 错题闭环与个性化学习工作台**，当前版本（**v0.4**）深度对齐**上海教育出版社《普通高中教科书·数学 必修第一册》（2020 版）**，坚持 **Cloudflare Pages + D1 + R2 + 本地 AI Worker** 的轻量化全栈架构。

> **核心理念**：不为学生增加刷题负担——以「沪教版教材依据」为底座、以「可解释的四态掌握度与可编辑易错习惯」为档案、用「对话讲思路」替代冗长刷题，并配以 Chrome 风格全局「问问 AI」侧边提问框实现随时随地上下文答疑。

---

## 核心功能

### 1. 沪教版教材知识库与知识体系
- 严格按**沪教版《必修第一册》5 章 14 节**编排 **30 个可检验小目标**（涵盖第 1 章集合与逻辑、第 2 章等式与不等式、第 3 章幂/指数/对数、第 4 章幂/指/对函数、第 5 章函数概念/性质/应用及沪教版重点保留的 `5.4 反函数`）。
- 教材原文（定义、定理公式、经典例题、**教学范围防超纲约束**如高一上禁用导数）结构化存入 D1 `textbook_entries`，支持 **知识点精确锚定 + SQLite FTS5 / 中文关键词检索**。
- 内置本地教材导入工具 `app/scripts/import-textbook.mjs`，可将本地整理好的沪教版教材 Markdown 按章/节生成 SQL 导入 D1。

### 2. 个人学习档案（`/archive`）与 L1 → L2 → L3 可编辑记忆
- **可解释四态掌握度引擎**：`尚未学习` → `学习中` → `待巩固` → `已掌握`（需在不同新变式上间隔 **≥ 24 小时**两次无引导独立通过），每次状态变化保留可溯源证据链。
- **今日个性化推荐队列**：按「到期隔日复测 > 薄弱点讲思路 > 待巩固强化」自动排序，并在连续卡壳时依据前置依赖表 `kp_prerequisites` 提示补修前置基础点。
- **透明可编辑 L2/L3 记忆面板**（「AI 记住的我的易错习惯」）：
  - 异步记忆整理器（`consolidate_memory`）自动从历史错题与练习中提炼、去重易错习惯并生成 L3 学习画像；
  - 学生可逐条查看证据链接、一键 **置顶重点提醒**、**标为已改掉**、删除或手动补充考场习惯。

### 3. 减负对话式「讲思路」变式练习（`/practice`）
- 告别繁琐选择题与机械重算：展示一道新变式后，学生只需用大白话（或点选快捷思路短语片）向 AI 说明**核心转化思路与易错边界**。
- **秒级实时判定**：Pages Functions 直连 DeepSeek 评估——思路与边界到位直接 `pass` 过关并推进掌握度；漏掉边界时 AI 仅给 **1 句苏格拉底式追问**（不直接剧透答案）；卡壳看解析支持**一键收入错题本**，深度题附带可联动播放的 2D Canvas 互动视频讲解。

### 4. Chrome 风格全局「问问 AI」侧边提问框（`Ctrl+K`）
- 顶部导航常驻 **「✦ 问问 AI」** 按钮，支持 **`Ctrl+K` / `Cmd+K`** 全局随时呼出右侧边栏（桌面端柔和推开主内容区，不遮挡题干与画布）。
- **页面上下文自动感知**：自动读取当前错题、讲解步骤（支持一键 **「✦ 问这一步」**）、变式题（自动开启防泄题护栏）或学习档案知识点，结合沪教版教材依据与 L2/L3 记忆流式（SSE）答疑，并支持把回答一键存入易错习惯。

### 5. 错题本、整卷切题与多阶段互动讲解（`/mistakes`、`/papers/new`）
- 支持**拍单题识图**与**传整张试卷自动切题**（检测疑似错题、批量勾选导入），支持 KaTeX 数学公式渲染与「遮住答案重做」。
- 本地多阶段 AI Worker 自动完成：数学工具验算（`mathjs`）→ 自动归类知识点与建议错因 → Dual-Loop 错解先诊 → 生成带 2D 数轴/函数动画的互动讲解网页（`ExplainVideoPlayer`）。

---

## 系统架构

```mermaid
flowchart LR
    Browser["浏览器 (React 19 + Vite + KaTeX)<br/>学习档案 / 讲思路变式 / 错题本 / Chrome风问问AI"]
      -->|HTTP / SSE| Pages["Cloudflare Pages Functions (TypeScript)"]
    Pages <--> D1[("Cloudflare D1 (SQLite + FTS5)<br/>错题 / 沪教版教材 / 掌握度 / L2-L3记忆 / 任务队列")]
    Pages <--> R2[("Cloudflare R2<br/>私有原卷与错题图片")]
    Pages -->|实时流式直连 SSE| DS["DeepSeek API<br/>(讲思路判别 / 问问AI侧边栏)"]
    Worker["本地 AI Worker (Node.js)"] -->|轮询 /api/agent/*| Pages
    Worker -->|文本主干| DS
    Worker -->|可选视觉通道| Vision["VISION_* 多模态模型<br/>(拍照识题 / 整卷切题)"]
```

---

## 快速开始

### 环境要求
- **Node.js 20+** 与 npm
- **本地运行无需 Cloudflare 账号**（Wrangler 自动在 `app/.wrangler/state/` 模拟 D1 和 R2）

### 1. 安装依赖与初始化本地数据库

```bash
cd app
npm install
npm run db:init
```

`npm run db:init` 会按顺序执行 `0001`–`0005` 全部迁移并写入演示数据（包含沪教版《必修第一册》30 个小目标、17 条教材依据、17 道预置变式题及带 24h+ 时间跨度的演示账号）。

| 演示账号 | 密码 | 说明 |
|---|---|---|
| `xiaoming` | `demo-xm-2026` | 预置四态知识点、到期隔日复测、L2 易错习惯与演示错题 |
| `xiaohong` | `demo-xh-2026` | 用于验证多账号间的数据隔离 |

### 2. 配置模型密钥（推荐 DeepSeek）

复制配置模板：

```bash
cd app
cp .dev.vars.example .dev.vars
```

在 `app/.dev.vars`（已被 `.gitignore` 忽略，不会进入 Git）中填入：

```dotenv
# 文本主干（负责讲思路判别、全局「问问 AI」、解题验算、个性化讲解、变式生成与记忆整理）
DEEPSEEK_API_KEY=你的 DeepSeek API Key
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-chat

# 可选视觉通道（用于拍单题识图 transcribe 与整卷切题 segment，兼容通义千问 VL / Gemini 等）
# VISION_API_KEY=你的视觉模型 API Key
# VISION_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
# VISION_MODEL=qwen-vl-plus
```

> 不配置任何 API Key 时，系统会自动以**本地模拟模式**运行，可离线完整体验前端流程与状态机。

### 3. 启动应用与本地 AI Worker

终端一（启动前端热更新 + Pages Functions API）：

```bash
cd app
npm run dev
```

打开浏览器访问 `http://localhost:5173`（或运行 `npm start` 后访问 `http://127.0.0.1:8788`）。

终端二（可选，用于处理异步后台任务：解题讲解、生成专属变式、切题与记忆整理）：

```bash
cd app
npm run ai:worker
```

---

## 导入更多沪教版教材内容

如需把完整电子教材（或必修二/三）批量导入知识库，可按以下 Markdown 结构整理后执行导入脚本：

```markdown
# 第2章 等式与不等式
## 2.2 不等式的求解
### [定理] 分式不等式的等价转化 (P39)
> 范围约束：含等号分式不等式必须单独保留分母不为 0
标准等价转化：$\dfrac{f(x)}{g(x)} \le 0 \iff f(x)g(x) \le 0$ 且 $g(x) \neq 0$。
```

```bash
cd app
node scripts/import-textbook.mjs ./your-textbook.md --book "沪教版·必修第一册" --out seed/textbook-import.sql
npx wrangler d1 execute steam-db --local --file seed/textbook-import.sql
```

---

## 技术栈与常用命令

| 层次 | 技术选型 |
|---|---|
| 前端 | React 19、React Router 7、Vite 6、TypeScript 5、KaTeX、Canvas 2D |
| 后端 API | Cloudflare Pages Functions（TypeScript）、SSE 流式输出 |
| 存储 | Cloudflare D1（SQLite + FTS5）、Cloudflare R2 |
| AI Worker | Node.js ESM、OpenAI 兼容协议（DeepSeek + 可选视觉模型）、`mathjs`、`sharp` |

| 命令（在 `app/` 下运行） | 作用 |
|---|---|
| `npm run db:init` | 执行全部 D1 迁移并写入演示 Seed 数据 |
| `npm run dev` | 启动 Vite（`:5173`）与 Wrangler Pages Functions（`:8788`） |
| `npm start` | 构建前端并在 `http://127.0.0.1:8788` 启动完整服务 |
| `npm run ai:worker` | 启动本地后台 AI Worker |
| `npm run typecheck` | 同时校验前端与 Pages Functions 的 TypeScript 类型 |
| `npm run build` | 生产构建前端至 `app/dist/` |

---

## 仓库目录结构

```text
.
├─ README.md                       # 项目总览（本文件）
├─ docs/
│  ├─ improvement-plan-v0.4.md     # v0.4 架构演进与改进设计文档
│  ├─ report-v1.md                 # 早期试点方案报告
│  └─ proposal-claude.md           # 初版技术方案与多方评审记录
└─ app/
   ├─ src/                         # React 前端（学习档案、讲思路变式、问问AI侧边栏、错题本、互动视频）
   ├─ functions/api/               # Cloudflare Pages Functions API 路由
   ├─ server/                      # 服务端核心领域逻辑（archive / textbook / memory / deepseek / pipeline）
   ├─ worker/                      # 本地多阶段 AI Worker（solve / explain / variant / memory / segment / transcribe）
   ├─ migrations/                  # D1 SQL 迁移脚本（0001 ~ 0005）
   ├─ scripts/                     # 沪教版教材本地导入工具
   └─ seed/                        # 演示账号与数据（seed.sql）
```

---

## 隐私与部署提示

- 所有原卷与错题图片默认仅所有者可见（R2 私有访问 + `private, no-store`），会话使用 PBKDF2 密码哈希与 SHA-256 令牌哈希。
- 上线部署到 Cloudflare Pages 前，请替换 `app/wrangler.toml` 中的占位 `database_id`，通过 `wrangler pages secret put` 配置 `DEEPSEEK_API_KEY` 与 `AGENT_TOKEN`，并移除演示账号。
- 详细开发与架构说明可进一步查阅 [app/README.md](app/README.md) 及 [docs/improvement-plan-v0.4.md](docs/improvement-plan-v0.4.md)。
