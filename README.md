# steam学习助手（STEAM Study Helper）

面向高中生与任课教师的 **师生协同 AI 教学闭环与个性化学习工作台**，当前版本（**v0.5**）深度对齐**上海教育出版社《普通高中教科书·数学 必修第一册》（2020 版）**，坚持 **Cloudflare Pages + D1 + R2 + 本地 AI Worker** 的轻量化全栈架构。

> **核心理念**：AI 时代作业交上来全对，往往不是学生都会了，而是 AI 帮写的。我们不做粗暴的"反 AI 监控"，而是将学生作业求助纳入受控教学闭环——**学生获得苏格拉底式引导而非直接抄答案，教师实时看见真实卡壳题号、共性错因与学生留言，并一键命制精准补漏卷**。

---

## 核心功能

### 1. 教师端与多格式电子作业导入（v0.5 新增：`/teacher`、`/teacher/assignments/new`）
- **师生双角色与班级邀请码体系**：支持教师与学生双角色分流导航；教师建班自动生成 6 位邀请码（演示班级 `高一(3)班` 邀请码 `SH2026`），学生输入即可同步班级作业。
- **多格式电子卷智能导入**：支持 **Word (`.docx`，浏览器端解析正文及原生 OMML 公式转 LaTeX)**、**PDF (`.pdf`，文字版直拆 / 扫描版自动转图进入视觉切题)**、**Markdown / TXT / LaTeX**、**拍照整卷切题**、**直接粘贴**及**沪教版预置题库选题**。
- **统一审核与发布台**：自动拆分题号、规范化公式、**严格分离题干与参考答案（防止泄露给学生）**、自动匹配沪教版 30 知识点，并可配置作业 AI 护栏（`苏格拉底引导模式` / `开放解析模式` 与完整解析查看权限）。

### 2. 学生班级作业、受控 AI 求助与双通道归因（v0.5 新增：`/assignments`）
- **作业内分层求助**：学生无需拍照打字，在对应作业题下直接点击「看一步提示」「✦ 问 AI 思路」「查看完整解析」或「一键收入错题本」，系统按求助深度分层记录（`hint` → `guided_chat` → `full_solution` → `mistake_saved`）。
- **拍照录题自动撞库归因**：即使学生在作业外通过「拍照录题 / 错题本」提交题目，系统也会自动匹配其所在班级近 14 天发布的作业题，高置信度命中时静默归因（`auto_match`）并计入教师学情统计。

### 3. AI 转人工 · 教师后台答疑留言箱（v0.5 新增：`/teacher/messages`）
- **带完整上下文转人工**：学生在作业中与 AI 多轮对话后仍未弄明白时，点击「还是没懂 · 留言给老师」（支持可选匿名提问），系统自动打包**作业原题 + 知识点 + 学生与 AI 的完整对话记录**直达教师后台。
- **教师高效减负处理**：支持未读红点提醒、公式实时预览回复、一键标记「加入课堂统一重点讲评」、**同题待处理留言一键批量回复**，回复实时同步回学生端对应题目卡片。

### 4. 课前 5 分钟学情统计看板与班级薄弱图谱（v0.5 新增：`/teacher/assignments/:id`）
- **单次作业讲评视图**：
  - **题号查题堆叠热力榜**：按求助人数降序展示各题求助率与求助深度堆叠条，一眼锁定明天先讲哪几题；
  - **AI 共性卡点诊断**：自动聚类全班与单题求助记录，生成课前 5 分钟讲评重点与沪教版教材回扣建议（支持离线确定性兜底）；
  - **学生 × 题号求助矩阵**：标注高频卡壳「重点关注学生」，点击任意格子即可下钻查看求助渠道与完整 AI 对话记录。
- **班级沪教版 30 知识点热力图**：跨作业聚合全班作业查题热度与学生四态掌握度，直观呈现 5 章 14 节薄弱分布。

### 5. 一键智能出卷、A4 打印与补漏再发布闭环（v0.5 新增：`/teacher/exams`）
- **薄弱点定向命制**：在任意作业学情页或班级总览页一键点击「针对薄弱点一键出卷」（也支持按沪教版知识点自定义组卷），结合教材 `scope_guard`（高一上严禁超纲用导数）生成带**命题意图标签**的巩固小测卷。
- **灵活编辑与双端输出**：支持单题「🔄 换一题」、在线编辑与调序、一键切换 **「学生卷（留答题空位、隐藏答案）」** 与 **「教师解析卷（含标准答案、解析与命题意图）」**、**A4 KaTeX 矢量排版打印 / 导出 PDF**，以及**一键发布为班级补漏新作业**，形成完整教学闭环。

