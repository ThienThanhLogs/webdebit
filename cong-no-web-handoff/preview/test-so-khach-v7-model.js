const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("./so-khach-v7-model.js");
const phi = require("./so-khach-v7-phi-model.js");
const fixture = require("./so-khach-v7-fixture.js");
globalThis.CongNoFormat = require("./cong-no-format.js");   // Lịch sử đọc tên hình thức thu lúc tạo

const copy = () => structuredClone(fixture);
const month = (book, key) => book.months.find(item => item.key === key);

test('unit price footer sums known values exactly, excludes pending/deleted, preserves unknown', () => {
  const trip = (unit_price_vnd, extra = {}) => ({ unit_price_vnd, status: 'confirmed', ...extra });
  assert.equal(model.unitPriceTotal([trip('9007199254740993'), trip(null), trip('80', { status: 'pending_review' }),
    trip('90', { deleted: true }), trip('100', { status: 'rejected' })], [
    { kind: 'trip', editable: true, current: { unit_price_vnd: '7' }, display: { unit_price: '999' } },
    { kind: 'trip', display: { unit_price: '10' } }, { kind: 'trip', display: { unit_price: 'chưa giá' } },
    { kind: 'receipt', display: { unit_price: '200' } }]), 9007199254741010n);
  assert.equal(model.unitPriceTotal([trip(null)], []), null);
  assert.equal(model.unitPriceTotal([trip('0')], []), 0n);
});

test("NEWTRIP-01 keys normalize Unicode whitespace, booking symbols and ALT dates", () => {
  const row = { container: " a\u0085b\u00a0c ", date: "10/01/2026", booking: " b\u202fk 1" };
  assert.equal(model.tripKey(row), "BK1|ABC");
  assert.equal(model.tripKey({ ...row, booking: "/" }), "ALT:ABC:20260110|ABC");
  assert.equal(model.tripKey({ ...row, booking: null, date: null }), "ALT:ABC:UNKNOWN|ABC");
  assert.equal(model.tripKey({ ...row, container: " " }), null);
  assert.equal(model.sameTrip(row, { ...row, date: "20/01/2026" }), true);
  for (const [date, expected] of [["07/01/2026", true], ["13/01/2026", true], ["06/01/2026", false], ["14/01/2026", false]]) {
    assert.equal(model.sameTrip(row, { ...row, booking: "other", date }), expected);
  }
  assert.equal(model.sameTrip(row, { ...row, container: "different" }), false);
  assert.equal(model.sameTrip({ ...row, booking: null, date: null }, { ...row, booking: "/" }), false);
});

test("NEWTRIP-01 mixed paste keeps pending rows outside money and allocation", () => {
  const row = (container, date = "10/01/2026") => `${container}\tSHIP\t${date}\tA\tB\t100\t`;
  const parsed = model.parsePastedTrips([row("WEB"), row("BASE"), row("NEW"), row(" n e w", "13/01/2026"), row("SAFE")].join("\n"));
  const trips = model.classifyPastedTrips(parsed.trips, [{ container: "WEB", date: "07/01/2026" }], [{ container: "BASE", date: "10/01/2026" }]);
  assert.deepEqual(trips.map(t => t.reviewReason), ["WEB_DUPLICATE", "BASELINE_DUPLICATE", null, "BATCH_DUPLICATE", null]);
  assert.equal(trips[0].otherFeeVnd, null);
  const book = { months: [{ key: "2026-01", trips, receipts: [] }] };
  assert.equal(model.monthChain(book).totalOutstandingVnd, 200n);
  assert.equal(model.outstandingByMonth(book)[0].outstandingVnd, 200n);
  assert.equal(model.planReceipt(book, { pid: "PH-FAKE", date: "10/01/2026", method: "THU TIỀN", amountVnd: "250" }).overpaymentVnd, 50n);
  assert.equal(model.tripAmount(trips[0]).amountVnd, null);
  assert.throws(() => model.amountWith(trips[0], { unitPriceVnd: "200" }));
  assert.equal(model.classifyPastedTrips([parsed.trips[0]], [trips[0]])[0].status, "pending_review");
  assert.equal(model.classifyPastedTrips([parsed.trips[2]])[0].status, "confirmed");
});

function applyReallocation(book) {
  const plan = model.planReallocation(book);
  for (const item of book.months) item.receipts = item.receipts.filter(receipt => receipt.voided !== null);
  for (const line of plan.lines) month(book, line.monthKey).receipts.push(line.receipt);
  return plan;
}

test("reference edit keeps money, survives reallocation, clears to null", () => {
  const book = copy();
  const pid = book.months.flatMap(item => item.receipts).find(item => item.voided === null).pid;
  const total = model.monthChain(book).totalOutstandingVnd;
  const edited = model.planReceiptEdit(book, pid, { reference: " FAKE USD/rate text " });
  assert.equal(edited.reallocation, null);
  for (const line of edited.lines) month(book, line.monthKey).receipts[line.index] = line.receipt;
  assert.ok(edited.lines.every(line => line.receipt.reference === "FAKE USD/rate text"));
  const plan = applyReallocation(book);
  assert.ok(plan.lines.filter(line => line.receipt.pid === pid).every(line => line.receipt.reference === "FAKE USD/rate text"));
  assert.equal(model.monthChain(book).totalOutstandingVnd, total);
  assert.ok(model.planReceiptEdit(book, pid, { reference: " " }).lines.every(line => line.receipt.reference === null));
  assert.throws(() => model.planReceiptEdit(book, pid, { reference: 10 }));
  assert.throws(() => model.planReceiptEdit(book, pid, { reference: "x".repeat(501) }));
});

test("monthly adjustment reallocates one receipt to oldest debt", () => {
  const small = delta => ({ months: [
    { key: "2026-01", trips: [{ container: "A", unitPriceVnd: "100000000", otherFeeVnd: null }],
      adjustments: [{ amountVnd: delta, reason: "Sửa giá", counted: true }],
      receipts: [{ pid: "PH-1", date: "10/02/2026", method: "THU TIỀN", amountVnd: "100000000", voided: null }] },
    { key: "2026-02", trips: [{ container: "B", unitPriceVnd: "100000000", otherFeeVnd: null }],
      receipts: [{ pid: "PH-1", date: "10/02/2026", method: "THU TIỀN", amountVnd: "20000000", voided: null }] },
  ] });
  for (const [delta, amounts, debts, total, changed] of [
    ["30000000", ["120000000", null], [10000000n, 100000000n], 110000000n, ["PH-1"]],
    ["-30000000", ["70000000", "50000000"], [0n, 50000000n], 50000000n, []],
  ]) {
    const book = small(delta);
    const plan = applyReallocation(book);
    assert.deepEqual(book.months.map(item => item.receipts[0]?.amountVnd ?? null), amounts);
    assert.deepEqual(model.outstandingByMonth(book).map(item => item.outstandingVnd), debts);
    assert.deepEqual(plan.changedPids, changed);
    assert.equal(model.monthChain(book).totalOutstandingVnd, total);
  }
});

test("fixture chronology conflicts with saved allocations", () => {
  const plan = model.planReallocation(copy());
  assert.deepEqual(plan.changedPids, ["PH-009", "PH-008", "PH-012", "PH-011", "PH-015", "PH-014"]);
});

test("March adjustment preserves receipts and debt total, including voided lines", () => {
  const book = copy();
  const before = book.months.flatMap(item => item.receipts.filter(receipt => receipt.voided === null))
    .reduce((sum, receipt) => sum + BigInt(receipt.amountVnd), 0n);
  const cancelled = { pid: "PH-VOID", date: "01/01/2026", method: "ĐÃ HỦY", amountVnd: "42",
    voided: "Sai", voidedOn: "19/10/2026" };
  month(book, "2026-03").receipts.push(cancelled);
  month(book, "2026-03").adjustments = [{ amountVnd: "1000000", reason: "Sửa giá", counted: true }];
  const plan = applyReallocation(book);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2412645000n);
  assert.equal(book.months.flatMap(item => item.receipts.filter(receipt => receipt.voided === null))
    .reduce((sum, receipt) => sum + BigInt(receipt.amountVnd), 0n), before);
  assert.ok(model.outstandingByMonth(book).every(item => item.outstandingVnd >= 0n));
  assert.equal(plan.changedPids.length, 7);
  assert.strictEqual(month(book, "2026-03").receipts[0], cancelled);
});

test("two counted adjustments on one trip reallocate to final price", () => {
  const book = copy();
  const march = month(book, "2026-03");
  const old = model.tripAmount(march.trips[0]).amountVnd;
  const request = { monthKey: "2026-03", lineId: "2026-03#0" };
  march.adjustments = [model.planAdjustment(book, { "2026-03": true, "2026-10": false },
    { ...request, newAmountVnd: (old - 2000000n).toString(), reason: "Lần một" })];
  applyReallocation(book);
  march.adjustments.push(model.planAdjustment(book, { "2026-03": true, "2026-10": false },
    { ...request, newAmountVnd: (old + 1000000n).toString(), reason: "Lần hai" }));
  applyReallocation(book);
  assert.deepEqual(march.adjustments.map(item => item.amountVnd), ["-2000000", "3000000"]);
  assert.equal(model.monthChain(book).months.find(item => item.key === "2026-03").totalChargesVnd, 1780900000n);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2412645000n);
});

test("month locks alone control direct edits", () => {
  const locks = { "2026-09": true, "2026-10": false };
  assert.equal(model.isMonthOpen(locks, "2026-09"), false);
  locks["2026-09"] = false;
  assert.equal(model.isMonthOpen(locks, "2026-09"), true);
  assert.equal(model.isMonthOpen(locks, "2026-10"), true);
  assert.throws(() => model.isMonthOpen(locks, "2026-03"), /Missing month lock/);
  const book = copy();
  const old = model.tripAmount(month(book, "2026-09").trips[0]).amountVnd;
  const request = { monthKey: "2026-09", lineId: "2026-09#0", newAmountVnd: (old + 1000000n).toString() };
  assert.throws(() => model.planAdjustment(book, locks, request), /Open month/);
  locks["2026-09"] = true;
  assert.equal(model.planAdjustment(book, locks, request).amountVnd, "1000000");
});

test("signed whole-month adjustments change only March charges and total debt", () => {
  const book = copy();
  const before = model.monthChain(book);
  const receivedBefore = book.months.flatMap(item => item.receipts).filter(item => item.voided === null)
    .reduce((sum, item) => sum + BigInt(item.amountVnd), 0n);
  const march = month(book, "2026-03");
  for (const [input, delta] of [["+5.000.000", 5000000n], ["-3,000,000", -3000000n]]) {
    const planned = model.planMonthAdjustment(book, { monthKey: "2026-03", amount: input, reason: "  thử  " });
    march.adjustments ??= [];
    march.adjustments.push(planned);
    assert.equal(planned.reason, "thử");
    assert.equal(model.adjustmentAmount(planned), delta);
    applyReallocation(book);
  }
  const after = model.monthChain(book);
  assert.equal(after.months.find(item => item.key === "2026-03").totalChargesVnd,
    before.months.find(item => item.key === "2026-03").totalChargesVnd + 2000000n);
  assert.equal(after.totalOutstandingVnd, before.totalOutstandingVnd + 2000000n);
  assert.deepEqual(after.months.filter(item => item.key !== "2026-03").map(item => item.totalChargesVnd),
    before.months.filter(item => item.key !== "2026-03").map(item => item.totalChargesVnd));
  assert.equal(book.months.flatMap(item => item.receipts).filter(item => item.voided === null)
    .reduce((sum, item) => sum + BigInt(item.amountVnd), 0n), receivedBefore);
  for (const invalid of ["0", "-0", "+0", "abc", "1.2", "1,00,000", "5.000,000"])
    assert.throws(() => model.planMonthAdjustment(book, { monthKey: "2026-03", amount: invalid }), /Invalid VND|nonzero/);
  const negative = { months: [{ key: "2026-03", trips: [], receipts: [], adjustments: [] }] };
  negative.months[0].adjustments.push(model.planMonthAdjustment(negative, { monthKey: "2026-03", amount: "-3.000.000" }));
  assert.equal(model.monthChain(negative).months[0].endOfMonthVnd, -3000000n);
});
test("11 fixture months match charges, receipts, and running balance", () => {
  const expected = [
    ["2025-12", 441500000n, 441500000n, 0n],
    ["2026-01", 913900000n, 913900000n, 0n],
    ["2026-02", 826600000n, 826600000n, 0n],
    ["2026-03", 1779900000n, 1779900000n, 0n],
    ["2026-04", 2275800000n, 2275800000n, 0n],
    ["2026-05", 1625800000n, 1625800000n, 0n],
    ["2026-06", 1381510000n, 1381510000n, 0n],
    ["2026-07", 946500000n, 946500000n, 0n],
    ["2026-08", 1521500000n, 562955000n, 958545000n],
    ["2026-09", 1332100000n, 0n, 2290645000n],
    ["2026-10", 121000000n, 0n, 2411645000n],
  ];
  const result = model.monthChain(fixture);
  assert.deepEqual(result.months.map(row => [row.key, row.chargesVnd, row.receivedVnd, row.endOfMonthVnd]), expected);
  assert.equal(result.totalOutstandingVnd, 2411645000n);
});

