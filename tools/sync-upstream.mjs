#!/usr/bin/env node
// 從上游擷取要發佈的內容，去除對上游環境的依賴後寫進 plugin。上游表在本檔的 UPSTREAMS：
//   ecc  語言 rules 與唯讀 reviewer agents
//   icm  icm-architect skill（ICM workspace 的方法、模板與 Python 腳本）
// 用法：node tools/sync-upstream.mjs [--only <名稱>]... [--src <名稱>=<已 clone 的目錄>]...
// 省略 --only 時全部同步；省略 --src 的上游會 git clone --depth 1 到暫存目錄。
// 擷取規則全部集中在本檔，不要手改產物。來源 commit 與逐項差異寫在 tools/UPSTREAM.md（不隨 plugin 發佈）。

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ───────────────────────────── ECC：rules 與 agents ─────────────────────────────

export const UPSTREAM_URL = 'https://github.com/affaan-m/ECC';
export const LANGS = ['python', 'typescript', 'golang', 'rust', 'vue', 'web'];
// 只帶唯讀審查者：審查者的價值在獨立——能改檔的審查者會順手修掉它該回報的問題。
// 與 AGENTS.md §13 的 subagent-mode 無關：即使選 implement，審查類子 agent 也一律唯讀。
export const AGENTS = [
  'python-reviewer',
  'typescript-reviewer',
  'go-reviewer',
  'rust-reviewer',
  'database-reviewer',
  'security-reviewer',
];
const READ_ONLY_TOOLS = new Set(['Read', 'Grep', 'Glob', 'Bash']);

// hooks.md 描述的是 ECC 的自動化 hook；不裝那些 hook 卻留著說明就是假旋鈕（AGENTS.md §6）。
export const SKIP_RULE_FILES = new Set(['hooks.md']);

const EXTENDS_LINE = /^> This file extends \[common\/[^\]]+\]\([^)]+\) with .*$/;
const EXTENDS_REPLACEMENT =
  '> 本檔延伸 `~/.claude/AGENTS.md`（跨專案通用規則）；兩者衝突時以 AGENTS.md 為準。';
const AGENT_PREAMBLE = [
  '> 本 agent 只負責審查與回報證據，**不修改任何檔案**；修正由主線執行並驗證。',
  '> 判斷標準以 `~/.claude/AGENTS.md` 與專案 `AGENTS.md` 為準，與本檔衝突時照它們。',
  '> 回報一律使用繁體中文。',
];

// 逐行刪除：指向 ECC skill / hook / 未帶入 agent 的引用，以及與 AGENTS.md 衝突的條目。
const DROP_LINES = [
  { re: /^See skill: .*$/, why: '指向 ECC skill' },
  { re: /\bsee `?skills?:/i, why: '指向 ECC skill' },
  { re: /^- ECC skills: .*$/, why: '指向 ECC skill' },
  { re: /^\d+\. Use ECC design\/frontend skills where relevant\.$/, why: '指向 ECC skill' },
  { re: /^- See hooks for automatic detection$/, why: '指向未安裝的 ECC hook' },
  { re: /^- Target 80%\+ line coverage$/, why: '覆蓋率硬指標與 AGENTS.md §1「證據優先於綠燈」衝突' },
  { re: /react-reviewer|\/react-review/, why: '指向未帶入的 react-reviewer agent' },
  { re: /does not yet ship a dedicated .* skill/, why: '指向 ECC skill' },
];

// 整段刪除（標題到下一個同級標題）：ECC agent 推薦。
const DROP_SECTIONS = [{ heading: /^## Agent Support\s*$/, why: '推薦 ECC agent' }];

// 殘留檢查：轉換後仍出現就視為擷取規則漏網，直接失敗而不是默默寫出。
export const RESIDUE_PATTERNS = [
  /See skill:/i,
  /\bskills?: `/i,
  /\bECC\b/,
  /\]\(\.\.\/common\//,
  /## Agent Support/,
  /react-review/,
  /e2e-runner|tdd-guide|code-reviewer|doc-updater/,
];

function dropSections(lines, notes) {
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const rule = DROP_SECTIONS.find((s) => s.heading.test(line));
    if (rule) {
      skipping = true;
      notes.push(`刪除段落「${line.trim()}」：${rule.why}`);
      continue;
    }
    if (skipping && /^#{1,2} /.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out;
}

// 刪完引用後可能留下空的「## Reference」之類標題，一併拿掉。
function dropEmptySections(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^## /.test(lines[i])) {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() === '') j++;
      if (j >= lines.length || /^#{1,2} /.test(lines[j])) {
        i = j - 1;
        continue;
      }
    }
    out.push(lines[i]);
  }
  return out;
}