### 6. 沪教版教材知识库与个人学习档案（`/archive`）
- 严格按**沪教版《必修第一册》5 章 14 节**编排 **30 个可检验小目标**（含沪教版重点保留的 `5.4 反函数`），教材定义/定理/防超纲约束存入 D1 `textbook_entries`（支持 SQLite FTS5 检索）。
- **可解释四态掌握度引擎**（`尚未学习` → `学习中` → `待巩固` → `已掌握`，需隔日 ≥ 24h 新变式无引导通过）与 **透明可编辑 L2/L3 记忆面板**（「AI 记住的我的易错习惯」）。

### 7. 对话式「讲思路」变式练习、全局「问问 AI」与统一拍照录题（`/practice`、`/capture`、`/mistakes`）
- **减负对话式「讲思路」**：学生用大白话或快捷思路片向 AI 说明转化思路与边界，DeepSeek 秒级判定并推进掌握度，深度题附带 2D Canvas 互动讲解动画（`ExplainVideoPlayer`）。
- **Chrome 风格全局「问问 AI」侧边栏（`Ctrl+K`）**：自动感知当前错题、讲解步骤、变式题（带防泄题护栏）或学习档案，结合沪教版教材与 L2/L3 记忆 SSE 流式答疑。
- **统一拍照录题与大题拆小问**：单题拍照与整卷切题统一入口，支持大题自动拆小问、疑似错题标注、KaTeX 渲染、遮住答案重做，以及全局浅色暖奶油 / 深色暖炭灰双主题切换。

---

## 系统架构

```mermaid
flowchart LR
    Teacher["教师端 (React 19 + Vite + KaTeX)<br/>多格式导入 / 学情热力看板 / 留言箱 / 一键出卷A4打印"]
      -->|HTTP| Pages["Cloudflare Pages Functions (TypeScript)"]
    Student["学生端 (React 19 + Vite + KaTeX)<br/>班级作业求助 / 学习档案 / 讲思路变式 / 拍照录题 / 问问AI"]
      -->|HTTP / SSE| Pages
    Pages <--> D1[("Cloudflare D1 (SQLite + FTS5)<br/>班级与作业 / 求助与留言 / 一键试卷 / 错题 / 沪教版教材 / L2-L3记忆")]
    Pages <--> R2[("Cloudflare R2<br/>私有原卷、裁切题图与错题图片")]
    Pages -->|实时流式 / 结构化 JSON| DS["DeepSeek API<br/>(作业拆题 / 苏格拉底辅导 / 共性诊断 / 一键出卷 / 问问AI)"]
    Worker["本地 AI Worker (Node.js)"] -->|轮询 /api/agent/*| Pages
    Worker -->|文本主干| DS
    Worker -->|可选视觉通道| Vision["VISION_* 多模态模型<br/>(拍照识题 / 整卷切题拆小问)"]
```

---

## 快速开始

### 环境要求
- **Node.js 20+** 与 npm
- **本地运行无需 Cloudflare 账号**（Wrangler 自动在 `.wrangler/state/` 模拟 D1 和 R2）

### 1. 安装依赖与初始化本地数据库

```bash
npm install
npm run db:init
```

`npm run db:init` 会按顺序执行 `0001`–`0011` 全部迁移并写入完整演示数据（包含沪教版《必修第一册》30 个小目标、17 条教材依据、17 道预置变式题、高一(3)班 7 名学生、2 份已发布作业、分层查题热力与拍照自动撞库记录、AI 共性诊断、教师留言箱与预置补漏小测卷）。

| 角色 | 演示账号 | 密码 | 说明 |
|---|---|---|---|
| **教师** | `teacher_wang` | `demo-tw-2026` | 高一(3)班王老师（邀请码 `SH2026`，预置作业学情、未读留言与补漏卷） |
| **学生** | `xiaoming` | `demo-xm-2026` | 高一(3)班学生（已入班，预置四态档案、错题、作业求助与老师回复） |
| **学生** | `xiaohong` | `demo-xh-2026` | 高一(5)班学生（可用于验证数据隔离或输入邀请码 `SH2026` 入班） |

> 登录页内置**演示账号一键体验按钮**，方便快速在教师端与学生端之间切换演示；如需测试多格式电子作业导入，可直接上传 `seed/demo-files/` 中的 `.docx` 或 `.md` 示例作业卷。

### 2. 配置模型密钥（推荐 DeepSeek）

复制配置模板：

```bash
cp .dev.vars.example .dev.vars
```

在 `.dev.vars`（已被 `.gitignore` 忽略，不会进入 Git）中填入：