test("June fee-only line counts as money, not a trip or missing price", () => {
  const june = month(fixture, "2026-06");
  const fee = june.trips.find(trip => trip.container === null && trip.otherFeeVnd === "1310000");
  assert.deepEqual(model.tripAmount(fee), { amountVnd: 1310000n, isFeeOnly: true, isMissingPrice: false });
  const row = model.monthChain(fixture).months.find(item => item.key === "2026-06");
  assert.equal(row.chargesVnd, 1381510000n);
  assert.equal(row.tripCount, 26);
  assert.equal(row.lineCount, 27);
  assert.deepEqual(row.missingPriceIds, []);
});

test("missing price with container excludes even a known fee", () => {
  assert.deepEqual(model.tripAmount({ container: "X", unitPriceVnd: null, otherFeeVnd: "100" }),
    { amountVnd: null, isFeeOnly: false, isMissingPrice: true });
  assert.deepEqual(model.tripAmount({ container: "X", unitPriceVnd: null, otherFeeVnd: null }),
    { amountVnd: null, isFeeOnly: false, isMissingPrice: true });
});

test("void full PH-101 in its original months; other receipts stay put", () => {
  const book = copy();
  const before = book.months.map(item => item.receipts.filter(receipt => receipt.pid !== "PH-101"));
  const plan = model.planVoid(book, "PH-101", "  nhập sai  ", "19/10/2026");
  assert.deepEqual(model.receiptDetails(book, "PH-101"),
    { totalVnd: 600694000n, monthKeys: ["2026-06", "2026-07"] });
  assert.equal(plan.totalVnd, 600694000n);
  assert.deepEqual(plan.monthKeys, ["2026-06", "2026-07"]);
  assert.deepEqual(plan.lines.map(line => [line.monthKey, line.receipt.amountVnd]),
    [["2026-06", "524974000"], ["2026-07", "75720000"]]);
  assert.deepEqual(plan.lines.map(line => [line.receipt.voided, line.receipt.voidedOn]),
    [["nhập sai", "19/10/2026"], ["nhập sai", "19/10/2026"]]);
  for (const line of plan.lines) month(book, line.monthKey).receipts[line.index] = line.receipt;
  assert.deepEqual(book.months.map(item => item.receipts.filter(receipt => receipt.pid !== "PH-101")), before);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2411645000n + 600694000n);
  assert.deepEqual(model.outstandingByMonth(book).filter(row => ["2026-06", "2026-07"].includes(row.monthKey)),
    [{ monthKey: "2026-06", outstandingVnd: 524974000n },
      { monthKey: "2026-07", outstandingVnd: 75720000n }]);
  assert.deepEqual(model.voidedLines(book, "2026-06").map(line => [line.amountVnd, line.voidedOn, line.reason]),
    [[524974000n, "19/10/2026", "nhập sai"]]);
  const replacement = model.planReceipt(book,
    { pid: "PH-NEW", date: "19/10/2026", method: "THU TIỀN", amountVnd: "600694000" });
  assert.deepEqual(replacement.lines, [
    { monthKey: "2026-06", amountVnd: "524974000", kind: "debt" },
    { monthKey: "2026-07", amountVnd: "75720000", kind: "debt" },
  ]);
  for (const line of replacement.lines) month(book, line.monthKey).receipts.push({
    pid: "PH-NEW", date: "19/10/2026", method: "THU TIỀN", amountVnd: line.amountVnd, voided: null,
  });
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2411645000n);
});

test("void requires reason and active pid", () => {
  assert.throws(() => model.planVoid(fixture, "PH-101", "  ", "19/10/2026"));
  assert.throws(() => model.planVoid(fixture, "missing", "reason", "19/10/2026"));
  assert.throws(() => model.planVoid(fixture, "PH-101", "reason", "31/02/2026"));
  const book = copy();
  month(book, "2026-06").receipts.find(item => item.pid === "PH-101").voided = "reason";
  assert.throws(() => model.planVoid(book, "PH-101", "reason", "19/10/2026"));
});

test("new receipt clears August then part of September", () => {
  const book = copy();
  const plan = model.planReceipt(book,
    { pid: "PH-NEW", date: "19/10/2026", method: "THU TIỀN", amountVnd: "1000000000" });
  assert.deepEqual(plan.lines, [
    { monthKey: "2026-08", amountVnd: "958545000", kind: "debt" },
    { monthKey: "2026-09", amountVnd: "41455000", kind: "debt" },
  ]);
  assert.equal(model.nextReceiptPid(book), "PH-102");
  month(book, "2026-10").receipts.push({ pid: "PH-120", date: "19/10/2026", method: "KHÁC", amountVnd: "1", voided: "sai" });
  assert.equal(model.nextReceiptPid(book), "PH-121");
  month(book, "2026-10").receipts.pop();
  assert.equal(model.receiptNotice("PH-102", plan), "PH-102 đã trừ: tháng 8/2026 958.545.000 · tháng 9/2026 41.455.000");
  assert.equal(plan.overpaymentVnd, 0n);
  for (const line of plan.lines) month(book, line.monthKey).receipts.push({
    pid: "PH-NEW", date: "19/10/2026", method: "THU TIỀN", amountVnd: line.amountVnd, voided: null,
  });
  assert.equal(model.monthChain(book).totalOutstandingVnd, 1411645000n);
});

test("receipt over total debt becomes advance in final month", () => {
  const book = copy();
  const plan = model.planReceipt(book,
    { pid: "PH-BIG", date: "19/10/2026", method: "THU TIỀN", amountVnd: "3000000000" });
  assert.equal(plan.overpaymentVnd, 588355000n);
  assert.deepEqual(plan.lines.slice(-2), [
    { monthKey: "2026-10", amountVnd: "121000000", kind: "debt" },
    { monthKey: "2026-10", amountVnd: "588355000", kind: "advance" },
  ]);
  assert.match(model.receiptNotice("PH-102", plan), /tháng 10\/2026 121.000.000 · ỨNG TRƯỚC 588.355.000$/);
  for (const line of plan.lines) month(book, line.monthKey).receipts.push({
    pid: "PH-BIG", date: "19/10/2026", method: "THU TIỀN", amountVnd: line.amountVnd, voided: null,
  });
  assert.equal(model.monthChain(book).totalOutstandingVnd, -588355000n);
});

test("missing October price preserves fee but excludes entire trip", () => {
  const book = copy();
  const trip = month(book, "2026-10").trips[0];
  const removed = model.tripAmount(trip).amountVnd;
  trip.unitPriceVnd = null;
  assert.equal(model.tripAmount(trip).amountVnd, null);
  assert.deepEqual(model.monthChain(book).months.at(-1).missingPriceIds, ["2026-10#0"]);
  assert.equal(model.pendingCounts(book).missingPrice, 1);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2411645000n - removed);
});

test("locked March edit counts immediately without reason", () => {
  const book = copy();
  const trip = month(book, "2026-03").trips[0];
  const original = structuredClone(trip);
  const oldAmount = model.tripAmount(trip).amountVnd;
  const request = { monthKey: "2026-03", lineId: "2026-03#0", newAmountVnd: (oldAmount + 1000000n).toString() };
  assert.equal(model.isMonthOpen({ "2026-03": true }, "2026-03"), false);
  assert.equal(model.isMonthOpen({ "2026-10": false }, "2026-10"), true);
  const adjustment = model.planAdjustment(book, { "2026-03": true, "2026-10": false }, request);
  assert.equal(adjustment.counted, true);
  assert.equal(adjustment.reason, "");
  month(book, "2026-03").adjustments = [adjustment];
  assert.deepEqual(trip, original);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2412645000n);
  assert.equal(model.pendingCounts(book).adjustmentsAwaitingReason, undefined);
  assert.deepEqual(trip, original);
  assert.throws(() => model.planAdjustment(book, { "2026-03": true, "2026-10": false }, { ...request, monthKey: "2026-10" }));
});

test("two locked-month edits count immediately, keep two lines, and use current price", () => {
  const book = copy();
  const march = month(book, "2026-03");
  const original = structuredClone(march.trips[0]);
  const request = { monthKey: "2026-03", lineId: "2026-03#0" };
  const proposed = unitPriceVnd => model.amountWith(original, { unitPriceVnd }).toString();
  assert.equal(original.unitPriceVnd, "52000000");
  assert.equal(model.tripAmount(original).amountVnd, 53600000n);
  const first = model.planAdjustment(book, { "2026-03": true, "2026-10": false }, { ...request, newAmountVnd: proposed("50000000") });
  march.adjustments = [first];
  assert.equal(first.amountVnd, "-2000000");
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2409645000n);
  const second = model.planAdjustment(book, { "2026-03": true, "2026-10": false }, { ...request, newAmountVnd: proposed("53000000") });
  assert.equal(second.oldAmountVnd, 51600000n);
  assert.equal(second.amountVnd, "3000000");
  assert.notEqual(second.adjId, first.adjId);
  march.adjustments.push(second);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 2412645000n);
  assert.deepEqual(march.adjustments.map(item => [item.reason, item.amountVnd]),
    [["", "-2000000"], ["", "3000000"]]);
  const chain = model.monthChain(book);
  assert.equal(chain.months.find(item => item.key === "2026-03").totalChargesVnd, 1780900000n);
  assert.equal(chain.totalOutstandingVnd, 2411645000n + 1000000n);
  assert.equal(model.planAdjustment(book, { "2026-03": true, "2026-10": false }, { ...request, newAmountVnd: proposed("53000000") }), null);
  assert.deepEqual(march.trips[0], original);
});

test("receipt date edit reallocates all pid lines by date and reports month changes", () => {
  const book = { months: [
    { key: "2026-01", trips: [{ container: "A", unitPriceVnd: "100", otherFeeVnd: null }], receipts: [
      { pid: "PH-1", date: "01/02/2026", method: "THU TIỀN", amountVnd: "100", kind: "debt", voided: null }] },
    { key: "2026-02", trips: [{ container: "B", unitPriceVnd: "100", otherFeeVnd: null }], receipts: [
      { pid: "PH-2", date: "02/02/2026", method: "CẤN TRỪ", amountVnd: "100", kind: "debt", voided: null }] },
  ] };
  const plan = model.planReceiptEdit(book, "PH-2", { date: "31/01/2026" });
  assert.deepEqual(plan.reallocation.changedPids, ["PH-2", "PH-1"]);
  for (const line of plan.lines) month(book, line.monthKey).receipts[line.index] = line.receipt;
  const reallocated = applyReallocation(book);
  assert.deepEqual(reallocated.lines.map(line => [line.monthKey, line.receipt.pid, line.receipt.date]),
    [["2026-01", "PH-2", "31/01/2026"], ["2026-02", "PH-1", "01/02/2026"]]);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 0n);
  assert.throws(() => model.planReceiptEdit(book, "PH-2", { date: "31/02/2026" }), /Invalid receipt/);
});

test("receipt method edit keeps totals and advance line kind", () => {
  const book = { months: [{ key: "2026-01", trips: [{ container: "A", unitPriceVnd: "100", otherFeeVnd: null }], receipts: [
    { pid: "PH-1", date: "01/02/2026", method: "THU TIỀN", amountVnd: "100", kind: "debt", voided: null },
    { pid: "PH-1", date: "01/02/2026", method: "ỨNG TRƯỚC", receiptMethod: "THU TIỀN", amountVnd: "50", kind: "advance", voided: null },
  ] }] };
  const before = model.monthChain(book).totalOutstandingVnd;
  const plan = model.planReceiptEdit(book, "PH-1", { method: "CẤN TRỪ" });
  assert.equal(plan.reallocation, null);
  for (const line of plan.lines) month(book, line.monthKey).receipts[line.index] = line.receipt;
  assert.deepEqual(book.months[0].receipts.map(item => [item.method, item.kind]),
    [["CẤN TRỪ", "debt"], ["ỨNG TRƯỚC", "advance"]]);
  assert.equal(book.months[0].receipts[1].receiptMethod, "CẤN TRỪ");
  assert.equal(model.monthChain(book).totalOutstandingVnd, before);
  assert.throws(() => model.planReceiptEdit(book, "PH-1", { method: "CHUYỂN KHOẢN" }), /Invalid receipt/);
  const voided = model.planVoid(book, "PH-1", "sai", "19/10/2026");
  for (const line of voided.lines) month(book, line.monthKey).receipts[line.index] = line.receipt;
  assert.throws(() => model.planReceiptEdit(book, "PH-1", { date: "03/02/2026" }), /already voided/);
});