function collapseBlankLines(lines) {
  const out = [];
  for (const line of lines) {
    if (line.trim() === '' && out.length && out[out.length - 1].trim() === '') continue;
    out.push(line);
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out;
}

function cleanLines(lines, notes) {
  lines = lines.map((line) => (EXTENDS_LINE.test(line) ? EXTENDS_REPLACEMENT : line));
  lines = lines.filter((line) => {
    const rule = DROP_LINES.find((d) => d.re.test(line));
    if (rule) notes.push(`刪除「${line.trim().slice(0, 90)}」：${rule.why}`);
    return !rule;
  });
  lines = dropSections(lines, notes);
  return collapseBlankLines(dropEmptySections(lines));
}

function splitLines(text) {
  return { eol: text.includes('\r\n') ? '\r\n' : '\n', lines: text.split(/\r?\n/) };
}

/** 轉換單一 rule 檔。回傳新內容與被移除項目的說明。 */
export function transformRule(text) {
  const notes = [];
  const { eol, lines } = splitLines(text);
  return { text: cleanLines(lines, notes).join(eol) + eol, notes };
}

/** 轉換單一 agent 檔：檢查唯讀、清引用、在 frontmatter 後插入本地前言。 */
export function transformAgent(text) {
  const notes = [];
  const { eol, lines } = splitLines(text);
  const end = lines.indexOf('---', 1);
  if (lines[0] !== '---' || end === -1) throw new Error('agent 缺少 frontmatter');

  const tools = (lines.slice(1, end).find((l) => l.startsWith('tools:')) || '')
    .replace('tools:', '').split(',').map((t) => t.trim()).filter(Boolean);
  const writable = tools.filter((t) => !READ_ONLY_TOOLS.has(t));
  if (!tools.length || writable.length) throw new Error(`agent 不是唯讀：tools=${tools.join(', ') || '（未宣告）'}`);

  const body = cleanLines(lines.slice(end + 1), notes);
  const out = [...lines.slice(0, end + 1), '', ...AGENT_PREAMBLE, ...body];
  return { text: out.join(eol) + eol, notes };
}

export function findResidue(text) {
  return RESIDUE_PATTERNS.filter((re) => re.test(text)).map((re) => re.source);
}

function recordEcc(rel, text, notes, notesByFile, failures) {
  const residue = findResidue(text);
  if (residue.length) failures.push(`${rel} 仍殘留：${residue.join(', ')}`);
  if (notes.length) notesByFile[rel] = notes;
}

function syncRules(src, dest, notesByFile, failures) {
  fs.rmSync(dest, { recursive: true, force: true });
  for (const lang of LANGS) {
    const srcDir = path.join(src, 'rules', lang);
    if (!fs.existsSync(srcDir)) {
      failures.push(`上游沒有 rules/${lang}`);
      continue;
    }
    fs.mkdirSync(path.join(dest, lang), { recursive: true });
    for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith('.md')).sort()) {
      if (SKIP_RULE_FILES.has(file)) continue;
      const { text, notes } = transformRule(fs.readFileSync(path.join(srcDir, file), 'utf8'));
      recordEcc(`rules/${lang}/${file}`, text, notes, notesByFile, failures);
      fs.writeFileSync(path.join(dest, lang, file), text);
    }
  }
}

function syncAgents(src, dest, notesByFile, failures) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const name of AGENTS) {
    const file = path.join(src, 'agents', `${name}.md`);
    if (!fs.existsSync(file)) {
      failures.push(`上游沒有 agents/${name}.md`);
      continue;
    }
    try {
      const { text, notes } = transformAgent(fs.readFileSync(file, 'utf8'));
      recordEcc(`agents/${name}.md`, text, notes, notesByFile, failures);
      fs.writeFileSync(path.join(dest, `${name}.md`), text);
    } catch (err) {
      failures.push(`agents/${name}.md：${err.message}`);
    }
  }
}