```dotenv
# 文本主干（负责作业拆题、苏格拉底辅导、共性错因诊断、一键出卷、讲思路判别、问问AI、解题与记忆整理）
DEEPSEEK_API_KEY=你的 DeepSeek API Key
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-chat

# 可选视觉通道（用于拍单题识图 transcribe 与整卷切题 segment，兼容通义千问 VL / Gemini 等）
# VISION_API_KEY=你的视觉模型 API Key
# VISION_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
# VISION_MODEL=qwen-vl-plus
```

> 不配置任何 API Key 时，系统所有师生功能（含多格式拆题、作业引导、共性卡点聚类、一键出卷、讲思路与问问 AI）均会自动平滑降级为**本地离线模拟模式**，保证无网环境也能完整跑通全部流程。

### 3. 启动应用与本地 AI Worker

终端一（启动前端热更新 + Pages Functions API）：

```bash
npm run dev
```

打开浏览器访问 `http://localhost:5173`（或运行 `npm start` 后访问 `http://127.0.0.1:8788`）。

终端二（可选，用于处理异步后台任务：拍照识图、整卷切题拆小问、解题互动讲解、专属变式与记忆整理）：

```bash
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
node scripts/import-textbook.mjs ./your-textbook.md --book "沪教版·必修第一册" --out seed/textbook-import.sql
npx wrangler d1 execute steam-db --local --file seed/textbook-import.sql
```

---

## 技术栈与常用命令

| 层次 | 技术选型 |
|---|---|
| 前端 | React 19、React Router 7、Vite 6、TypeScript 5、KaTeX、Canvas 2D、`fflate`（`.docx` + OMML 解析）、`pdfjs-dist`（`.pdf` 文字/图像双模解析） |
| 后端 API | Cloudflare Pages Functions（TypeScript）、SSE 流式输出 |
| 存储 | Cloudflare D1（SQLite + FTS5）、Cloudflare R2 |
| AI Worker | Node.js ESM、OpenAI 兼容协议（DeepSeek + 可选视觉模型）、`mathjs`、`sharp` |

| 命令 | 作用 |
|---|---|
| `npm run db:init` | 执行 `0001`–`0011` 全部 D1 迁移并写入演示 Seed 数据 |
| `npm run dev` | 启动 Vite（`:5173`）与 Wrangler Pages Functions（`:8788`） |
| `npm start` | 构建前端并在 `http://127.0.0.1:8788` 启动完整服务 |
| `npm run ai:worker` | 启动本地后台 AI Worker |
| `npm run typecheck` | 同时校验前端与 Pages Functions 的 TypeScript 类型 |
| `npm test` | 运行全部 8 个自动化测试套件（含师生权限隔离、电子卷拆题、求助闭环、留言箱与一键出卷） |
| `npm run build` | 生产构建前端至 `dist/` |

---

## 仓库目录结构

```text
.
├─ src/                # React 前端（教师端看板/发布/学情/留言箱/一键出卷 + 学生端作业/档案/变式/错题本）
├─ functions/api/      # Cloudflare Pages Functions API 路由（含 classes / teacher / student / mistakes / archive / ai）
├─ server/             # 服务端核心领域逻辑（teacher / archive / textbook / memory / deepseek / pipeline）
├─ worker/             # 本地多阶段 AI Worker（solve / explain / variant / memory / segment / transcribe）
├─ migrations/         # D1 SQL 迁移脚本（0001 ~ 0011）
├─ scripts/            # 沪教版教材本地导入工具
├─ seed/               # 演示账号数据（seed.sql）与多格式示例作业卷（seed/demo-files/）
├─ tests/              # 自动化单元测试与回归测试套件（batch1 ~ batch7 + e2e）
├─ public/             # 静态图标等公共资源
├─ wrangler.toml       # Cloudflare Pages / D1 / R2 绑定配置
├─ package.json        # 依赖与脚本
└─ README.md           # 项目说明（本文件）
```

---

## 隐私与部署提示

- 所有原卷、裁切题图与错题图片默认私有存储并严格按班级/所有者鉴权（R2 私有访问 + `private, no-store`），会话使用 PBKDF2 密码哈希与 SHA-256 令牌哈希；学生匿名向老师提问时接口层自动脱敏身份字段。
- 上线部署到 Cloudflare Pages 时可直接绑定本仓库根目录（构建命令 `npm run build`，输出目录 `dist`），将 `wrangler.toml` 中的占位 `database_id` 替换为真实 D1 ID，通过 `wrangler pages secret put` 配置 `DEEPSEEK_API_KEY` 与 `AGENT_TOKEN`，并按需移除演示账号。
