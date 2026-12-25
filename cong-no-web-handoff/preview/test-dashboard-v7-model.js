const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('./dashboard-v7-model.js');
const F = require('./cong-no-format.js');

// Số liệu giả tính đến 29/10/2026: nợ T10 chưa đến hạn, nợ T9 đến hạn 31/10, nợ T8 trở về trước là quá hạn.
const AS_OF = '2026-10-29';
const rule = { due_after_months: 1, long_overdue_months: 3, no_pay_days: 60, no_trip_days: 90, active_trip_days: 30 };
const add = values => values.reduce((sum, value) => sum + BigInt(value), 0n);
const customer = (id, name, months, extra = {}) => {
  const tiers = [0n, 0n, 0n, 0n, 0n];
  for (const [month, value] of Object.entries(months)) tiers[M.tierOfMonth(`${month}-01`, AS_OF, rule)] += BigInt(value);
  return { customer_id: id, name, commodity: null, transport_mode: null, outstanding_vnd: String(add(tiers)), tiers_vnd: tiers.map(String),
    overdue_vnd: String(add(tiers.slice(2))), long_overdue_vnd: String(add(tiers.slice(3))), oldest_open_month: null, last_receipt_date: null,
    last_receipt_exact: null, pay_days: null, last_trip_date: null, last_trip_exact: null, trip_days: null, risk: 'ok',
    months: Object.entries(months).map(([month, value]) => ({ month: `${month}-01`, outstanding_vnd: String(value) })), ...extra };
};
// Tổng, nhóm hạn trả và summary cộng từ chính danh sách khách, như máy chủ.
const debtOf = (customers, extra = {}) => ({
  as_of: AS_OF, month: '2026-10-01', rule, receivable_vnd: String(add(customers.map(item => item.outstanding_vnd))),
  due_tiers: M.TIERS.map((tier, i) => ({ tier, receivable_vnd: String(add(customers.map(item => item.tiers_vnd[i]))) })),
  summary: { overdue_vnd: String(add(customers.map(item => item.overdue_vnd))) }, this_month: { month: '2026-10-01', charges_vnd: '0', received_vnd: '0', customers: [] },
  customers, ...extra });
const people = [
  customer(1, 'Khách A', { '2025-08': 100, '2026-08': 200, '2026-10': 100 }, { commodity: 'Sầu riêng', transport_mode: 'CANG', trip_days: 2, pay_days: 14 }),
  customer(2, 'Khách B', { '2026-05': 400 }, { commodity: 'Chuối', trip_days: 212, pay_days: 210 }),
  customer(3, 'Khách C', { '2026-08': 400, '2026-09': 100 }, { commodity: 'Sầu riêng', trip_days: 90, pay_days: 29 }),
  customer(4, 'Khách D', { '2026-09': 100, '2026-10': 200 }, { commodity: 'Mít' }),
];
const debt = debtOf(people);
const rows = M.debtors(debt), coms = M.commodities(rows);
// 12 tháng tới T10/2026; phát sinh mỗi tháng 1.000.
const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 10)).map(month => ({ month, charges_vnd: '1000', received_vnd: '0' }));

