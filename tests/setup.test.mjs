import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  BLOCK_END,
  BLOCK_START,
  MANIFEST_NAME,
  apply,
  checkLsp,
  plan,
  upsertBlock,
} from '../plugins/andy-init/skills/setup/scripts/setup.mjs';

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'andy-init-'));
}

function run(root, opts = {}) {
  const result = plan({ root, ...opts });
  if (!opts.dryRun) apply(result, 'test');
  return result;
}

const kinds = (result, kind) => result.actions.filter((a) => a.kind === kind).map((a) => a.key);
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('首次安裝：建立 AGENTS.md、rules、CLAUDE.md 區塊、偏好檔、settings language', () => {
  const root = tmpRoot();
  const result = run(root);

  assert.ok(kinds(result, 'add').includes('AGENTS.md'));
  assert.match(read(root, 'AGENTS.md'), /AGENTS\.md` 是規則本體/);
  assert.ok(fs.existsSync(path.join(root, 'rules/python/coding-style.md')));
  assert.ok(!fs.existsSync(path.join(root, 'rules/README.md')), '說明檔不應被當成 rule 安裝');
  assert.match(read(root, 'CLAUDE.md'), /@~\/\.claude\/AGENTS\.md/);
  assert.ok(fs.existsSync(path.join(root, 'project-docs.preferences.md')));
  assert.equal(JSON.parse(read(root, 'settings.json')).language, '繁體中文');
  assert.ok(fs.existsSync(path.join(root, MANIFEST_NAME)));
});

test('重跑：全部未變更', () => {
  const root = tmpRoot();
  run(root);
  const second = run(root);
  const changed = second.actions.filter((a) => !['same', 'skip'].includes(a.kind));
  assert.deepEqual(changed, []);
});

test('手改過的受管檔會被跳過；--force 先備份再覆蓋', () => {
  const root = tmpRoot();
  run(root);
  fs.writeFileSync(path.join(root, 'AGENTS.md'), '我自己改的\n');

  const skipped = run(root);
  assert.ok(kinds(skipped, 'skip').includes('AGENTS.md'));
  assert.equal(read(root, 'AGENTS.md'), '我自己改的\n');

  run(root, { force: true });
  assert.match(read(root, 'AGENTS.md'), /工程習慣/);
  const backups = fs.readdirSync(root).filter((f) => f.startsWith('AGENTS.md.bak-'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(root, backups[0]), 'utf8'), '我自己改的\n');
});

test('既有但非 andy-init 建立的檔案（例如舊 ECC 的 AGENTS.md）不會被覆蓋', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'ECC 舊內容\n');
  const result = run(root);
  assert.ok(kinds(result, 'skip').includes('AGENTS.md'));
  assert.equal(read(root, 'AGENTS.md'), 'ECC 舊內容\n');
});

test('CLAUDE.md 區塊外的內容保留，且重跑不重複插入', () => {
  const root = tmpRoot();
  const codegraph = '<!-- CODEGRAPH_START -->\n## CodeGraph\n<!-- CODEGRAPH_END -->\n';
  fs.writeFileSync(path.join(root, 'CLAUDE.md'), codegraph);
  run(root);
  run(root);
  const text = read(root, 'CLAUDE.md');
  assert.ok(text.includes(codegraph));
  assert.equal(text.split(BLOCK_START).length - 1, 1);
});

test('upsertBlock：標記不成對時拒絕處理', () => {
  assert.throws(() => upsertBlock(`${BLOCK_START}\n殘缺\n`, 'x'), /不成對/);
  assert.equal(upsertBlock(`a\n${BLOCK_START}\nold\n${BLOCK_END}\nb\n`, 'new'), `a\n${BLOCK_START}\nnew\n${BLOCK_END}\nb\n`);
});

test('settings.json 不合法時整批不寫入', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'settings.json'), '{ 壞掉');
  const result = plan({ root });
  assert.ok(kinds(result, 'error').includes('settings.json'));
});

test('settings.json 既有設定保留，只改 language', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'settings.json'), JSON.stringify({ model: 'opus', language: 'English' }));
  run(root);
  assert.deepEqual(JSON.parse(read(root, 'settings.json')), { model: 'opus', language: '繁體中文' });
});

test('改動使用者既有的 CLAUDE.md、settings.json 前先備份', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'CLAUDE.md'), '我的全域規則\n');
  fs.writeFileSync(path.join(root, 'settings.json'), '{\n    "model": "opus"\n}');
  run(root);
  const baks = fs.readdirSync(root).filter((f) => f.includes('.bak-'));
  assert.ok(baks.some((f) => f.startsWith('CLAUDE.md.bak-')));
  assert.ok(baks.some((f) => f.startsWith('settings.json.bak-')));
  const claudeBak = baks.find((f) => f.startsWith('CLAUDE.md.bak-'));
  assert.equal(read(root, claudeBak), '我的全域規則\n');
});

test('manifest 缺 files 欄位也能處理', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, MANIFEST_NAME), '{}');
  assert.doesNotThrow(() => run(root));
});

test('兩次 --force 的備份不互相覆蓋', () => {
  const root = tmpRoot();
  run(root);
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'v1\n');
  run(root, { force: true });
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'v2\n');
  run(root, { force: true });
  const baks = fs.readdirSync(root).filter((f) => f.startsWith('AGENTS.md.bak-'));
  assert.equal(baks.length, 2);
});

test('偏好檔已存在就不覆蓋', () => {
  const root = tmpRoot();
  fs.writeFileSync(path.join(root, 'project-docs.preferences.md'), '我的偏好\n');
  run(root);
  assert.equal(read(root, 'project-docs.preferences.md'), '我的偏好\n');
});

test('dry-run 不寫任何檔', () => {
  const root = tmpRoot();
  const result = plan({ root });
  assert.ok(result.actions.some((a) => a.kind === 'add'));
  assert.deepEqual(fs.readdirSync(root), []);
});

test('payload 移除的受管檔：沒手改就刪除', () => {
  const root = tmpRoot();
  run(root);
  const stale = 'rules/python/old-rule.md';
  fs.writeFileSync(path.join(root, stale), 'old\n');
  const manifestPath = path.join(root, MANIFEST_NAME);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.files[stale] = crypto.createHash('sha256').update('old\n').digest('hex');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));

  const result = run(root);
  assert.ok(kinds(result, 'remove').includes(stale));
  assert.ok(!fs.existsSync(path.join(root, stale)));
});

test('rules 目錄裡非受管的 .md 會被列為警告', () => {
  const root = tmpRoot();
  fs.mkdirSync(path.join(root, 'rules/python'), { recursive: true });
  fs.writeFileSync(path.join(root, 'rules/python/hooks.md'), 'ECC 舊檔\n');
  const result = run(root);
  assert.ok(result.warnings.some((w) => w.includes('rules/python/hooks.md')));
});

// ---- LSP 選裝 ----

const REPO = path.resolve(import.meta.dirname, '..');
const REAL_PAYLOAD = path.join(REPO, 'plugins/andy-init/skills/setup/payload');

function lspFixture(installedIds) {
  const root = tmpRoot();
  const payload = tmpRoot();
  fs.mkdirSync(path.join(root, 'plugins'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'plugins/installed_plugins.json'),
    JSON.stringify({ plugins: Object.fromEntries(installedIds.map((id) => [id, []])) }),
  );
  fs.writeFileSync(
    path.join(payload, 'lsp.json'),
    JSON.stringify({
      marketplace: 'official',
      knownGaps: [],
      groups: [
        {
          id: 'stack',
          label: 'stack',
          items: [
            { plugin: 'a-lsp', binary: 'no-such-binary-a', install: { all: 'x' } },
            {
              plugin: 'b-lsp',
              marketplace: 'kit',
              binary: 'no-such-binary-b',
              install: { all: 'y' },
              replaces: ['old-lsp@official', 'never-installed@official'],
            },
          ],
        },
      ],
    }),
  );
  return checkLsp(root, payload).groups[0].items;
}

test('checkLsp：項目自帶 marketplace 時 id 與已裝判斷都用它，否則用預設', () => {
  const [a, b] = lspFixture(['a-lsp@official', 'b-lsp@kit']);
  assert.equal(a.id, 'a-lsp@official');
  assert.equal(b.id, 'b-lsp@kit');
  assert.equal(a.pluginInstalled, true);
  assert.equal(b.pluginInstalled, true);
  // 同名但裝在別的 marketplace 不算已裝
  const [, b2] = lspFixture(['b-lsp@official']);
  assert.equal(b2.pluginInstalled, false);
});

test('checkLsp：replacedInstalled 只列出真的還裝著的舊 plugin', () => {
  const [a, b] = lspFixture(['old-lsp@official']);
  assert.deepEqual(b.replacedInstalled, ['old-lsp@official']);
  assert.deepEqual(a.replacedInstalled, [], '沒寫 replaces 的項目是空陣列，不是 undefined');
  const [, none] = lspFixture([]);
  assert.deepEqual(none.replacedInstalled, []);
});

test('lsp.json：指向本 kit 的項目必須存在於 marketplace，且 binary 等於 plugin 的 lspServers.command', () => {
  const spec = JSON.parse(fs.readFileSync(path.join(REAL_PAYLOAD, 'lsp.json'), 'utf8'));
  const market = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin/marketplace.json'), 'utf8'));
  const own = spec.groups.flatMap((g) => g.items).filter((it) => it.marketplace === market.name);
  assert.ok(own.length > 0, '空跑防護：至少要有一個本 kit 提供的 LSP');
  for (const it of own) {
    const entry = market.plugins.find((p) => p.name === it.plugin);
    assert.ok(entry, `${it.plugin} 不在 marketplace.json`);
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO, entry.source, '.claude-plugin/plugin.json'), 'utf8'));
    const commands = Object.values(manifest.lspServers || {}).map((s) => s.command);
    assert.ok(commands.includes(it.binary), `${it.plugin}：lsp.json binary=${it.binary}，plugin 的 command=${commands}`);
  }
});

test('lsp.json：每種語言只有一個 LSP 項目（換 LSP 要取代，不是並列）', () => {
  const spec = JSON.parse(fs.readFileSync(path.join(REAL_PAYLOAD, 'lsp.json'), 'utf8'));
  const items = spec.groups.flatMap((g) => g.items);
  const python = items.filter((it) => /python/i.test(it.languages));
  assert.equal(python.length, 1, `Python LSP 項目：${python.map((i) => i.plugin)}`);
  const ids = items.map((it) => `${it.plugin}@${it.marketplace || spec.marketplace}`);
  for (const it of items) {
    for (const r of it.replaces || []) assert.ok(!ids.includes(r), `${r} 被取代卻仍在選單上`);
  }
});
