---
name: project-docs
description: Use when the user wants to set up, clean up, or migrate the documentation of a project or folder — 建立專案文件、整理文檔、文件太亂、整理這個資料夾、接手專案要先建文件、把 HANDOFF/AUDIT/PLAN 這些散檔收斂掉、設定文件偏好、指定這個專案要哪幾份文件、把我的工程習慣套進專案文件；也包含知識類資料夾（第二大腦、知識庫、筆記資料夾、Obsidian vault、內容產線）。First classifies the target folder — a 知識類 folder is handed over to andy-init:icm-architect, a CODE 類 folder continues here. For CODE 類 it asks first about the user's engineering habits (typed in, or from a file such as ENGINEERING.md) and which documents they actually want, then establishes the four-document spine (PRD / ARCHITECTURE / ROADMAP / PROGRESS) plus AGENTS.md (the rules body) with a CLAUDE.md import shell, migrates existing scattered docs into it without breaking references, defines when each file gets updated, and installs a project-level Stop hook that asks for a docs sync whenever a turn changed code.
argument-hint: "[init | migrate | audit | prefs]（省略時自動判斷）"
allowed-tools: Read Write Edit Glob Grep AskUserQuestion Skill Bash(git *) Bash(find *) Bash(wc *) Bash(ls *) Bash(cat *) Bash(node *)
---

# 專案文件骨幹

讓 Agent 在任何一個 session 都能快速回答四個問題，而不必讀完整個 repo。

```
AGENTS.md              Agent 必須遵守什麼      ← 規則本體（經 CLAUDE.md import，每次自動載入）
CLAUDE.md              @AGENTS.md 一行殼      ← Claude Code 只自動讀這個檔名
docs/
├── PRD.md             要做什麼                ← 需求有疑問時
├── ARCHITECTURE.md    怎麼做                  ← 動到結構時
├── ROADMAP.md         接下來做什麼            ← 規劃時
└── PROGRESS.md        現在做到哪              ← 每次開工
```

**四份是骨幹的預設值。** 只有在下方「什麼時候該有骨幹以外的一份」的條件成立時才增加；
要**減少**則是使用者的選擇——先照「步驟 0」問過，不要預設他想要全部四份。

---

## 先判斷這個資料夾是哪一類

**這張表是「知識類還是 CODE 類」的唯一判準。** `andy-init:icm-architect` 被直接叫到時也回來照這張表，不另寫一套。

判斷的單位是**這次要整理的那個資料夾**，不一定是 repo 根目錄：code repo 裡的一包純筆記可以單獨是知識類。

```bash
ls -a <資料夾>
find <資料夾> -maxdepth 2 \( -name package.json -o -name pyproject.toml -o -name go.mod -o -name Cargo.toml \
  -o -name pom.xml -o -name "build.gradle*" -o -name "*.csproj" -o -name composer.json -o -name Gemfile \
  -o -name Makefile -o -name Dockerfile -o -name plugin.json -o -path "*/.github/workflows" \) \
  -not -path "*/node_modules/*"
```

由上往下，第一個符合的就是答案：

| 順序 | 看到什麼 | 判定 |
|---|---|---|
| 1 | 使用者這次明講了（「這是筆記庫」「當成程式專案處理」） | 照他說的 |
| 2 | 已經是 ICM 場域：根目錄同時有 `AGENTS.md` 與 `CONTEXT.md`，且有 `NN_` 編號資料夾或 `_templates/` | 知識類（沿用，不重判） |
| 3 | 已經有本 skill 的骨幹：`docs/PROGRESS.md` 或 `docs/ARCHITECTURE.md` | CODE 類（沿用，不重判） |
| 4 | 上面的 `find` 有結果（manifest、建置或 CI 設定），或有 `src/`／`tests/`，或檔案以原始碼為主 | CODE 類 |
| 5 | 有 `.obsidian/`，或第 4 列的訊號一個都沒有且檔案以 `.md`、文件、逐字稿、媒體為主（夾著幾支腳本也算） | 知識類 |
| 6 | 資料夾是空的，或只有一份 README | 沒有訊號可判——問使用者要拿它做什麼 |