test('hạn trả: tierOfMonth khớp quy tắc máy chủ (hạn cuối tháng sau); stateOfMonth gộp thành ba mức; dueDay là ngày cuối tháng', () => {
  assert.deepEqual(['2026-10-01', '2026-09-01', '2026-08-01', '2026-07-01', '2026-06-01', '2026-03-01', '2026-02-01', '2025-12-01']
    .map(month => M.tierOfMonth(month, AS_OF, rule)), [0, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(M.tierOfMonth('2026-11-01', AS_OF, rule), 0);
  assert.deepEqual(['2026-10-01', '2026-09-01', '2026-08-01', '2025-12-01'].map(month => M.stateOfMonth(month, AS_OF, rule)), ['next', 'due', 'late', 'late']);
  assert.deepEqual([M.dueDay(AS_OF), M.dueDay('2026-02-03'), M.dueDay('2028-02-03')], ['31/10', '28/2', '29/2']);
  assert.deepEqual([M.monthTag('2026-09-01', AS_OF), M.monthTag('2025-09-01', AS_OF)], ['T9', 'T9/2025']);
});

test('debtors: tiền là BigInt, phần đến hạn và nợ từng tháng của từng khách; ngừng đi hàng là quá 90 ngày không có chuyến hoặc chưa có chuyến', () => {
  assert.deepEqual(rows.map(row => [row.id, row.total, row.overdue, row.due, row.com, row.stopped]), [
    [1, 400n, 300n, 0n, 'Sầu riêng cảng', false], [2, 400n, 400n, 0n, 'Chuối', true],
    [3, 500n, 400n, 100n, M.UNSORTED, false], [4, 300n, 0n, 100n, 'Mít', true]]);
  assert.equal(rows[0].months.get('2025-08'), 100n);
  assert.equal(M.commodityKey('Sầu riêng', 'BỘ'), 'Sầu riêng bộ');
  assert.equal(M.commodityKey('Sầu riêng', null), M.UNSORTED);
});

test('totalsMatch: tổng, nợ quá hạn và cả năm nhóm hạn trả phải bằng máy chủ; lệch một đồng là false', () => {
  assert.equal(M.totalsMatch(rows, debt), true);
  assert.equal(M.totalsMatch(rows, { ...debt, receivable_vnd: '1601' }), false);
  assert.equal(M.totalsMatch(rows, { ...debt, summary: { overdue_vnd: '1101' } }), false);
  assert.equal(M.totalsMatch(rows, { ...debt, due_tiers: debt.due_tiers.map(item => (item.tier === 'late_3_6' ? { ...item, receivable_vnd: '399' } : item)) }), false);
});

test('commodities: dưới 1% gộp "Khác" có tên từng mặt hàng, "Chưa phân loại" cuối, nhiều tiền trước', () => {
  assert.deepEqual(coms.map(item => item.key), ['Chuối', 'Sầu riêng cảng', 'Mít', M.UNSORTED]);
  const big = M.debtors(debtOf([...people, customer(5, 'Khách E', { '2026-10': 98400 }, { commodity: 'Dừa' })]));
  const list = M.commodities(big);
  assert.deepEqual(list.map(item => [item.key, item.count, item.total]), [['Dừa', 1, 98400n], [M.OTHER, 3, 1100n], [M.UNSORTED, 1, 500n]]);
  assert.deepEqual(list[1].members, ['Chuối', 'Mít', 'Sầu riêng · cảng']);
  assert.deepEqual(list[0].members, []);
});

// Bot hỏi đáp (tools/zalo_bot/mat_hang.py) tính cùng các nhóm này. Bot còn đòi ba mức rủi ro khớp summary; trang bỏ mức rủi ro từ DASH-11
// nên ca đó chỉ thử ở phía bot.
test('commodities: ca chung với bot hỏi đáp (tests/golden/tong-quan-mat-hang.json, luật ARCH-03); trang không vẽ khối thì null', () => {
  const golden = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'golden', 'tong-quan-mat-hang.json'), 'utf8'));
  const cases = golden.cases.filter(item => !/chip/.test(item.ten) || item.expect);
  assert.equal(cases.length, golden.cases.length - 1);
  for (const item of cases) {
    const body = { ...golden.debt, ...item.sua };
    let groups = null;
    try {   // như dashboard-v7.js: tiền sai khuôn thì không có dòng; tổng lệch thì không vẽ khối
      const list = M.debtors(body);
      if (M.totalsMatch(list, body)) groups = M.commodities(list).map(group => ({ mat_hang: group.key, so_khach: group.count, con_phai_thu_vnd: String(group.total),
        qua_han_vnd: String(group.late), gom: group.members }));
    } catch { groups = null; }
    assert.deepEqual(groups, item.expect, item.ten);
  }
});