test("negative adjustment month still permits receipt reallocation", () => {
  const book = { months: [
    { key: "2026-01", trips: [{ container: "A", unitPriceVnd: "100", otherFeeVnd: null }],
      adjustments: [{ lineId: "2026-01#0", amountVnd: "-150", reason: "", counted: true }], receipts: [] },
    { key: "2026-02", trips: [{ container: "B", unitPriceVnd: "100", otherFeeVnd: null }],
      receipts: [{ pid: "PH-1", date: "01/03/2026", method: "THU TIỀN", amountVnd: "50", voided: null }] },
  ] };
  const plan = applyReallocation(book);
  assert.deepEqual(plan.lines.map(line => line.monthKey), ["2026-02"]);
  assert.deepEqual(model.outstandingByMonth(book).map(row => row.outstandingVnd), [-50n, 50n]);
  assert.equal(model.monthChain(book).totalOutstandingVnd, 0n);
});

test("parse and format VND without Number", () => {
  for (const input of ["46,000,000", "46.000.000", " 46000000 "]) {
    assert.equal(model.parseVnd(input), 46000000n);
  }
  for (const invalid of ["", " ", "46,00,000", "46.000,000", "-100", "abc", "1.2", "1 000"]) {
    assert.throws(() => model.parseVnd(invalid));
  }
  assert.equal(model.formatVnd(2411645000n), "2.411.645.000");
  // CHUAN-GIAO-DIEN-01: số âm dấu trừ U+2212, số 0 là "0" (cả Còn nợ, trước đó hiện gạch).
  assert.equal(model.formatVnd(-1000000n), "\u22121.000.000");
  assert.equal(model.formatVnd(0n), "0");
  assert.equal(model.formatOutstanding(0n), "0");
  assert.throws(() => model.formatVnd(1000));
  // Chép số âm trên màn vào ô vẫn đọc được.
  assert.equal(model.parseSignedVnd("\u2212500.000"), -500000n);
  assert.equal(model.parseSignedVnd("-500.000"), -500000n);
  assert.equal(model.parseFeeInput("\u2212500.000", "negative"), -500000n);
  assert.equal(model.pendingCounts(fixture).uncertainReceipts, 0);
});

test("amountWith calculates proposed amount without changing original trip", () => {
  const trip = month(fixture, "2026-03").trips[0];
  const original = structuredClone(trip);
  assert.equal(model.amountWith(trip, { unitPriceVnd: "46000000", otherFeeVnd: null }), 46000000n);
  assert.deepEqual(trip, original);
  assert.throws(() => model.amountWith(trip, { unitPriceVnd: null }));
});

test("paste accepts three VND forms, blanks, and rejects whole invalid batch", () => {
  const row = (price, fee = "") => `BOX\tHTA\t19/10/2026\tKHO\tCANG\t${price}\t${fee}`;
  const result = model.parsePastedTrips(`\n${row("46,000,000")}\n${row("46.000.000", "1,000")}\n${row("46000000")}\n${row("")}\n`);
  assert.deepEqual(result.trips.map(trip => [trip.unitPriceVnd, trip.otherFeeVnd, trip.src]),
    [["46000000", null, ""], ["46000000", "1000", ""], ["46000000", null, ""], [null, null, ""]]);
  assert.deepEqual(model.parsePastedTrips(`${row("46,000,000")}\n${row("46,00,000")}\n${row("46000000")}`),
    { errors: ["Dòng 2: đơn giá không hợp lệ"] });
  assert.deepEqual(model.parsePastedTrips(`${row("46000000")}\n\nBOX\tHTA\t31/02/2026\tKHO\tCANG\t1\t`),
    { errors: ["Dòng 3: ngày chuyến không hợp lệ"] });
});

const offsetSources = () => model.parseOffsetSources([
  { customer_id: 11, name: "Khách A", commodity: "sầu riêng", version: 3, outstanding_vnd: "-100000000", available_credit_vnd: "100000000" },
  { customer_id: "12", name: "Khách C", commodity: null, version: "1", outstanding_vnd: "-8500000", available_credit_vnd: "8500000" },
]);

test("offset sources keep server order, read money as BigInt, and filter without diacritics", () => {
  const sources = offsetSources();
  assert.deepEqual(sources.map(source => [source.customerId, source.label, source.availableCreditVnd, source.version]),
    [["11", "Khách A · sầu riêng", 100000000n, "3"], ["12", "Khách C", 8500000n, "1"]]);
  assert.deepEqual(model.filterOffsetSources(sources, "khach a").map(source => source.customerId), ["11"]);
  assert.equal(model.filterOffsetSources(sources, "").length, 2);
  const bad = patch => [{ customer_id: 1, name: "X", commodity: null, version: 1, outstanding_vnd: "-5", available_credit_vnd: "5", ...patch }];
  for (const patch of [{ outstanding_vnd: "5" }, { available_credit_vnd: "4" }, { outstanding_vnd: -5 }, { name: " " }, { version: 0 }])
    assert.throws(() => model.parseOffsetSources(bad(patch)));
  assert.throws(() => model.parseOffsetSources({}));
});

test("offset entry: missing source, bad amount, over credit, and typed money forms", () => {
  const [a] = offsetSources();
  assert.equal(model.planOffsetEntry({ source: null, amountText: "1" }).message, "Chọn sổ lấy tiền");
  for (const text of ["", "0", "-5.000.000", "−5.000.000", "5.000.000đ", "1,00"])
    assert.equal(model.planOffsetEntry({ source: a, amountText: text }).code, "INVALID_VND", text);
  const over = model.planOffsetEntry({ source: a, amountText: "120.000.000" });
  assert.equal(over.code, "OFFSET_EXCEEDS_CREDIT");
  assert.equal(over.message, "Sổ Khách A · sầu riêng chỉ còn dư 100.000.000");
  for (const text of ["50.000.000", "50,000,000", "50000000"])
    assert.deepEqual(model.planOffsetEntry({ source: a, amountText: text }), { ok: true, amountVnd: 50000000n });
  assert.equal(model.planOffsetEntry({ source: a, amountText: "100.000.000" }).ok, true);
});

test("offset preview shows both balances and flags a negative receiving book", () => {
  const [a] = offsetSources();
  const same = model.planOffsetPreview({ source: a, targetOutstandingVnd: 50000000n, amountVnd: 50000000n });
  assert.deepEqual([same.source.afterVnd, same.target.afterVnd, same.targetNegativeVnd], [-50000000n, 0n, null]);
  const over = model.planOffsetPreview({ source: a, targetOutstandingVnd: 50000000n, amountVnd: 70000000n });
  assert.deepEqual([over.source.afterVnd, over.target.afterVnd, over.targetNegativeVnd], [-30000000n, -20000000n, -20000000n]);
  assert.throws(() => model.planOffsetPreview({ source: a, targetOutstandingVnd: 1, amountVnd: 1n }));
});

test("offset errors, command result, and ledger links parse the backend contract", () => {
  assert.equal(model.offsetErrorMessage("OFFSET_EXCEEDS_CREDIT", { available_credit_vnd: "30000000" }), "Sổ lấy tiền chỉ còn dư 30.000.000");
  assert.equal(model.offsetErrorMessage("STALE_LEDGER"), "Số dư đã đổi, tải lại số rồi xác nhận lại");
  assert.equal(model.offsetErrorMessage("SOMETHING_ELSE"), "Không ghi được cấn trừ");
  const result = model.parseOffsetResult({ offset_pair_id: 5, source_customer_id: 11, target_customer_id: 12, source_version: 4,
    target_version: 7, source_pid: "PH-013", target_pid: "PH-021", target_receipt: { overpayment_vnd: "20000000" } });
  assert.deepEqual(result, { pairId: "5", sourceCustomerId: "11", targetCustomerId: "12", sourceVersion: "4", targetVersion: "7",
    sourcePid: "PH-013", targetPid: "PH-021", overpaymentVnd: 20000000n });
  assert.equal(model.parseOffsetLink({ offset_pair_id: null, counterparty_customer_id: null, counterparty_name: null }), null);
  assert.deepEqual(model.parseOffsetLink({ offset_pair_id: 5, counterparty_customer_id: 11, counterparty_name: "Khách A" }),
    { pairId: "5", counterpartyCustomerId: "11", counterpartyName: "Khách A" });
  const row = patch => ({ offset_pair_id: 5, pid: "PH-013", date: "2026-10-20", amount_vnd: "-50000000", void_reason: null,
    voided_by_event: null, counterparty_customer_id: 12, counterparty_name: "Khách B", ...patch });
  const [out] = model.parseOutgoingOffsets([row({})]);
  assert.deepEqual([out.pid, out.amountVnd, out.voided, out.counterpartyName], ["PH-013", -50000000n, false, "Khách B"]);
  assert.equal(model.parseOutgoingOffsets([row({ void_reason: "sai" })])[0].voided, true);
  assert.throws(() => model.parseOutgoingOffsets([row({ amount_vnd: "50000000" })]));
});

test("NHAP-SHEET-01 cell edit: Sheet dates, money blank is unknown, container normalized, bad input named", () => {
  const today = "2026-10-22";
  assert.equal(model.parseCellEdit("event_date", " 5/9/2026 ", today), "2026-09-05");
  assert.equal(model.parseCellEdit("event_date", "22/10/2026", today), "2026-10-22");
  assert.throws(() => model.parseCellEdit("event_date", "23/10/2026", today), /sau hôm nay/);
  for (const bad of ["31/02/2026", "2026-09-05", "", "5/9/26"]) assert.throws(() => model.parseCellEdit("event_date", bad, today), /dd\/mm\/yyyy/);
  assert.equal(model.parseCellEdit("unit_price_vnd", "75.000.000"), "75000000");
  assert.equal(model.parseCellEdit("other_fee_vnd", "4,500,000"), "4500000");
  assert.equal(model.parseCellEdit("unit_price_vnd", "  "), "");
  assert.equal(model.parseCellEdit("other_fee_vnd", "0"), "0");
  assert.throws(() => model.parseCellEdit("unit_price_vnd", "chưa có giá"), /Số tiền không hợp lệ/);
  assert.throws(() => model.parseCellEdit("unit_price_vnd", "-5"), /Số tiền không hợp lệ/);
  assert.equal(model.parseCellEdit("container", " abcu 123 4567 "), "ABCU1234567");
  assert.equal(model.parseCellEdit("origin", "  Tiền Giang "), "Tiền Giang");
  assert.equal(model.parseCellEdit("carrier", ""), "");
  assert.equal(model.parseCellEdit("shipper", "  CHU HANG MAU SO 2 "), "CHU HANG MAU SO 2");
  assert.equal(model.parseCellEdit("shipper", ""), "");
  assert.throws(() => model.parseCellEdit("amount_vnd", "1"), /không được sửa/);
});

test("legacy edit adjustments sum signed digit strings exactly; none is null, not 0", () => {
  assert.equal(model.sumAdjustments([]), null);
  assert.equal(model.sumAdjustments([{ amount_vnd: "5000000" }, { amount_vnd: "-65000000" }]), -60000000n);
  assert.equal(model.sumAdjustments([{ amount_vnd: "9007199254740993" }, { amount_vnd: "1" }]), 9007199254740994n);
  assert.throws(() => model.sumAdjustments([{ amount_vnd: "1.5" }]));
});

test("NUT-XOA-DONG-02: tổng các dòng đang tích cộng chính xác, bỏ dòng chưa có số; không dòng nào có số là null, không phải 0", () => {
  assert.equal(model.sumVnd([]), null);
  assert.equal(model.sumVnd([null, undefined, "chưa có giá"]), null);
  assert.equal(model.sumVnd(["4500000", null, "-500000"]), 4000000n);
  assert.equal(model.sumVnd(["9007199254740993", "1"]), 9007199254740994n);
  assert.equal(model.sumVnd(["0"]), 0n);
});

test('SO-GON-04: xem lại phiếu thu tay — tổng còn nợ trước → sau bằng BigInt; vượt nợ hay khách đang dư thì ra số dư', () => {
  assert.deepEqual(model.planReceiptPreview('1250000000', '50000000'), { beforeVnd: 1250000000n, afterVnd: 1200000000n, creditVnd: 0n });
  assert.deepEqual(model.planReceiptPreview('10000000', '25000000'), { beforeVnd: 10000000n, afterVnd: -15000000n, creditVnd: 15000000n });
  assert.deepEqual(model.planReceiptPreview('-5000000', '1000000'), { beforeVnd: -5000000n, afterVnd: -6000000n, creditVnd: 6000000n });
  assert.equal(model.planReceiptPreview('9007199254740993', '1').afterVnd, 9007199254740992n);
  assert.throws(() => model.planReceiptPreview('100', 50));          // tiền phải là chuỗi
  assert.throws(() => model.planReceiptPreview('100', '-5'));        // số tiền phiếu là số dương
});

test('SUA-PHIEU-01: xem trước khi sửa số tiền phiếu — trả lại số cũ rồi trừ số mới, bằng BigInt', () => {
  const change = (total, old, next) => model.planReceiptPreview(total, next, old).afterVnd;
  assert.equal(change('80000000', '7000000', '12000000'), 75000000n);
  assert.equal(change('80000000', '12000000', '7000000'), 85000000n);
  assert.equal(change('1000000', '1000000', '5000000'), -3000000n);
  assert.equal(change('0', '9007199254740993', '1'), 9007199254740992n);
  for (const bad of ['', '-5', 5, null]) assert.throws(() => change('100', '5', bad), undefined, String(bad));
});

