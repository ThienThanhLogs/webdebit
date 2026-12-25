// @ts-check
/* DEBIT-NHIEU-THANG-01: chứng từ nhiều tháng, một trang (docs/decisions/debit-nhieu-thang-01.md). Mỗi tháng là một chứng từ mẫu v4
 * (debit-note-v4.js), nên dòng, cột phí và số của từng tháng giống hệt file một tháng; module này ghép các tháng, liệt kê từng lần trả và
 * kiểm lại với số của sổ: nợ đầu + các tháng − các lần trả = còn nợ. Mọi số tiền là BigInt VND, không số nào nhập tay. */
const DebitNoteNhieuThang = (() => {
  'use strict';
  const v4 = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');
  const { sheetDate, receiptNote } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');

  const big = value => (value === null || value === undefined || value === '' ? null : BigInt(String(value)));
  const sum = list => list.reduce((total, value) => total + value, 0n);
  const monthOf = value => String(value ?? '').slice(0, 7);
  const isoDay = value => (/^\d{4}-\d{2}-\d{2}/.test(String(value ?? '')) ? String(value).slice(0, 10) : null);
  const monthsOf = ledger => [...(ledger?.months ?? [])].sort((a, b) => monthOf(a.month).localeCompare(monthOf(b.month)));

  /** Tháng cũ nhất còn nợ ("yyyy-mm"), hoặc null khi không tháng nào còn nợ. @param {any} ledger */
  const firstOwing = ledger => monthOf(monthsOf(ledger).find(row => (big(row.outstanding_vnd) ?? 0n) > 0n)?.month) || null;

  // ---- Từng lần trả ----
  // Ghi chú phiếu là ghi chú nội bộ (người chuyển, bên trả thay): không in cho khách, chỉ rút ra loại khoản.
  const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const PAID = 'Payment received · 收款', COMPENSATION = 'Compensation · 赔偿', OFFSET = 'Offset · 抵扣';
  function payLabel(note, offset) {
    const text = fold(note);
    const what = /赔|boi thuong/.test(text) ? COMPENSATION : offset || /扣|can tru/.test(text) ? OFFSET : PAID;
    return /usd|美金|美元/.test(text) ? `${what} · USD 美金` : what;
  }
  // Ngày thu của khoản sổ gốc: ngày đã sửa trên web, không thì ngày đọc được trong ô chữ. Ô kiểu số ngày mà rơi ngoài tháng thì Sheet
  // có thể đã đảo ngày và tháng (cùng nghi ngờ với khối phiếu thu của Sổ khách): để trống, không đoán.
  function oldDay(row) {
    const known = isoDay(row.current?.event_date) ?? isoDay(row.display?.date);
    if (known) return known;
    const read = sheetDate(row.display?.raw_date), [day, month, year] = read.day.split('/');
    if (!read.day || (read.serial && Number(day) <= 12 && day !== month && `${year}-${month}` !== monthOf(row.month))) return null;
    return `${year}-${month}-${day}`;
  }
  function paymentsOf(ledger, keys) {
    const inside = key => keys.includes(key);
    const web = [...(ledger.receipts ?? []), ...(ledger.outgoing_offsets ?? [])]
      .filter(row => inside(monthOf(row.date)) && row.voided_by_event == null && row.void_reason == null)
      // Phiếu "ngày tượng trưng": ngày do máy đặt, không phải ngày tiền về.
      .map(row => ({ monthKey: monthOf(row.date), date: receiptNote(row.reference, row.date).tail ? null : isoDay(row.date),
        label: payLabel(row.reference, row.offset_pair_id != null), amount: big(row.amount_vnd) ?? 0n }));
    const old = (ledger.legacy_rows ?? []).filter(row => row.kind === 'receipt' && !row.current?.deleted && inside(monthOf(row.month)))
      .map(row => ({ monthKey: monthOf(row.month), date: oldDay(row), label: payLabel(`${row.display?.raw_date ?? ''} ${row.display?.note ?? ''}`, false),
        amount: big(row.source_total_vnd) ?? 0n }));
    // Xếp theo ngày trả; lần không rõ ngày đứng sau các lần có ngày của tháng ghi sổ.
    const at = item => item.date ?? `${item.monthKey}-99`;
    return [...old, ...web].sort((a, b) => at(a).localeCompare(at(b)));
  }

  // ---- Ghép các tháng ----
  const shortMonth = key => v4.periodText(key).slice(0, 3);
  function span(keys) {
    const from = keys[0], to = keys[keys.length - 1], oneYear = from.slice(0, 4) === to.slice(0, 4);
    const name = key => (oneYear ? shortMonth(key) : `${shortMonth(key)}${key.slice(0, 4)}`);
    return { period: oneYear ? `${shortMonth(from)} – ${v4.periodText(to)}` : `${v4.periodText(from)} – ${v4.periodText(to)}`, monthShort: `${name(from)}-${name(to)}` };
  }
  /** @param {any} ledger bản GET đang vẽ
   *  @param {{ from: string, to: string, model: any, feeTypes?: any[], feeColumnIds?: any[], config: any, form?: any }} options tháng đầu, tháng cuối "yyyy-mm" */
  function fromLedger(ledger, { from, to, model, feeTypes = [], feeColumnIds = [], config, form = {} }) {
    const keys = monthsOf(ledger).map(row => monthOf(row.month)).filter(key => key >= from && key <= to);
    if (!keys.length) keys.push(to);
    // VAT theo sổ của từng tháng (VAT-SO-03: mỗi tháng một mức); VAT tự chọn không dùng ở đây vì số dư của sổ không gồm nó.
    const docs = keys.map(key => {
      const vat = model.vatAt(ledger.vat, key);
      return v4.fromLedger(ledger, key, /** @type {any} */ ({ model, feeTypes, feeColumnIds, config, form: { ...form, accountStatus: false, vat: vat.base === 'none' ? '' : 'book', vatRate: vat.rate } }));
    });
    const last = docs[docs.length - 1], shown = docs.filter(doc => doc.rows.length);
    const columnOf = code => shown.flatMap(doc => doc.columns).find(column => column.code === code);
    const raw = (row, code) => v4.cellValue(row, code) ?? 0n;
    // Unit price và VAT in khi có tháng in; cột phí khác phải có số ở ít nhất một dòng.
    const order = [...new Set(docs.flatMap(doc => doc.codes))].filter(code => code !== 'VAT').concat('VAT');
    const columns = order.filter(code => columnOf(code) && (code === 'LUMP_SUM' || code === 'VAT' || shown.some(doc => doc.rows.some(row => raw(row, code) !== 0n)))).map(columnOf);
    const vatNames = new Set(shown.flatMap(doc => doc.columns).filter(column => column.code === 'VAT').map(column => column.en));
    const total = docs => ({ cells: Object.fromEntries(columns.map(({ code }) => [code, sum(docs.map(doc => doc.total.cells[code] ?? 0n))])),
      amount: sum(docs.map(doc => doc.total.amount)), count: docs.reduce((count, doc) => count + doc.total.count, 0) });
    const payments = paymentsOf(ledger, keys);
    const accounts = docs.map(doc => doc.account), known = accounts.every(item => [item.opening, item.adjustments, item.payments, item.outstanding].every(value => value !== null));
    const opening = accounts[0].opening ?? 0n, adjustments = sum(accounts.map(item => item.adjustments ?? 0n)), paid = sum(payments.map(item => item.amount));
    return { ...last, ...span(keys), from: keys[0], to: keys[keys.length - 1],
      columns: columns.map(column => (column.code === 'VAT' && vatNames.size > 1 ? { ...column, en: 'VAT' } : column)),
      rows: shown.flatMap(doc => doc.rows), total: total(docs),
      months: shown.map(doc => ({ key: doc.monthKey, label: doc.period, rows: doc.rows, total: total([doc]) })),
      vessel: docs.some(doc => doc.vessel), oceanMissing: docs.reduce((count, doc) => count + doc.oceanMissing, 0),
      vesselMissing: docs.some(doc => doc.vessel) ? shown.flatMap(doc => doc.rows).filter(row => !row.feeOnly && !(row.vessel && row.etd && row.eta)).length : 0,
      showAccount: false, account: null, opening, adjustments, payments, paid, outstanding: last.account.outstanding, known,
      received: accounts.map((item, index) => ({ key: keys[index], ledger: item.payments, listed: sum(payments.filter(row => row.monthKey === keys[index]).map(row => row.amount)) })),
      docs };
  }

  // Các dòng của bảng tháng, chung cho file Excel và bản in: nợ đầu, từng tháng, điều chỉnh (chỉ khi khác 0).
  const OPENING = 'Opening balance · 期初余额', ADJUSTMENTS = 'Adjustments · 本期调整';
  /** @param {any} doc @returns {{ label: string, amount: bigint, month?: any }[]} */
  const lines = doc => [...(doc.opening ? [{ label: OPENING, amount: doc.opening }] : []), ...doc.months.map(month => ({ label: month.label, month, amount: month.total.amount })),
    ...(doc.adjustments ? [{ label: ADJUSTMENTS, amount: doc.adjustments }] : [])];

  // ---- Kiểm trước khi xuất ----
  /** Các câu chặn, rỗng là được xuất: phép kiểm của từng tháng (mẫu v4), rồi hai phép của file nhiều tháng. @param {any} doc */
  function checks(doc) {
    const out = [];
    if (!doc.rows.length) return [{ level: 'block', text: 'Các tháng đã chọn không có chuyến nào để lập chứng từ.' }];
    for (const month of doc.docs) if (month.rows.length) out.push(...v4.checks(month).filter(item => item.level === 'block').map(item => ({ ...item, text: `${month.period}: ${item.text}` })));
    if (!doc.known) return [...out, { level: 'block', text: 'Máy chủ chưa trả đủ số nợ của các tháng đã chọn.' }];
    for (const month of doc.received) {
      if (month.ledger !== month.listed) out.push({ level: 'block', text: `${v4.periodText(month.key)}: các lần trả cộng lại ${v4.money(month.listed)}, sổ ghi đã thu ${v4.money(month.ledger)}.` });
    }
    const left = doc.opening + doc.total.amount + doc.adjustments - doc.paid;
    if (left !== doc.outstanding) out.push({ level: 'block', text: `Nợ đầu + các tháng − đã trả = ${v4.money(left)}, sổ ghi còn nợ ${v4.money(doc.outstanding)}.` });
    return out;
  }
  return { fromLedger, checks, firstOwing, paymentsOf, lines, OPENING, ADJUSTMENTS };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteNhieuThang;