test('scope, totals, comView: lọc chéo mặt hàng và còn/ngừng đi hàng; khối đang vẽ bỏ chiều của chính nó', () => {
  const ids = (filter, skip) => M.scope(rows, filter, skip).map(row => row.id);
  assert.deepEqual([ids({}), ids({ ship: 'con' }), ids({ ship: 'ngung' }), ids({ ship: 'ngung', com: 'Mít' })], [[1, 2, 3, 4], [1, 3], [2, 4], [4]]);
  assert.deepEqual([ids({ ship: 'ngung', com: 'Mít' }, 'com'), ids({ ship: 'ngung', com: 'Mít' }, 'ship')], [[2, 4], [4]]);
  assert.deepEqual(M.totals(rows), { count: 4, total: 1600n, late: 1100n, old: 100n, due: 200n, next: 300n });
  const view = M.comView(M.scope(rows, { ship: 'con' }), coms);
  assert.deepEqual(view.map(item => [item.key, item.count, item.total, item.late, item.due, item.next]),
    [['Chuối', 0, 0n, 0n, 0n, 0n], ['Sầu riêng cảng', 1, 400n, 300n, 0n, 100n], ['Mít', 0, 0n, 0n, 0n, 0n], [M.UNSORTED, 1, 500n, 400n, 100n, 0n]]);
});

test('khách dư ở nợ cũ: tổng giữ số âm như máy chủ, đoạn thanh màu không âm, khách không đứng trong nhóm có nợ quá hạn', () => {
  const body = debtOf([...people, customer(6, 'Khách F', { '2026-06': -50, '2026-10': 250 }, { commodity: 'Mít', trip_days: 1 })]);
  const list = M.debtors(body);
  assert.equal(M.totalsMatch(list, body), true);
  assert.equal(M.totals(list).late, 1050n);
  assert.deepEqual(M.comView(list, M.commodities(list)).filter(item => item.key === 'Mít').map(item => [item.total, item.overdue, item.late]), [[500n, -50n, 0n]]);
  const ranked = M.rank(M.items(list, 'late'));
  assert.deepEqual(ranked.none.map(item => item.row.id), [4, 6]);
  assert.equal(ranked.sum, 1100n, 'mẫu số của phần trăm là tiền của khách có nợ quá hạn');
  assert.equal(M.lineSum([...ranked.top, ...ranked.rest, ...ranked.none]).late, 1050n, 'dòng Tổng bằng số ở khối hạn trả');
});

// Tháng 10: khách 1 phát sinh 100 trả 30; khách 4 phát sinh 200; sổ 8 (Chuối) phát sinh 50, trả 70 nên hết nợ; sổ 9 trả thừa.
const flow = (id, charges, received, commodity = null, mode = null) => ({ customer_id: id, charges_vnd: String(charges), received_vnd: String(received), commodity, transport_mode: mode });
const flows = [flow(1, 100, 30, 'Sầu riêng', 'CANG'), flow(4, 200, 0, 'Mít'), flow(8, 50, 70, 'Chuối'), flow(9, 10, 45, 'Bơ')];
const credits = [{ customer_id: 9, credit_vnd: '-5' }];

test('equation: nợ cuối tháng trước + phát sinh − đã thu + trả dư = còn phải thu, cả sổ đã hết nợ và sổ trả thừa', () => {
  const eq = M.equation(rows, flows, credits, coms);
  // Cuối tháng 9: khách 1 nợ 330, 2 nợ 400, 3 nợ 500, 4 nợ 100, sổ 8 nợ 20, sổ 9 nợ 30.
  assert.deepEqual(eq, { prior: 1380n, charges: 360n, received: 145n, now: 1600n, credit: 5n });
  assert.equal(eq.prior + eq.charges - eq.received + eq.credit, eq.now);
});