判完**用一行複述依據並給反悔的機會**，然後直接往下做，不另外發問（只有第 6 列才問）。
例：「判定為知識類：沒有 manifest、有 `.obsidian/`、42 個檔案裡 39 個是 `.md`。要當 CODE 類處理就說一聲。」

### 知識類 → 整個轉交 `andy-init:icm-architect`

用 Skill 工具載入 `andy-init:icm-architect`（載不到就直接讀 `<本 skill 目錄>/../icm-architect/SKILL.md`），之後照它做。本 skill 到此為止：

- **不建四份骨幹**，也不跑步驟 0 的文件問答——知識類的結構由 ICM 決定。
- **不安裝文件同步 hook。** 它把 `docs/`、根目錄 `*.md`、`.claude/` 以外的變動都當成程式變更，
  而知識類的產出全是子資料夾裡的 `.md`，每一輪都會被誤擋。結尾要說明沒裝與原因；
  這個資料夾先前裝過就提示移除（`references/hook.md`）。
- 使用者的工程習慣（`~/.claude/AGENTS.md`）照舊適用；只有 §10 的「根目錄只放三份」
  「AGENTS.md 是規則本體」在 ICM 場域內不適用。

### CODE 類 → 往下走本 skill

- **不主動提議 ICM。** 只有使用者明講要影響地圖（「map 這個 repo」「改這個會打到什麼」）時，
  才轉交 `andy-init:icm-architect` 建 System map，固定落在 `docs/map/`：那個資料夾以內照 ICM
  （裡面的 `AGENTS.md` 是路由檔，不是規則本體），根目錄 `AGENTS.md` 只加一列指過去。
- repo 裡有一包純筆記要整理 → 對**那個子資料夾**重跑上面的判斷。判為知識類就只把它交給 ICM，
  根目錄 `AGENTS.md` 加一列路由，其餘照 CODE 類。

---

## 步驟 0：先問，不要直接開檔

骨幹是預設，不是規定。開第一個檔之前先確認兩件事：
**使用者的工程習慣**與**這個專案實際要哪幾份**。
問完再寫比寫完再改便宜得多——文件一旦建起來，砍掉要連帶改索引與互相指路。

```bash
cat ~/.claude/project-docs.preferences.md 2>/dev/null
```

**有這份就照它做。** 用一行複述關鍵選擇並給反悔的機會
（「沿用你的偏好：不建 ROADMAP.md、習慣沿用 `~/.claude/AGENTS.md`，要改嗎？」），
**不要重問一輪**。使用者這次說的與偏好檔衝突時，以這次為準，並問要不要更新偏好檔。

沒有這份就用 `AskUserQuestion` 問，**一次把三題問完**，不要一題一題來：

| 問題 | 選項 |
|---|---|
| 這個專案要哪幾份文件 | 四份骨幹（建議）／精簡三份／自己挑 |
| 你的工程習慣從哪來 | 給檔案路徑（例如 `ENGINEERING.md`）／我直接講／沿用現有 AGENTS.md／CLAUDE.md／沒有，用預設 |
| 要存成跨專案預設嗎 | 要（寫 `~/.claude/project-docs.preferences.md`）／只用這次 |

- 使用者答「都好」「你決定」→ 用四份骨幹，**不要追問第二次**。
- 非互動環境（CI、`-p` 帶指令）→ 用預設做完，在結尾說明用了哪些預設。
- 使用者一開口就講明結構（「不要 PROGRESS」）→ 那一題不用再問，只問剩下的。

接收程序的細節——怎麼讀習慣檔、哪些條目該放哪、拿掉某一份的代價、
偏好檔格式——見 `references/personalization.md`。

### 🔴 使用者的習慣優先於本 skill 的所有預設

