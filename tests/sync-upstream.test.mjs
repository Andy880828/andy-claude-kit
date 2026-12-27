import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  AGENTS,
  ICM_BORROWED,
  ICM_DESCRIPTION,
  ICM_DEST,
  UPSTREAMS,
  checkBorrowed,
  extractPassage,
  findIcmResidue,
  findResidue,
  fingerprint,
  parseArgs,
  parseSections,
  renderUpstreamFile,
  transformAgent,
  transformIcmDoc,
  transformIcmSkill,
  transformRule,
} from '../tools/sync-upstream.mjs';

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '../plugins/andy-init');
const RULES_DIR = path.join(PLUGIN, 'skills/setup/payload/rules');
const AGENTS_DIR = path.join(PLUGIN, 'agents');

const SAMPLE_RULE = `---
paths:
  - "**/*.py"
---
# Python Testing

> This file extends [common/testing.md](../common/testing.md) with Python specific content.

## Coverage

- Target 80%+ line coverage

## Agent Support

- **e2e-runner** - Playwright E2E testing specialist

## Reference

See skill: \`python-testing\` for detailed pytest patterns and fixtures.
`;

const SAMPLE_AGENT = `---
name: demo-reviewer
description: Demo.
tools: Read, Grep, Glob, Bash
model: sonnet
---

## Review

- Check things.

> **For React-specific review, prefer \`react-reviewer\` via \`/react-review\`.**

For detailed patterns, see \`skill: demo-patterns\`.
`;