test('PHU-PHI-01: cụm cột phụ phí, tổng tháng, số gõ tay theo dấu loại, Thành tiền trước → sau khi tính lại', () => {
  const lines = [{ id: 1, fee_type_id: 1, amount_vnd: '1200000' }, { id: 2, fee_type_id: 1, amount_vnd: '300000' },
    { id: 3, fee_type_id: 7, amount_vnd: '800000' }, { id: 4, fee_type_id: 8, amount_vnd: '-500000' }];
  assert.deepEqual(model.feeCells(lines, [1, 2]), { own: [1500000n, null], otherVnd: 300000n, otherCount: 2, totalVnd: 1800000n });
  assert.deepEqual(model.feeCells([], [1]), { own: [null], otherVnd: null, otherCount: 0, totalVnd: null });   // trống không phải 0
  assert.deepEqual(model.feeColumnTotals([lines, [], [{ id: 9, fee_type_id: 2, amount_vnd: '50' }]], [1, 2]),
    { own: [1500000n, 50n], otherVnd: 300000n });
  assert.deepEqual(model.feeColumnTotals([[]], [1]), { own: [null], otherVnd: null });
  assert.equal(model.parseFeeInput('1.200.000', 'positive'), 1200000n);
  // Khoảng trắng đầu cuối (một ô Excel kết thúc bằng xuống dòng) và dấu cách ngay sau dấu − + vẫn đọc.
  for (const text of ['  300000  ', '300000\r\n', '300.000', '300,000']) assert.equal(model.parseFeeInput(text, 'positive'), 300000n, JSON.stringify(text));
  for (const text of ['- 1.200.000', '−\u00a01.200.000']) assert.equal(model.parseFeeInput(text, 'negative'), -1200000n, JSON.stringify(text));
  // Còn khoảng trắng giữa hai ký tự thì từ chối, như ô Đơn giá: hai ô dán vào một ô không thành một số.
  for (const text of ['300 000', '300\u00a0000', '300 000 200 000', '300 200', '300000\n200000', '300000\t200000', '300.000 200.000', '6 500 000 700 000', '300 000 đ'])
    assert.throws(() => model.parseFeeInput(text, 'any'), { message: 'Số có dấu cách. Gõ như 300.000.' }, JSON.stringify(text));
  assert.throws(() => model.parseFeeInput('abc', 'positive'), /không đọc được/);
  // Dán cả cột phí: dòng có dấu cách thành lỗi của dòng đó, không bị bỏ lặng.
  assert.deepEqual(model.parseFeePaste('300 000\n200.000', 'positive').errors, ['Dòng 1: “300 000” không đọc được thành số tiền.']);
  assert.equal(model.parseFeeInput('-200.000', 'negative'), -200000n);
  assert.equal(model.parseFeeInput('  ', 'positive', { allowBlank: true }), null);
  assert.throws(() => model.parseFeeInput('', 'positive'), /khác 0/);
  assert.throws(() => model.parseFeeInput('0', 'any'), /khác 0/);
  assert.throws(() => model.parseFeeInput('200000', 'negative'), /Giảm trừ nhập số âm/);
  assert.throws(() => model.parseFeeInput('-1', 'positive'), /số dương/);
  assert.throws(() => model.parseFeeInput('1,2', 'positive'), /không đọc được/);
  // Dòng sổ gốc 75.000.000 + khoản 5.000.000, Thành tiền đang là 80.500.000: đặt Neo 1.000.000 → 81.000.000.
  const legacy = [{ id: 7, fee_type_id: 9, amount_vnd: '5000000' }];
  assert.deepEqual(phi.recountPreview('80500000', '75000000', legacy, { set: { typeId: 1, amountVnd: 1000000n } }),
    { beforeVnd: 80500000n, afterVnd: 81000000n, deltaVnd: 500000n });
  // Câu hỏi tại ô: phí từ 5 triệu lên 6 triệu (+1.000.000), chênh có sẵn của dòng −500.000, nên Thành tiền chỉ đổi +500.000.
  const asked = (ahead, set, saving) => phi.feeSetPreview('80500000', '75000000', legacy, ahead, set, saving);
  assert.deepEqual(asked(legacy, { typeId: 9, amountVnd: 6000000n }), { beforeVnd: 80500000n, afterVnd: 81000000n, deltaVnd: 500000n, oldVnd: 5000000n, gapVnd: -500000n });
  assert.deepEqual(asked(legacy, { typeId: 1, amountVnd: 1000000n }), { beforeVnd: 80500000n, afterVnd: 81000000n, deltaVnd: 500000n, oldVnd: 0n, gapVnd: -500000n });
  // Khoản 200.000 của dòng đó còn đang lưu: tính cả vào Thành tiền sau, và không nêu chênh vì không tách được.
  assert.deepEqual(asked([...legacy, { id: 'cho-1', fee_type_id: 8, amount_vnd: '200000' }], { typeId: 1, amountVnd: 1000000n }, true),
    { beforeVnd: 80500000n, afterVnd: 81200000n, deltaVnd: 700000n, oldVnd: 0n, gapVnd: 0n });
  assert.equal(phi.feeTotalAfter('75000000', legacy, { void: { lineId: '7' } }), 75000000n);
  assert.equal(phi.feeTotalAfter('75000000', legacy, { replace: { lineId: 7, amountVnd: 2000000n } }), 77000000n);
  assert.equal(phi.feeTotalAfter('75000000', legacy, { add: { typeId: 8, amountVnd: -1000000n } }), 79000000n);
  assert.equal(phi.feeTotalAfter('75000000', legacy, { set: { typeId: 9, amountVnd: null } }), 75000000n);
});

test('COT-CUOC-TAU-01: DV hải quan = đơn giá − cước tàu − nội địa; thiếu một số thì chưa tính, gõ cước tàu số dương ghi thành khoản trừ', () => {
  const row = (price, domestic, ocean) => ({ unit_price_vnd: price, domestic_vnd: domestic, fee_lines: ocean == null ? [] : [{ id: 1, fee_type_id: 40, amount_vnd: ocean }] });
  assert.deepEqual(phi.priceParts(row('40000000', '13500000', '-20000000'), 40), { domestic: 13500000n, customs: 6500000n });
  assert.deepEqual(phi.priceParts(row('40000000', '25000000', '-20000000'), 40).customs, -5000000n);
  assert.deepEqual(phi.priceParts(row('40000000', '13500000', null), 40), { domestic: 13500000n, customs: null });
  assert.deepEqual(phi.priceParts(row('40000000', null, '-20000000'), 40), { domestic: null, customs: null });
  assert.equal(phi.priceParts(row(null, '13500000', '-20000000'), 40).customs, null);
  assert.deepEqual(phi.pricePartTotals([row('40000000', '13500000', '-20000000'), row('40000000', '14500000', null)], 40), { domestic: 28000000n, customs: 6500000n });
  assert.deepEqual(phi.pricePartTotals([row('40000000', null, null)], 40), { domestic: null, customs: null });
  // Chuyến đã có giá mà chưa có cước tàu: nợ đang cao hơn thật. Chưa có giá, đã có cước tàu hay sổ không có cột đó thì không phải.
  assert.deepEqual([row('40000000', null, null), row('40000000', null, '-20000000'), row(null, null, null)].map(trip => phi.oceanMissing(trip, 40)), [true, false, false]);
  assert.equal(phi.oceanMissing(row('40000000', null, null), null), false);
  const ocean = { system_key: 'ocean', sign: 'negative' };
  assert.equal(phi.feeSign(ocean), 'subtract');
  assert.equal(phi.feeSign({ system_key: 'discount', sign: 'negative' }), 'negative');
  assert.equal(model.parseFeeInput('20.000.000', phi.feeSign(ocean)), -20000000n);
  assert.equal(model.parseFeeInput('-20.000.000', phi.feeSign(ocean)), -20000000n);
  assert.equal(model.parseFeeInput('', 'domestic', { allowBlank: true }), null);
  assert.throws(() => model.parseFeeInput('-1', 'domestic'), /Nội địa nhập số dương/);
  assert.throws(() => model.parseFeeInput('0', 'domestic'), /khác 0/);
  // Debit note mẫu v3: cước tàu là một cột riêng số âm, tổng bằng tổng Thành tiền; không có Nội địa, DV hải quan (mẫu v4 có, DEBIT-NOTE-07).
  const note = model.debitNote({ trips: [{ ...dnTrip('2025-12', '05', 'NANSHA', 40000000, [[40, -20000000]]), domestic_vnd: '13500000' }], legacy_rows: [], adjustments: [] },
    '2025-12', [...dnFeeTypes, { id: 40, name: 'Cước tàu', system_key: 'ocean' }]);
  assert.equal(note.totalVnd, 20000000n);
  assert.deepEqual(note.feeColumns.map(fee => [fee.code, fee.totalVnd]), [['LUMP_SUM', 40000000n], ['OCEAN_FREIGHT', -20000000n]]);
});

test('SO-KHACH-MOT-TO-01: số để chia bề ngang cột không ngắn hơn số của dòng nào hay số ở dòng tổng; không có tiền thì "0"', () => {
  const line = (type, amount) => ({ fee_type_id: type, amount_vnd: amount });
  const rows = [
    { unit_price_vnd: '34000000', amount_vnd: '37000000', vat_vnd: '2960000', fee_lines: [line(1, '3000000')] },
    { unit_price_vnd: null, amount_vnd: null, vat_vnd: null, fee_lines: [line(1, '-9500000'), line(7, '700000')] },
    { current: { unit_price_vnd: '90000000', counted_vnd: '93000000' }, fee_lines: [] }];
  const view = { shownCols: [1, 2], shownFeeIds: [1, 2], oceanId: null, chargesVnd: '130000000' };
  // Cộng trị tuyệt đối: cột Phí 1 hiện 3.000.000 và −9.500.000, tổng −6.500.000, đều không dài hơn "−12.500.000".
  assert.deepEqual(phi.widestAmounts(rows, view), { price: '124.000.000', fees: ['−12.500.000', '0'], other: '700.000', vat: '2.960.000', amount: '132.960.000' });
  assert.equal(phi.widestAmounts(rows, { ...view, chargesVnd: '1300000000' }).amount, '1.300.000.000', 'phát sinh của tháng dài hơn tổng các dòng (điều chỉnh cả tháng)');
  assert.deepEqual(phi.widestAmounts([], { ...view, chargesVnd: null }), { price: '0', fees: ['0', '0'], other: '0', vat: '0', amount: '0' });
  // Sổ có Cước tàu: hai cột tách giá cũng tính; chưa đủ số để tách thì không kéo cột rộng ra.
  const ocean = [{ unit_price_vnd: '40000000', domestic_vnd: '13500000', amount_vnd: '20000000', fee_lines: [line(40, '-20000000')] },
    { unit_price_vnd: '40000000', domestic_vnd: null, amount_vnd: '40000000', fee_lines: [] }];
  assert.deepEqual(phi.widestAmounts(ocean, { shownCols: [40, 'customs', 'domestic'], shownFeeIds: [40], oceanId: 40, chargesVnd: null }).fees, ['−20.000.000', '6.500.000', '13.500.000']);
});