兩者衝突時**照使用者的做**，並用一句話說明你放棄了本 skill 的哪一條，
讓他知道代價。不要因為「skill 上面這樣寫」去改寫人家的規則，
也不要把他的規則和本 skill 的建議混寫成同一段、事後分不出哪句是誰的主張。

例：某人的習慣檔要求「複雜多階段任務在 `docs/` 建實體追蹤文檔」，
與本 skill 的「實作計畫不要落成檔案」直接相反。照他的做，
但講明那份追蹤檔完成後要 `git rm`，否則它會長成第二份 PROGRESS。

**工程習慣不算「骨幹以外的一份」。** 它進專案 AGENTS.md 或使用者層（`~/.claude/AGENTS.md`），
不要為它在 `docs/` 開新檔。

---

## 先判斷要做哪一件事

```bash
ls docs/ 2>/dev/null; ls *.md
```

| 現況 | 做什麼 |
|---|---|
| 沒有 `docs/` 或只有 README | **init**：建立步驟 0 談定的那幾份 |
| 已有骨幹但內容過期 | **audit**：對照程式碼更新，不重建 |
| 有 HANDOFF / AUDIT / PLAN / STATUS 等散檔 | **migrate**：見下方遷移程序 |
| 只想改偏好或套用習慣檔，不動現有文件 | **prefs**：只做步驟 0，寫偏好檔與 AGENTS.md |

「四份骨幹」以下一律指**步驟 0 談定的那幾份**。使用者砍掉了 ROADMAP，
就不要在任何一步又把它建回來，也不要在別份文件裡留指向它的連結。

---

## 🔴 遷移的第一步是 grep，不是刪檔

**這是最容易做錯的一步，而且錯了會留下無聲的傷。**

程式碼註解、migration 檔案、CI 設定、其他 skill 都可能引用你正要刪掉的文件——
特別是**帶編號的問題**（`見 AUDIT.md M-6`、`ADR-0003`）。刪掉之後那些指標
不會報錯，只會讓下一個讀到註解的人查無此物。

```bash
# 一次找出所有引用（依專案調整副檔名）
grep -rn "AUDIT\.md\|HANDOFF\.md\|PLAN\.md\|docs/ops/\|docs/modules/\|ADR-" \
  --include=*.py --include=*.ts --include=*.tsx --include=*.vue \
  --include=*.md --include=*.yml --include=*.json . \
  | grep -v node_modules | grep -v "/\.venv/"
```

實測值得記住的一組數字：某專案要刪的 `AUDIT.md` 被引用 **35 次**，
其中 **30 次帶編號**，散在 21 個 `.py`、CLAUDE.md、docker-compose.yml
與一支 skill 裡。若直接刪，正式程式碼裡會留下 30 個斷掉的指標。

**引用多的文件不代表要保留原檔**——代表**遷移後必須改引用**。
遷移的最後一步是重跑同一條 grep，確認回傳空的。

<!-- icm:external-consumers -->
**grep 只看得到這個 repo 裡面的引用。** 其他 repo、CI／排程、部署設定、別的 agent 設定檔裡寫死的路徑，
從 repo 內部完全看不出來，搬走之後也不會報錯。grep 完**問擁有者一次**：
「repo 外面有什麼東西會讀這些文件的路徑？」把答案列進遷移對照。
問不到就在結尾寫明「repo 外的引用沒有查」，不要寫成「已確認沒有」。

---

## 什麼時候該有骨幹以外的一份

只有兩種情況值得破例。判準是**閱讀時機不同**：骨幹是「開工時讀」，
這兩類是「被指引才讀」。

| 情況 | 檔名 | 為什麼不併進骨幹 |
|---|---|---|
| 程式碼註解引用帶編號的問題記錄 | `HISTORY.md` | 刪掉會在程式碼裡留斷鏈；併進 PROGRESS 會讓「現在做到哪」被歷史淹沒 |
| 有非做不可的操作程序（建環境、搬機器、災難復原） | `OPERATIONS.md` | runbook 動輒兩三百行，塞進 ARCHITECTURE 會讓後者沒人讀得完 |

