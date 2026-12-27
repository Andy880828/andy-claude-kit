# 上游擷取紀錄

> 由 `tools/sync-upstream.mjs` 產生，**不要手改**；要調整擷取方式就改那支腳本後重跑。

<!-- upstream:ecc -->
## ECC

| 項目 | 值 |
|---|---|
| 上游 | https://github.com/affaan-m/ECC（原 everything-claude-code，MIT License, Copyright (c) 2026 Affaan Mustafa） |
| commit | `c70874fae9eb0e5ad0365beb7e2955899fd1d30f` |
| 擷取日期 | 2026-09-30 |
| rules | python、typescript、golang、rust、vue、web → `plugins/andy-init/skills/setup/payload/rules/`（由 setup 裝到 `~/.claude/rules/`） |
| agents | python-reviewer、typescript-reviewer、go-reviewer、rust-reviewer、database-reviewer、security-reviewer → `plugins/andy-init/agents/`（plugin 直接載入） |

### 與上游的差異

- rules 不帶 `common/`：通用層由 `~/.claude/AGENTS.md` 擔任；不帶 `hooks.md`：描述的是未安裝的 ECC hook。
- rules 保留 `paths:` frontmatter，只有碰到對應副檔名時才載入。
- agents 只收唯讀工具（Read、Grep、Glob、Bash）的審查者；有 Write/Edit 的一律不帶。
- agents 在 frontmatter 後加上本地前言：只審查不動手、以 AGENTS.md 為準、繁體中文回報。
- 逐項移除：