test('equation theo bộ lọc: mỗi mặt hàng tự cân, cộng các mặt hàng bằng cả công ty; lọc còn/ngừng đi hàng chỉ tính khách đang nợ', () => {
  const whole = M.equation(rows, flows, credits, coms);
  assert.deepEqual(M.equation(rows, flows, credits, coms, { com: 'Chuối' }), { prior: 420n, charges: 50n, received: 70n, now: 400n, credit: 0n });
  const keys = [...coms.map(item => item.key), M.OTHER];   // sổ 9 (Bơ) không có dòng mặt hàng riêng: vào "Khác"
  for (const field of ['prior', 'charges', 'received', 'now', 'credit'])
    assert.equal(F.sum(keys.map(com => M.equation(rows, flows, credits, coms, { com })[field])), whole[field], field);
  assert.deepEqual(M.equation(rows, flows, credits, coms, { ship: 'con' }), { prior: 830n, charges: 100n, received: 30n, now: 900n, credit: 0n });
});

test('monthBars: còn nợ mỗi tháng cộng từ từng khách, đã trả = phát sinh − còn nợ; tháng trước cửa sổ gom một cột; các cột cộng bằng còn phải thu', () => {
  const bars = M.monthBars(rows, months, AS_OF, rule);
  assert.equal(bars.length, 13);
  assert.deepEqual(bars[0], { key: M.OLDER, state: 'late', count: 1, unpaid: 100n, charges: null, paid: null, size: 100n });
  const pick = key => { const bar = bars.find(item => item.key === key); return [bar.state, bar.count, bar.unpaid, bar.paid]; };
  assert.deepEqual([pick('2026-08'), pick('2026-09'), pick('2026-10'), pick('2026-07')],
    [['late', 2, 600n, 400n], ['due', 2, 200n, 800n], ['next', 2, 300n, 700n], ['late', 0, 0n, 1000n]]);
  assert.equal(F.sum(bars.map(bar => bar.unpaid)), 1600n);
  // Đang lọc: máy chủ không có phát sinh riêng của phạm vi, nên không đoán phần đã trả.
  const part = M.monthBars(M.scope(rows, { ship: 'con' }), months, AS_OF, rule, false);
  assert.deepEqual(part.filter(bar => bar.unpaid > 0n).map(bar => [bar.key, bar.unpaid, bar.charges, bar.paid]),
    [[M.OLDER, 100n, null, null], ['2026-08', 600n, null, null], ['2026-09', 100n, null, null], ['2026-10', 100n, null, null]]);
  assert.deepEqual(M.monthBars(rows, [], AS_OF, rule), []);
  assert.equal(M.monthBars(M.scope(rows, { com: 'Mít' }), months, AS_OF, rule).length, 12, 'không có nợ cũ thì không có cột Cũ');
});

test('items theo tháng: phát sinh, đã trả, còn nợ của từng khách cộng đúng bằng cột tháng, kể cả sổ đã trả hết', () => {
  const customers = [{ id: 8, name: 'Khách P', commodity: 'Chuối' }, { id: 9, name: 'Khách Q', commodity: 'Bơ' }];
  const books = [flow(1, 300, 0), flow(3, 400, 0), flow(8, 250, 0), flow(9, 50, 0), flow(2, 0, 90)];
  const at = (filter = {}) => M.items(rows, '2026-08', { books, first: '2025-11', customers, coms, filter });
  assert.deepEqual(at().map(item => [item.row.id, item.charges, item.paid, item.value]), [[1, 300n, 100n, 200n], [3, 400n, 0n, 400n], [8, 250n, 250n, 0n], [9, 50n, 50n, 0n]]);
  const sum = M.lineSum(at());
  assert.deepEqual([sum.charges, sum.paid, sum.value], [1000n, 400n, 600n]);
  assert.deepEqual(at({ com: 'Chuối' }).map(item => item.row.id), [8]);
  assert.deepEqual(at({ com: M.OTHER }).map(item => item.row.id), [9]);
  // Sổ đã hết nợ không biết còn hay ngừng đi hàng: đang lọc chiều đó thì không đoán.
  assert.deepEqual(at({ ship: 'con' }).map(item => item.row.id), [1, 3]);
  // Các tháng trước cửa sổ: chỉ có phần còn nợ.
  assert.deepEqual(M.items(rows, M.OLDER, { first: '2025-11' }).map(item => [item.row.id, item.value, item.charges, item.paid]), [[1, 100n, null, null]]);
  assert.equal(M.lineSum(M.items(rows, M.OLDER, { first: '2025-11' })).charges, null);
});

