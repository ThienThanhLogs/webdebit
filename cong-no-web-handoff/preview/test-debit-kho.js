const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('./so-khach-v7-model.js');
const v4 = require('./debit-note-v4.js');
const xlsx = require('./debit-note-v4-xlsx.js');
const config = require('../web/debit-note-config.default.json');

function ledger() {
  const trip = (id, origin, extra = {}) => ({ id, origin, month: '2026-11-01', status: 'confirmed',
    container: `TEST${id}`, event_date: '2026-11-02', unit_price_vnd: '100', amount_vnd: '110',
    fee_lines: [{ code: 'OTHER', amount_vnd: '10' }], ...extra });
  return {
    trips: [trip(1, ' Kho A '), trip(2, 'kho   a'), trip(3, 'Kho B'),
      trip(4, null, { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }),
      trip(5, 'Kho A', { container: '', unit_price_vnd: null, amount_vnd: '10', is_fee_only: true }),
      trip(6, 'Deleted', { deleted: true }), trip(7, 'Pending', { status: 'pending_review' }),
      trip(8, 'Other month', { month: '2026-10-01' })],
    legacy_rows: [
      { kind: 'trip', month: '2026-11-01', editable: true,
        display: { from: 'Old' }, current: { origin: 'Kho B', container: 'LEGACY1', unit_price_vnd: '30', counted_vnd: '30' } },
      { kind: 'trip', month: '2026-11-01', editable: false, source_total_vnd: '20',
        display: { from: 'Kho A', container: 'LEGACY2', unit_price: '20' } },
    ],
    adjustments: [{ month: '2026-11-01', amount_vnd: '-5', note: 'Shared' }],
    months: [{ month: '2026-11-01', prior_months_vnd: '200', charges_vnd: '395', received_vnd: '100', end_of_month_vnd: '495' }],
  };
}
const build = (data, origin = null, vat = null) => v4.fromLedger(data, '2026-11', { model, config, origin,
  form: { vat, accountStatus: true, book: 'A'.repeat(50) } });

test('Origin groups partition exported rows without duplication or mutation; current legacy origin wins', () => {
  const data = ledger(), before = structuredClone(data), all = build(data);
  assert.deepEqual(all.origins.map(item => item.value).sort(), ['', 'kho a', 'kho b']);
  const groups = all.origins.map(item => build(data, item.value));
  assert.equal(groups.reduce((total, doc) => total + doc.total.amount, 0n), all.total.amount);
  assert.equal(groups.reduce((total, doc) => total + doc.rows.length, 0), all.rows.length);
  assert.equal(build(data, ' KHO A ').total.amount, 250n);
  assert.equal(build(data, 'Kho B').total.amount, 140n);
  const unassigned = build(data, '');
  assert.equal(unassigned.total.amount, 5n);
  assert.equal(unassigned.rows[0].amount, null);
  assert.equal(unassigned.rows[1].amount, -5n);
  assert.ok(groups.every(doc => doc.showAccount === false));
  assert.equal(all.showAccount, true);
  assert.deepEqual(data, before);
  assert.ok(v4.checks(build(data, 'absent')).some(item => item.level === 'block'));
});

test('VAT stays per row, account stays hidden and warehouse filename survives long book names', () => {
  const data = ledger();
  for (const vat of ['price', 'row', 'book']) {
    const all = build(data, null, vat);
    assert.equal(all.origins.reduce((total, item) => total + build(data, item.value, vat).total.amount, 0n), all.total.amount);
    assert.equal(build(data, 'Kho A', vat).showAccount, false);
  }
  assert.notEqual(xlsx.baseName(build(data, 'Kho A')), xlsx.baseName(build(data, 'Kho B')));
  assert.match(xlsx.baseName(build(data, 'Kho A')), /Kho-A$/);
  assert.equal(build(data, 'Kho A').rows[0].no, 1);
});