function syncEcc(src, pluginRoot, notesByFile, failures) {
  syncRules(src, path.join(pluginRoot, 'skills/setup/payload/rules'), notesByFile, failures);
  syncAgents(src, path.join(pluginRoot, 'agents'), notesByFile, failures);
  return {};
}

function notesTable(notesByFile) {
  return Object.entries(notesByFile)
    .flatMap(([file, notes]) => notes.map((n) => `| \`${file}\` | ${n} |`))
    .join('\n');
}

function renderEccSection({ sha, date, notesByFile }) {
  return `## ECC

| 項目 | 值 |
|---|---|
| 上游 | ${UPSTREAM_URL}（原 everything-claude-code，MIT License, Copyright (c) 2026 Affaan Mustafa） |
| commit | \`${sha}\` |
| 擷取日期 | ${date} |
| rules | ${LANGS.join('、')} → \`plugins/andy-init/skills/setup/payload/rules/\`（由 setup 裝到 \`~/.claude/rules/\`） |
| agents | ${AGENTS.join('、')} → \`plugins/andy-init/agents/\`（plugin 直接載入） |

### 與上游的差異

- rules 不帶 \`common/\`：通用層由 \`~/.claude/AGENTS.md\` 擔任；不帶 \`hooks.md\`：描述的是未安裝的 ECC hook。
- rules 保留 \`paths:\` frontmatter，只有碰到對應副檔名時才載入。
- agents 只收唯讀工具（${[...READ_ONLY_TOOLS].join('、')}）的審查者；有 Write/Edit 的一律不帶。
- agents 在 frontmatter 後加上本地前言：只審查不動手、以 AGENTS.md 為準、繁體中文回報。
- 逐項移除：

| 檔案 | 移除內容與原因 |
|---|---|
${notesTable(notesByFile)}`;
}

// ───────────────────────────── icm-architect：ICM workspace skill ─────────────────────────────

export const ICM_URL = 'https://github.com/RinDig/icm-architect';
export const ICM_DEST = 'skills/icm-architect';
// 只帶這些；README.md 是其他 agent 的安裝說明，不帶。
const ICM_COPY = ['SKILL.md', 'LICENSE', 'references', 'assets/templates', 'scripts'];

// 上游的 description 聽到「audit this folder」之類就觸發，會與 project-docs 搶同一句話。
// 類型判斷的唯一決定點在 project-docs，所以這裡窄化成「明講 ICM／System map，或由 project-docs 轉入」。
// 純量不加引號：內容不可出現「: 」或「 #」，否則 YAML 會解析錯。
export const ICM_DESCRIPTION =
  'Build or restructure an ICM (Interpretable Context Methodology) workspace, where folder structure is the agent architecture. ' +
  'Use only when the user explicitly says ICM ("ICM this", "make this an ICM", 做成 ICM workspace), ' +
  'explicitly asks for a System map or impact map of a folder ("map this repo", "what would a change hit", 做影響地圖), ' +
  'or when andy-init:project-docs has classified the target folder as 知識類 and hands over. ' +
  'For a vague 整理這個資料夾／整理文件／建立文件 request, use andy-init:project-docs first — it decides the folder type.';

const ICM_PREAMBLE = [
  '> **本地前言（andy-init）**——以下英文原文自上游機械擷取，不要手改；本前言與原文衝突時照本前言。',
  '>',
  '> - **先判斷資料夾類型，判準只有一份**：在 `andy-init:project-docs` 的「先判斷這個資料夾是哪一類」。尚未判斷就被叫到時，先照那張表判完再往下。',
  '> - **知識類資料夾**：整個資料夾是 ICM 場域，照本檔做。場域內的 `AGENTS.md` 是路由檔、根目錄會有 `CONTEXT.md`——這是 `~/.claude/AGENTS.md` §10 寫明的例外；其餘全域規則（證據、資料誠實、不可逆操作先盤點並二次確認）照舊。不安裝 docs-sync hook：它把子資料夾裡的 `.md` 當成程式變更，每輪都會誤擋。',
  '> - **CODE 類資料夾**：文件骨幹歸 `andy-init:project-docs`，不要在這裡建 ICM workspace。只有使用者明講要 System map（「map 這個 repo」「做影響地圖」「改這個會打到什麼」）時才用本檔，而且固定落在 `docs/map/`：`docs/map/` 以內照 ICM，以外照 §10，根目錄 `AGENTS.md` 只加一列路由。',
  '> - **System map 的盤點草稿用 CodeGraph**（repo 有 `.codegraph/` 時）。它給機械的邊；卡片只記機器看不到的東西，不重抄 call path。',
  '> - **腳本是 Python 標準函式庫**，照原文複製進 workspace 的 `_tools/`。沒有 Python 就照 walk test 人工走連結，並說明沒跑腳本；`viz.html` 要連網從 CDN 載入函式庫才看得到。',
  '> - **語言**：結構檔名（`AGENTS.md`、`CONTEXT.md`、`_templates/`…）照原文；你寫進 workspace 的內容與對使用者的回報用繁體中文。',
];

