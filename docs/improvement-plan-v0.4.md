# steam学习助手 · 下一阶段改进方案（v0.4）

> 日期：2026-12-18  
> 基线版本：v0.3（个人学习档案、28 个高一上数学小目标、四态掌握度与证据链、2/3 步变式练习、DeepSeek Worker）  
> 参考思路：结合 [HKUDS/DeepTutor](https://github.com/HKUDS/DeepTutor) 的可借鉴设计，坚持 **Cloudflare Pages + D1 + R2 + 本地 Worker** 轻量化架构，不引入重型组件。

---

## 1. 现状诊断与本版目标

当前项目已经跑通「整卷切题 / 拍单题 → 多阶段解题与 2D 互动视频讲解 → 个人学习档案四态管理 → 变式练习与隔日复测」完整主链路，但在**学生练习负担、实时问答体验、教材底座与个性化记忆深度**上存在 7 个明显短板：

| 维度 | 当前现状（v0.3） | 核心短板 |
|---|---|---|
| **变式作答负担** | `PracticeSession.tsx` 要求做完 2/3 道选择题并算完终答 | 形式偏重、像刷题考试；且选择题容易靠选项反推，学生负担重 |
| **全局实时答疑** | 只能在错题详情触发异步讲解，无随时追问入口 | 看题、看讲解或看档案时有小疑问没地方顺手问，缺少 Chrome 侧边栏式的轻量「问问 AI」 |
| **变式题质量** | `variant.mjs` 一次性生成变式 JSON | 缺少独立数学校验（题干无歧义、核心思路得分点 Rubric 完整准确） |
| **学习记忆层次** | `buildLearnerContext` 仅拼粗错因计数 + 最近 5 条 `error_note` | 信息分散、颗粒度粗、不可检视编辑，缺少提炼与去重机制 |
| **讲解针对性** | `explain_style` 仅是一句风格形容；偏重标准解法 | 对 `my_answer` 错解诊断不够锐利；3 种风格输出形态差异不够明显 |
| **知识点与教材** | 28 个小目标按泛化章节平铺，未严格对齐沪教版 | 章节顺序、术语与**沪教版（2020 版）**不完全一致；缺少教材原文/例题作为 AI 依据，模型可能用超纲解法（如高一用导数） |
| **模型与通信通道** | Worker 已切换 `deepseek-chat`，全任务走异步轮询 | ① DeepSeek 不支持图片输入，识图/切题需独立视觉通道；② 实时对话（讲思路 + 问问 AI）需要 Pages Functions 流式直连 DeepSeek 才能秒回 |

**v0.4 核心目标**：以**沪教版高中数学教材**为权威知识底座，把变式练习升级为**「对话讲思路、AI 认可思路即过关」**的极轻减负模式，加上 **Chrome 风格全局上下文感知「问问 AI」侧边提问框**，并补齐 **L1→L2→L3 可编辑记忆**与**文本/视觉双通道协作**。

---

## 2. 总体演进架构

```mermaid
flowchart TD
    A["L1 原始学习痕迹<br/>mistakes / practice_attempts / mastery_events"] --> B["异步记忆整理器<br/>consolidate_memory (DeepSeek)"]
    B --> C["L2 结构化易错习惯卡片<br/>learner_memory_facts (含证据链接)"]
    C --> D["L3 浓缩学习画像槽位<br/>learner_profile_synthesis (200-300字)"]
    C <--> E["/archive 透明可编辑记忆面板<br/>置顶提醒 / 已改掉 / 手动补充"]
    T["沪教版教材知识库<br/>册/章/节 + 定义/定理/经典例题 (D1 + FTS5)"] --> G
    T --> H
    T --> E
    T --> S
    D --> F["Soul Templates 风格协议<br/>基础慢讲 / 引导启发 / 精炼提速"]
    C --> F
    F --> G["Dual-Loop 错题讲解<br/>先诊 my_answer 错因步 → 依教材规范讲题"]
    F --> H["变式生成-校验流水线<br/>产出题干 + 核心思路 Rubric → 独立数学校验"]
    H --> I["对话式「讲思路」变式检验 (SSE 流式直连 DeepSeek)<br/>学生口述关键思路 → AI 认可即过关 / 不足则 1 句追问"]
    I --> A
    F --> S["全局「问问 AI」侧边提问框 (Chrome 侧边栏风)<br/>自动感知当前页错题/步骤/档案 + 沪教版教材流式答疑"]
    J["轻量前置知识依赖表<br/>kp_prerequisites (按沪教版序)"] --> K["个性化推荐与 Mimic 弱项小卷"]
    A --> K
```

---

## 3. 分阶段改进清单（按投入产出比排序）

### Phase 0（P0 · 知识底座重构：对齐沪教版教材并让教材本身入库）

#### M0. 沪教版知识体系对齐 + 结构化教材知识库
- **目标**：所有知识点严格按**上海教育出版社《普通高中教科书·数学》（2020 版）**的「册 → 章 → 节 → 小目标」组织，并把教材原文（定义、定理公式、符号约定、经典例题、内容提要、教学范围边界）直接存入知识库，作为 AI 讲解、防超纲约束与学生查漏补缺的权威依据。
- **首批对齐目录（沪教版·必修第一册，高一上）**：
  - **第 1 章 集合与逻辑**：`1.1 集合初步`、`1.2 常用逻辑用语`
  - **第 2 章 等式与不等式**：`2.1 等式与不等式的性质`（含韦达定理与一元二次方程根的讨论）、`2.2 不等式的求解`（一元二次不等式、分式不等式、绝对值不等式）、`2.3 基本不等式及其应用`
  - **第 3 章 幂、指数与对数**：`3.1 幂与指数`、`3.2 对数`（先独立掌握指对运算，再进函数）
  - **第 4 章 幂函数、指数函数与对数函数**：`4.1 幂函数`、`4.2 指数函数`、`4.3 对数函数`
  - **第 5 章 函数的概念、性质及应用**：`5.1 函数`、`5.2 函数的基本性质`、`5.3 函数的应用`（含函数零点与二分法）、`5.4 反函数`（沪教版重点保留章节）
  - *数据模型按 `book / chapter_code / section_code / sort_order` 设计，后续可直接平滑扩充至沪教版必修第二册、必修第三册及选择性必修。*
- **教材入库与检索方案（轻量、可控、零向量库）**：
  1. **结构化入库（`textbook_entries` 表）**：按册/章/节/知识点小目标锚定存储 5 类教材单元——`definition`（原定义与符号约定）、`theorem`（公式/定理/推论）、`example`（教材经典例题与规范步骤）、`caution`（本册已学/未学边界，例如高一上禁用导数）、`summary`（章末内容提要），附带精确 `page_ref`（如 `必修第一册 P39 例4`）。
  2. **本地教材导入管线（`app/scripts/import-textbook.mjs`）**：支持读取你本机的沪教版教材 PDF / DOCX / Markdown，按章节标题切分、用 DeepSeek 结构化抽取定义/定理/例题并产出可审阅的 JSON/SQL 导入 D1；原教材文件仅留本地或私有 R2，不公开分发，避免版权风险。
  3. **精确锚定 + D1 FTS5 混合召回**：
     - 已知题目的 `kp_id` / `section_code` 时，**100% 精确召回**该节教材定义、边界约束与代表例题；
     - 自由搜知识点或新题未定节时，使用 D1 原生 **SQLite FTS5 全文检索**命中相关教材条目；
     - **注入 AI 约束**：`solve`、`explain`、`generate_variant` 自动带上对应沪教版教材条目与「本阶段禁超纲提示」（例如只允许用当前章节及之前已学知识解题），讲解页可引用「依据沪教版《必修第一册》2.2 节」。
  4. **前端联动查阅**：
     - `/archive` 知识地图按沪教版「册 → 章 → 节」清晰分组与排序，点击知识点后右侧抽屉新增 **「沪教版教材依据」** 面板（直接查看原定义、公式、教材经典例题与页码）；
     - 新增轻量 **「教材知识库」检索入口**（或在 `/archive` 顶部加「查教材」搜索框），学生可直接搜定义、公式或按章浏览复习。

---

### Phase 1（P0 · 减负对话变式 + 全局「问问 AI」侧边栏 + 质量与模型通道）

#### M1. 错题变式重构为「对话讲思路」检验（降负担、免做完）
- **目标**：取消繁琐的 2/3 道选择题与完整算题负担，改为**轻量对话界面**——学生只需用大白话或简短式子向 AI 说明解题思路，AI 认可核心思路与易错边界到位即刻过关！
- **交互与判定流程**：
  1. 进入 `/practice/:id`：顶部展示变式题干、对应沪教版章节与当前掌握度，下方直接是一个清爽的**对话窗口**，AI 友好开场：「不用把整道题算完，用自己的话说说这道题你打算怎么下手、要注意哪些易错边界？」（附带快捷短语片方便输入，如「先讨论空集」「先看分母不为 0」「检验取等条件」）。
  2. **实时流式判定（Pages Functions 直连 DeepSeek SSE）**：后端携带本题预校验好的 **核心思路得分点（`rubric_json`：必含关键转化 + 易错边界清单）** 与 **沪教版教材依据**，实时评估学生回复并返回结构化判定：
     - **`pass`（思路到位）**：学生讲出了核心方法与关键边界（无需算最终数值）→ AI 肯定思路、顺手展示完整参考结论（深度题可一键展开 `ExplainVideoPlayer` 看动态演示），**立即通过并更新掌握度**！
       - 首轮零引导直接讲对 → 记为「无提示独立成功」（推进 `learning → consolidating` 或满足 ≥24h 时 `consolidating → mastered`）；
       - 经 AI 追问引导后讲通 → 记为「引导后通过」（进入 `consolidating`，不降级也不直接跳 `mastered`）。
     - **`partial`（思路对一半 / 漏边界）**：AI 肯定已对的部分，只给 **1 句针对性苏格拉底式追问**（绝不直接说破答案，如「非空区间的端点条件列得完全正确！但参数变化时，集合 $A$ 还有一种特殊情况别漏掉，是什么？」），学生补充一句即可过关。
     - **`stuck`（思路走偏或点击「没思路」）**：AI 结合学生 L2 易错习惯给 1 句最小启发，引导重新思考；学生若选择「直接看解析/视频」或多次未通，则记为「需巩固」，并支持一键**「收入错题本」**。
  3. **极低延迟架构**：由于 DeepSeek 官方 API 是标准 HTTPS OpenAI 协议，变式思路对话直接由 Cloudflare Pages Functions（`/api/practice/variants/:id/chat`）流式调用 DeepSeek（开发期读 `.dev.vars`，上线配 Pages Secrets），不再走 `ai_jobs` 轮询，实现秒级响应。

#### M2. Chrome 风格全局「问问 AI」侧边提问框（Page-Aware Side Panel）
- **目标**：复刻 Google Chrome 右侧「问问 AI」的丝滑体验——在任意页面随时一键呼出侧边栏提问，不跳页、不打断当前阅读，且 AI 天然知道你正在看什么。
- **交互与能力设计**：
  - **全局常驻入口**：在 `Layout.tsx` 顶部导航右侧（以及页面边缘悬浮入口）放置「问问 AI」按钮，支持 `Ctrl/Cmd + K` 快捷键一键展开/收起；桌面端以可拖拽/固定宽度的右侧边栏柔和推开主内容区（不遮挡题干与画布），移动端以抽屉弹出。
  - **页面上下文自动注入**：前端通过轻量 `AskAiContext` 自动收集当前视图上下文，随提问传给后端 `/api/ai/ask`（流式 SSE 直连 DeepSeek）：
    - **错题详情 / 互动讲解页**：自动带上当前错题题干、你的原答案 `my_answer`、当前停留的讲解步骤，并在每个步骤旁提供轻巧的「问这一步」按钮一键带入侧边栏；
    - **变式讲思路页**：自动带上当前变式题干与教材依据，同时开启**防泄题护栏**（只答疑概念、符号和同类教材例题，不直接代答当前变式）；
    - **学习档案页**：自动带上当前选中的知识点、四态掌握度、证据链与沪教版教材条目（可直接问「帮我串讲一遍 2.2 节」「我最近最该先补什么」）。
  - **教材溯源 + 个人画像联动**：每次回答自动结合 D1 里的**沪教版教材定义/范围边界（禁超纲）**和你的 **L2/L3 个人学习档案**，支持 KaTeX 公式（`MathText`）实时流式渲染；回答底部支持一键「存入我的学习笔记 / 易错习惯」。

#### M3. 变式题「生成-校验分离」+ Worker 文本/视觉双模型分流
- **变式生成-校验分离（`variant.mjs`）**：
  - 变式题数据从「选择题选项数组」简化为更高质量的 **「题干 + 核心思路检验清单（`rubric_json`：关键转化点、易错边界、参考收尾结论）+ 深度题互动视频脚本」**。
  - 拆分 `generateDraft` 与 `validateVariant`：复用 `latex.mjs` 检查公式语法、复用 `math.mjs` 独立复算关键结论与边界条件、检查 `rubric_json` 是否自洽且符合沪教版范围（不超纲），不通过自动打回重写（最多 2 次）。
- **Worker 文本 / 视觉双模型分流（`config.mjs` + `gemini.mjs`）**：
  - **文本通道（默认 DeepSeek）**：`DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_MODEL`，服务后台任务（`solve`、`explain`、`generate_variant`、`explain_variant`、`consolidate_memory`）以及 Pages Functions 实时流式接口（讲思路对话、问问 AI 侧边栏）。
  - **视觉通道（可选插拔）**：新增 `VISION_API_KEY / VISION_BASE_URL / VISION_MODEL`（兼容通义千问 VL、Gemini、GLM-4V），专门服务 `transcribe` 与 `segment`；未配置时返回清晰配置引导，避免向纯文本接口发图片报 400。

---

### Phase 2（P0 · 分层学习记忆与深度个性化）

#### M4. L1 → L2 → L3 可溯源分层记忆 + 异步 Consolidator
- **目标**：让系统真正记住“学生具体总在什么地方掉坑”，而非笼统的“概念不清 3 次”。
- **核心规则（克制断言 / Hedged Claims）**：
  - `seen_count = 1` → 置信度 `observing`（待观察，Prompt 仅提醒留意，不下定论）；
  - 跨 ≥2 道不同错题或变式重复出现 → 升级为 `recurring`（高频盲区，讲解单列避坑提醒，「讲思路」对话重点追问核查该边界）；
  - 关联知识点隔日复测通过或学生手动标记 → 转为 `resolved`（已克服成就，不再反复唠叨）。
- **触发机制**：
  - 复用 `ai_jobs`，新增任务类型 `consolidate_memory`；
  - 每累计新增 3 道错题 / 完成 3 次变式作答自动入队一次，同时支持学生在 `/archive` 手动点击「更新 AI 学习画像」；
  - 每次只喂**上次整理后的增量 L1** + **当前 L2 卡片列表**，输出增量操作 `add / merge / resolve` 并刷新 L3（200–300 字结构化槽位摘要）。

#### M5. 透明可编辑的「AI 记住的我的易错习惯」面板
- **目标**：记忆完全白盒化，学生可看、可溯源、可纠偏。
- **改动方案**：
  - 新增 API：`GET /api/archive/memory`、`POST /api/archive/memory`（手动补充习惯）、`PATCH /api/archive/memory/:id`（置顶重点提醒 / 标记已改掉 / 修改文案 / 忽略）、`POST /api/archive/memory/consolidate`（手动触发整理）。
  - 在 `app/src/pages/LearningArchive.tsx` 的「高频错因画像」旁新增 **「AI 记住的我的易错习惯」卡片区**：
    - 展示每条 L2 事实、状态徽章（待观察 / 高频盲区 / 重点置顶 / 已克服）与可点击的**证据溯源链接**（原错题 / 变式题）；
    - 提供一键操作按钮：**重点提醒**、**已改掉**、**删除**，以及表单支持手动添写一条考场习惯。

#### M6. Soul Templates 风格协议 + Dual-Loop 错解先诊后讲
- **目标**：让个性化真正体现在每一句讲解与每一次思路追问上。
- **改动方案**：
  - **上下文升级**：`buildLearnerContext` 改为注入 `L3 浓缩画像` + `当前知识点活跃 L2 卡片（优先 pinned & recurring）` + `Soul Template 行为协议`。
  - **三种风格结构化协议**：
    - `foundation`（基础慢讲）：强制先补前置定义/公式 → 步幅拆细为 4–5 步 → 额外附 1 个易错反例；
    - `guided`（引导启发）：每步先抛引导式提问再给推导 → 优先围绕学生 `my_answer` 与 L2 习惯点破卡点；
    - `concise`（精炼提速）：压缩为 2–3 步核心转化 → 结尾直接给考场避坑口诀与边界核验清单。
  - **Dual-Loop 错解诊断**：在 `app/worker/stages/solve.mjs` 与 `explain.mjs` 中，当 `mistake.my_answer` 或 `error_note` 非空时，显式先生成 `diagnosis`（指出「学生在哪一步走偏、错觉原因是什么」），展示在互动讲解页顶部，再展开分步推导。
  - **定向追问与变式设计**：`generate_variant` 与「讲思路」AI 判官强制参考学生该知识点的活跃 L2 盲区，重点核查学生最容易漏掉的那条边界（如空集、分母不为 0、取等条件）。

---

### Phase 3（P1 / P2 · 前置依赖、仿卷小测与题库补齐）

#### M7. 轻量前置知识点依赖（`kp_prerequisites`）
- **目标**：不引入图数据库或 RAG，用极简关系表实现「卡壳自动追溯前置薄弱点」。
- **改动方案**：
  - 在 D1 新增 `kp_prerequisites(kp_id, prereq_kp_id, note)` 静态依赖表（覆盖高一上 28 个核心小目标的约 20–30 条关键前置边，如「分式不等式 → 一元二次不等式、函数定义域」「含参子集空集 → 集合关系与区间端点」）。
  - 当学生在某知识点连续 2 次变式关键步出错，且其前置知识点仍为 `unlearned` 或 `learning` 时，`/archive` 今日推荐卡片自动附加「建议先补前置点：xxx」快捷跳转。

#### M8. Mimic 15 分钟弱项专属小卷 + 预置变式扩充
- **目标**：把单题刷题升级为考前可执行的「弱项迷你模拟」，同时减少无预置题时的等待。
- **改动方案**：
  - **Mimic 弱项小卷**：在 `/archive` 提供「生成 15 分钟弱项巩固小卷」入口，自动选取档案中前 3–4 个最薄弱/到期复测知识点，组合现有变式或仿照用户近期导入的试卷风格生成一套 3–4 题连刷会话，交卷后输出一份小卷诊断报告并批量更新掌握度。
  - **扩充预置变式库**：为目前尚缺预置题的高频章节补齐 10 道精品「讲思路」变式题（覆盖：函数定义域、复合单调性、奇偶性求参、指对幂比大小、零点存在定理、反函数），每题附核心思路检验点 `rubric_json`，深度题内置 Canvas 互动视频脚本。

---

## 4. 数据库迁移草案（`0005_shanghai_textbook_and_memory.sql`）

```sql
-- 1. 扩展 knowledge_points，严格对齐沪教版「册 / 章 / 节 / 顺序」
ALTER TABLE knowledge_points ADD COLUMN book TEXT NOT NULL DEFAULT '沪教版·必修第一册';
ALTER TABLE knowledge_points ADD COLUMN chapter_code TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN section_code TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN section_name TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_points ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- 2. 沪教版教材知识库（结构化教材条目 + 精确锚定章节/知识点）
CREATE TABLE textbook_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book TEXT NOT NULL DEFAULT '沪教版·必修第一册',
  chapter_code TEXT NOT NULL,           -- 如 '第2章'
  chapter_name TEXT NOT NULL,           -- 如 '等式与不等式'
  section_code TEXT NOT NULL,           -- 如 '2.2'
  section_name TEXT NOT NULL,           -- 如 '不等式的求解'
  kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('definition', 'theorem', 'example', 'caution', 'summary')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,                -- 支持 LaTeX 的规范教材文本
  page_ref TEXT NOT NULL DEFAULT '',    -- 如 '必修第一册 P39 例4'
  scope_guard TEXT NOT NULL DEFAULT '', -- 教学范围约束，如 '高一上未学导数，禁止求导'
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_textbook_section ON textbook_entries(book, section_code, sort_order);
CREATE INDEX idx_textbook_kp ON textbook_entries(kp_id);

-- SQLite FTS5 全文索引（用于关键词查教材与未定节题目的教材召回）
CREATE VIRTUAL TABLE textbook_entries_fts USING fts5(
  title,
  content,
  section_name,
  content='textbook_entries',
  content_rowid='id'
);

-- 3. L2 结构化易错习惯 / 误区卡片
CREATE TABLE learner_memory_facts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kp_id INTEGER REFERENCES knowledge_points(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'misconception'
    CHECK (category IN ('misconception', 'habit', 'strength')),
  statement TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]', -- [{ type: 'mistake'|'attempt', id, label }]
  seen_count INTEGER NOT NULL DEFAULT 1,
  confidence TEXT NOT NULL DEFAULT 'observing'
    CHECK (confidence IN ('observing', 'recurring', 'pinned')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved', 'dismissed')),
  origin TEXT NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai', 'manual')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_memory_facts_user_status ON learner_memory_facts(user_id, status, kp_id);

-- 4. L3 浓缩学习画像槽位
CREATE TABLE learner_profile_synthesis (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  summary_text TEXT NOT NULL DEFAULT '',
  focus_points_json TEXT NOT NULL DEFAULT '[]',
  recent_wins_json TEXT NOT NULL DEFAULT '[]',
  last_consolidated_at TEXT,
  pending_l1_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. 变式题扩展核心思路校验 Rubric + 对话式讲思路记录表
ALTER TABLE practice_variants ADD COLUMN rubric_json TEXT NOT NULL DEFAULT '{}';
-- rubric_json 示例: { "key_ideas": ["分空集与非空集讨论"], "boundary_checks": ["验算 m=-2"], "reference_solution": "..." }

CREATE TABLE practice_dialog_turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES practice_variants(id) ON DELETE CASCADE,
  attempt_id INTEGER REFERENCES practice_attempts(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  verdict TEXT NOT NULL DEFAULT '' CHECK (verdict IN ('', 'pass', 'partial', 'stuck')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_practice_dialog_user_variant ON practice_dialog_turns(user_id, variant_id, id);

-- 6. 轻量前置知识点依赖表（按沪教版章节先后顺序编排）
CREATE TABLE kp_prerequisites (
  kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  prereq_kp_id INTEGER NOT NULL REFERENCES knowledge_points(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (kp_id, prereq_kp_id)
);
```

---

## 5. 主要代码改动索引

| 模块 | 新增 / 修改文件 | 关键变更 |
|---|---|---|
| **数据库** | `app/migrations/0005_shanghai_textbook_and_memory.sql`、`app/seed/seed.sql` | 知识点对齐沪教版必修一 5 章 14 节；建 `textbook_entries`（+FTS5）、`practice_dialog_turns`、`rubric_json`、L2/L3 与前置依赖表 |
| **教材导入工具** | `app/scripts/import-textbook.mjs`（新） | 本地解析沪教版教材 PDF/DOCX/MD → 抽定义/定理/例题/范围约束 → 生成可审阅 SQL 导入 D1 |
| **后端领域** | `app/server/archive.ts`、`app/server/textbook.ts`（新）、`app/server/memory.ts`（新）、`app/server/deepseekStream.ts`（新）、`app/server/pipeline.ts` | 教材按 `kp_id/section` 精确召回 + FTS5 检索；Pages Functions 直连 DeepSeek 流式对话封装；讲思路判别与掌握度更新；L2/L3 记忆引擎 |
| **后端 API** | `app/functions/api/ai/ask.ts`（新）、`app/functions/api/practice/variants/[id]/chat.ts`（新）、`app/functions/api/textbook/index.ts`、`app/functions/api/archive/memory/*`、`app/functions/api/agent/next.ts` | 全局「问问 AI」SSE 流式问答；变式「讲思路」实时判别与掌握度落库；教材浏览/检索；记忆增删改查与整理 |
| **AI Worker** | `app/worker/config.mjs`、`llm/gemini.mjs`、`stages/variant.mjs`、`stages/memory.mjs`（新）、`stages/solve.mjs`、`stages/explain.mjs`、`pipeline/handlers.mjs`、`mock/index.mjs` | 文本/视觉双通道分流；注入沪教版教材定义与防超纲约束；变式 Rubric 生成-校验分离；记忆 Consolidator；Soul Templates 协议；Dual-Loop 错解诊断 |
| **前端页面** | `app/src/components/AskAiSidebar.tsx`（新）、`app/src/askAiContext.tsx`（新）、`app/src/components/Layout.tsx`、`app/src/pages/PracticeSession.tsx`、`app/src/pages/LearningArchive.tsx`、`app/src/pages/MistakeExplain.tsx` | Chrome 风格全局右侧「问问 AI」侧边栏与页面上下文注入；变式页重构为对话式讲思路过关（+ 一键入错题本 & 视频讲解）；沪教版教材依据与可编辑 L2 记忆面板 |

---

## 6. 明确不做的范围（控制复杂度）

- **不引入外部向量数据库（FAISS / Pinecone）或图数据库**：沪教版教材通过「册/章/节/知识点精确锚定 + D1 原生 FTS5 全文检索」召回，比盲目向量切片更准、不丢章节边界且零额外组件；L2 个人易错事实也直接用 D1 关系查询。
- **不做泛用学术 PDF 论文 RAG / Deep Research 工作台**：知识库严格聚焦沪教版教材原文、例题与教学范围边界，不做海量杂项文档问答。
- **不上 Docker Python / Manim 视频渲染沙箱**：继续复用零成本、秒开的前端 Canvas `ExplainVideoPlayer`，后续仅按需扩充纯前端图形原语（如韦恩图、分段函数、简单几何示意）。
- **不做复杂的力导向记忆图谱动画**：卡片 + 可点击证据链接对高中生更清晰，也更方便直接勾选「已改掉」或编辑。

---

## 7. 验收标准

- **Phase 0 验收**：
  - 知识库全部小目标严格按沪教版《必修第一册》第 1–5 章顺序与小节编号排布（含 `3.1–3.2` 独立指对运算、`5.4 反函数` 等沪教版特色节）。
  - 教材知识库支持按知识点精确查看「沪教版教材依据（定义/公式/经典例题/页码）」以及关键词 FTS5 检索；提供本地 `import-textbook.mjs` 脚本支持持续导入整本电子教材。
  - AI 解题、讲解和出变式自动携带对应沪教版教材条目与范围约束（例如高一上求最值/单调性不再超纲使用导数，且注明教材对应章节）。
- **Phase 1 验收**：
  - 变式练习页无选择题表单：学生用自然语言讲对关键思路与易错边界后，AI 实时流式判定 `pass` 并立即更新知识点掌握度（首轮直接讲对计独立成功，经引导后讲通计提示后完成）；讲漏边界时 AI 仅给 1 句精准追问不剧透答案；卡壳时支持一键收入错题本与展开深度题互动视频讲解。
  - 任意页面点击右上角「问问 AI」或按 `Ctrl/Cmd + K` 均能滑出 Chrome 风格右侧提问框，自动感知当前错题/讲解步骤/知识点上下文，流式输出带 KaTeX 公式与沪教版教材引用的回答。
  - DeepSeek 生成的变式均经过 `validateVariant` 独立数学与公式校验；仅配 DeepSeek 时文本任务与实时对话全部正常，识图/切题给出清晰的 `VISION_*` 配置提示。
- **Phase 2 验收**：
  - 录入/练习触发 `consolidate_memory` 后，DeepSeek 能把多条相似错题去重合并为 1 条 `recurring` L2 卡片并附带全部证据 ID，同时生成 200–300 字 L3 摘要。
  - 在 `/archive` 可见 L2 卡片、点击跳转原错题、标记「重点提醒 / 已改掉」或手动新增习惯，且变化实时体现在下一次讲解与变式生成结果中。
  - 切换 `foundation / guided / concise` 三种风格生成同一道题的讲解，输出步数、铺垫深度和引导方式有肉眼可见的差异；填写 `my_answer` 时讲解页先点出具体走偏步。
- **Phase 3 验收**：
  - 在某知识点连续关键步出错时，`/archive` 推荐卡片自动提示前置基础点；可一键开启 15 分钟弱项连刷小卷。
