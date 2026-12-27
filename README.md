# andy-claude-kit

Andy 的私人 Claude Code plugin 集。主要是 **andy-init**，用來在任何電腦上一鍵重建個人環境；另有 **ty-lsp**（Python 的 ty 語言伺服器，官方 marketplace 沒有，由 setup 選裝）。

## 新電腦安裝

前置：已裝 Claude Code、git、node，且 git 能存取 GitHub 私人 repo（第一次會跳瀏覽器登入）。

```bash
claude plugin marketplace add Andy880828/andy-claude-kit
claude plugin install andy-init@andy-claude-kit
```

啟動 `claude`，輸入：

```
/andy-init:setup
```

照提示確認 → 選 LSP → 重啟 Claude Code，完成。

## 更新

```bash
claude plugin marketplace update andy-claude-kit
claude plugin update andy-init@andy-claude-kit
```

重啟後再跑一次 `/andy-init:setup`（冪等：只更新你沒手改過的檔案）。

> 私人 repo 的背景自動更新需要環境變數 `GITHUB_TOKEN`；不設也行，就是手動跑上面兩行。

## 內容物

| 功能 | 裝到哪 | 說明 |
|---|---|---|
| 工程習慣 | `~/.claude/AGENTS.md` | 跨專案硬規則本體 |
| import 殼 | `~/.claude/CLAUDE.md` 受管區塊 | 只有 `@~/.claude/AGENTS.md`；區塊外內容不動 |
| 語言 rules | `~/.claude/rules/{python,typescript,golang,rust,vue,web}/` | 擷取自上游 ECC，依副檔名自動載入；來源與差異見 `tools/UPSTREAM.md` |
| 審查 agents | plugin 直接提供 | `andy-init:python-reviewer`、`typescript-reviewer`、`go-reviewer`、`rust-reviewer`、`database-reviewer`、`security-reviewer`；全部唯讀，只回報不改檔 |
| 語言設定 | `~/.claude/settings.json` 的 `language` | 繁體中文 |
| 子 agent 預設模型 | `~/.claude/settings.json` 的 `env.CLAUDE_CODE_SUBAGENT_MODEL` | `sonnet`：general-purpose 與沒寫 `model` 的 agent 用它；派工時明確傳 `model` 或 agent 定義有寫的仍優先（不設 `_FORCE`）。每次 setup 會重寫這個值，要改用別的模型請改 payload |
| project-docs 偏好 | `~/.claude/project-docs.preferences.md` | 只在不存在時建立 |
| LSP、claude-hud | Claude Code plugin | setup 時選裝；Python 用本 kit 的 `ty-lsp`（取代官方 `pyright-lsp`，舊的還裝著時 setup 會提示移除） |
| `/andy-init:project-docs` | plugin skill | 文件整理的入口：先判斷資料夾是 CODE 類還是知識類。CODE 類建專案文件骨幹（AGENTS.md + PRD/ARCHITECTURE/ROADMAP/PROGRESS）並裝文件同步 Stop hook；知識類整個轉交 icm-architect |
| `/andy-init:icm-architect` | plugin skill | 把流程或知識做成 ICM workspace（資料夾結構即 agent 架構），或替 code repo 在 `docs/map/` 建影響地圖。擷取自上游 icm-architect（英文原文＋繁中本地前言），來源與差異見 `tools/UPSTREAM.md`；附的檢查腳本需要 Python 3，沒有也能用，只是連結要人工走 |

setup 會在 `~/.claude/andy-init.manifest.json` 記錄每個受管檔的 hash：你手改過的檔案之後不會被覆蓋（`--force` 才會，且先備份）。

### 可選的規則變體

| 選項 | 值 | 效果 |
|---|---|---|
| `--subagent-mode` | `investigate`（預設） | 全域 AGENTS.md §13：子 agent 只負責調查，實作與驗證留在主線 |
| | `implement` | 子 agent 可實作邊界清楚的工作包；最終驗證與 commit 仍留在主線，同一工作樹一次只讓一個子 agent 寫檔 |

選擇記在 manifest 的 `options`，之後不帶參數重跑會沿用；手改過的 `AGENTS.md` 切換選項時同樣會被跳過。

## 開發

```bash
claude --plugin-dir ./plugins/andy-init        # 不安裝，直接載入本機版本測試
claude plugin validate .                       # 檢查 marketplace 與 plugin 格式
node --test "tests/*.test.mjs"
node tools/sync-upstream.mjs                   # 從所有上游抓最新內容，看 git diff 決定要不要收
node tools/sync-upstream.mjs --only icm        # 只同步一個上游（ecc｜icm）；--src icm=<目錄> 改用已 clone 的目錄
```

### 發版

1. 改該 plugin 的 `plugins/<name>/.claude-plugin/plugin.json` 的 `version`（各自唯一的版本來源）
   - patch：rules、文案修正｜minor：新 skill 或新 payload｜major：受管路徑或 manifest 格式變更
2. `git commit` → `git tag vX.Y.Z` → `git push origin main --tags`

### 擴充

- 新 skill：`plugins/andy-init/skills/<name>/SKILL.md`
- 新的上游 agent：加進 `tools/sync-upstream.mjs` 的 `AGENTS` 清單後重跑（必須是唯讀）
- 新的上游來源：在 `tools/sync-upstream.mjs` 的 `UPSTREAMS` 加一筆（擷取函式＋`UPSTREAM.md` 段落的渲染函式）
- 新的全域檔案：放進 `skills/setup/payload/`，在 `setup.mjs` 的 `ITEMS` 加一行
- 用途完全不同的東西：新開 `plugins/<name>/`，並在 `.claude-plugin/marketplace.json` 加一筆