test('COT-CUOC-TAU-01: cột phí vẽ ra: tháng hiện tại hiện đủ, tháng cũ ẩn cột trống; sổ có Cước tàu chỉ giữ cột riêng, Cước tàu và hai cột tách giá đứng đầu', () => {
  const shared = [{ fee_type_id: 1 }, { fee_type_id: 2 }], own = [{ fee_type_id: 41, book: true }, { fee_type_id: 40, book: true, ocean: true }];
  const row = (types, domestic = null) => ({ domestic_vnd: domestic, fee_lines: types.map(type => ({ fee_type_id: type, amount_vnd: '1' })) });
  const view = (columns, rows, open, showAll = null) => { const { shownCols, feeEmpty, feeShowAll, oceanId } = phi.feeView(columns, rows, open, showAll); return [shownCols, feeEmpty, feeShowAll, oceanId]; };
  assert.deepEqual(view(shared, [row([2])], true), [[1, 2], 1, true, null]);
  assert.deepEqual(view(shared, [row([2])], false), [[2], 1, false, null]);
  assert.deepEqual(view(shared, [row([2])], false, true), [[1, 2], 1, true, null]);
  assert.deepEqual(view([...shared, ...own], [row([2])], true), [[40, 'customs', 'domestic', 2, 41], 1, false, 40]);
  assert.deepEqual(view([...shared, ...own], [row([2])], true, true), [[40, 'customs', 'domestic', 1, 2, 41], 1, true, 40]);
  // Tháng cũ: chưa nhập gì thì không hiện cột nào; có số nội địa thì hiện đủ ba cột.
  assert.deepEqual(view([...shared, ...own], [row([])], false), [[], 4, false, 40]);
  assert.deepEqual(view([...shared, ...own], [row([], '5')], false), [[40, 'customs', 'domestic'], 3, false, 40]);
  // CUOC-TAU-TRA-HO-01: cột Cước tàu trả hộ chỉ vài cont có: còn trống thì ẩn cả ở tháng hiện tại, có số thì hiện.
  const paid = [...shared, ...own, { fee_type_id: 42, book: true }], types = [{ id: 42, name: 'Cước tàu trả hộ', system_key: null }];
  assert.deepEqual(phi.feeView(paid, [row([40])], true, null, types).shownCols, [40, 'customs', 'domestic', 41]);
  assert.deepEqual(phi.feeView(paid, [row([40, 42])], true, null, types).shownCols, [40, 'customs', 'domestic', 41, 42]);
  // COT-PHI-CANH-KHAC-01: cột vừa thêm còn trống vẫn hiện ở mọi tháng và không tính là cột trống đang ẩn; loại không phải cột của sổ thì thôi.
  // PHI-ROI-O-01: cột đang có số chờ ở ô thì không ẩn, dù sổ chưa có khoản nào loại đó; loại không có trong cột của sổ thì không tự thêm cột.
  const held = waitingFees => phi.feeView([1, 2, 3].map(id => ({ fee_type_id: id })), [row([1])], true, false, [], new Set(), [], waitingFees);
  assert.deepEqual([held([]).shownCols, held([{ type: '3' }]).shownCols, held([{ type: '3' }]).feeEmpty, held([{ type: '9' }]).shownCols], [[1], [1, 3], 1, [1]]);
  const kept = (columns, rows, open, showAll = null) => { const { shownCols, feeEmpty } = phi.feeView(columns, rows, open, showAll, types, new Set([1, 42, 99])); return [shownCols, feeEmpty]; };
  assert.deepEqual(kept(shared, [row([])], false), [[1], 1]);
  assert.deepEqual(kept(shared, [row([])], true, false), [[1], 1]);
  assert.deepEqual(kept(paid, [row([40])], true), [[40, 'customs', 'domestic', 1, 41, 42], 1]);
});

// DEBIT-NOTE-02 (mẫu v3): số container giả nhưng đúng chữ số kiểm tra ISO 6346; số tiền theo các trường hợp kiểm thử của đặc tả.
const dnFeeTypes = [{ id: 1, name: "Neo" }, { id: 2, name: "Điện" }, { id: 3, name: "Ghép" }, { id: 4, name: "Bảo hiểm" }, { id: 5, name: "Kiểm định" },
  { id: 6, name: "Health cert" }, { id: 7, name: "Khác" }, { id: 8, name: "Giảm trừ" }, { id: 9, name: "Phụ phí ban đầu" }, { id: 10, name: "Lưu kho" }, { id: 11, name: "Phí hủy cont" }];
const dnContainer = serial => { for (let digit = 0; digit < 10; digit++) { const id = `TSTU${String(serial).padStart(6, "0")}${digit}`; if (model.containerCheck(id).valid) return id; } return null; };
let dnSerial = 0;
const dnTrip = (month, day, port, price, lines = [], extra = {}) => ({ id: ++dnSerial, month: `${month}-01`, container: dnContainer(dnSerial), carrier: "IAL", shipper: "SHIPPER",
  event_date: `${month}-${day}`, origin: "DAKLAK", destination: port, unit_price_vnd: String(price), status: "confirmed", is_missing_price: false, is_fee_only: false,
  fee_lines: lines.map(([type, amount, note]) => ({ fee_type_id: type, amount_vnd: String(amount), note: note ?? null })),
  amount_vnd: String(price + lines.reduce((sum, [, amount]) => sum + amount, 0)), ...extra });
const dnDoc = (extra = {}) => ({ number: "HTH-2512-001", issueDate: "2026-10-30", paymentDays: 15, service: "Sea freight 海运", vatNo: "",
  issuer: { name: "ISSUER CO., LTD", taxId: "0000000001" }, buyer: { display: "BUYER", legal: "BUYER LEGAL CO., LTD", address: "Address" },
  payment: { beneficiary: "ISSUER CO., LTD", bank: "Bank", account: "000111", swift: "BANKXXXX", currency: "USD" }, usd: { on: false }, ...extra });

test("DEBIT-NOTE-02 tháng 12/2025: 5 container, tóm tắt theo cảng, TOTAL DUE 409,500,000, chỉ chuyến đã xác nhận của tháng", () => {
  const ledger = {
    trips: [
      dnTrip("2025-12", "01", "XIAMEN", 70000000, [[7, 4500000]]), dnTrip("2025-12", "06", "NANSHA", 80000000, [[7, 4500000]]),
      dnTrip("2025-12", "28", "XIAMEN", 80000000, [[7, 3000000]]), dnTrip("2025-12", "31", "XIAMEN ", 80000000, [[7, 4500000]]),
      dnTrip("2025-12", "05", "QINGDAO", 1, [], { status: "pending_review" }), dnTrip("2025-12", "05", "QINGDAO", 1, [], { status: "rejected" }),
      dnTrip("2025-12", "05", "QINGDAO", 1, [], { deleted: true }), dnTrip("2026-01", "02", "QINGDAO", 1),
    ],
    legacy_rows: [
      { id: 21, month: "2025-12-01", kind: "trip", editable: true, fee_lines: [{ fee_type_id: 9, amount_vnd: "3000000" }], display: { row: 4 },
        current: { container: dnContainer(900), carrier: "YM", shipper: "SHIPPER", event_date: "2025-12-28", origin: "Dak Lak", destination: "Xiamen",
          unit_price_vnd: "80000000", counted_vnd: "83000000", deleted: false } },
      { id: 22, month: "2025-12-01", kind: "receipt", display: { row: 5 } },
    ],
    adjustments: [{ month: "2025-12-01", legacy_row_id: null, amount_vnd: "5" }, { month: "2025-12-01", legacy_row_id: 21, amount_vnd: "30" }],
  };
  const note = model.debitNote(ledger, "2025-12", dnFeeTypes);
  assert.deepEqual(note.rows.map(row => [row.no, model.dnDate(row.date), row.port.text]),
    [[1, "01 Dec 2025", "Xiamen"], [2, "06 Dec 2025", "Nansha"], [3, "28 Dec 2025", "Xiamen"], [4, "28 Dec 2025", "Xiamen"], [5, "31 Dec 2025", "Xiamen"]]);
  assert.equal(note.rows[3].place.text, "Dak Lak");
  assert.equal(note.rows[0].place.text, "Dak Lak");   // DAKLAK chuẩn thành "Dak Lak"
  assert.equal(note.totalVnd, 409500000n);
  assert.equal(note.subtotalVnd, note.totalVnd);
  assert.deepEqual(note.summary, [{ port: "Xiamen", portCn: "厦门港", containers: 4, lumpSumVnd: 310000000n, otherVnd: 15000000n },
    { port: "Nansha", portCn: "广州南沙港", containers: 1, lumpSumVnd: 80000000n, otherVnd: 4500000n }]);
  assert.deepEqual([note.lumpSumVnd, note.otherVnd, note.additionalVnd, note.containerCount], [390000000n, 19500000n, null, 5]);
  assert.deepEqual(note.feeColumns.map(fee => [fee.code, fee.totalVnd]), [["LUMP_SUM", 390000000n], ["OTHER", 19500000n]]);
  assert.deepEqual(note.excelColumns.map(fee => fee.code), ["LUMP_SUM", "STORAGE", "TRUCKING", "GENSET", "OVERSTAY", "HC_FEE", "CANCELLATION", "AMENDMENT", "OTHER"]);
  assert.deepEqual([note.pendingCount, note.adjustmentCount, note.complete, note.period, note.lastLoadingDate], [1, 1, true, "Dec 2025", "2025-12-31"]);
  assert.equal(model.vndInWords(note.totalVnd), "SAY VIETNAM DONG FOUR HUNDRED NINE MILLION FIVE HUNDRED THOUSAND ONLY");
  assert.equal(model.addDays("2026-10-30", 15), "2026-11-14");
  assert.equal(model.dnDate(model.addDays("2026-10-30", 15)), "14 Nov 2026");
  assert.deepEqual(model.debitNoteChecks(note, dnDoc()).map(item => item.level), ["info", "info"]);
});

test("DEBIT-NOTE-02 tháng 8/2026: 99 container + 1 dòng phí hủy không đánh số, tổng từng loại phí và USD quy đổi một lần", () => {
  const trips = [];
  for (let index = 0; index < 99; index++) trips.push(dnTrip("2026-08", String(1 + (index % 28)).padStart(2, "0"), index % 3 ? "XIAMEN" : "QINGDAO",
    index < 98 ? 82000000 : 8150000000 - 98 * 82000000));
  trips[3].fee_lines = [{ fee_type_id: 10, amount_vnd: "57500000" }];
  trips[7].fee_lines = [{ fee_type_id: 3, amount_vnd: "13000000" }];
  trips[11].fee_lines = [{ fee_type_id: 2, amount_vnd: "3600000" }];
  trips[15].fee_lines = [{ fee_type_id: 1, amount_vnd: "60000000" }];
  for (const index of [3, 7, 11, 15]) trips[index].amount_vnd = String(BigInt(trips[index].unit_price_vnd) + BigInt(trips[index].fee_lines[0].amount_vnd));
  trips.push({ id: ++dnSerial, month: "2026-08-01", container: null, event_date: "2026-08-20", status: "confirmed", is_fee_only: true, is_missing_price: false,
    unit_price_vnd: null, amount_vnd: "25000000", fee_lines: [{ fee_type_id: 11, amount_vnd: "25000000", note: "Booking BK1" }] });
  const note = model.debitNote({ trips, legacy_rows: [] }, "2026-08", dnFeeTypes);
  assert.equal(note.containerCount, 99);
  assert.equal(note.rows.at(-1).no, 99);
  assert.deepEqual(note.charges, [{ date: "2026-08-20", code: "CANCELLATION", note: "Booking BK1", amountVnd: 25000000n }]);
  assert.deepEqual(note.feeColumns.map(fee => [fee.code, fee.totalVnd]), [["LUMP_SUM", 8150000000n], ["STORAGE", 57500000n], ["TRUCKING", 13000000n],
    ["GENSET", 3600000n], ["OVERSTAY", 60000000n], ["CANCELLATION", 25000000n]]);
  assert.equal(note.totalVnd, 8309100000n);
  assert.deepEqual([note.additionalVnd, note.otherVnd, note.subtotalVnd], [25000000n, 159100000n, 8309100000n]);
  assert.equal(note.summary.reduce((sum, item) => sum + item.containers, 0), 99);
  assert.equal(model.usdText(model.usdCents(note.totalVnd, model.parseRate("25,950"))), "320,196.53");
  assert.equal(model.usdText(model.usdCents(note.totalVnd, model.parseRate("25750"))), "322,683.50");
  assert.equal(model.vndInWords(note.totalVnd), "SAY VIETNAM DONG EIGHT BILLION THREE HUNDRED NINE MILLION ONE HUNDRED THOUSAND ONLY");
});

test("DEBIT-NOTE-02 số container ISO 6346, số bằng chữ, mã loại phí, chuẩn tên nơi, tỷ giá", () => {
  assert.deepEqual(model.containerCheck("mauu 5500008"), { id: "MAUU5500008", valid: true, reason: null, expected: 8 });
  assert.equal(model.containerCheck("MAUU5500009").reason, "check");
  assert.equal(model.containerCheck("MA0U5500006").reason, "format");
  assert.equal(model.containerCheck("51C-12345").valid, false);
  assert.equal(model.vndInWords(12019000001n), "SAY VIETNAM DONG TWELVE BILLION NINETEEN MILLION ONE ONLY");
  assert.equal(model.vndInWords(21n), "SAY VIETNAM DONG TWENTY-ONE ONLY");
  assert.equal(model.vndInWords(0n), "SAY VIETNAM DONG ZERO ONLY");
  assert.equal(model.vndInWords(-1n), null);
  assert.deepEqual(dnFeeTypes.map(type => model.dnFeeCode(type.name)), ["OVERSTAY", "GENSET", "TRUCKING", "INSURANCE", "INSPECTION", "HC_FEE", "OTHER", "DISCOUNT",
    "OTHER", "STORAGE", "CANCELLATION"]);
  assert.equal(model.dnFeeCode("Nâng hạ"), "OTHER");
  assert.deepEqual(["Cước tàu", "Cước tàu trả hộ"].map(model.dnFeeCode), ["OCEAN_FREIGHT", "OCEAN_PAID"]);
  assert.deepEqual(model.dnPlace("GIA LAI + DAKLAK", model.DN_PLACES), { text: "Gia Lai + Dak Lak", cn: "嘉莱省 + 多乐省", known: true });
  assert.deepEqual(model.dnPlace("KHO MOI", model.DN_PLACES), { text: "Kho Moi", cn: "", known: false });
});