**其餘一律不新增。** 特別是這些名字，除非使用者明確要求，一律不要建立：

```
PLAN.md  TASKS.md  HANDOFF.md  AUDIT.md  DECISIONS.md
STATUS.md  NOTES.md  IMPLEMENTATION.md  TODO.md
CHANGELOG.md（有 git 就不需要）
```

`HANDOFF.md` 特別要砍——它與 PROGRESS.md 高度重疊。
下一個 session 需要的是「現在狀態 + 下一步 + 重要 context」，
那就是 PROGRESS.md 的定義。

實作計畫用 Agent 自己的 planning 機制，不要落成檔案——
**除非使用者的習慣明確要求相反**（見步驟 0 的優先順序）。

上面這份禁建清單是本 skill 的預設，不是使用者的意見。他點名要
`TASKS.md` 就建，只要提醒他兩件事：它與哪一份重疊、以及何時該 `git rm`。

---

## 遷移程序

### 1. 盤點

```bash
find docs -name "*.md" -exec wc -l {} + | sort -rn
```

行數最多的那兩三份通常是歷史敘事，也是收斂的主要對象。

### 2. 分類每一段內容

對每一段問一個問題：**這句話能不能防止下一個人踩同一個坑？**

| 能 | 不能 |
|---|---|
| 「X 的成因是 Y，改成 Z 之前先讀這個」 | 「P3 完成，測試 823 通過」 |
| 「這個欄位缺值時回 null 不回 0，因為…」 | 「本期新增了 12 個端點」 |
| 量測到的數字與它推翻了什麼 | 已完成且不會再做一次的驗收清單 |

能的留下，不能的**交給 git**。完整敘事永遠在 commit 歷史裡，
不需要為了「怕弄丟」而留在工作目錄。

⚠️ **最該保留的往往不是結論，是「當時為什麼會判斷錯」。**
那才是防止重演的東西。

### 3. 寫新檔（模板見 `references/templates.md`）

先寫完整套新檔案，確認內容都在，**再刪舊檔**。
順序反過來會讓你在半途發現漏了東西卻已經沒有對照。

<!-- icm:case-fold-copy-verify -->
**開新檔或改名之前，先查目的地有沒有只差大小寫的既有檔案。** Windows 與 macOS 的檔案系統不分大小寫，
寫入 `AGENTS.md` 會無聲蓋掉既有的 `agents.md`，而一般的檔案清單看不出這個碰撞：

```bash
find . -maxdepth 2 \( -iname "agents.md" -o -iname "claude.md" -o -ipath "./docs/*.md" \) -not -path "./node_modules/*"
```

列出的檔名與你要寫的逐一比對；只差大小寫的先交給使用者決定，不要自己蓋。
「確認內容都在」用比對而不是印象：舊檔的每個二級標題，在新檔案群裡找得到落點，或明確標為「交給 git」。

既有 `CLAUDE.md` 裡的規則與陷阱**原句搬進 `AGENTS.md`**（不改措辭），
再把 `CLAUDE.md` 改成只剩 `@AGENTS.md` 與 Claude 專屬設定的殼。
搬完用 grep 抽查幾條原句，確認它們只出現在 AGENTS.md 一處。

### 4. 用 `git rm` 刪舊檔

```bash
git rm -r docs/old-dir docs/OLD.md
```

用 `git rm` 而非 `rm`——刪除要進 commit，才看得出這是一次有意的整併。

### 5. 改引用，然後重跑第一步的 grep

編號類的引用（`M-6`、`H-8`）**編號本身不要改**——那是穩定的識別碼，
只改它前面的檔名。

### 6. 驗證

```bash
# 沒有殘留引用
grep -rn "<舊檔名>" --include=* . | grep -v node_modules
# 內部連結指得到
grep -rhoE "\]\(([A-Z_]+\.md)\)" docs/*.md | sort -u
# 註解改動沒有弄壞程式
<專案的 lint 與測試指令>
```

最後一步不可省——批次改註解時很容易破壞字串或縮排。

---

## 驗收：冷啟動走查

