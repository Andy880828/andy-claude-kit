# andy-claude-kit

> 跨專案的工程習慣在 `~/.claude/AGENTS.md`（本 repo 的 `plugins/andy-init/skills/setup/payload/AGENTS.md` 就是它的原始檔）。
> 本檔只寫這個 repo 特有的約束。

## 硬規則

- 版本號只寫在各 plugin 自己的 `plugins/<name>/.claude-plugin/plugin.json`；`marketplace.json` 的 plugin 條目**不寫 version**。
- `payload/lsp.json` 是「選裝哪個 LSP」的唯一決定點；換掉某語言的 LSP 時，新項目用 `replaces` 列出舊的 plugin id，setup 才會提示移除，否則兩個 LSP 會重複報診斷。
- `skills/setup/payload/rules/`、`plugins/andy-init/agents/` 與 `plugins/andy-init/skills/icm-architect/` 由 `tools/sync-upstream.mjs` 產生，**不要手改**；要調整擷取方式就改腳本再重跑，來源紀錄在 `tools/UPSTREAM.md`。上游表是腳本裡的 `UPSTREAMS`，新增上游就加一筆，不另開腳本。
- 「知識類還是 CODE 類」的判準只寫在 `skills/project-docs/SKILL.md` 的類型判斷表；icm-architect 的本地前言只指回去，不另寫第二套。
- project-docs 裡標 `<!-- icm:<id> -->` 的條目是借自 icm-architect 的概念，與 `sync-upstream.mjs` 的 `ICM_BORROWED` 一一對應（測試雙向檢查）。同步時報「借用段落已變動」＝上游改了那一段：先讀新段落、檢查 project-docs 對應條目，再更新指紋，不要只改指紋讓它變綠。
- agents 只收唯讀審查者（Read/Grep/Glob/Bash）；有 Write/Edit 的腳本會直接拒絕。這與全域 §13 的 `subagent-mode` 選項無關——選 `implement` 時審查類子 agent 也一律唯讀。
- payload 的可選變體以 `<!-- andy-init:option <名稱>=<值> -->` … `<!-- andy-init:end-option -->` 包住，選項表在 `setup.mjs` 的 `OPTIONS`；新增選項要同時加兩種渲染結果的測試（沒有讀取點的選項是假旋鈕）。
- `plugins/*/` 只放要發佈的東西（整個目錄會被複製進每台電腦的 plugin 快取）；測試、工具、說明放 repo 根目錄。
- `~/.claude` 底下的檔案一律經 `setup.mjs` 寫入；新增全域檔案 = payload 加檔 + `ITEMS` 加一行。
- 改 `docs-sync.cjs` 行為時，同步升它檔頭的 `// docs-sync vX.Y.Z`，否則已安裝的專案 audit 時不會更新。
- 本 repo 自己執行的腳本（setup、hook、`tools/`）只用 node 內建模組（新電腦不一定有 npm 套件）；hook 腳本用 `.cjs`，不受專案 `package.json` 的 `type` 影響。icm-architect 帶進來的 Python 腳本不在此限：那是上游擷取物，由 skill 複製進使用者的 workspace 執行，改寫成 node 就無法再跟上游同步。
- hook 與 setup 出錯時放行／中止並把錯誤寫出來，不可卡住 session，也不可半套寫入。

## 陷阱

- `~/.claude/rules/` 下的每個 `.md` 都會被當成 rule 載入；plugin 的 `agents/` 下每個 `.md` 都會被當成 agent。這兩個目錄只能放本體，說明檔放 `tools/UPSTREAM.md`。
- Claude Code 只自動讀 `CLAUDE.md`；`AGENTS.md` 要靠 `@` import 才會生效。
- docs-sync hook 把 `docs/`、根目錄 `*.md`、`.claude/` 以外的變動都當成程式變更。知識類 workspace 的產出全是子資料夾裡的 `.md`，裝了就每輪誤擋——所以 project-docs 判為知識類時不裝。要讓 hook 支援知識類，得先改它的「程式變更」定義，不是只把安裝步驟加回去。
- `tools/UPSTREAM.md` 以 `<!-- upstream:<名稱> -->` 分段；`--only` 只重寫該上游的段落，其餘原樣保留。同一個 commit 重跑會沿用原本的擷取日期。
- `.gitattributes` 固定 LF：marketplace 是 git clone 下來的，沒固定的話各電腦的 `core.autocrlf` 會讓同一版 payload 換行不同，裝出去的檔案與 hash 也跟著不同。

## 驗證

```bash
node --test "tests/*.test.mjs"
claude plugin validate .
```
