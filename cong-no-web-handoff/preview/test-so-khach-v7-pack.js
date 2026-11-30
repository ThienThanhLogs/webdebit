const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { build } = require('../../scripts/build-so-khach-pack.js');

const preview = __dirname;

test('gói Sổ khách khớp danh sách file và câu lệnh node --check', () => {
  const packed = build();
  const js = fs.readFileSync(path.join(preview, 'so-khach-v7-pack.js'), 'utf8');
  const css = fs.readFileSync(path.join(preview, 'so-khach-v7-pack.css'), 'utf8');
  assert.equal(js, packed.js, 'so-khach-v7-pack.js lệch nguồn. Chạy: node scripts/build-so-khach-pack.js');
  assert.equal(css, packed.css, 'so-khach-v7-pack.css lệch nguồn. Chạy: node scripts/build-so-khach-pack.js');
  const check = spawnSync(process.execPath, ['--check', path.join(preview, 'so-khach-v7-pack.js')], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
});