test("DIA-DIEM-01: tên tiếng Trung của nơi đóng hàng, cảng đến và cửa khẩu theo cách ghi thật trên Sheet", () => {
  const place = raw => model.dnPlace(raw, model.DN_PLACES);
  const port = raw => model.dnPlace(raw, model.DN_PORTS);
  // Tỉnh, huyện viết đủ: có trong danh mục, không còn cảnh báo.
  assert.deepEqual(place("PHAN THIET"), { text: "Phan Thiet", cn: "平顺省潘切市", known: true });
  assert.deepEqual(place("TIEN GIANG"), { text: "Tien Giang", cn: "前江省", known: true });
  assert.deepEqual(place("CỦ CHI"), { text: "Cu Chi", cn: "胡志明市古芝县", known: true });
  // Tên kho: giữ chữ gốc, ngoài danh mục, nhưng kèm tên Trung của địa danh ở đầu/cuối tên.
  assert.deepEqual(place("KIM CƯƠNG TB"), { text: "Kim Cương Tb", cn: "同奈省壮奔县", known: false });
  assert.equal(place("A TẮC - Đ.QUÁN 119").cn, "同奈省定贯县");
  assert.equal(place("LÂM THUẬN 3 - ĐQ").cn, "同奈省定贯县");
  assert.equal(place("CỬU LONG - BẾN TRE").cn, "槟椥省");
  assert.equal(place("FARM 3 DẦU TIẾNG BD").cn, "平阳省油汀县");
  assert.equal(place("KRÔNG PẮC-DAK LAK").cn, "多乐省克容帕县");
  assert.equal(place("BUÔN HỒ - DAKLAK").cn, "多乐省");
  assert.equal(place("TÂY NINH 2").cn, "西宁省");
  assert.equal(place("CÙ BỊ - VŨNG TÀU").cn, "巴地头顿省");
  assert.equal(place("T&T LA + CỬU LONG BT").cn, "隆安省");   // BT vừa là Bến Tre vừa là Bình Thuận: không đoán
  // Địa danh nằm giữa tên công ty, hoặc không có địa danh: không có tên Trung.
  assert.equal(place("KHO BINH THUAN PHAT").cn, "");
  assert.equal(place("HƯNG THỊNH").cn, "");
  assert.equal(place("—").cn, "");
  // Cảng đến.
  assert.deepEqual(port("SHANGHAI"), { text: "Shanghai", cn: "上海港", known: true });
  assert.deepEqual(port("QINGDAO "), { text: "Qingdao", cn: "青岛港", known: true });
  assert.deepEqual(port("HONGKONG"), { text: "Hong Kong", cn: "香港", known: true });
  assert.deepEqual(port("KAOHSIUNG - TAIWAN"), { text: "Kaohsiung", cn: "高雄港", known: true });
  assert.deepEqual(port("N-PORT KLANG"), { text: "Port Klang North Port", cn: "巴生北港", known: true });
  assert.deepEqual(port("ZHAPU"), { text: "Zhapu", cn: "嘉兴乍浦港", known: true });
  // Cửa khẩu chuyến bộ: chữ Hán sẵn trong ô không làm lệch, in cặp tên bên Trung—bên Việt.
  assert.deepEqual(port("TÀ LÙNG (水口)"), { text: "Ta Lung", cn: "水口—驮隆口岸", known: true });
  assert.deepEqual(port("TÂN THANH (蒲寨)"), { text: "Tan Thanh", cn: "浦寨—新清口岸", known: true });
  assert.deepEqual(port("CHIMA"), { text: "Chi Ma", cn: "爱店—支码口岸", known: true });
  assert.deepEqual(port("THANH THUỶ"), { text: "Thanh Thuy", cn: "天保—清水口岸", known: true });
  assert.deepEqual(port("MÓNG CÁI - ĐÔNG HƯNG"), { text: "Mong Cai", cn: "东兴—芒街口岸", known: true });
  assert.equal(port("THIÊN BẢO").known, false);   // chưa xác nhận có trùng Thanh Thủy không
  assert.equal(model.dnPlaceText(port("SHANGHAI")), "Shanghai  上海港");
  assert.equal(model.dnPlaceText(place("KHO MOI")), "Kho Moi");
  assert.deepEqual(["25,950", "25950", "25.950", "0", ""].map(model.parseRate), [25950n, 25950n, null, null, null]);
  assert.equal(model.usdCents(1n, 3n), 33n);   // 1 VND ÷ 3 = 0.33 USD
  assert.equal(model.usdCents(5n, 1000n), 1n);   // 0.005 làm tròn lên 0.01
  assert.equal(model.dnDate("2025-02-30"), "");
  assert.equal(model.suggestNumber("HTH", "2025-12"), "HTH-2512-001");
});

test("DEBIT-NOTE-02 kiểm tra trước khi phát hành: chặn lỗi chắc chắn, cảnh báo điểm bất thường", () => {
  const dup = dnTrip("2026-09", "02", "XIAMEN", 80000000);
  const trips = [dup, { ...dup, id: ++dnSerial }, dnTrip("2026-09", "10", "XIAMEN", 0), dnTrip("2026-09", "11", "THIEN BAO", 1, [], { origin: "KHO MOI" }),
    dnTrip("2026-09", "12", "XIAMEN", 1, [], { container: "MA0U5500006" }), dnTrip("2026-09", "13", "XIAMEN", 1, [], { unit_price_vnd: null, amount_vnd: null, is_missing_price: true }),
    { id: ++dnSerial, month: "2026-09-01", container: null, event_date: "2026-09-14", status: "confirmed", is_fee_only: true, unit_price_vnd: null, amount_vnd: "100",
      fee_lines: [{ fee_type_id: 7, amount_vnd: "100", note: "Gọi 0912 345 678" }] }];
  const note = model.debitNote({ trips }, "2026-09", dnFeeTypes);
  const checks = model.debitNoteChecks(note, dnDoc({ issueDate: "2026-09-05", buyer: { display: "B" }, payment: { beneficiary: "OTHER CO", bank: "B", account: "1", swift: "S" },
    usd: { on: true, rate: "25,950", source: "", date: "2026-09-05" } }));
  const texts = checks.map(item => `${item.level}: ${item.text}`);
  for (const pattern of [/^block: 1 dòng chưa có giá/, /^block: Số container sai theo ISO 6346: MA0U5500006/, new RegExp(`^block: Container trùng trong chứng từ: ${dup.container}`),
    /^block: Còn thiếu: Tên pháp lý của khách, Địa chỉ của khách\.$/, /^block: Bật quy đổi USD nhưng thiếu/, /^block: Mô tả hoặc ghi chú có chuỗi giống số điện thoại/,
    /^warn: Chủ tài khoản nhận tiền khác bên phát hành/, /^warn: Ngày phát hành sớm hơn ngày đóng hàng cuối cùng \(13 Sep 2026\)/,
    /^warn: Nơi đóng hàng ngoài danh mục: Kho Moi/, /^warn: Cảng đến ngoài danh mục: Thien Bao/, /^warn: 1 container có đơn giá bằng 0/])
    assert.ok(texts.some(text => pattern.test(text)), `${pattern} trong\n${texts.join("\n")}`);
  // Tổng thiếu giá thì để trống, không coi là 0.
  assert.deepEqual([note.totalVnd, note.subtotalVnd, note.complete], [null, null, false]);
  // Thành tiền dòng khác số trên sổ thì chặn (kiểm tra chéo cách cộng).
  const off = model.debitNote({ trips: [dnTrip("2026-09", "02", "XIAMEN", 100, [], { amount_vnd: "101" })] }, "2026-09", dnFeeTypes);
  assert.match(model.debitNoteChecks(off, dnDoc()).map(item => item.text).join(" "), /Thành tiền đơn giá \+ phí khác số trên sổ/);
});

test("DEBIT-NOTE-02 dòng sổ gốc không có bản sửa đọc theo Sheet; dòng không container thành ADDITIONAL CHARGES", () => {
  const ledger = { legacy_rows: [
    { month: "2026-10-01", kind: "trip", editable: false, source_total_vnd: "900", fee_lines: [],
      display: { container: "MAUU5500008", carrier: "C", date: "2026-10-02", from: "A", to: "B", unit_price: "900", flags: [] } },
    { month: "2026-10-01", kind: "trip", editable: false, source_total_vnd: "0", fee_lines: [],
      display: { container: dnContainer(77), date: "2026-10-01", unit_price: "", flags: ["MISSING_PRICE"] } },
    { month: "2026-10-01", kind: "trip", editable: false, source_total_vnd: "70", fee_lines: [{ fee_type_id: 1, amount_vnd: "70" }],
      display: { container: "", date: null, unit_price: "", flags: [] } },
  ] };
  const note = model.debitNote(ledger, "2026-10", [{ id: 1, name: "Neo" }]);
  assert.deepEqual(note.rows.map(row => [row.container, row.lumpSumVnd, row.amountVnd]), [[dnContainer(77), null, null], ["MAUU5500008", 900n, 900n]]);
  assert.deepEqual(note.charges, [{ date: null, code: "OVERSTAY", note: "", amountVnd: 70n }]);
  assert.deepEqual([note.missingCount, note.totalVnd, note.lumpSumVnd], [1, null, null]);
});

test("tách phụ phí theo bảng PS: chỉ ghi 'Tổng tiền không đổi' khi mọi chuyến giữ tổng", () => {
  const ready = [
    { before: [{ fee_type_id: 9, amount_vnd: "2000000" }], after: [{ fee_type_id: 1, amount_vnd: "1500000" }, { fee_type_id: 2, amount_vnd: "500000" }] },
    { before: [{ fee_type_id: 7, amount_vnd: "800000" }], after: [{ fee_type_id: 3, amount_vnd: "800000" }] }];
  assert.deepEqual(model.planPsFees(ready), { count: 2, totalVnd: 2800000n, same: true, fills: 0 });
  const changed = [...ready, { before: [{ fee_type_id: 7, amount_vnd: "100" }], after: [{ fee_type_id: 1, amount_vnd: "101" }] }];
  assert.deepEqual(model.planPsFees(changed), { count: 3, totalVnd: null, same: false, fills: 0 });
  assert.deepEqual(model.planPsFees([{ before: [], after: [] }]), { count: 1, totalVnd: null, same: false, fills: 0 });
  assert.deepEqual(model.planPsFees([]), { count: 0, totalVnd: 0n, same: false, fills: 0 });
  // MAY-PS-01: dòng sổ gốc ghi đủ khoản đã tính trong TOTAL thì khác tổng khoản mà vẫn được, chỉ khi server đánh dấu `fill`.
  const fill = { fill: true, before: [{ amount_vnd: '3500000' }], after: [{ amount_vnd: '3500000' }, { amount_vnd: '10000000' }] };
  assert.deepEqual(model.planPsFees([fill]), { count: 1, totalVnd: 13500000n, same: true, fills: 1 });
  assert.deepEqual(model.planPsFees([{ ...fill, fill: false }]), { count: 1, totalVnd: null, same: false, fills: 0 });
  // Ô PS =631579/2: số lẻ viết kiểu Việt kèm số Sheet hiện (#,##0 làm tròn) để tìm được ô; số không lẻ hoặc chữ lạ thì null.
  assert.deepEqual(model.psOddText("315789.5"), { exact: "315.789,5", shown: "315.790" });
  assert.deepEqual(model.psOddText("315789.47"), { exact: "315.789,47", shown: "315.789" });
  assert.deepEqual(model.psOddText(" 999.5 "), { exact: "999,5", shown: "1.000" });
  for (const raw of ["315789", "-5.5", "1,500.5", "abc", "", null, undefined]) assert.equal(model.psOddText(raw), null, String(raw));
  // Thành tiền trước, sau trong hộp trả lời: chỉ khi Thành tiền đúng bằng đơn giá cộng phụ phí đang tính; thiếu số hay sổ cộng VAT thì không đoán.
  assert.deepEqual(model.psFeePreview("14000000", "14000000", null, "2500000"), { beforeVnd: 14000000n, afterVnd: 16500000n });
  assert.deepEqual(model.psFeePreview("14500000", "14000000", "500000", "2500000"), { beforeVnd: 14500000n, afterVnd: 16500000n });
  assert.equal(model.psFeePreview("15120000", "14000000", "0", "2500000"), null, "Thành tiền đã cộng VAT");
  for (const row of [[null, "14000000", "0", "1"], ["14000000", null, "0", "1"], ["14000000", "14000000", "0", null]]) assert.equal(model.psFeePreview(...row), null);
  const names = { 1: "Neo", 2: "Điện" };
  assert.equal(model.feeLinesText(ready[0].after, id => names[id]), "Neo 1.500.000 + Điện 500.000");
});

test('BANG-GIA-05: mức đổi giá một ô của bảng giá — chính xác, có dấu, thiếu một bên thì không có', () => {
  assert.equal(model.priceTableChange('67000000', '69000000'), 2000000n);
  assert.equal(model.priceTableChange('82000000', '79000000'), -3000000n);
  assert.equal(model.priceTableChange('9007199254740993', '9007199254740995'), 2n);
  assert.equal(model.priceTableChange(null, '69000000'), null);
  assert.equal(model.priceTableChange('0', null), null);
  assert.throws(() => model.priceTableChange(67000000, '69000000'));   // tiền phải là chuỗi
});