test('rank: ít khách nhất giữ đủ 80%, phần còn lại gập khi từ 3 khách; bằng tiền xếp theo còn nợ rồi tên; khách không có khoản này đứng riêng', () => {
  const list = values => values.map((value, i) => ({ row: { id: i + 1, name: `Khách ${i + 1}`, total: BigInt(value) }, value: BigInt(value) }));
  const ids = part => part.map(item => item.row.id);
  const many = M.rank(list([50, 30, 5, 5, 5, 5, 0]));
  assert.deepEqual([ids(many.top), ids(many.rest), ids(many.none), many.sum, many.held], [[1, 2], [3, 4, 5, 6], [7], 100n, 80n]);
  const few = M.rank(list([90, 5, 5]));
  assert.deepEqual([ids(few.top), few.rest.length, few.held], [[1, 2, 3], 0, 100n], 'chỉ còn hai khách thì không gập');
  assert.deepEqual(M.rank([]), { top: [], rest: [], none: [], sum: 0n, held: 0n });
  assert.deepEqual(M.rank(M.items(rows, 'late')).top.map(item => item.row.id), [3, 2, 1]);
  assert.deepEqual(M.rank(M.items(rows, 'due')).top.map(item => item.row.id), [3, 4]);
});

test('share: số nguyên phần trăm, dưới nửa phần trăm là "<1%", không có mẫu số thì rỗng; ago: "… trước", null là "chưa có", không phải 0', () => {
  assert.deepEqual([M.share(47n, 100n), M.share(1n, 1000n), M.share(0n, 10n), M.share(5n, 0n), M.share(-5n, 10n), M.share(995n, 1000n)], ['47%', '<1%', '0%', '', '0%', '100%']);
  assert.deepEqual([M.ago(0), M.ago(27), M.ago(90), M.ago(91), M.ago(963), M.ago(null)], ['hôm nay', '27 ngày trước', '90 ngày trước', '3 tháng trước', '32 tháng trước', 'chưa có']);
});

test('tiền lớn hơn số nguyên an toàn của JavaScript vẫn cộng đúng từng đồng', () => {
  const body = debtOf([customer(1, 'Khách A', { '2026-08': '9007199254740993' }), customer(2, 'Khách B', { '2026-08': '2' })]);
  assert.equal(M.totals(M.debtors(body)).late, 9007199254740995n);
  assert.equal(M.lineSum(M.items(M.debtors(body), 'late')).value, 9007199254740995n);
});

test('newCustomer (KHACH-MOI-01): câu dữ kiện của sổ mới theo cờ; không mới hoặc API cũ thì null', () => {
  const at = '2026-11-19';
  assert.equal(F.newCustomer({ is_new: false, first_trip_day: '2026-10-01' }, at), null);
  assert.equal(F.newCustomer({ risk: 'ok' }, at), null);
  assert.deepEqual(F.newCustomer({ is_new: true, first_trip_day: '2026-09-30', first_trip_exact: true, new_flag: 'no_pay',
    oldest_unpaid_trip_day: '2026-09-30' }, at), { flag: 'no_pay', text: 'Chưa trả lần nào · chuyến đầu 50 ngày trước' });
  assert.deepEqual(F.newCustomer({ is_new: true, first_trip_day: '2026-09-10', first_trip_exact: true, new_flag: 'slow',
    oldest_unpaid_trip_day: '2026-10-02' }, at), { flag: 'slow', text: 'Chuyến 02/10 chưa trả đủ · 48 ngày' });
  assert.deepEqual(F.newCustomer({ is_new: true, first_trip_day: '2026-10-31', first_trip_exact: false, new_flag: null,
    oldest_unpaid_trip_day: '2026-10-31' }, at), { flag: null, text: 'Khách mới · chuyến đầu 19 ngày trước' });
});
