/* DEBIT-NHIEU-THANG-01: file Excel một trang của chứng từ nhiều tháng (debit-note-nhieu-thang.js). Từ trên xuống: từng tháng | từng lần trả,
 * ô Outstanding balance, bảng container chia theo tháng (thu gọn được), tài khoản nhận tiền. Kiểu chữ, màu và hàng container lấy của file
 * một tháng (debit-note-v4-xlsx.js, `kit`). Tổng là công thức kèm số đã tính, nên trình xem không tính lại vẫn hiện đúng. */
const DebitNoteNhieuThangXlsx = (() => {
  'use strict';
  const core = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');
  const base = typeof DebitNoteXlsx !== 'undefined' ? DebitNoteXlsx : require('./debit-note-xlsx.js');
  const { shown } = typeof DebitNoteV4Chu !== 'undefined' ? DebitNoteV4Chu : require('./debit-note-v4-chu.js');
  const { kit } = typeof DebitNoteV4Xlsx !== 'undefined' ? DebitNoteV4Xlsx : require('./debit-note-v4-xlsx.js');
  const { FONTS, XF, FMT, PAGE_UNITS, run, longest, totalOf, colName, textColumns } = kit;

  const NAVY = FONTS.company[1], SHEET = 'Statement';
  const fonts = { ...FONTS, big: [12, NAVY, true], huge: [16, NAVY, true] };
  const { index: S, xml: styles } = kit.styleBook(fonts, { ...XF,
    metaText: ['body', 'none', 'none', 0, 'right', 'top'], metaDate: ['body', 'none', 'none', FMT.date, 'right', 'top'],
    bigText: ['big', 'none', 'head', 0, 'left', 'center', false, 1], bigMoney: ['huge', 'none', 'head', FMT.money, 'right', 'center'],
    bandText: ['navyBold', 'line', 'extra', 0, 'left', 'center'], bandMoney: ['bold', 'line', 'extra', FMT.money, 'right', 'center'],
    bandMemo: ['fieldLabel', 'line', 'extra', FMT.money, 'right', 'center'], bandAmount: ['navyBold', 'line', 'extra', FMT.money, 'right', 'center'],
    totalCount: ['bold', 'total', 'none', 0, 'right', 'center'] });

  // Bảng tháng ở cột A–D, một cột trống, bảng các lần trả từ cột F tới hết: cột chữ của bảng container luôn đủ bảy cột trở lên.
  const LEFT = { label: [0, 1], count: 2, amount: 3 }, RIGHT = 5;
  const OPENING = 'Opening balance · 期初余额', ADJUSTMENTS = 'Adjustments · 本期调整';
  function columnWidths(doc) {
    const wide = kit.tableCols(doc, false), cols = totalOf(wide) <= PAGE_UNITS ? wide : kit.tableCols(doc, true), last = cols.length - 1;
    const need = (from, to, min) => { const gap = min - totalOf(cols.slice(from, to + 1)); if (gap > 0) cols[to] += Math.ceil(gap); };
    const moneyUnits = (values, pt) => longest(values.map(value => core.money(value)), pt, true) + 1;
    const left = doc.opening + doc.total.amount + doc.adjustments;
    need(...LEFT.label, longest([OPENING, ADJUSTMENTS]));
    need(LEFT.count, LEFT.count, longest(['Containers'], FONTS.head[0], true) + 1);
    need(LEFT.amount, LEFT.amount, moneyUnits([left, doc.opening], 10));
    need(RIGHT, RIGHT, longest(['00 Mmm 0000']) + 1);
    need(last, last, moneyUnits([doc.paid], 10));
    need(RIGHT, last - 2, longest(['Outstanding balance  未结余额'], fonts.big[0], true) + 2);
    need(last - 1, last, moneyUnits([doc.outstanding], fonts.huge[0]));
    // Còn chỗ tới bề rộng trang thì các cột cùng giãn theo tỷ lệ.
    const spare = PAGE_UNITS - totalOf(cols);
    if (spare > 0) { const whole = totalOf(cols); return cols.map(width => width + Math.floor(spare * width / whole)); }
    return cols;
  }

  function sheet(doc) {
    const g = kit.grid(S), { cell, span } = g, cols = columnWidths(doc), last = cols.length - 1, fee = textColumns(doc).length;
    const at = (col, r) => `${colName(col)}${r}`, two = (en, cn) => [run(en, FONTS.head), run(`\n${cn}`, FONTS.label)];
    const width = (from, to) => totalOf(cols.slice(from, to + 1)), links = [];
    kit.topOf(g, cols, doc.company, title(doc));

    // BILL TO | Period, Issue date.
    span(7, 0, last - 4, col => cell.rich(7, col, [run('BILL TO', FONTS.section), run(' · 客户', FONTS.label)], 'section'), 'section');
    const bill = kit.billLines(doc.customer, width(0, last - 4));
    bill.forEach((line, index) => span(8 + index, 0, last - 4, col => (typeof line === 'string' ? cell.text(8 + index, col, line, 'value') : cell.rich(8 + index, col, line, 'value')), 'value'));
    [['Period 账单期间', col => cell.text(7, col, doc.period, 'metaText'), 'metaText'],
      ['Issue Date 开单日期', col => (doc.issueDate ? cell.date(8, col, doc.issueDate, 'metaDate') : cell.text(8, col, '[Issue date]', 'metaText')), doc.issueDate ? 'metaDate' : 'metaText']]
      .forEach(([label, write, style], index) => {
        span(7 + index, last - 3, last - 2, col => cell.text(7 + index, col, label, 'field'), 'field');
        span(7 + index, last - 1, last, write, style);
      });

    // Hàng của từng tháng ở bảng container phải biết trước: bảng tháng ở trên lấy số từ đó.
    const head = 8 + Math.max(bill.length, 1) + 1, first = head + 1;
    const lines = [...(doc.opening ? [{ label: OPENING, amount: doc.opening }] : []), ...doc.months.map(month => ({ label: month.label, month, amount: month.total.amount })),
      ...(doc.adjustments ? [{ label: ADJUSTMENTS, amount: doc.adjustments }] : [])];
    const end = first + Math.max(lines.length, doc.payments.length), out = end + 2, header = out + 2;
    let next = header + 1;
    const bands = doc.months.map(month => { const band = next; next += month.rows.length + 1; return { month, band, from: band + 1, to: next - 1 }; });
    const total = next;
    g.height(head - 1, 10);

    // Từng tháng | từng lần trả. Hai dòng Total cùng một hàng để trừ ngang ra số còn nợ.
    span(head, ...LEFT.label, col => cell.rich(head, col, two('Month', '月份'), 'head'), 'head');
    cell.rich(head, LEFT.count, two('Containers', '柜数'), 'headNum'); cell.rich(head, LEFT.amount, two('Charges', '账单金额'), 'headNum');
    cell.rich(head, RIGHT, two('Date', '日期'), 'head');
    span(head, RIGHT + 1, last - 1, col => cell.rich(head, col, two('Payments and deductions', '付款 / 扣款'), 'head'), 'head');
    cell.rich(head, last, two('Amount', '金额'), 'headNum');
    g.height(head, 30);
    lines.forEach((line, index) => {
      const r = first + index, place = bands.find(item => item.month === line.month);
      span(r, ...LEFT.label, col => cell.text(r, col, line.label, 'text'), 'text');
      if (place) {
        links.push([at(0, r), `'${SHEET}'!${at(0, place.band)}`]);
        cell.sum(r, LEFT.count, `COUNT(${at(0, place.from)}:${at(0, place.to)})`, BigInt(line.month.total.count), 'no');
        cell.sum(r, LEFT.amount, at(last, place.band), line.amount, 'money');
      } else { cell.blank(r, LEFT.count, 'no'); cell.num(r, LEFT.amount, line.amount, 'money'); }
    });
    doc.payments.forEach((item, index) => {
      const r = first + index;
      cell.date(r, RIGHT, item.date, 'date');
      span(r, RIGHT + 1, last - 1, col => cell.text(r, col, item.label, 'text'), 'text');
      cell.num(r, last, item.amount, 'money');
    });
    for (let r = first; r < end; r++) { if (r - first >= lines.length && r - first >= doc.payments.length) cell.blank(r, 0, 'default'); g.height(r, 18); }
    const totalRuns = [run('Total', FONTS.bold), run(' · 合计', FONTS.body)], sumOf = col => `SUM(${at(col, first)}:${at(col, end - 1)})`;
    span(end, ...LEFT.label, col => cell.rich(end, col, totalRuns, 'totalText'), 'totalText');
    cell.sum(end, LEFT.count, sumOf(LEFT.count), BigInt(doc.total.count), 'totalCount');
    cell.sum(end, LEFT.amount, sumOf(LEFT.amount), doc.opening + doc.total.amount + doc.adjustments, 'totalAmount');
    span(end, RIGHT, last - 1, col => cell.rich(end, col, totalRuns, 'totalText'), 'totalText');
    cell.sum(end, last, sumOf(last), doc.paid, 'totalAmount');
    g.height(end, 21); g.height(end + 1, 8);

    // Còn nợ: số to nhất trang.
    span(out, RIGHT, last - 2, col => cell.rich(out, col, [run('Outstanding balance', fonts.big), run('  未结余额', [11, FONTS.label[1]])], 'bigText'), 'bigText');
    span(out, last - 1, last, col => cell.sum(out, col, `${at(LEFT.amount, end)}-${at(last, end)}`, doc.outstanding, 'bigMoney'), 'bigMoney');
    g.height(out, 30); g.height(out + 1, 12);

    // Bảng container: mỗi tháng một dòng cộng ở trên, các chuyến bên dưới thu gọn được.
    kit.headRow(g, doc, cols, header);
    // Cột tiền cộng vào Amount, trừ cột chỉ để đối chiếu (Cước tàu); các cột liền nhau viết thành một vùng.
    const costs = doc.columns.flatMap((column, k) => (column.memo ? [] : [fee + k])).reduce((list, col) => {
      if (list.length && list.at(-1)[1] === col - 1) list.at(-1)[1] = col; else list.push([col, col]);
      return list;
    }, []);
    const amountOf = r => `SUM(${costs.map(([a, b]) => (a === b ? at(a, r) : `${at(a, r)}:${at(b, r)}`)).join(',')})`;
    for (const { month, band, from, to } of bands) {
      span(band, 0, fee - 1, col => cell.text(band, col, month.label, 'bandText'), 'bandText');
      doc.columns.forEach((column, k) => cell.sum(band, fee + k, `SUM(${at(fee + k, from)}:${at(fee + k, to)})`, month.total.cells[column.code], column.memo ? 'bandMemo' : 'bandMoney'));
      // Cộng ngang các cột tiền, không cộng dọc cột Amount: chuyến chưa có giá để trống Amount mà phí của nó vẫn nằm trong tổng.
      cell.sum(band, last, amountOf(band), month.total.amount, 'bandAmount');
      g.height(band, 20);
      month.rows.forEach((item, index) => {
        const r = from + index;
        kit.tripRow(g, doc, r, item, false);
        if (item.amount !== null) cell.sum(r, last, amountOf(r), item.amount, `money${item.feeOnly ? 'Extra' : ''}`);
        g.level(r, 1);
      });
    }
    const overall = col => bands.map(item => at(col, item.band)).join('+');
    span(total, 0, fee - 1, col => cell.rich(total, col, [run(`Total, ${doc.total.count} container${doc.total.count === 1 ? '' : 's'}`, FONTS.bold), run(' · 合计', FONTS.body)], 'totalText'), 'totalText');
    doc.columns.forEach((column, k) => cell.sum(total, fee + k, overall(fee + k), doc.total.cells[column.code], column.memo ? 'totalMemo' : 'totalMoney'));
    cell.sum(total, last, overall(last), doc.total.amount, 'totalAmount');
    g.height(total, 21); g.height(total + 1, 14);

    // PAYMENT INFORMATION.
    const pay = total + 2, p = doc.payment ?? {};
    span(pay, 0, last, col => cell.rich(pay, col, [run('PAYMENT INFORMATION', FONTS.section), run(' · 付款信息', FONTS.label)], 'section'), 'section');
    [['Beneficiary 收款人', shown(p.beneficiary, 'Beneficiary'), 'value'], ['Bank 开户银行', shown(p.bank, 'Bank'), 'value'],
      [`${p.accountLabelEn} ${p.accountLabelCn}`, shown(p.account, 'Account no.'), 'valueBold'], ['SWIFT Code SWIFT代码', shown(p.swift, 'SWIFT code'), 'value']]
      .forEach(([label, value, style], index) => {
        const r = pay + 1 + index;
        span(r, ...LEFT.label, col => cell.text(r, col, label, 'field'), 'field');
        span(r, LEFT.count, last, col => cell.text(r, col, value, style), style);
      });
    return { lastRow: pay + 4, header, amountCol: last, xml: kit.worksheet(g, cols, { folds: true, links }) };
  }

  const title = doc => `STATEMENT-${doc.book.toUpperCase()}-${doc.monthShort.toUpperCase()}`;
  const files = doc => kit.workbook(SHEET, sheet(doc), styles);
  const xlsx = doc => base.zip(files(doc));
  const baseName = doc => `Statement-${kit.bookSlug(doc)}-${doc.monthShort}`;
  return { xlsx, files, sheet, baseName, title };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteNhieuThangXlsx;
