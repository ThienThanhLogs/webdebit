// @ts-check
/* Luật đơn giá lạ (GIA-DON-VI-01 sửa đổi 26/12/2026, specs/v7-gia-la-cho-o.md): gõ thiếu hay thừa một số 0 thì giá lệch hẳn so với các giá
   khác của sổ. Chung cho ô giá và khung dán cột giá ở Sổ khách, và Việc cần làm. Chỉ để hỏi lại: máy không tự sửa, máy chủ không chặn.
   Hàm thuần: nhận bản sổ của GET /api/v7/ledger, không đụng trang. */
const SoKhachV7GiaLa = (() => {
  'use strict';
  const Fmt = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  // Khoảng cố định cho một chuyến, dùng cả khi sổ chưa có giá nào để so: ngoài đó thường là nhầm đơn vị (gõ "45" ở ô tính bằng đồng).
  const LOW = 1000000n, HIGH = 1000000000n;
  // Giá mốc: giá trong 90 ngày tới ngày chuyến. Đo 26/12/2026 trên các giá đã có: cửa sổ này bắt nhiều lần thiếu số 0 nhất.
  const TIMES = 5n, DAYS = 90;
  /** small, large: ngoài khoảng cố định. low, high: lệch từ 5 lần so với mọi giá mốc của sổ. @typedef {'small' | 'large' | 'low' | 'high'} Odd */

  /** @param {bigint | number | string} value @returns {bigint} */
  function vnd(value) {
    if (typeof value === 'bigint') return value;
    if (!/^\d+$/.test(String(value))) throw new Error('Invalid VND amount');
    return BigInt(value);
  }
  const isDay = (/** @type {any} */ text) => /^\d{4}-\d\d-\d\d$/.test(String(text ?? ''));
  /** Ngày và giá đang có trong sổ: dòng sổ gốc theo số đã sửa trên web, dòng chỉ đọc theo cột Sheet đã đọc. @param {'trip' | 'legacy'} kind @param {any} row */
  const now = (kind, row) => (kind === 'trip' ? { day: row.event_date, price: row.unit_price_vnd }
    : row.editable && row.current ? { day: row.current.event_date, price: row.current.unit_price_vnd } : { day: row.display?.date, price: row.display?.unit_price });

  /** Giá mốc thấp nhất và cao nhất cho một chuyến ("trip", mã) hay dòng sổ gốc ("legacy", mã): giá lớn hơn 0 của các dòng khác đang được tính
   * tiền trong 90 ngày tới ngày của dòng đó. null khi dòng chưa có ngày hay chưa có giá nào để so.
   * @param {any} ledger @param {'trip' | 'legacy'} kind @param {number | string} id @returns {{ low: bigint, high: bigint } | null} */
  function marksFor(ledger, kind, id) {
    const trips = ledger?.trips ?? [], legacy = ledger?.legacy_rows ?? [];
    const own = (kind === 'trip' ? trips : legacy).find((/** @type {any} */ row) => String(row.id) === String(id));
    const to = own ? now(kind, own).day : null, at = isDay(to) ? Date.parse(to) : NaN;
    if (Number.isNaN(at)) return null;
    const from = new Date(at - DAYS * 864e5).toISOString().slice(0, 10);
    /** @type {{ low: bigint, high: bigint } | null} */
    let marks = null;
    const add = (/** @type {'trip' | 'legacy'} */ of, /** @type {any} */ row) => {
      const { day, price } = now(of, row);
      if (row === own || !(day >= from && day <= to) || !isDay(day) || !/^\d+$/.test(String(price ?? ''))) return;
      const amount = BigInt(price);
      if (amount > 0n) marks = { low: !marks || amount < marks.low ? amount : marks.low, high: !marks || amount > marks.high ? amount : marks.high };
    };
    for (const row of trips) if (row.status === 'confirmed' && !row.deleted) add('trip', row);
    for (const row of legacy) if (row.kind === 'trip' && !row.current?.deleted) add('legacy', row);
    return marks;
  }
  /** Giá này lạ ở điểm nào; null khi không lạ. @param {bigint | number | string} value @param {{ low: bigint, high: bigint } | null} [marks] @returns {Odd | null} */
  function odd(value, marks = null) {
    const amount = vnd(value);
    if (amount < LOW) return 'small';
    if (amount > HIGH) return 'large';
    if (!marks) return null;
    return amount * TIMES <= marks.low ? 'low' : amount >= marks.high * TIMES ? 'high' : null;
  }
  /** Như odd, tự tìm giá mốc cho đúng dòng đang ghi giá.
   * @param {any} ledger @param {'trip' | 'legacy'} kind @param {number | string} id @param {bigint | number | string} value */
  const oddAt = (ledger, kind, id, value) => odd(value, marksFor(ledger, kind, id));

  const money = (/** @type {bigint | number | string} */ value) => Fmt.money(vnd(value));
  /** Câu hỏi cạnh ô ở Sổ khách. Số đang chờ mà không còn lạ (sổ có thêm giá mốc) thì chỉ nói là chưa ghi. @param {bigint | number | string} value @param {Odd | null} kind */
  const question = (value, kind) => (kind ? `Giá ${kind === 'small' || kind === 'low' ? 'chỉ' : 'tới'} ${money(value)} đ?` : `Giá ${money(value)} đ chưa ghi.`);
  // Lý do ở các bước xem lại (dán cột giá, Việc cần làm).
  const REASONS = { small: 'dưới 1.000.000 đ: nghi sai đơn vị', large: 'trên 1 tỷ đ: nghi thừa số 0',
    low: 'thấp hơn từ 5 lần so với giá khác của sổ: nghi thiếu số 0', high: 'cao hơn từ 5 lần so với giá khác của sổ: nghi thừa số 0' };
  return { marksFor, odd, oddAt, question, REASONS };
})();
if (typeof module !== 'undefined') module.exports = SoKhachV7GiaLa;