test('GHI-CHU-CHUYEN-01: ghi chú vá đúng ô của đúng dòng, ghi chú ô khác còn nguyên, không đụng số tiền và không đánh dấu đang lưu', () => {
  globalThis.window ??= globalThis;
  require('./so-khach-v7-ghi-chu-ui.js');
  require('./so-khach-v7-lich-su-cau.js');
  const { patch } = window.SoKhachV7LiveParts.note, old = { text: 'cũ', by: 'Lan', at: null };
  const ledger = { trips: [{ id: 11, amount_vnd: '50', cell_notes: { route: old } }], legacy_rows: [{ id: 11, current: { container: 'C', counted_vnd: '9' }, cell_notes: { container: old, 'fee:3': old } }] };
  const before = structuredClone(ledger);
  const trip = patch(ledger, { target: { trip_id: 11 }, field: 'unit_price_vnd', note: 'chờ hóa đơn' });
  assert.deepEqual(trip.trips, [{ id: 11, amount_vnd: '50', cell_notes: { route: old, unit_price_vnd: { text: 'chờ hóa đơn', by: null, at: null } } }]);
  assert.deepEqual(trip.legacy_rows, before.legacy_rows, 'cùng mã số nhưng khác loại dòng thì không đụng');
  const legacy = patch(ledger, { target: { legacy_row_id: 11 }, field: 'fee:3', note: '' });
  assert.deepEqual(legacy.legacy_rows, [{ id: 11, current: { container: 'C', counted_vnd: '9' }, cell_notes: { container: old } }]);
  assert.equal(patch(ledger, { target: { trip_id: 99 }, field: 'route', note: 'x' }), null);
  assert.deepEqual(ledger, before);
  assert.deepEqual(['amount_vnd', 'fee:3', 'domestic'].map(field => globalThis.LichSuCau.noteField(field, id => `loại ${id}`)), ['Thành tiền', 'loại 3', 'Nội địa']);
});

test('VAT-MOT-CHUYEN-01: bỏ VAT vá đúng dòng và chờ số máy chủ; dán giá, dán phí ở chuyến đó không nhắc VAT', () => {
  const ledger = { vat: [{ from_month: '2026-09-01', base: 'row', rate_pct: 8, price: true, other: true, except: [] }], total_outstanding_vnd: '108',
    trips: [{ id: 11, month: '2026-09-01', status: 'confirmed', container: 'DEMU1234567', unit_price_vnd: '100', other_fee_vnd: null, amount_vnd: '108', vat_vnd: '8', vat_skip: false, fee_lines: [] }],
    legacy_rows: [{ id: 11, vat_vnd: '8', vat_skip: false, current: { container: 'C', counted_vnd: '100' } }] };
  const before = structuredClone(ledger);
  const web = phi.patchRowVat(ledger, { target: { trip_id: 11 }, skip: true });
  assert.deepEqual([web.trips[0].vat_skip, web.trips[0].saving, web.trips[0].amount_vnd, web.legacy_rows[0].vat_skip], [true, true, '108', false]);
  const old = phi.patchRowVat(ledger, { target: { legacy_row_id: 11 }, skip: true });
  assert.deepEqual([old.legacy_rows[0].vat_skip, old.legacy_rows[0].saving, old.trips[0].vat_skip], [true, true, false]);
  assert.equal(phi.patchRowVat(ledger, { target: { trip_id: 99 }, skip: true }), null);
  assert.deepEqual(ledger, before);
  const price = { mode: 'container', rows: [{ line: 1, container: 'DEMU1234567', priceVnd: '200' }] };
  const skipped = { ...ledger, trips: [{ ...ledger.trips[0], vat_vnd: '0', amount_vnd: '100', vat_skip: true }] };
  assert.deepEqual([ledger, skipped].map(data => model.planPricePaste(price, data).vatExcluded), [true, false]);
  assert.deepEqual([ledger, skipped].map(data => model.planFeePaste(price, data, [], 3).vatExcluded), [true, false]);
});

test('THEO-BOOKING-01: Lịch sử nói ngày, booking cũ và mới khi máy lấy theo Sheet, và chuyển tháng nếu có', () => {
  globalThis.CongNoFormat ??= require('./cong-no-format.js');
  require('./so-khach-v7-lich-su-cau.js');
  const { describeEvent } = globalThis.LichSuCau.create({ fmt: String, dateText: iso => iso.split('-').reverse().join('/'), monthKey: iso => String(iso ?? '').slice(0, 7),
    monthLabel: key => `${Number(key.slice(5, 7))}/${key.slice(0, 4)}`, model, feeTypeName: String, snapshot: () => null });
  const said = (field, value, target_value, extra = {}) => describeEvent({ kind: 'sheet_conflict_resolved', actor: 'may-theo-sheet', before: { value }, after: { field, target_value, decision: 'use_sheet', ...extra } });
  assert.equal(said('booking', 'BK1', 'BK2'), 'Số booking: BK1 → BK2 · Lấy Sheet');
  assert.equal(said('event_date', '2026-11-29', '2026-11-30'), 'Ngày chuyến: 29/11/2026 → 30/11/2026 · Lấy Sheet');
  assert.equal(said('event_date', '2026-11-30', '2026-12-01', { moved_from_month: '2026-11-01', moved_to_month: '2026-12-01' }),
    'Ngày chuyến: 30/11/2026 → 01/12/2026 · Chuyển tháng 11/2026 → 12/2026 · Lấy Sheet');
  assert.equal(said('event_date', '2026-11-30', '2026-12-01', { moved_from_month: '2026-11-01', moved_to_month: '2026-12-01', moved_vnd: '5000000' }),
    'Ngày chuyến: 30/11/2026 → 01/12/2026 · Chuyển tháng 11/2026 → 12/2026 · 5000000 đ đi theo · Lấy Sheet');
});

test('NHAP-NHANH-01: patchLedger vá đúng dòng, không đổi bản gốc; chỉ lệnh tiền đánh dấu đang lưu; lệnh khác hay dòng không có thì null', () => {
  const ledger = {
    version: 7,
    trips: [{ id: 11, container: 'A', carrier: 'X', unit_price_vnd: '50', other_fee_vnd: null, amount_vnd: '50', is_missing_price: false,
      fee_lines: [{ id: 1, fee_type_id: 2, amount_vnd: '5', note: null }, { id: 2, fee_type_id: 3, amount_vnd: '7', note: null }] }, { id: 12, container: 'B' }],
    legacy_rows: [{ id: 21, current: { container: 'C', unit_price_vnd: null, counted_vnd: '0' }, fee_lines: [] }],
    months: [{ month: '2026-09-01', charges_vnd: '57' }],
  };
  const before = structuredClone(ledger);

  const text = model.patchLedger(ledger, 'tripInfo', { trip_id: 11, field: 'carrier', value: 'Y' });
  assert.equal(text.trips[0].carrier, 'Y');
  assert.equal(text.trips[0].saving, undefined, 'sửa chữ không làm Thành tiền chờ');
  assert.equal(text.months, ledger.months, 'số tổng tháng giữ nguyên số máy chủ');

  const price = model.patchLedger(ledger, 'price', { trip_id: 11, unit_price_vnd: null, other_fee_vnd: null });
  assert.deepEqual([price.trips[0].unit_price_vnd, price.trips[0].is_missing_price, price.trips[0].saving, price.trips[0].amount_vnd], [null, true, true, '50']);

  const legacy = model.patchLedger(ledger, 'legacyEdit', { legacy_row_id: 21, field: 'unit_price_vnd', value: '70' });
  assert.deepEqual([legacy.legacy_rows[0].current.unit_price_vnd, legacy.legacy_rows[0].current.counted_vnd, legacy.legacy_rows[0].saving], ['70', '0', true]);
  // CUOC-TAU-TRA-HO-01: cước nội địa của dòng sổ gốc nằm ngoài `current`, không làm Thành tiền chờ; xóa trắng là null.
  const inland = model.patchLedger(ledger, 'legacyEdit', { legacy_row_id: 21, field: 'domestic_vnd', value: '15' });
  assert.deepEqual([inland.legacy_rows[0].domestic_vnd, inland.legacy_rows[0].current, inland.legacy_rows[0].saving], ['15', ledger.legacy_rows[0].current, undefined]);
  assert.equal(model.patchLedger(inland, 'legacyEdit', { legacy_row_id: 21, field: 'domestic_vnd', value: '' }).legacy_rows[0].domestic_vnd, null);

  const fee = model.patchLedger(ledger, 'feeSet', { target: { trip_id: 11 }, fee_type_id: 2, amount_vnd: '9' });
  assert.deepEqual(fee.trips[0].fee_lines.map(line => [line.fee_type_id, line.amount_vnd]), [[3, '7'], [2, '9']]);
  // GIU-GHI-CHU-PHI-01: số mới giữ ghi chú của khoản cũ (sửa hai lần liền cũng vậy); nhiều khoản cùng loại thì nối ghi chú khác nhau;
  // xóa trắng rồi gõ lại là khoản mới, không ghi chú.
  const setNoted = (book, amount) => model.patchLedger(book, 'feeSet', { target: { trip_id: 11 }, fee_type_id: 2, amount_vnd: amount });
  const noted = notes => ({ ...ledger, trips: [{ ...ledger.trips[0], fee_lines: notes.map((note, index) => ({ id: index + 1, fee_type_id: 2, amount_vnd: '5', note })) }] });
  const notesOf = book => book.trips[0].fee_lines.map(line => [line.amount_vnd, line.note]);
  assert.deepEqual(notesOf(setNoted(setNoted(noted(['hai ngày']), '9'), '10')), [['10', 'hai ngày']]);
  assert.deepEqual(notesOf(setNoted(noted(['hai ngày', ' ', 'lưu ca', null, 'hai ngày']), '9')), [['9', 'hai ngày; lưu ca']]);
  assert.deepEqual(notesOf(setNoted(setNoted(noted(['hai ngày']), null), '9')), [['9', null]]);
  const cleared = model.patchLedger(ledger, 'feeSet', { target: { legacy_row_id: 21 }, fee_type_id: 2, amount_vnd: null });
  assert.deepEqual([cleared.legacy_rows[0].fee_lines, cleared.legacy_rows[0].saving], [[], true]);

  // Xóa một khoản: chỉ khoản đó mất ở đúng chuyến (hay dòng sổ gốc) đang giữ nó; không thấy khoản thì không vá.
  const voided = model.patchLedger(ledger, 'feeVoid', { fee_line_ids: [1] });
  assert.deepEqual([voided.trips[0].fee_lines.map(line => line.id), voided.trips[0].saving, voided.trips[0].amount_vnd], [[2], true, '50']);
  const withLegacyFee = { ...ledger, legacy_rows: [{ ...ledger.legacy_rows[0], fee_lines: [{ id: 9, fee_type_id: 2, amount_vnd: '4', note: null }] }] };
  const legacyVoided = model.patchLedger(withLegacyFee, 'feeVoid', { fee_line_ids: [9] });
  assert.deepEqual([legacyVoided.legacy_rows[0].fee_lines, legacyVoided.legacy_rows[0].saving], [[], true]);
  assert.equal(model.patchLedger(ledger, 'feeVoid', { fee_line_ids: [99] }), null);
  // XOA-PHI-MOT-LENH-01: một lệnh nhiều khoản ở nhiều dòng mất cùng lúc; thiếu một khoản thì không vá (máy chủ từ chối cả lệnh).
  const allVoided = model.patchLedger(withLegacyFee, 'feeVoid', { fee_line_ids: [9, 2, 1] });
  assert.deepEqual([allVoided.trips[0].fee_lines, allVoided.trips[0].other_fee_vnd, allVoided.legacy_rows[0].fee_lines], [[], null, []]);
  assert.deepEqual([allVoided.trips[0].saving, allVoided.legacy_rows[0].saving, allVoided.trips[1].saving], [true, true, undefined]);
  assert.deepEqual([withLegacyFee.trips[0].fee_lines.length, withLegacyFee.legacy_rows[0].fee_lines.length], [2, 1], 'bản gốc không đổi');
  assert.equal(model.patchLedger(withLegacyFee, 'feeVoid', { fee_line_ids: [9, 1, 99] }), null);
  assert.equal(model.patchLedger(ledger, 'feeVoid', { fee_line_ids: [] }), null);
  // Phụ phí của chuyến đi theo các khoản còn lại (lệnh sửa giá gửi kèm số này): tổng khoản, hết khoản thì null chứ không phải số cũ.
  assert.deepEqual([fee.trips[0].other_fee_vnd, voided.trips[0].other_fee_vnd], ['16', '7']);
  assert.equal(model.patchLedger(voided, 'feeVoid', { fee_line_ids: [2] }).trips[0].other_fee_vnd, null);
  assert.equal(model.patchLedger(model.patchLedger(ledger, 'feeSet', { target: { trip_id: 11 }, fee_type_id: 2, amount_vnd: null }),
    'feeSet', { target: { trip_id: 11 }, fee_type_id: 3, amount_vnd: null }).trips[0].other_fee_vnd, null);
  // Khoản âm (Giảm trừ) cộng theo dấu; khoản còn lại có số không đọc được thì không vá, không ném lỗi.
  const discounted = { ...ledger, trips: [{ ...ledger.trips[0], fee_lines: [{ id: 1, fee_type_id: 2, amount_vnd: '5', note: null }, { id: 2, fee_type_id: 3, amount_vnd: '-7', note: null }] }] };
  assert.equal(model.patchLedger(discounted, 'feeSet', { target: { trip_id: 11 }, fee_type_id: 4, amount_vnd: '1' }).trips[0].other_fee_vnd, '-1');
  const broken = { ...ledger, trips: [{ ...ledger.trips[0], fee_lines: [{ id: 1, fee_type_id: 2, amount_vnd: '5', note: null }, { id: 2, fee_type_id: 3, amount_vnd: null, note: null }] }] };
  assert.equal(model.patchLedger(broken, 'feeVoid', { fee_line_ids: [1] }), null);

  assert.deepEqual(model.patchLedger(ledger, 'tripDelete', { trip_id: 12 }).trips.map(row => row.id), [11]);
  assert.deepEqual(model.patchLedger(ledger, 'legacyDelete', { legacy_row_id: 21 }).legacy_rows, []);
  // NUT-XOA-DONG-02: xóa cả lô — mọi dòng của lệnh mất cùng lúc, bản gốc không đổi; thiếu một dòng thì không vá.
  const withAdjust = { ...ledger, adjustments: [{ id: 31, month: '2026-09-01', trip_id: null, legacy_row_id: null, amount_vnd: '5' }] };
  const batch = model.patchLedger(withAdjust, 'rowsDelete', { rows: [{ kind: 'trip', id: 12 }, { kind: 'legacy', id: 21 }, { kind: 'adjustment', id: 31 }] });
  assert.deepEqual([batch.trips.map(row => row.id), batch.legacy_rows, batch.adjustments], [[11], [], []]);
  assert.equal(withAdjust.adjustments.length, 1);
  assert.equal(model.patchLedger(withAdjust, 'rowsDelete', { rows: [{ kind: 'trip', id: 12 }, { kind: 'trip', id: 99 }] }), null);
  assert.equal(model.patchLedger(withAdjust, 'rowsDelete', { rows: [] }), null);

  // Vá chồng: lần vá sau giữ dấu đang lưu của lần trước.
  assert.equal(model.patchLedger(price, 'tripInfo', { trip_id: 11, field: 'carrier', value: 'Z' }).trips[0].saving, true);

  assert.equal(model.patchLedger(ledger, 'tripInfo', { trip_id: 99, field: 'carrier', value: 'Y' }), null);
  assert.equal(model.patchLedger(ledger, 'receipt', { amount_vnd: '1' }), null);
  assert.equal(model.patchLedger(null, 'price', { trip_id: 11 }), null);
  assert.deepEqual(ledger, before, 'bản gốc không đổi');
});