<!-- icm:walk-test -->
init／migrate／audit 做完、裝 hook 之前，假裝自己是**沒有任何記憶的 agent**把文件走一遍。
前面的 grep 只驗「連結沒斷」，這一步驗的是「文件能不能用」。

| 檢查 | 怎麼做 | 沒過怎麼辦 |
|---|---|---|
| 找得到路 | 只讀 `AGENTS.md`，再最多讀兩份，能回答「現在做到哪」與「手上這個任務該讀哪一份」 | 補 `AGENTS.md` 的指路，不是把內容搬進去 |
| 入口不夾帶內容 | 找 `AGENTS.md` 裡不屬於規則、陷阱、指令、指路的段落（架構敘述、進度、歷史） | 搬到對應文件，原地留一行指標 |
| 一件事一個家 | 挑三個關鍵詞（主要元件名、一條規則、一個指令）各 grep 一次，權威說法只在一份文件 | 留一處，其他改成連結 |
| 狀態對得上磁碟 | `PROGRESS.md` 的「下一步」與 `git log -5`、`git status` 不矛盾 | 更新 PROGRESS，不是解釋差異 |
| 開工必讀不超量 | `wc -c AGENTS.md docs/PROGRESS.md` | 見下 |

<!-- icm:load-budget -->
**開工必讀（`AGENTS.md`＋`PROGRESS.md`）合計約 8,000 tokens 以內。** 粗估：中文為主的檔案 bytes ÷ 3、
英文為主 bytes ÷ 4——這是估計不是量測，回報時照實寫「約」。超過就把敘述搬出去或拆檔，
因為每個 session 開工都要付一次這筆 token。使用者層的 `~/.claude/AGENTS.md` 不算在內，那不是這個專案能決定的。
PROGRESS 被砍掉時，換成接手它職責的那一份來量。

**走不通時改結構**（搬、拆、補指標），不要多寫一段「如何閱讀本文件」。
結果用三五行回報：每一項過或沒過、量到的數字、改了什麼。

---

## 最後一步：文件同步 hook

**init／migrate／audit 做完都要執行這一步**（偏好檔寫「不要」時除外；判定為知識類時不裝，見最上面的類型判斷）。
它讓「更新時機」不再只靠記憶：每輪結束時若有程式變更，hook 會擋下一次，
要求依下一節的表檢查文件。

```bash
node "<本 skill 目錄>/assets/install-hook.mjs" <專案根目錄> --dry-run
node "<本 skill 目錄>/assets/install-hook.mjs" <專案根目錄>
```

報告要原樣轉述給使用者（新增／更新／已是最新）。行為細節、移除方式見 `references/hook.md`。

---

## 各文件的更新時機

**更新時機比內容規範重要。** 沒有明確的觸發條件，文件就會過期。

| 文件 | 什麼時候更新 | 什麼時候**不要**更新 | 怎麼確認沒過期 |
|---|---|---|---|
| `PROGRESS.md` | 完成一段有意義的工作後 | 每個小 commit | 「下一步」與 `git log -5`、`git status` 對得上 |
| `ARCHITECTURE.md` | 新增重要元件、換資料庫、改資料流、做出影響未來的技術決策 | 一般 bug fix | 文中點名的元件與路徑都 `ls` 得到 |
| `ROADMAP.md` | 里程碑完成、功能增刪、優先序或方向改變 | 每個小 task | 標成完成的項目在 PROGRESS 或 `git log` 找得到 |
| `PRD.md` | **需求正式變更** | 實作方式改變 | 沒有哪一條需求與現行行為矛盾卻沒被標記 |
| `AGENTS.md` | 新增硬性約束、發現新陷阱、指令改變 | 進度更新 | 列出的指令照抄能跑；陷阱點名的檔案還在 |
| `CLAUDE.md` | 幾乎不動（只有 Claude 專屬設定改變時） | 任何規則——規則一律進 AGENTS.md | 除了 `@AGENTS.md` 與 Claude 專屬設定沒有別的 |