// 逐行改寫：指向未安裝工具的建議換成本機已有的對應物。
const ICM_REPLACE_LINES = [
  {
    re: /graphify/i,
    to:
      '> 本地調整（andy-init）：code 為主的 tree 用 CodeGraph 起草盤點——repo 有 `.codegraph/` 時跑 `codegraph explore "<symbol 或問題>"`；' +
      '沒有就略過，要不要建索引是使用者的決定。它回傳的 call path 與影響範圍可以當引用與 Hits 的草稿，但每一條都要對照原始碼確認後才寫進卡片，' +
      '不要把它的輸出整段貼進卡片。卡片只記機器看不到的：為什麼長這樣、live／leftover／ghost、tree 外的 consumer、人工確認過的 Does not hit。',
    why: '上游建議的 graphify 未安裝，改用本機已有的 CodeGraph',
  },
];

export const ICM_RESIDUE_PATTERNS = [/graphify/i];

// project-docs 用繁中手寫借了這些上游段落的概念（不在機械擷取範圍內）。
// 每筆的 id 對應 project-docs 內的 `<!-- icm:<id> -->` 標記；上游段落一變，同步就會紅在這裡。
// 處理方式：讀上游的新段落 → 檢查 project-docs 對應條目要不要跟著改 → 才把 fingerprint 換成訊息裡的新值。
export const ICM_BORROWED = [
  {
    id: 'external-consumers',
    file: 'SKILL.md',
    startsWith: '**4. Find what points at each file before proposing a move.**',
    fingerprint: 'd7f48a0a08a30084',
    usedBy: '遷移的第一步：repo 外的 consumer 要問擁有者',
  },
  {
    id: 'case-fold-copy-verify',
    file: 'SKILL.md',
    startsWith: '**6. Migrate: copy, verify, then remove.**',
    fingerprint: 'f9a53d677e7e5dc4',
    usedBy: '遷移程序：大小寫碰撞檢查、先複製驗證再刪',
  },
  {
    id: 'walk-test',
    file: 'SKILL.md',
    heading: '## The walk test',
    fingerprint: '81abf8143f2bf6da',
    usedBy: '驗收：冷啟動走查',
  },
  {
    id: 'small-entry',
    file: 'SKILL.md',
    startsWith: '2. **A small, stable entry file.**',
    fingerprint: '727c2b5c5f40a882',
    usedBy: 'AGENTS.md 的指路部分只指路',
  },
  {
    id: 'check-per-doc',
    file: 'SKILL.md',
    startsWith: '6. **Every step ends at a check**',
    fingerprint: 'f92a6775332e1221',
    usedBy: '更新時機表的「怎麼確認沒過期」一欄',
  },
  {
    id: 'load-budget',
    file: 'SKILL.md',
    startsWith: '7. **Load only what the step needs.**',
    fingerprint: '590724b9ff87f070',
    usedBy: '驗收：開工必讀的大小上限',
  },
  {
    id: 'generated-not-edited',
    file: 'SKILL.md',
    startsWith: '9. **Status lives on disk:**',
    fingerprint: '84e2d776095d2a05',
    usedBy: '品質判準：產生的檔案不手改',
  },
];

function toLf(text) {
  return text.replace(/\r\n/g, '\n');
}