// Đơn giá lạ (dưới 1 triệu, trên 1 tỷ, lệch từ 5 lần) có test riêng ở test-so-khach-v7-gia-la.js.
test('F1 audit 23/11: parseVnd vẫn một luật với bộ đọc chung', () => {
  for (const bad of ['1,5', '45.000.000,50', '1.234.56', '4 500 000', '-5']) assert.throws(() => model.parseVnd(bad), /Invalid VND/, bad);
  assert.equal(model.parseVnd('45.000.000'), 45000000n);
});

test('receiptDoubt: dưới 100.000 đ hay trên 1 tỷ đ thì hỏi lại', () => {
  assert.deepEqual([model.receiptDoubt(99999n), model.receiptDoubt('100000'), model.receiptDoubt(1000000001n)], ['small', null, 'large']);
  assert.match(model.receiptDoubtText(50n), /dưới 100\.000 đ/);
});

test('PHIEU-TRUNG-01: nearReceipt tìm phiếu chưa hủy cùng số tiền, ngày cách ≤ 31 ngày, lấy phiếu gần ngày nhất', () => {
  assert.equal(model.RECEIPT_DUPLICATE_DAYS, 31);
  const receipts = [{ pid: 'PH-001', date: '2026-11-18', amount_vnd: '5000000', voided_by_event: null },
    { pid: 'PH-002', date: '2026-11-10', amount_vnd: '5000000', voided_by_event: null },
    { pid: 'PH-003', date: '2026-11-12', amount_vnd: '5000000', voided_on: '2026-11-13', voided_by_event: 7 },
    { pid: 'PH-004', date: '2026-11-12', amount_vnd: '5000000', voided_on: '2026-11-13' },
    { pid: 'PH-005', date: '2026-11-12', amount_vnd: '6000000', voided_by_event: null }];
  const pid = (amount, date) => model.nearReceipt(receipts, amount, date)?.pid ?? null;
  assert.equal(pid('5000000', '2026-12-09'), 'PH-001', 'ca thật 1/12/2026: lệch 21 ngày vẫn hỏi');
  assert.equal(pid(5000000n, '2026-11-12'), 'PH-002', 'gần ngày nhất (cách 2 ngày), bỏ hai phiếu đã hủy; nhận cả BigInt');
  assert.equal(pid('5000000', '2026-12-19'), 'PH-001', 'cách đúng 31 ngày');
  assert.equal(pid('5000000', '2026-12-20'), null, 'cách 32 ngày');
  assert.equal(pid('5000000', '2026-10-10'), 'PH-002', 'ngày trả trước phiếu cũ cũng tính');
  assert.equal(pid('5000001', '2026-11-18'), null, 'khác số tiền');
  assert.equal(model.nearReceipt(undefined, '5000000', '2026-11-18'), null);
});

test('VAT-SO-01/02: mốc VAT theo tháng, tổng cột cộng cả dòng sổ gốc, Thành tiền dòng sổ gốc gồm VAT máy chủ trả', () => {
  const none = { rate_pct: 8, price: false, other: false, except: [] };
  const settings = [{ from_month: '2026-11-01', base: 'price', ...none, price: true }, { from_month: '2027-01-01', base: 'custom', rate_pct: 10, price: false, other: true, except: [3] },
    { from_month: '2026-11-01', base: 'row', rate_pct: 8, price: true, other: true, except: [7] }, { from_month: '2027-03-01', base: 'none', ...none, rate_pct: 10 }];
  const off = { base: 'none', rate: 8, price: false, other: false, except: [] };
  assert.deepEqual(['2026-10', '2026-11', '2026-12', '2027-02', '2027-03'].map(key => model.vatAt(settings, key)), [off, { base: 'row', rate: 8, price: true, other: true, except: [7] },
    { base: 'row', rate: 8, price: true, other: true, except: [7] }, { base: 'custom', rate: 10, price: false, other: true, except: [3] }, { ...off, rate: 10 }]);   // hai mốc cùng tháng: mốc sau
  assert.deepEqual(model.vatAt(undefined, '2026-12'), off);
  assert.deepEqual(['price', 3, 5, '3'].map(item => model.vatTaxes(model.vatAt(settings, '2027-02'), item)), [false, false, true, false]);
  assert.deepEqual([3, 5].map(item => model.vatTaxes({ ...off, except: [3] }, item)), [true, false]);
  assert.equal(model.hasVat([{ from_month: '2026-11-01', base: 'custom' }]), true);
  assert.equal(model.hasVat([{ from_month: '2026-11-01', base: 'none' }]), false);
  const trips = [{ status: 'confirmed', vat_vnd: '5' }, { status: 'confirmed', vat_vnd: null }, { status: 'rejected', vat_vnd: '9' }];
  assert.equal(model.vatTotal(trips), 5n);
  const legacy = [{ kind: 'trip', vat_vnd: '7' }, { kind: 'trip', vat_vnd: '100', current: { deleted: true } }, { kind: 'receipt', vat_vnd: '50' },
    { kind: 'trip', vat_vnd: null }];
  assert.equal(model.vatTotal(trips, legacy), 12n);
  assert.equal(model.vatTotal([], [{ kind: 'trip' }]), null);
  assert.equal(model.legacyShown('93000000', { vat_vnd: '7200000' }), '100200000');
  assert.equal(model.legacyShown('93000000', { vat_vnd: null }), '93000000');
  assert.equal(model.legacyShown(null, { vat_vnd: '5' }), null);
  assert.equal(model.tripVat, undefined);   // trang không tự tính VAT: xem trước và số trên sổ đều của máy chủ
});

test('Lịch sử VAT (VAT-SO-03): khoảng tháng, mức và tên khoản; các khoảng liền nhau đổi giống nhau gộp một câu; sự kiện cũ vẫn đọc được', () => {
  const day = month => `${month}-01`, set = (rate_pct, price, other, except = []) => ({ rate_pct, price, other, except });
  const cau = globalThis.LichSuCau.create({ fmt: String, dateText: String, monthKey: value => String(value ?? '').slice(0, 7), monthLabel: key => `${Number(key.slice(5))}/${key.slice(0, 4)}`, model,
    feeTypeName: id => ({ 3: 'Neo', 7: 'Bảo hiểm' })[id] ?? '?', snapshot: () => ({}) });
  const say = (...spans) => cau.describeEvent({ kind: 'customer_attr', before: { vat: { ranges: spans.map(([from, to, old]) => ({ from: day(from), to: to && day(to), ...old })) } },
    after: { vat: { ranges: spans.map(([from, to, , now]) => ({ from: day(from), to: to && day(to), ...now })) } } });
  const none = set(8, false, false), row = set(8, true, true, [7]);
  assert.equal(say(['2026-09', null, none, set(8, true, false)]), 'từ T9/2026: Không → 8% đơn giá');
  assert.equal(say(['2026-12', '2026-12', none, row], ['2027-01', null, row, { ...row, rate_pct: 10 }]), 'T12/2026: Không → 8% cả chuyến trừ Bảo hiểm; từ T1/2027: 8% cả chuyến trừ Bảo hiểm → 10% cả chuyến trừ Bảo hiểm');
  assert.equal(say(['2026-01', '2026-02', none, set(8, true, false, [3])], ['2026-03', '2026-04', none, set(8, true, false, [3])], ['2026-06', '2026-06', none, set(8, true, false, [3])]),
    'T1 – T4/2026: Không → 8% đơn giá, Neo; T6/2026: Không → 8% đơn giá, Neo');
  assert.equal(say(['2026-11', '2027-01', set(10, false, false), set(8, false, false, [3])]), 'T11/2026 – T1/2027: Không (mức 10%) → 8% Neo');
  assert.equal(say(['2026-11', null, none, set(8, false, true)]), 'từ T11/2026: Không → 8% phụ phí');
  assert.equal(cau.describeEvent({ kind: 'customer_attr', before: { vat: { from_month: day('2026-09'), base: 'none' } }, after: { vat: { from_month: day('2026-09'), base: 'row', rate_pct: 8 } } }),
    'Không → Trên cả chuyến · từ tháng 9/2026');
  assert.equal(cau.labelOf({ kind: 'customer_attr', after: { vat: {} } }), 'VAT');
});

test('heldAmount: tiền chuyến chờ kiểm sẽ thêm vào nợ, như _trip_amount của máy chủ', () => {
  const trip = { month: '2026-09-01', container: 'DEMU0000013', unit_price_vnd: '3000000', other_fee_vnd: null, fee_lines: [] };
  const vat = [{ from_month: '2026-09-01', rate_pct: 8, price: true, other: false, except: [] }];
  assert.deepEqual(model.heldAmount(trip, []), { amountVnd: 3000000n, vat: false });
  assert.equal(model.heldAmount({ ...trip, other_fee_vnd: '-500000' }, []).amountVnd, 2500000n, 'cước tàu là phụ phí âm');
  assert.equal(model.heldAmount({ ...trip, unit_price_vnd: null, other_fee_vnd: '200000', is_missing_price: true }, []).amountVnd, null, 'chưa có giá thì chưa thêm gì, không phải 0');
  assert.equal(model.heldAmount(trip, vat).vat, true);
  assert.equal(model.heldAmount({ ...trip, vat_skip: true }, vat).vat, false, 'chuyến bỏ VAT');
  assert.equal(model.heldAmount({ ...trip, month: '2026-08-01' }, vat).vat, false, 'tháng chưa có VAT');
  const feeOnly = [{ ...vat[0], price: false, except: [4] }], line = { fee_type_id: 4, amount_vnd: '200000' };
  assert.equal(model.heldAmount({ ...trip, other_fee_vnd: '200000', fee_lines: [line] }, feeOnly).vat, true, 'chỉ một loại phí chịu VAT');
  assert.equal(model.heldAmount({ ...trip, other_fee_vnd: '200000', fee_lines: [{ ...line, fee_type_id: 5 }] }, feeOnly).vat, false);
});
