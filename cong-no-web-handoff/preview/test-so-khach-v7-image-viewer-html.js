/* Mảnh HTML khung xem ảnh chứng từ (so-khach-v7-image-viewer-html.js): cột "số đã ghi trên phiếu" khi xem lớn. Dữ liệu giả. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { facts, thumbs, emptyBox } = require('./so-khach-v7-image-viewer-html.js');

const text = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const receipt = extra => ({ pid: 'PH-9', date: '2026-11-03', method: 'THU TIỀN', amount_vnd: '300', reference: null, voided_by_event: null,
  allocations: [], ...extra });

test('cột số đã ghi: số tiền, hình thức viết thường, ngày, tham chiếu trống là —; trừ nợ theo phân bổ còn hiệu lực', () => {
  const html = facts(receipt({ allocations: [
    { month: '2026-10-01', kind: 'debt', amount_vnd: '200', superseded_by_event: null },
    { month: '2026-11-01', kind: 'advance', amount_vnd: '100', superseded_by_event: null },
    { month: '2026-09-01', kind: 'debt', amount_vnd: '300', superseded_by_event: 12 },   // đã bị phân bổ lại, không hiện
  ] }));
  assert.equal(text(html), 'Số tiền trên phiếu 300 đ Thu tiền 03/11/2026 — Trừ vào nợ Nợ tháng 10/2026 200 đ Ứng trước 100 đ');
  assert.match(html, /class="tone-0" style="width:66\.7%"[\s\S]*class="advance" style="width:33\.3%"/);
  assert.match(html, /image-fact-chip none/);
});

test('phiếu đã hủy: số tiền gạch ngang, chỉ hiện phần trừ nợ bị hủy cùng lệnh hủy', () => {
  const html = facts(receipt({ voided_by_event: 77, allocations: [
    { month: '2026-10-01', kind: 'debt', amount_vnd: '300', superseded_by_event: 77 },
    { month: '2026-09-01', kind: 'debt', amount_vnd: '300', superseded_by_event: 12 },
  ] }));
  assert.match(html, /<s>300<\/s>/);
  assert.equal((text(html).match(/Nợ tháng/g) ?? []).length, 1);
  assert.match(text(html), /Nợ tháng 10\/2026 300 đ/);
});

test('không có phiếu thì không có cột; phiếu chưa phân bổ thì không có thanh trừ nợ', () => {
  assert.equal(facts(null), '');
  assert.doesNotMatch(facts(receipt({})), /Trừ vào nợ/);
});

test('ảnh nhỏ: đánh số, ảnh đang xem có viền và aria-current; ô thêm ảnh chỉ khi còn đính được', () => {
  const html = thumbs(2, 1, true);
  assert.equal((html.match(/image-thumb-pick/g) ?? []).length, 2);
  assert.match(html, /data-index="1"[^>]*aria-current="true"|aria-current="true"[^>]*data-index="1"/);
  assert.match(html, /image-add/);
  assert.doesNotMatch(thumbs(5, 0, false), /image-add/);
});

test('phiếu chưa có ảnh: phím Ctrl + V và nút Chọn ảnh; phiếu đã hủy thì không cho đính', () => {
  assert.match(emptyBox(false), /<kbd>Ctrl<\/kbd>\+<kbd>V<\/kbd>[\s\S]*image-add-file/);
  assert.doesNotMatch(emptyBox(true), /image-add-file|kbd/);
  assert.match(text(emptyBox(true)), /Phiếu đã hủy, không đính thêm ảnh/);
});
