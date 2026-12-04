const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./viec-can-lam-table.js');
const D = require('./dashboard-v7-model.js');
const DC = require('./viec-can-lam-doi-chieu-model.js');

const T = globalThis.InboxTable;
// Thứ tự việc của ba nhóm cột bảng Dọn chi tiết.
const KEYS = ['receipts', 'prices', 'missing', 'removed', 'trips_new', 'trips_check', 'pending', 'baseline', 'commodity', 'transport', 'ps', 'text_diff'];

test('books và openIds: ca chung với bot hỏi đáp (tests/golden/viec-can-lam-so.json); số sổ menu bỏ sổ đã khớp Sheet', () => {
  const golden = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'golden', 'viec-can-lam-so.json'), 'utf8'));
  // Như menu (app-nav.js) và trang: sổ "Chưa phân loại" theo commodityKey của Tổng quan.
  const unsorted = golden.debt.customers.filter(row => D.commodityKey(row.commodity, row.transport_mode) === D.UNSORTED);
  assert.ok(golden.cases.length >= 2);
  for (const c of golden.cases) {
    const got = T.books(golden.inbox, golden.dashboard, unsorted, c.show_matched)
      .map(b => ({ customer_id: b.customer_id, viec: Object.fromEntries(KEYS.filter(k => T.count(b, k)).map(k => [k, T.count(b, k)])) }));
    assert.deepEqual(got, c.expect, c.ten);
  }
  assert.deepEqual([...DC.openIds(golden.inbox.reconcile)].sort((a, b) => a - b), golden.open_ids);
});