<!-- icm:check-per-doc -->
最後一欄是**可以實際去做的動作**，不是「檢查是否正確」這種說法。audit 時逐列做一次；
新增骨幹以外的文件時也要替它寫一條，寫不出確認方式的文件多半不該存在。

`PROGRESS.md` 只記錄五件事：**做到哪、正在做什麼、卡在哪、下一步、
下一個 session 必須知道的 context**。不要寫成工作日誌。

某一份被砍掉時，這張表要跟著改：把那一列刪掉，並把它的職責併進接手的那一份
（誰接手、代價是什麼，見 `references/personalization.md`）。
**留著一列指向不存在的檔案，比沒有這張表更糟。**

---

## AGENTS.md 與 ARCHITECTURE.md 怎麼分

兩者最容易互相侵蝕。分界是**這句話是規則還是描述**：

| 進 AGENTS.md | 進 ARCHITECTURE.md |
|---|---|
| 「禁止在服務層寫 `select()`」 | 「Repository 層負責資料存取」 |
| 「金額一律 Decimal，禁止 float」 | 「MONEY 是 `Numeric(18,4)`」 |
| 常用指令、環境陷阱 | 部署拓撲、元件職責 |
| **所有的「踩過的坑」** | 技術選擇與被否決的替代方案 |

<!-- icm:small-entry -->
**AGENTS.md 是規則本體，但它同時是入口：指路的部分只指路。** 每個 session 都會載入它，
長在裡面的每一段敘述都是每次開工的固定成本。規則、陷阱、常用指令留著；
一旦出現「這個模組的運作方式是…」這種描述，就搬到 ARCHITECTURE.md，原地留一行指標。

⚠️ **陷阱與警告不要搬出 AGENTS.md。** 它經由 CLAUDE.md 的 `@AGENTS.md` 每個 session 自動載入，
其他文件不會。把「這裡會踩到 X」移到 ARCHITECTURE.md，等於讓它只在
「剛好有人去讀那份文件」時才生效——而那正是最需要它的時候不會發生的事。

---

## 品質判準

1. **簡潔**——一份文件超過 300 行就該問「這裡面有多少是給人看爽的」
2. **不重複**——同一件事只在一個地方是權威，其他地方用連結
3. **不過期**——寧可寫少，不要寫了不維護
4. **程式碼才是實作的真相**——文件寫的是 intent、constraint、state
5. **產生的檔案不手改**——腳本產生的索引、檔案地圖、擷取物，一律改腳本後重跑，檔頭寫明由誰產生；手改的內容下次重跑就無聲消失 <!-- icm:generated-not-edited -->
6. **不為了「文件完整」而建立文件**

最後一條是本 skill 的主要目的：目標是**少量文件 + 清楚責任 + 持續更新**，
而不是大量 Markdown + 大量重複 + 大量維護成本。

---

## 更好的落腳處往往不是文件

發現一個值得記下來的約束時，先問：**它能不能放進程式碼？**

| 內容 | 更好的家 |
|---|---|
| 「這個閾值為什麼是 0.30」 | 該常數的 docstring |
| 「這個函式的回傳型別不可更動」 | 該函式的 docstring |
| 「這兩張表的口徑不同，不可比較」 | 兩者的 model 註解 |
| 「這條測試在守什麼」 | 測試自己的 docstring |

跟著程式碼走的說明會隨程式碼一起被讀到、一起被改；
躺在文件裡的說明要等人來對照。**文件是最後手段，不是第一選擇。**

---

## 參考檔

| 檔案 | 什麼時候載入 |
|---|---|
| `references/personalization.md` | 步驟 0：問答、習慣檔接收、砍檔的代價、偏好檔格式 |
| `references/templates.md` | 實際開始寫檔時：六份文件＋AGENTS.md／CLAUDE.md 的完整範本 |
| `references/hook.md` | init／migrate／audit 最後一步：安裝或更新文件同步 hook |

不要照抄範本的章節標題——依專案實際情況調整，空章節比沒有更糟。