test('transformRule：改寫 extends、刪 skill/agent 引用與衝突條目、清掉空標題', () => {
  const { text, notes } = transformRule(SAMPLE_RULE);
  assert.match(text, /^---\npaths:/, 'frontmatter 保留在最前面');
  assert.match(text, /本檔延伸 `~\/\.claude\/AGENTS\.md`/);
  assert.doesNotMatch(text, /## Agent Support|e2e-runner|See skill|80%|## Reference|## Coverage/);
  assert.deepEqual(findResidue(text), []);
  assert.equal(notes.length, 3);
});

test('transformAgent：frontmatter 保留、插入唯讀前言、刪 skill 與 react-reviewer 引用', () => {
  const { text } = transformAgent(SAMPLE_AGENT);
  assert.match(text, /^---\nname: demo-reviewer\n/);
  assert.match(text, /---\n\n> 本 agent 只負責審查與回報證據/);
  assert.doesNotMatch(text, /react-review|skill: demo-patterns/);
  assert.deepEqual(findResidue(text), []);
});

test('transformAgent：有 Write/Edit 或未宣告 tools 的 agent 一律拒絕', () => {
  assert.throws(() => transformAgent(SAMPLE_AGENT.replace('tools: Read, Grep, Glob, Bash', 'tools: Read, Write, Edit')), /不是唯讀/);
  assert.throws(() => transformAgent(SAMPLE_AGENT.replace('tools: Read, Grep, Glob, Bash\n', '')), /不是唯讀/);
});

test('findResidue：偵測得到漏網的依賴（正例）', () => {
  assert.ok(findResidue('See skill: `x`').length > 0);
  assert.ok(findResidue('see skills: `a` and `b`').length > 0);
  assert.ok(findResidue('- ECC skills: `a`').length > 0);
  assert.ok(findResidue('[x](../common/a.md)').length > 0);
  assert.ok(findResidue('prefer /react-review').length > 0);
});

function mdFiles(dir) {
  return fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.md'));
}

test('payload 內的 rules：非空、每個都有 paths frontmatter、無殘留依賴', () => {
  const files = mdFiles(RULES_DIR);
  assert.ok(files.length >= 20, `預期至少 20 個 rule 檔，實際 ${files.length}`); // 空跑防護
  for (const f of files) {
    const text = fs.readFileSync(path.join(RULES_DIR, f), 'utf8');
    assert.match(text, /^---\r?\npaths:/, `${f} 缺 paths frontmatter（說明檔不能放這裡，會被當成 rule 載入）`);
    assert.deepEqual(findResidue(text), [], `${f} 有殘留依賴`);
    assert.ok(!f.endsWith('hooks.md'), `${f} 不該被帶入`);
  }
});

test('plugin agents：正好是清單上的唯讀審查者、無殘留依賴、有本地前言', () => {
  const files = mdFiles(AGENTS_DIR).sort();
  assert.deepEqual(files, AGENTS.map((a) => `${a}.md`).sort()); // 也擋掉誤放的 README
  for (const f of files) {
    const text = fs.readFileSync(path.join(AGENTS_DIR, f), 'utf8');
    assert.match(text, /^tools: Read, Grep, Glob, Bash$/m, `${f} 工具不是唯讀`);
    assert.match(text, /不修改任何檔案/, `${f} 缺本地前言`);
    assert.deepEqual(findResidue(text), [], `${f} 有殘留依賴`);
  }
});

// ───────────────────────────── icm-architect ─────────────────────────────

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICM_DIR = path.join(PLUGIN, ICM_DEST);
const PROJECT_DOCS_DIR = path.join(PLUGIN, 'skills/project-docs');

const SAMPLE_ICM_SKILL = `---
name: icm-architect
description: Upstream description that triggers on "audit this folder".
license: MIT
---

# ICM Architect

## The invariants

2. **A small, stable entry file.** Under ~60 lines.
7. **Load only what the step needs.** Under about 8,000 tokens.

## The walk test

- Open the root.
- Follow a link.

## Guardrails

- Don't over-structure.
`;

test('transformIcmSkill：改寫 description、插入本地前言、本文原樣保留', () => {
  const { text } = transformIcmSkill(SAMPLE_ICM_SKILL);
  assert.match(text, /^---\nname: icm-architect\ndescription: Build or restructure an ICM/);
  assert.ok(text.includes(`description: ${ICM_DESCRIPTION}\nlicense: MIT\n---\n\n> **本地前言（andy-init）**`));
  assert.doesNotMatch(text, /Upstream description/);
  const body = SAMPLE_ICM_SKILL.slice(SAMPLE_ICM_SKILL.indexOf('# ICM Architect'));
  assert.ok(text.endsWith(body), '前言之後的本文不可被改動');
});

test('transformIcmSkill：CRLF 輸入正規化成 LF；沒有 frontmatter 或多行 description 直接拒絕', () => {
  assert.doesNotMatch(transformIcmSkill(SAMPLE_ICM_SKILL.replace(/\n/g, '\r\n')).text, /\r/);
  assert.throws(() => transformIcmSkill('# 沒有 frontmatter\n'), /缺少 frontmatter/);
  assert.throws(() => transformIcmSkill(SAMPLE_ICM_SKILL.replace('license: MIT', '  continued line')), /多行/);
  assert.throws(() => transformIcmSkill(SAMPLE_ICM_SKILL.replace(/description: .*\n/, '')), /沒有 description/);
});

test('ICM_DESCRIPTION：不加引號的 YAML 純量不可含「: 」或「 #」', () => {
  assert.doesNotMatch(ICM_DESCRIPTION, /: | #/);
});

test('transformIcmDoc：把 graphify 建議換成 CodeGraph 並留下紀錄；其他行不動', () => {
  const src = 'Keep this line.\nUse an AST tool (e.g. `graphify extract --code-only`).\nAnd this one.\n';
  const { text, notes } = transformIcmDoc(src);
  assert.match(text, /^Keep this line\.\n> 本地調整（andy-init）：.*CodeGraph.*\nAnd this one\.\n$/);
  assert.equal(notes.length, 1);
  assert.deepEqual(findIcmResidue(text), []);
  assert.ok(findIcmResidue(src).length > 0, '殘留偵測的正例');
  assert.deepEqual(transformIcmDoc('Nothing to change.\n'), { text: 'Nothing to change.\n', notes: [] });
});

test('extractPassage：startsWith 取單行、heading 取到下一個同級標題；找不到或不唯一回傳 null', () => {
  assert.equal(
    extractPassage(SAMPLE_ICM_SKILL, { startsWith: '2. **A small, stable entry file.**' }),
    '2. **A small, stable entry file.** Under ~60 lines.',
  );
  assert.equal(
    extractPassage(SAMPLE_ICM_SKILL, { heading: '## The walk test' }),
    '## The walk test\n\n- Open the root.\n- Follow a link.\n',
  );
  assert.equal(extractPassage(SAMPLE_ICM_SKILL, { startsWith: '99. **No such line**' }), null);
  assert.equal(extractPassage(SAMPLE_ICM_SKILL, { heading: '## No such heading' }), null);
  assert.equal(extractPassage(SAMPLE_ICM_SKILL + '2. **A small, stable entry file.** again\n', { startsWith: '2. **A small' }), null);
});

test('checkBorrowed：段落改了一個字就報 changed、段落消失報 missing，而且只報那一筆（探針）', () => {
  const borrowed = [
    { id: 'entry', file: 'SKILL.md', startsWith: '2. **A small, stable entry file.**' },
    { id: 'walk', file: 'SKILL.md', heading: '## The walk test' },
  ].map((b) => ({ ...b, fingerprint: fingerprint(extractPassage(SAMPLE_ICM_SKILL, b)) }));
  const status = (text) => Object.fromEntries(checkBorrowed(() => text, borrowed).map((r) => [r.id, r.status]));

  assert.deepEqual(status(SAMPLE_ICM_SKILL), { entry: 'ok', walk: 'ok' });
  assert.deepEqual(status(SAMPLE_ICM_SKILL.replace(/\n/g, '\r\n')), { entry: 'ok', walk: 'ok' }, '換行差異不算變動');
  assert.deepEqual(status(SAMPLE_ICM_SKILL.replace('~60 lines', '~80 lines')), { entry: 'changed', walk: 'ok' });
  assert.deepEqual(status(SAMPLE_ICM_SKILL.replace('- Follow a link.', '- Follow two links.')), { entry: 'ok', walk: 'changed' });
  assert.deepEqual(status(SAMPLE_ICM_SKILL.replace('## The walk test', '## The stroll test')), { entry: 'ok', walk: 'missing' });
  // Guardrails 在 walk test 段落之外，改它不該影響任何一筆
  assert.deepEqual(status(SAMPLE_ICM_SKILL.replace("Don't over-structure", 'Do over-structure')), { entry: 'ok', walk: 'ok' });
});

function allFiles(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join('/'))
    .sort();
}

test('plugin 內的 icm-architect：檔案齊全、有前言與窄化的 description、無殘留、全部 LF', () => {
  const files = allFiles(ICM_DIR);
  assert.ok(files.length >= 20, `預期至少 20 個檔，實際 ${files.length}`); // 空跑防護
  for (const must of ['SKILL.md', 'LICENSE', 'references/core.md', 'references/forms.md', 'references/system-map.md',
    'assets/templates/entry.md', 'assets/templates/stage-CONTEXT.md', 'scripts/links.py', 'scripts/index.py']) {
    assert.ok(files.includes(must), `缺 ${must}`);
  }
  assert.ok(!files.includes('README.md'), 'README.md 不該被帶入');
  const skill = fs.readFileSync(path.join(ICM_DIR, 'SKILL.md'), 'utf8');
  assert.ok(skill.includes(`description: ${ICM_DESCRIPTION}\n`), 'description 沒被改寫（或被手改過）');
  assert.match(skill, /本地前言（andy-init）/);
  assert.match(skill, /andy-init:project-docs/, '前言要把類型判斷指回 project-docs');
  for (const f of files) {
    const text = fs.readFileSync(path.join(ICM_DIR, f), 'utf8');
    assert.doesNotMatch(text, /\r/, `${f} 含 CRLF`);
    if (f.endsWith('.md')) assert.deepEqual(findIcmResidue(text), [], `${f} 有殘留依賴`);
  }
});

test('被借用的上游段落：plugin 內的 icm-architect 指紋與 ICM_BORROWED 一致', () => {
  assert.ok(ICM_BORROWED.length >= 7, '空跑防護：借用清單不該是空的');
  const results = checkBorrowed((rel) => fs.readFileSync(path.join(ICM_DIR, rel), 'utf8'));
  const bad = results.filter((r) => r.status !== 'ok').map((r) => `${r.id}: ${r.status}（實際 ${r.actual}）`);
  assert.deepEqual(bad, [], '上游段落變了：先檢查 project-docs 對應條目，再更新 ICM_BORROWED 的 fingerprint');
});

test('project-docs 的 icm 標記與 ICM_BORROWED 雙向一一對應（沒有死條目，也沒有無主標記）', () => {
  const marked = new Set();
  for (const f of allFiles(PROJECT_DOCS_DIR).filter((f) => f.endsWith('.md'))) {
    const text = fs.readFileSync(path.join(PROJECT_DOCS_DIR, f), 'utf8');
    for (const m of text.matchAll(/<!-- icm:([\w-]+) -->/g)) {
      assert.ok(!marked.has(m[1]), `標記 icm:${m[1]} 重複`);
      marked.add(m[1]);
    }
  }
  assert.deepEqual([...marked].sort(), ICM_BORROWED.map((b) => b.id).sort());
});

test('類型判斷只有一個決定點：判斷表在 project-docs，icm-architect 只指回去', () => {
  const projectDocs = fs.readFileSync(path.join(PROJECT_DOCS_DIR, 'SKILL.md'), 'utf8');
  assert.match(projectDocs, /^## 先判斷這個資料夾是哪一類$/m);
  assert.ok(projectDocs.indexOf('## 先判斷這個資料夾是哪一類') < projectDocs.indexOf('## 步驟 0'), '類型判斷要在步驟 0 之前');
  assert.match(projectDocs, /andy-init:icm-architect/);
  const icm = fs.readFileSync(path.join(ICM_DIR, 'SKILL.md'), 'utf8');
  assert.match(icm, /「先判斷這個資料夾是哪一類」/, '前言引用的標題要與 project-docs 的標題一致');
  assert.doesNotMatch(icm, /\| 順序 \| 看到什麼 \| 判定 \|/, '判斷表不該被抄進 icm-architect');
});

test('parseArgs：--only 與 --src <名稱>=<目錄>；未知上游與格式錯誤直接拒絕', () => {
  assert.deepEqual(parseArgs([]), { only: [], srcs: {} });
  assert.deepEqual(parseArgs(['--only', 'icm', '--src', 'icm=C:/tmp/a=b']), { only: ['icm'], srcs: { icm: 'C:/tmp/a=b' } });
  assert.throws(() => parseArgs(['--only', 'nope']), /未知的上游/);
  assert.throws(() => parseArgs(['--src', 'C:/tmp/ecc']), /<名稱>=<目錄>/);
  assert.throws(() => parseArgs(['--wat']), /未知參數/);
});

test('UPSTREAM.md：分段可來回轉換，只重寫一個上游時其他段落原樣保留', () => {
  const text = fs.readFileSync(path.join(REPO, 'tools/UPSTREAM.md'), 'utf8');
  const sections = parseSections(text);
  assert.deepEqual(Object.keys(sections).sort(), Object.keys(UPSTREAMS).sort(), '每個上游都要有段落');
  assert.equal(renderUpstreamFile(sections), text.replace(/\r\n/g, '\n'), '重新渲染應與現有檔案相同（檔案被手改過？）');
  const rewritten = parseSections(renderUpstreamFile({ ...sections, icm: '## icm-architect\n\n（改寫）' }));
  assert.equal(rewritten.ecc, sections.ecc);
  assert.equal(rewritten.icm, '## icm-architect\n\n（改寫）');
  assert.match(sections.icm, /\| commit \| `[0-9a-f]{40}` \|/);
  for (const b of ICM_BORROWED) assert.ok(sections.icm.includes(`\`${b.fingerprint}\``), `UPSTREAM.md 缺 ${b.id} 的指紋`);
});
