const assert = require('node:assert/strict');
const { test } = require('node:test');
require('./viec-can-lam-table.js');
const D = require('./dashboard-v7-model.js');

const T = globalThis.InboxTable;
// Thứ tự việc của ba nhóm cột bảng Dọn chi tiết.
const KEYS = ['missing', 'removed', 'trips_new', 'trips_check', 'pending', 'baseline', 'commodity', 'transport', 'ps', 'text_diff'];

test('books: ca chung với bot hỏi đáp (tests/golden/viec-can-lam-so.json)', () => {
  const golden = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'golden', 'viec-can-lam-so.json'), 'utf8'));
  // Như menu (app-nav.js) và trang: sổ "Chưa phân loại" theo commodityKey của Tổng quan.
  const unsorted = golden.debt.customers.filter(row => D.commodityKey(row.commodity, row.transport_mode) === D.UNSORTED);
  assert.ok(golden.cases.length >= 1);
  for (const c of golden.cases) {
    const got = T.books(golden.inbox, golden.dashboard, unsorted)
      .map(b => ({ customer_id: b.customer_id, viec: Object.fromEntries(KEYS.filter(k => T.count(b, k)).map(k => [k, T.count(b, k)])) }));
    assert.deepEqual(got, c.expect, c.ten);
  }
});

// BAO-THIEU-PHI-01: chuyến có thể thiếu phí chỉ là chữ, không nút.
const F = require('./cong-no-format.js');
const paint = (missing_fees, extra = {}) => T.render({ state: 'ready', books: [], missing_fees, ...extra },
  { esc: F.esc, label: row => `Sổ ${row.customer_id}`, dashboard: { todo: {} }, unsorted: [], filter: '', open: null, year: '2026' });
const LINE = { customer_id: 7, container: 'MAUU1000501', date: '2026-12-20', fees: ['Bảo hiểm', 'Health + KĐ'] };

test('thiếu phí: một dòng mỗi chuyến, không nút, không báo "không còn việc"', () => {
  const html = paint({ unavailable: false, items: [LINE, { ...LINE, customer_id: null, date: '2025-12-31', fees: ['<b>'] }] });
  const list = html.match(/<ul class="missing-fees".*?<\/ul>/s)[0];
  assert.match(list, /<li><b>Thiếu Bảo hiểm, Health \+ KĐ<\/b><span>Sổ 7 · MAUU1000501 · 20\/12<\/span><\/li>/);
  assert.match(list, /<b>Thiếu &lt;b&gt;<\/b><span>Chưa có trong sổ nào · MAUU1000501 · 31\/12\/2025<\/span>/);
  assert.doesNotMatch(list, /<button|<a /);
  assert.doesNotMatch(html, /Hết việc|không còn việc/);
});

test('thiếu phí: không thiếu gì thì không hiện gì; không đọc được giấy thì nói', () => {
  for (const none of [undefined, { unavailable: false, items: [] }]) {
    const html = paint(none);
    assert.doesNotMatch(html, /missing-fees|giấy bảo hiểm/);
    assert.match(html, /Hôm nay không còn việc/);
  }
  assert.match(paint({ unavailable: true, items: [] }), /Chưa đọc được giấy bảo hiểm/);
  assert.doesNotMatch(paint({ unavailable: true, items: [] }, { refreshing: true }), /giấy bảo hiểm/);
});