/** 轉換 icm-architect 的 SKILL.md：改寫 description、在 frontmatter 後插入本地前言；本文不動。 */
export function transformIcmSkill(text) {
  const lines = toLf(text).split('\n');
  const end = lines.indexOf('---', 1);
  if (lines[0] !== '---' || end === -1) throw new Error('SKILL.md 缺少 frontmatter');
  const at = lines.findIndex((l, i) => i > 0 && i < end && l.startsWith('description:'));
  if (at === -1) throw new Error('SKILL.md 的 frontmatter 沒有 description');
  // 多行 description（下一行不是新的 key）只換第一行會留下半截舊內容，直接拒絕。
  if (at + 1 < end && !/^[A-Za-z][\w-]*:/.test(lines[at + 1])) throw new Error('SKILL.md 的 description 是多行，擷取規則需要更新');
  if (/: | #/.test(ICM_DESCRIPTION)) throw new Error('ICM_DESCRIPTION 含「: 」或「 #」，YAML 會解析錯');

  const frontmatter = lines.slice(0, end + 1);
  frontmatter[at] = `description: ${ICM_DESCRIPTION}`;
  const body = lines.slice(end + 1);
  while (body.length && body[0].trim() === '') body.shift();
  return { text: [...frontmatter, '', ...ICM_PREAMBLE, '', ...body].join('\n'), notes: [] };
}

/** 轉換 icm-architect 的其他 .md：只做逐行改寫，其餘不動。 */
export function transformIcmDoc(text) {
  const notes = [];
  const lines = toLf(text).split('\n').map((line) => {
    const rule = ICM_REPLACE_LINES.find((r) => r.re.test(line));
    if (!rule) return line;
    notes.push(`改寫「${line.trim().slice(0, 90)}」：${rule.why}`);
    return rule.to;
  });
  return { text: lines.join('\n'), notes };
}

export function findIcmResidue(text) {
  return ICM_RESIDUE_PATTERNS.filter((re) => re.test(text)).map((re) => re.source);
}

/** 取出被借用的段落：startsWith 取那一行；heading 取該標題到下一個同級或更高級標題之前。找不到回傳 null。 */
export function extractPassage(text, spec) {
  const lines = toLf(text).split('\n');
  if (spec.startsWith) {
    const hit = lines.filter((l) => l.startsWith(spec.startsWith));
    return hit.length === 1 ? hit[0] : null; // 0 筆是被移除，多筆是定位不再唯一——兩者都要人看
  }
  const start = lines.indexOf(spec.heading);
  if (start === -1) return null;
  const level = spec.heading.match(/^#+/)[0].length;
  let stop = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^(#+) /);
    if (m && m[1].length <= level) {
      stop = i;
      break;
    }
  }
  return lines.slice(start, stop).join('\n');
}

export function fingerprint(passage) {
  const normalized = toLf(passage).split('\n').map((l) => l.trimEnd()).join('\n').trim();
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

/** 逐筆比對被借用段落的指紋。readFile(rel) 回傳該檔內容。 */
export function checkBorrowed(readFile, borrowed = ICM_BORROWED) {
  return borrowed.map((b) => {
    const passage = extractPassage(readFile(b.file), b);
    if (passage === null) return { ...b, status: 'missing', actual: null };
    const actual = fingerprint(passage);
    return { ...b, status: actual === b.fingerprint ? 'ok' : 'changed', actual };
  });
}

function walkFiles(dir, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walkFiles(path.join(dir, entry.name), childRel));
    else if (entry.isFile()) out.push(childRel);
    else throw new Error(`${childRel} 不是一般檔案（symlink 之類），不帶`);
  }
  return out;
}

function syncIcm(src, pluginRoot, notesByFile, failures) {
  const dest = path.join(pluginRoot, ICM_DEST);
  const files = [];
  for (const entry of ICM_COPY) {
    const full = path.join(src, entry);
    if (!fs.existsSync(full)) {
      failures.push(`上游沒有 ${entry}`);
      continue;
    }
    const listed = fs.lstatSync(full).isDirectory() ? walkFiles(full, entry) : [entry];
    if (!listed.length) failures.push(`上游的 ${entry} 是空的`);
    files.push(...listed);
  }
  if (failures.length) return { files: [] }; // 來源不完整就不動現有產物，避免半套寫入

  const outputs = new Map();
  for (const rel of files) {
    const raw = fs.readFileSync(path.join(src, rel));
    if (raw.includes(0)) {
      failures.push(`${rel} 不是文字檔，擷取規則需要更新`);
      continue;
    }
    try {
      // 換行一律正規化成 LF：clone 下來的換行取決於各電腦的 core.autocrlf，不固定的話產物每台都不同。
      let result = { text: toLf(raw.toString('utf8')), notes: [] };
      if (rel === 'SKILL.md') result = transformIcmSkill(result.text);
      else if (rel.endsWith('.md')) result = transformIcmDoc(result.text);
      if (rel.endsWith('.md')) {
        const residue = findIcmResidue(result.text);
        if (residue.length) failures.push(`${rel} 仍殘留：${residue.join(', ')}`);
      }
      if (result.notes.length) notesByFile[rel] = result.notes;
      outputs.set(rel, result.text);
    } catch (err) {
      failures.push(`${rel}：${err.message}`);
    }
  }
  if (!outputs.has('SKILL.md')) return { files: [] };

  fs.rmSync(dest, { recursive: true, force: true });
  for (const [rel, text] of outputs) {
    fs.mkdirSync(path.dirname(path.join(dest, rel)), { recursive: true });
    fs.writeFileSync(path.join(dest, rel), text);
  }

  const borrowed = checkBorrowed((rel) => outputs.get(rel) ?? '');
  for (const b of borrowed) {
    if (b.status === 'missing') {
      failures.push(`被 project-docs 借用的段落 ${b.id} 在上游 ${b.file} 找不到（或不再唯一）：檢查 project-docs「${b.usedBy}」，再更新 ICM_BORROWED 的定位`);
    } else if (b.status === 'changed') {
      failures.push(`被 project-docs 借用的段落 ${b.id} 已變動（${b.fingerprint} → ${b.actual}）：讀 ${b.file} 的新內容、檢查 project-docs「${b.usedBy}」要不要跟著改，再把 ICM_BORROWED 的 fingerprint 改成 ${b.actual}`);
    }
  }
  return { files: [...outputs.keys()], borrowed };
}

function renderIcmSection({ sha, date, notesByFile, files = [], borrowed = [] }) {
  const borrowedRows = borrowed
    .map((b) => `| \`${b.id}\` | \`${b.file}\`：${(b.startsWith || b.heading).replace(/\|/g, '\\|')} | \`${b.actual ?? '找不到'}\` | ${b.usedBy} |`)
    .join('\n');
  return `## icm-architect

| 項目 | 值 |
|---|---|
| 上游 | ${ICM_URL}（MIT License；授權全文隨 skill 帶入 \`LICENSE\`） |
| commit | \`${sha}\` |
| 擷取日期 | ${date} |
| skill | ${ICM_COPY.join('、')}（共 ${files.length} 檔）→ \`plugins/andy-init/${ICM_DEST}/\`（plugin 直接載入為 \`andy-init:icm-architect\`） |

### 與上游的差異

- 不帶 \`README.md\`：內容是其他 agent 的安裝說明。
- \`SKILL.md\` 的 frontmatter \`description\` 改寫：只在明講 ICM／System map 或由 project-docs 轉入時觸發，模糊的「整理資料夾」先進 project-docs（類型判斷的唯一決定點）。
- \`SKILL.md\` 在 frontmatter 後加上本地前言：類型判斷指回 project-docs、知識類與 CODE 類的場域分界、System map 固定落在 \`docs/map/\`、盤點草稿用 CodeGraph、繁體中文。本文保留英文原文不動。
- references、模板與 Python 腳本內容不動，只把換行正規化成 LF。腳本只用 Python 標準函式庫，由 skill 複製進 workspace 的 \`_tools/\` 執行，不是本 repo 自己執行的腳本。
- 逐項改寫：

| 檔案 | 改寫內容與原因 |
|---|---|
${notesTable(notesByFile)}

### 被 project-docs 借用的段落

project-docs 用繁中手寫借了下列段落的概念（對應檔內的 \`<!-- icm:<id> -->\` 標記）。指紋記在腳本的 \`ICM_BORROWED\`；上游段落變動時同步會失敗並指出是哪一筆。

| id | 上游位置 | 指紋 | project-docs 的對應條目 |
|---|---|---|---|
${borrowedRows}`;
}

// ───────────────────────────── 共用：上游表、UPSTREAM.md、CLI ─────────────────────────────

export const UPSTREAMS = {
  ecc: { url: UPSTREAM_URL, sync: syncEcc, render: renderEccSection },
  icm: { url: ICM_URL, sync: syncIcm, render: renderIcmSection },
};

const UPSTREAM_HEADER = `# 上游擷取紀錄

> 由 \`tools/sync-upstream.mjs\` 產生，**不要手改**；要調整擷取方式就改那支腳本後重跑。`;

/** 把 UPSTREAM.md 切成各上游的段落（以 <!-- upstream:名稱 --> 標記為界）。 */
export function parseSections(text) {
  const sections = {};
  const re = /<!-- upstream:([\w-]+) -->\n([\s\S]*?)\n<!-- \/upstream:\1 -->/g;
  for (const m of toLf(text).matchAll(re)) sections[m[1]] = m[2];
  return sections;
}

export function renderUpstreamFile(sections) {
  const parts = Object.keys(UPSTREAMS)
    .filter((name) => sections[name] !== undefined)
    .map((name) => `<!-- upstream:${name} -->\n${sections[name]}\n<!-- /upstream:${name} -->`);
  return [UPSTREAM_HEADER, ...parts].join('\n\n') + '\n';
}

// 同一個 commit 重跑時沿用原本的擷取日期，否則每次重跑都會製造一行無意義的 diff。
function pinnedDate(section, sha) {
  if (!section || !section.includes(`| commit | \`${sha}\` |`)) return null;
  const m = section.match(/^\| 擷取日期 \| (\d{4}-\d{2}-\d{2}) \|$/m);
  return m ? m[1] : null;
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

export function parseArgs(argv) {
  const args = { only: [], srcs: {} };
  const known = (name) => {
    if (!UPSTREAMS[name]) throw new Error(`未知的上游：${name}（可用：${Object.keys(UPSTREAMS).join('、')}）`);
    return name;
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') args.only.push(known(argv[++i]));
    else if (argv[i] === '--src') {
      const value = argv[++i] || '';
      const eq = value.indexOf('=');
      if (eq <= 0) throw new Error(`--src 要寫成 <名稱>=<目錄>，收到：${value}`);
      args.srcs[known(value.slice(0, eq))] = value.slice(eq + 1);
    } else throw new Error(`未知參數：${argv[i]}`);
  }
  return args;
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pluginRoot = path.join(repoRoot, 'plugins/andy-init');
  const upstreamFile = path.join(repoRoot, 'tools/UPSTREAM.md');
  const { only, srcs } = parseArgs(process.argv.slice(2));
  const names = only.length ? only : Object.keys(UPSTREAMS);

  const sections = fs.existsSync(upstreamFile) ? parseSections(fs.readFileSync(upstreamFile, 'utf8')) : {};
  const failures = [];
  const synced = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-upstream-'));

  try {
    for (const name of names) {
      const upstream = UPSTREAMS[name];
      let src = srcs[name];
      if (!src) {
        src = path.join(tmp, name);
        console.log(`clone ${upstream.url} → ${src}`);
        execFileSync('git', ['clone', '--depth', '1', '-q', upstream.url, src], { stdio: 'inherit' });
      }
      const sha = git(['rev-parse', 'HEAD'], src);
      const notesByFile = {};
      const own = [];
      const extra = upstream.sync(src, pluginRoot, notesByFile, own);
      failures.push(...own.map((f) => `[${name}] ${f}`));
      const date = pinnedDate(sections[name], sha) || new Date().toISOString().slice(0, 10);
      sections[name] = upstream.render({ sha, date, notesByFile, ...extra });
      synced.push(`${name} ${sha.slice(0, 7)}`);
    }
    // 這次沒同步的上游沿用原本的段落；連段落都沒有就說出來，不要無聲地少一段。
    for (const name of Object.keys(UPSTREAMS)) {
      if (sections[name] === undefined) failures.push(`[${name}] tools/UPSTREAM.md 沒有這個上游的段落，請連它一起同步`);
    }
    fs.writeFileSync(upstreamFile, renderUpstreamFile(sections));

    if (failures.length) {
      console.error('擷取失敗：\n' + failures.map((f) => `  - ${f}`).join('\n'));
      process.exitCode = 1;
      return;
    }
    console.log(`已同步上游：${synced.join('、')}`);
    try {
      console.log(git(['status', '--short', '--', 'plugins', 'tools/UPSTREAM.md'], repoRoot) || '（與目前版本相同）');
    } catch {
      // 不在 git repo 裡時略過差異摘要
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function isEntryPoint() {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  try {
    main();
  } catch (err) {
    console.error(err.stack || String(err));
    process.exitCode = 1;
  }
}