| 檔案 | 移除內容與原因 |
|---|---|
| `rules/python/coding-style.md` | 刪除「See skill: `python-patterns` for comprehensive Python idioms and patterns.」：指向 ECC skill |
| `rules/python/fastapi.md` | 刪除「See skill: `fastapi-patterns`.」：指向 ECC skill |
| `rules/python/patterns.md` | 刪除「See skill: `python-patterns` for comprehensive patterns including decorators, concurrency,」：指向 ECC skill |
| `rules/python/security.md` | 刪除「See skill: `django-security` for Django-specific security guidelines (if applicable).」：指向 ECC skill |
| `rules/python/testing.md` | 刪除「See skill: `python-testing` for detailed pytest patterns and fixtures.」：指向 ECC skill |
| `rules/typescript/coding-style.md` | 刪除「- See hooks for automatic detection」：指向未安裝的 ECC hook |
| `rules/typescript/security.md` | 刪除段落「## Agent Support」：推薦 ECC agent |
| `rules/typescript/testing.md` | 刪除段落「## Agent Support」：推薦 ECC agent |
| `rules/golang/coding-style.md` | 刪除「See skill: `golang-patterns` for comprehensive Go idioms and patterns.」：指向 ECC skill |
| `rules/golang/patterns.md` | 刪除「See skill: `golang-patterns` for comprehensive Go patterns including concurrency, error ha」：指向 ECC skill |
| `rules/golang/testing.md` | 刪除「See skill: `golang-testing` for detailed Go testing patterns and helpers.」：指向 ECC skill |
| `rules/rust/coding-style.md` | 刪除「See skill: `rust-patterns` for comprehensive Rust idioms and patterns.」：指向 ECC skill |
| `rules/rust/patterns.md` | 刪除「See skill: `rust-patterns` for comprehensive patterns including ownership, traits, generic」：指向 ECC skill |
| `rules/rust/security.md` | 刪除「See skill: `rust-patterns` for unsafe code guidelines and ownership patterns.」：指向 ECC skill |
| `rules/rust/security.md` | 刪除「See skill: `security-review` for general security checklists.」：指向 ECC skill |
| `rules/rust/testing.md` | 刪除「- Target 80%+ line coverage」：覆蓋率硬指標與 AGENTS.md §1「證據優先於綠燈」衝突 |
| `rules/rust/testing.md` | 刪除「See skill: `rust-testing` for comprehensive testing patterns including property-based test」：指向 ECC skill |
| `rules/vue/coding-style.md` | 刪除「- ECC skills: `frontend-patterns`, `vite-patterns`.」：指向 ECC skill |
| `rules/vue/patterns.md` | 刪除「- ECC skills: `frontend-patterns`, `vite-patterns`.」：指向 ECC skill |
| `rules/vue/security.md` | 刪除「- ECC skills: `frontend-patterns`, `vite-patterns`.」：指向 ECC skill |
| `rules/vue/testing.md` | 刪除「- ECC skills: `frontend-patterns`, `vite-patterns`.」：指向 ECC skill |
| `rules/web/design-quality.md` | 刪除「5. Use ECC design/frontend skills where relevant.」：指向 ECC skill |
| `agents/python-reviewer.md` | 刪除「For detailed Python patterns, security examples, and code samples, see skill: `python-patt」：指向 ECC skill |
| `agents/typescript-reviewer.md` | 刪除「> **For React-specific review, prefer `react-reviewer` via `/react-review`.** This block r」：指向未帶入的 react-reviewer agent |
| `agents/typescript-reviewer.md` | 刪除「This repo does not yet ship a dedicated `typescript-patterns` skill. For detailed TypeScri」：指向 ECC skill |
| `agents/go-reviewer.md` | 刪除「For detailed Go code examples and anti-patterns, see `skill: golang-patterns`.」：指向 ECC skill |
| `agents/rust-reviewer.md` | 刪除「For detailed Rust code examples and anti-patterns, see `skill: rust-patterns`.」：指向 ECC skill |
| `agents/database-reviewer.md` | 刪除「For detailed index patterns, schema design examples, connection management, concurrency st」：指向 ECC skill |
| `agents/security-reviewer.md` | 刪除「For detailed vulnerability patterns, code examples, report templates, and PR review templa」：指向 ECC skill |
<!-- /upstream:ecc -->

<!-- upstream:icm -->
## icm-architect

| 項目 | 值 |
|---|---|
| 上游 | https://github.com/RinDig/icm-architect（MIT License；授權全文隨 skill 帶入 `LICENSE`） |
| commit | `8bc2f5610d3843b3ffa31a142effe6b6337fef3c` |
| 擷取日期 | 2026-12-27 |
| skill | SKILL.md、LICENSE、references、assets/templates、scripts（共 24 檔）→ `plugins/andy-init/skills/icm-architect/`（plugin 直接載入為 `andy-init:icm-architect`） |

### 與上游的差異

- 不帶 `README.md`：內容是其他 agent 的安裝說明。
- `SKILL.md` 的 frontmatter `description` 改寫：只在明講 ICM／System map 或由 project-docs 轉入時觸發，模糊的「整理資料夾」先進 project-docs（類型判斷的唯一決定點）。
- `SKILL.md` 在 frontmatter 後加上本地前言：類型判斷指回 project-docs、知識類與 CODE 類的場域分界、System map 固定落在 `docs/map/`、盤點草稿用 CodeGraph、繁體中文。本文保留英文原文不動。
- references、模板與 Python 腳本內容不動，只把換行正規化成 LF。腳本只用 Python 標準函式庫，由 skill 複製進 workspace 的 `_tools/` 執行，不是本 repo 自己執行的腳本。
- 逐項改寫：

| 檔案 | 改寫內容與原因 |
|---|---|
| `references/system-map.md` | 改寫「On a code-heavy tree, an AST graph tool (e.g. `graphify extract --code-only`: local, no mo」：上游建議的 graphify 未安裝，改用本機已有的 CodeGraph |

### 被 project-docs 借用的段落

project-docs 用繁中手寫借了下列段落的概念（對應檔內的 `<!-- icm:<id> -->` 標記）。指紋記在腳本的 `ICM_BORROWED`；上游段落變動時同步會失敗並指出是哪一筆。

| id | 上游位置 | 指紋 | project-docs 的對應條目 |
|---|---|---|---|
| `external-consumers` | `SKILL.md`：**4. Find what points at each file before proposing a move.** | `d7f48a0a08a30084` | 遷移的第一步：repo 外的 consumer 要問擁有者 |
| `case-fold-copy-verify` | `SKILL.md`：**6. Migrate: copy, verify, then remove.** | `f9a53d677e7e5dc4` | 遷移程序：大小寫碰撞檢查、先複製驗證再刪 |
| `walk-test` | `SKILL.md`：## The walk test | `81abf8143f2bf6da` | 驗收：冷啟動走查 |
| `small-entry` | `SKILL.md`：2. **A small, stable entry file.** | `727c2b5c5f40a882` | AGENTS.md 的指路部分只指路 |
| `check-per-doc` | `SKILL.md`：6. **Every step ends at a check** | `f92a6775332e1221` | 更新時機表的「怎麼確認沒過期」一欄 |
| `load-budget` | `SKILL.md`：7. **Load only what the step needs.** | `590724b9ff87f070` | 驗收：開工必讀的大小上限 |
| `generated-not-edited` | `SKILL.md`：9. **Status lives on disk:** | `84e2d776095d2a05` | 品質判準：產生的檔案不手改 |
<!-- /upstream:icm -->
