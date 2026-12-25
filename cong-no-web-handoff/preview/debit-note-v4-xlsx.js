/* DEBIT-NOTE-03: file Excel đi kèm PDF debit note mẫu v4, bố cục theo cùng thiết kế (docs/debit-note-v4/SPEC.md):
 * thanh navy ở mép trên, đầu trang (tên công ty | DEBIT NOTE 账单), kẻ navy, BILL TO | DOCUMENT, bảng container (tiêu đề nền
 * #E6EBF2, chữ Anh đậm trên, chữ Trung thường dưới; kẻ dòng #B8C0CB; Total kẻ đơn trên, kẻ đôi dưới, ô Amount chữ navy),
 * PAYMENT INFORMATION | ACCOUNT STATUS (số thẳng cột Amount), chân trang. Font Times New Roman, chỉ thường và đậm, không kẻ
 * dọc. Bảng không gộp ô để khách lọc, sắp, cộng được; số tiền là số thật, ngày là ngày thật. Chỉ ghi lại số của chứng từ
 * (debit-note-v4.js), không tính tiền. Zip dùng chung với mẫu v3 (debit-note-xlsx.js). In: A4 ngang, vừa một trang ngang,
 * lặp hàng tiêu đề bảng, chân trang "Page x of n". */
const DebitNoteV4Xlsx = (() => {
  'use strict';
  const base = typeof DebitNoteXlsx !== 'undefined' ? DebitNoteXlsx : require('./debit-note-xlsx.js');
  const core = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');   // ô phí in giống PDF (cellValue)
  const { shown, contactLine, closingLine, estimate, twoLineWidth } = typeof DebitNoteV4Chu !== 'undefined' ? DebitNoteV4Chu : require('./debit-note-v4-chu.js');
  const xml = text => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = index => (index >= 26 ? String.fromCharCode(64 + Math.floor(index / 26)) : '') + String.fromCharCode(65 + (index % 26));
  const money = value => value === null || value === undefined ? '' : value === 0n ? '–' : (value < 0n ? `(${(-value).toString()})` : value.toString()).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // ---- Kiểu (màu, cỡ chữ theo SPEC 4.4; cỡ Excel tính theo pt) ----
  const NAVY = 'FF14304F', TEXT = 'FF1F2933', GRAY = 'FF5F6B7A', LINE = 'FFB8C0CB', HEAD = 'FFE6EBF2';
  const EXTRA = 'FFF2F5F8';   // nền dòng không container, như bản in (DEBIT-NOTE-06)
  const FONT = 'Times New Roman';
  const FONTS = { body: [10, TEXT], bold: [10, TEXT, true], label: [9, GRAY], fieldLabel: [10, GRAY], section: [9, GRAY, true], company: [13, NAVY, true],
    title: [20, NAVY, true], head: [9, NAVY, true], navyBold: [10, NAVY, true] };
  const BORDERS = { none: '', line: `<bottom style="thin"><color rgb="${LINE}"/></bottom>`,
    total: `<top style="thin"><color rgb="${NAVY}"/></top><bottom style="double"><color rgb="${NAVY}"/></bottom>`,
    outstanding: `<top style="thin"><color rgb="${GRAY}"/></top>`, rule: `<bottom style="medium"><color rgb="${NAVY}"/></bottom>`,
    footer: `<top style="thin"><color rgb="${LINE}"/></top>` };
  const FILLS = { none: 0, gray125: 1, navy: 2, head: 3, extra: 4 };
  const FMT = { money: 164, date: 165 };
  // Tên kiểu → [font, border, fill, numFmt, căn ngang, căn dọc, xuống dòng, lùi vào].
  const XF = {
    default: ['body'], band: ['body', 'none', 'navy'], rule: ['body', 'rule'],
    company: ['company', 'none', 'none', 0, 'left', 'bottom'], title: ['title', 'none', 'none', 0, 'right', 'bottom'],
    address: ['label', 'none', 'none', 0, 'left', 'top'],
    section: ['section', 'none', 'none', 0, 'left', 'top'], sectionCn: ['label', 'none', 'none', 0, 'left', 'top'],
    field: ['fieldLabel', 'none', 'none', 0, 'left', 'top'], value: ['body', 'none', 'none', 0, 'left', 'top', true],
    valueBold: ['bold', 'none', 'none', 0, 'left', 'top'], valueDate: ['body', 'none', 'none', FMT.date, 'left', 'top'],
    head: ['head', 'none', 'head', 0, 'left', 'bottom', true], headNum: ['head', 'none', 'head', 0, 'right', 'bottom', true],
    headIndent: ['head', 'none', 'head', 0, 'left', 'bottom', true, 1], container: ['body', 'line', 'none', 0, 'left', 'center', false, 1],
    containerEnd: ['body', 'none', 'none', 0, 'left', 'center', false, 1],
    text: ['body', 'line', 'none', 0, 'left', 'center'], no: ['body', 'line', 'none', 0, 'right', 'center'],
    money: ['body', 'line', 'none', FMT.money, 'right', 'center'], date: ['body', 'line', 'none', FMT.date, 'left', 'center'],
    textEnd: ['body', 'none', 'none', 0, 'left', 'center'], noEnd: ['body', 'none', 'none', 0, 'right', 'center'],
    moneyEnd: ['body', 'none', 'none', FMT.money, 'right', 'center'], dateEnd: ['body', 'none', 'none', FMT.date, 'left', 'center'],
    totalText: ['bold', 'total', 'none', 0, 'left', 'center'], totalMoney: ['bold', 'total', 'none', FMT.money, 'right', 'center'],
    totalAmount: ['navyBold', 'total', 'none', FMT.money, 'right', 'center'],
    status: ['body', 'none', 'none', 0, 'left', 'top'], statusDate: ['body', 'none', 'none', FMT.date, 'left', 'top'],
    statusMoney: ['body', 'none', 'none', FMT.money, 'right', 'top'],
    outText: ['bold', 'outstanding', 'none', 0, 'left', 'top'], outMoney: ['bold', 'outstanding', 'none', FMT.money, 'right', 'top'],
    footer: ['label', 'footer', 'none', 0, 'left', 'center'], footerRight: ['label', 'footer', 'none', 0, 'right', 'center'],
    // Cột chỉ để đối chiếu (Cước tàu khách tự trả, DEBIT-NOTE-07): chữ xám, dòng Total không đậm.
    memo: ['fieldLabel', 'line', 'none', FMT.money, 'right', 'center'], memoEnd: ['fieldLabel', 'none', 'none', FMT.money, 'right', 'center'],
    totalMemo: ['fieldLabel', 'total', 'none', FMT.money, 'right', 'center'],
  };
  // Dòng không container: cùng kiểu ô của dòng bảng, thêm nền EXTRA (tên kiểu + "Extra").
  for (const key of ['no', 'container', 'text', 'date', 'money', 'memo']) {
    for (const name of [key, `${key}End`]) XF[`${name}Extra`] = XF[name].map((value, index) => index === 2 ? 'extra' : value);
  }
  // Bảng kiểu của một file: `index` là số của từng kiểu ô, `xml` là styles.xml. File nhiều tháng thêm phông và kiểu riêng vào cuối.
  function styleBook(fonts, xf) {
    const FONT_KEYS = Object.keys(fonts), BORDER_KEYS = Object.keys(BORDERS), XF_KEYS = Object.keys(xf);
    const fontXml = ([size, color, bold]) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${color}"/><name val="${FONT}"/></font>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="${FMT.money}" formatCode="#,##0;(#,##0);&quot;–&quot;"/><numFmt numFmtId="${FMT.date}" formatCode="[$-409]dd mmm yyyy"/></numFmts>
<fonts count="${FONT_KEYS.length}">${FONT_KEYS.map(key => fontXml(fonts[key])).join('')}</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${NAVY}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="${HEAD}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="${EXTRA}"/></patternFill></fill></fills>
<borders count="${BORDER_KEYS.length}">${BORDER_KEYS.map(key => `<border>${BORDERS[key]}</border>`).join('')}</borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="${XF_KEYS.length}">${XF_KEYS.map(key => {
      const [font, border = 'none', fill = 'none', fmt = 0, horizontal, vertical, wrap, indent] = xf[key];
      const align = horizontal || vertical || wrap ? `<alignment${horizontal ? ` horizontal="${horizontal}"` : ''}${vertical ? ` vertical="${vertical}"` : ''}${wrap ? ' wrapText="1"' : ''}${indent ? ` indent="${indent}"` : ''}/>` : '';
      return `<xf numFmtId="${fmt}" fontId="${FONT_KEYS.indexOf(font)}" fillId="${FILLS[fill]}" borderId="${BORDER_KEYS.indexOf(border)}" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`;
    }).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return { index: Object.fromEntries(XF_KEYS.map((key, index) => [key, index])), xml: styles };
  }
  const { index: S, xml: STYLES } = styleBook(FONTS, XF);
  // Một đoạn chữ trong ô nhiều kiểu (chữ Anh đậm, chữ Trung thường) — như trang mẫu.
  const run = (text, [size, color, bold]) => `<r><rPr>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="${color}"/><rFont val="${FONT}"/></rPr><t xml:space="preserve">${xml(text)}</t></r>`;

  // ---- Lưới ô: ô ghi theo (hàng, cột), xuất theo thứ tự; gộp ô kèm kiểu cho mọi ô trong vùng gộp (để kẻ liền). ----
  function grid(S) {
    const rows = new Map(), heights = new Map(), levels = new Map(), merges = [];
    const ref = (r, c) => `${colName(c)}${r}`;
    const put = (r, c, inner) => { if (!rows.has(r)) rows.set(r, new Map()); rows.get(r).set(c, inner); };
    const cell = {
      blank: (r, c, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"/>`),
      text: (r, c, value, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`),
      rich: (r, c, runs, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}" t="inlineStr"><is>${runs.join('')}</is></c>`),
      num: (r, c, value, style) => value === null || value === undefined ? cell.blank(r, c, style) : put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"><v>${value.toString()}</v></c>`),
      // Công thức kèm số đã tính: trình xem không tính lại (Zalo, điện thoại) vẫn thấy đúng số.
      sum: (r, c, formula, value, style) => put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"><f>${xml(formula)}</f><v>${value.toString()}</v></c>`),
      date: (r, c, iso, style) => base.serial(iso) === null ? cell.blank(r, c, style) : put(r, c, `<c r="${ref(r, c)}" s="${S[style]}"><v>${base.serial(iso)}</v></c>`),
    };
    // Vùng c1..c2 trên một hàng: ô đầu mang nội dung, các ô sau trống cùng kiểu; gộp khi nhiều hơn một ô.
    const span = (r, c1, c2, write, style) => {
      write(c1);
      for (let c = c1 + 1; c <= c2; c++) cell.blank(r, c, style);
      if (c2 > c1) merges.push(`${ref(r, c1)}:${ref(r, c2)}`);
    };
    const height = (r, value) => heights.set(r, value);
    const sheetData = () => [...rows.keys()].sort((a, b) => a - b).map(r => `<row r="${r}"${heights.has(r) ? ` ht="${heights.get(r)}" customHeight="1"` : ''}${levels.has(r) ? ` outlineLevel="${levels.get(r)}"` : ''}>`
      + `${[...rows.get(r).keys()].sort((a, b) => a - b).map(c => rows.get(r).get(c)).join('')}</row>`).join('');
    return { cell, span, height, merges, sheetData, level: (r, value) => levels.set(r, value), last: () => Math.max(...rows.keys()) };
  }

  // Hai khối cạnh nhau như trang mẫu: khối trái từ cột A, khối phải đếm cột từ mép phải vào (fromRight). Đủ cột (từ 11) thì tên
  // khối nằm bên trái của khối; ít cột hơn thì tên khối thành một hàng riêng ở trên khối. Nhãn trường và giá trị theo sau.
  // Cột chữ theo thứ tự: khóa, tên Anh, tên Trung, bề rộng nhỏ nhất. Có Consignee thì ngay sau Shipper (CONSIGNEE-01); có số liệu tàu
  // thì Vessel thay Line và Shipper, ETD và ETA chen sau Loading date (DEBIT-NOTE-08). Cột tiền theo sau.
  const textColumns = doc => /** @type {[string, string, string, number][]} */ ([['no', 'No.', '序号', 5], ['container', 'Container no.', '柜号', 16],
    ...(doc.vessel ? [['vessel', 'Vessel', '船名航次', 18]] : [['line', 'Line', '船东', 8], ['shipper', 'Shipper', '发货人', 18]]),
    ...(doc.consignee ? [['consignee', 'Consignee', '收货人', 18]] : []), ['date', 'Loading date', '装柜日期', 15],
    ...(doc.vessel ? [['etd', 'ETD', '开船日', 15], ['eta', 'ETA', '到港日', 15]] : []), ['place', 'Loading place', '装柜地点', 14], ['pod', 'POD', '目的港', 12]]);
  const DATES = ['date', 'etd', 'eta'], PLACES = ['place', 'pod'];
  // Ô Loading place / POD: tên tiếng Trung theo cùng cờ show_place_cn với bản in (DEBIT-NOTE-03, DIA-DIEM-01).
  const placeText = (doc, place) => (doc.showPlaceCn && place.cn ? `${place.text}  ${place.cn}` : place.text);
  // Bề rộng một chuỗi khi vẽ, theo đơn vị cột Excel (6px ở 100%): cùng cách ước với bản in, chừa 8% vì Excel vẽ chữ rộng hơn ở mức
  // thu phóng lẻ (90%), cộng lề hai bên ô. Thiếu phần chừa này thì tiêu đề tưởng một dòng lại xuống dòng và bị cắt đầu.
  const units = (text, pt = 10, bold = false) => estimate(text, pt * 96 / 72, bold) * 1.08 / 6 + 1;
  const longest = (list, pt = 10, bold = false) => Math.max(...list.map(text => units(text ?? '', pt, bold)));
  const headUnits = text => units(text, FONTS.head[0], true), cnUnits = text => units(text, FONTS.label[0]);
  // Khối bên phải: chia cột từ mép phải vào, mỗi phần lấy vừa đủ cột cho chữ dài nhất của nó, nên giá trị nằm sát cột Amount như bản
  // in (DEBIT-NOTE-03: DOCUMENT sát lề phải). mins: bề rộng cần của từng phần, trái → phải; first: cột trái nhất khối được dùng.
  function fromRight(cols, mins, first) {
    const parts = [];
    for (let index = mins.length - 1, to = cols.length - 1; index >= 0; index--) {
      let from = to, sum = cols[to];
      while (from > first + index && sum < mins[index]) sum += cols[--from];
      parts.unshift([from, to]);
      to = from - 1;
    }
    return parts;
  }
  // Bề rộng cột (đơn vị Excel ≈ một chữ số Times 10pt) và chỗ của các khối. Cột chữ rộng theo chữ dài nhất; cột tiền đủ cho số lớn
  // nhất (kể cả dòng Total chữ đậm). Tiêu đề tiếng Anh một dòng khi cả bảng vừa một trang A4 ngang; không vừa (sổ thật luôn có bảy
  // cột phí) thì tối đa hai dòng như bản in (DEBIT-NOTE-04, DEBIT-NOTE-09). Phần còn lại tới bề rộng trang cho Shipper (cột co giãn).
  const PAGE_UNITS = 175, SHIPPER_MAX = 34, CONSIGNEE_MAX = 40, FEE_MIN = 10;
  const totalOf = cols => cols.reduce((sum, value) => sum + value, 0);
  function plan(doc) {
    const wide = planAt(doc, false);
    const { cols, ...lay } = totalOf(wide.cols) <= PAGE_UNITS ? wide : planAt(doc, true);
    return { cols: spread(doc, cols), ...lay };
  }
  function spread(doc, cols) {
    const at = key => textColumns(doc).findIndex(column => column[0] === key);
    // Chỗ còn thiếu tới bề rộng trang cho Shipper (hay Vessel); có Consignee thì hai cột chia đôi (CONSIGNEE-01).
    const spare = Math.max(0, PAGE_UNITS - totalOf(cols));
    cols[at(doc.vessel ? 'vessel' : 'shipper')] += doc.consignee ? Math.ceil(spare / 2) : spare;
    if (doc.consignee) cols[at('consignee')] += Math.floor(spare / 2);
    return cols;
  }
  // Bề rộng các cột của bảng container (cột chữ, cột tiền, Amount).
  function tableCols(doc, compact) {
    const texts = textColumns(doc), cols = texts.map(([key, en, , min]) => Math.max(compact && key === 'shipper' ? 0 : min, Math.ceil(headUnits(en) + 1)));
    const trips = doc.rows.filter(row => !row.feeOnly), fit = (key, width) => {
      const at = texts.findIndex(column => column[0] === key);
      if (at >= 0) cols[at] = Math.max(cols[at], ...trips.map(row => Math.ceil(width(row))));
    };
    // Rộng theo chữ dài nhất cộng một khoảng hở để không dính sang cột sau (người dùng 12/11/2026); Container no. còn lùi vào một bậc.
    // Consignee và Shipper có mức trần, chữ dài hơn bị cắt ở ô.
    fit('container', row => units(row.container) + 2.5);
    for (const key of ['line', 'vessel']) fit(key, row => units(row[key]) + 1);
    for (const key of PLACES) fit(key, row => units(placeText(doc, row[key])) + 1);
    fit('consignee', row => Math.min(CONSIGNEE_MAX, units(row.consignee) + 1));
    if (compact) fit('shipper', row => Math.min(SHIPPER_MAX, units(row.shipper) + 1));
    const moneyWidth = (values, en, cn, px) => {
      const numbers = Math.max(...values.map(value => money(value).length * 1.05 + 2.5));
      if (!compact) return Math.ceil(Math.max(px / 5.8, numbers, headUnits(en), cnUnits(cn)));
      return Math.ceil(Math.max(FEE_MIN, numbers, twoLineWidth(en, headUnits), cn.length <= 4 ? cnUnits(cn) : cnUnits(cn.slice(0, Math.ceil(cn.length / 2)))));
    };
    for (const column of doc.columns) cols.push(moneyWidth([...doc.rows.map(row => core.cellValue(row, column.code)), doc.total.cells[column.code]], column.en, column.cn, column.width));
    cols.push(moneyWidth([...doc.rows.map(row => row.amount), doc.total.amount, doc.account?.opening, doc.account?.outstanding,
      core.hasAdjustments(doc.account) ? doc.account.adjustments : null, doc.account?.payments === null || doc.account?.payments === undefined ? null : -doc.account.payments], 'Amount', '金额', 84));
    return cols;
  }
  function planAt(doc, compact) {
    const cols = tableCols(doc, compact);
    const last = cols.length - 1, side = cols.length >= 11, leftField = side ? 2 : 0, leftValue = side ? 4 : 2, first = side ? 6 : 5;
    const block = (names, mins) => {
      const needs = side ? [longest(names, FONTS.section[0], true), ...mins] : mins, parts = fromRight(cols, needs, first);
      if (!side) parts[0][0] = first;
      parts.forEach(([from, to], index) => need(from, to, needs[index], to));
      return parts;
    };
    const need = (from, to, min, grow) => { const gap = min - totalOf(cols.slice(from, to + 1)); if (gap > 0) cols[grow] += Math.ceil(gap); };
    const document = block(['DOCUMENT'], [longest(['Debit Note No. 账单号', 'Billing Period 账单期间']) + 1, longest([shown(doc.number, 'Debit note no.'), '[Issue date]', doc.period], 10, true)]);
    const status = doc.showAccount === false ? null : block(['ACCOUNT STATUS', 'For reference only'],
      [longest(['Payments received · 本期已收款', 'Outstanding balance · 未结余额'], 10, true), longest(['[Issue date]', '00 Mmm 0000']) + 1, 0]);
    // PAYMENT INFORMATION: không in ACCOUNT STATUS thì giá trị được trải tới hết bảng, cột nơi/cảng không phải nới theo tên ngân hàng.
    const p = doc.payment ?? {}, payEnd = status ? status[0][0] - 1 : last;
    need(leftField, leftField + 1, longest(['SWIFT Code SWIFT代码', `${p.accountLabelEn ?? ''} ${p.accountLabelCn ?? ''}`]) + 1, leftField + 1);
    need(leftValue, payEnd, longest([shown(p.beneficiary, 'Beneficiary'), shown(p.bank, 'Bank'), shown(p.account, 'Account no.'), shown(p.swift, 'SWIFT code')], 10, true), Math.min(leftValue + 1, payEnd));
    return { cols, last, side, leftField, leftValue, payEnd, document, status };
  }
  const widths = doc => plan(doc).cols;

  // Đầu trang: thanh navy 6px, tên công ty | tiêu đề, dòng liên hệ, kẻ navy 2px (hàng 1–6).
  function topOf(g, cols, c, titleText) {
    const { cell, span } = g, last = cols.length - 1, width = (from, to) => totalOf(cols.slice(from, to + 1));
    for (let col = 0; col <= last; col++) cell.blank(1, col, 'band');
    g.height(1, 4.5); g.height(2, 12);
    // Tiêu đề "DEBIT-<tên sổ>-<tháng>" như bản in, cùng chữ với tên công ty (27/11/2026). Ô tiêu đề lùi trái tới khi đủ chỗ
    // cho chữ nhưng chừa đủ tên công ty.
    const titleNeed = units(titleText, FONTS.company[0], true) + 1, companyNeed = units(shown(c.name, 'Company name'), FONTS.company[0], true) + 1;
    let titleFrom = last - 4;
    while (titleFrom > 1 && width(titleFrom, last) < titleNeed && width(0, titleFrom - 2) >= companyNeed) titleFrom--;
    const titleRuns = [run(titleText, FONTS.company)];
    span(3, 0, titleFrom - 1, col => cell.text(3, col, shown(c.name, 'Company name'), 'company'), 'company');
    span(3, titleFrom, last, col => cell.rich(3, col, titleRuns, 'title'), 'title');
    g.height(3, 30);
    span(4, 0, last, col => cell.text(4, col, contactLine(c), 'address'), 'address');
    g.height(4, 15);
    for (let col = 0; col <= last; col++) cell.blank(5, col, 'rule');
    g.height(5, 8); g.height(6, 12);
  }
  // Tên và địa chỉ của BILL TO, ngắt sẵn thành các hàng vừa `room`: hàng tên là các đoạn chữ (Latin đậm, chữ Hán thường), hàng địa chỉ là chuỗi.
  function billLines(cust, room) {
    const wrap = tokens => tokens.reduce((list, token) => {
      const line = list.at(-1);
      if (line.length && units([...line.map(item => item.text), token.text].join(' '), 10, token.bold) > room) list.push([token]); else line.push(token);
      return list;
    }, [[]]);
    const tokens = (text, bold) => String(text).split(/\s+/).filter(Boolean).map(word => ({ text: word, bold }));
    return [...wrap([...tokens(shown(cust.nameEn, 'Customer name'), true), ...tokens(cust.nameZh ?? '', false)])
      .map(line => line.map((token, index) => run(`${index ? ' ' : ''}${token.text}`, token.bold ? FONTS.bold : FONTS.body))),
    ...wrap(tokens(shown(cust.legal, 'Customer legal name & address'), false)).map(line => line.map(token => token.text).join(' '))];
  }
  // Hàng tên cột của bảng container, và một hàng chuyến (`end`: hàng cuối, không kẻ dưới).
  function headRow(g, doc, cols, r) {
    const texts = textColumns(doc), fee = texts.length;
    const heads = [...texts.map(column => [column[1], column[2]]), ...doc.columns.map(column => [column.en, column.cn]), ['Amount', '金额']];
    heads.forEach(([en, cn], col) => g.cell.rich(r, col, [run(en, FONTS.head), run(`\n${cn}`, [9, NAVY])], col === 0 || col >= fee ? 'headNum' : col === 1 ? 'headIndent' : 'head'));
    // Hàng tiêu đề cao theo cột nhiều dòng nhất: tên Anh một hoặc hai dòng, tên Trung cũng vậy.
    const lines = ([en, cn], col) => (headUnits(en) > cols[col] ? 2 : 1) + (cnUnits(cn) > cols[col] ? 2 : 1);
    g.height(r, 12 * Math.max(...heads.map(lines)) + 6);
  }
  function tripRow(g, doc, r, item, end) {
    const { cell } = g, texts = textColumns(doc), fee = texts.length, tail = `${end ? 'End' : ''}${item.feeOnly ? 'Extra' : ''}`;
    texts.forEach(([key], col) => {
      if (key === 'no') cell.num(r, col, item.feeOnly ? null : item.no, `no${tail}`);
      else if (key === 'container') cell.text(r, col, item.feeOnly ? core.extraLabel(item) : item.container, `container${tail}`);
      else if (DATES.includes(key)) cell.date(r, col, item[key], `date${tail}`);
      else if (item.feeOnly) cell.blank(r, col, `text${tail}`);
      else cell.text(r, col, PLACES.includes(key) ? placeText(doc, item[key]) : item[key] ?? '', `text${tail}`);
    });
    doc.columns.forEach((column, k) => cell.num(r, fee + k, core.cellValue(item, column.code), `${column.memo ? 'memo' : 'money'}${tail}`));
    cell.num(r, fee + doc.columns.length, item.amount, `money${tail}`);
    g.height(r, 18);
  }
  function sheet(doc) {
    const g = grid(S), { cell, span } = g;
    const { cols, last, side, leftField, leftValue, payEnd, document, status: statusParts } = plan(doc), amountCol = last;
    const c = doc.company, cust = doc.customer, p = doc.payment, a = doc.account ?? {};
    const width = (from, to) => totalOf(cols.slice(from, to + 1));

    topOf(g, cols, c, `DEBIT-${doc.book.toUpperCase()}-${doc.monthShort.toUpperCase()}`);

    // Khối có tên ở bên (side, trong các cột from..nameTo) hoặc ở hàng trên; trả về hàng bắt đầu ghi các dòng của khối.
    const blockStart = (row, from, nameTo, to, en, cn) => {
      if (side) {
        span(row, from, nameTo, col => cell.text(row, col, en, 'section'), 'section');
        span(row + 1, from, nameTo, col => cell.text(row + 1, col, cn, 'sectionCn'), 'sectionCn');
        return row;
      }
      span(row, from, to, col => cell.rich(row, col, [run(en, FONTS.section), run(` · ${cn}`, FONTS.label)], 'section'), 'section');
      return row + 1;
    };
    const pair = (row, fieldFrom, fieldTo, valueFrom, valueTo, label, write, style) => {
      span(row, fieldFrom, fieldTo, col => cell.text(row, col, label, 'field'), 'field');
      span(row, valueFrom, valueTo, write, style);
    };

    // BILL TO | DOCUMENT.
    let row = 7;
    const docFrom = document[0][0], billEnd = docFrom - 1, [docField, docValue] = document.slice(-2);
    const billRow = blockStart(row, 0, 1, billEnd, 'BILL TO', '客户'), docRow = blockStart(row, docFrom, document[0][1], last, 'DOCUMENT', '单据信息');
    // Tên và địa chỉ dài tự ngắt thành nhiều hàng cùng cao 15pt (không dùng ô xuống dòng): hàng của khối DOCUMENT bên cạnh
    // không bị kéo cao theo. Tên: phần Latin đậm, phần chữ Hán thường.
    let at = billRow;
    for (const runs of billLines(cust, width(leftField, billEnd))) {
      const r = at++;
      span(r, leftField, billEnd, col => (typeof runs === 'string' ? cell.text(r, col, runs, 'value') : cell.rich(r, col, runs, 'value')), 'value');
    }
    const docRows = [['Debit Note No. 账单号', col => cell.text(docRow, col, shown(doc.number, 'Debit note no.'), 'valueBold'), 'valueBold'],
      ['Issue Date 开单日期', col => doc.issueDate ? cell.date(docRow + 1, col, doc.issueDate, 'valueDate') : cell.text(docRow + 1, col, '[Issue date]', 'value'), doc.issueDate ? 'valueDate' : 'value'],
      ['Billing Period 账单期间', col => cell.text(docRow + 2, col, doc.period, 'value'), 'value'],
      ['Currency 币种', col => cell.text(docRow + 3, col, doc.currency, 'value'), 'value']];
    docRows.forEach(([label, write, style], index) => pair(docRow + index, ...docField, ...docValue, label, write, style));
    row = Math.max(at, docRow + 4) + 1;   // BILL TO hết ở dòng tên pháp lý (đã bỏ dòng Attn)
    g.height(row - 1, 12);

    // Bảng container: tiêu đề hai dòng (Anh đậm, Trung thường), không gộp ô.
    const header = row, fee = textColumns(doc).length;
    headRow(g, doc, cols, header);
    doc.rows.forEach((item, index) => tripRow(g, doc, header + 1 + index, item, index === doc.rows.length - 1));
    const total = header + doc.rows.length + 1;
    span(total, 0, fee - 1, col => cell.rich(total, col, [run(`Total, ${doc.total.count} container${doc.total.count === 1 ? '' : 's'}`, FONTS.bold), run(' · 合计', FONTS.body)], 'totalText'), 'totalText');
    doc.columns.forEach((column, k) => cell.num(total, fee + k, doc.total.cells[column.code], column.memo ? 'totalMemo' : 'totalMoney'));
    cell.num(total, amountCol, doc.total.amount, 'totalAmount');
    g.height(total, 21);
    g.height(total + 1, 20);

    // PAYMENT INFORMATION | ACCOUNT STATUS; số ACCOUNT STATUS nằm ở cột Amount của bảng.
    row = total + 2;
    const payStart = side ? (() => {
      span(row, 0, 1, col => cell.text(row, col, 'PAYMENT', 'section'), 'section');
      span(row + 1, 0, 1, col => cell.text(row + 1, col, 'INFORMATION', 'section'), 'section');
      span(row + 2, 0, 1, col => cell.text(row + 2, col, '付款信息', 'sectionCn'), 'sectionCn');
      return row;
    })() : blockStart(row, 0, 1, payEnd, 'PAYMENT INFORMATION', '付款信息');
    // ACCOUNT STATUS tùy chọn (doc.showAccount): không in thì không có khối bên phải.
    const statusStart = !statusParts ? payStart : side ? (() => {
      ['ACCOUNT STATUS', '账户情况', 'For reference only', '仅供参考'].forEach((text, index) => {
        const style = index === 0 ? 'section' : 'sectionCn';
        span(row + index, ...statusParts[0], col => cell.text(row + index, col, text, style), style);
      });
      return row;
    })() : (() => {
      span(row, statusParts[0][0], last, col => cell.rich(row, col, [run('ACCOUNT STATUS', FONTS.section), run(' · 账户情况 · For reference only 仅供参考', FONTS.label)], 'section'), 'section');
      return row + 1;
    })();
    [['Beneficiary 收款人', shown(p.beneficiary, 'Beneficiary'), 'value'], ['Bank 开户银行', shown(p.bank, 'Bank'), 'value'],
      [`${p.accountLabelEn} ${p.accountLabelCn}`, shown(p.account, 'Account no.'), 'valueBold'], ['SWIFT Code SWIFT代码', shown(p.swift, 'SWIFT code'), 'value'],
      ['Payment Ref. 汇款附言', shown(doc.number, 'Debit note no.'), 'value']]
      .forEach(([label, value, style], index) => pair(payStart + index, leftField, leftField + 1, leftValue, payEnd, label, col => cell.text(payStart + index, col, value, style), style));
    const paid = a.payments === null || a.payments === undefined ? null : -a.payments;
    const status = [['Opening balance · 期初余额', a.openingDate, a.opening], ['This debit note · 本期账单', doc.issueDate ?? '[Issue date]', a.thisNote],
      ...(core.hasAdjustments(a) ? [['Adjustments · 本期调整', '', a.adjustments]] : []),
      ['Payments received · 本期已收款', a.paymentsDate, paid]];
    let out = payStart + 4;
    if (statusParts) {
      const [labelCols, dateCols] = statusParts.slice(-3);
      status.forEach(([label, day, value], index) => {
        const r = statusStart + index;
        span(r, ...labelCols, col => cell.text(r, col, label, 'status'), 'status');
        const dated = day && /^\d{4}-/.test(day), style = dated ? 'statusDate' : 'status';
        span(r, ...dateCols, col => dated ? cell.date(r, col, day, style) : cell.text(r, col, day ?? '', style), style);
        cell.num(r, amountCol, value, 'statusMoney');
      });
      out = statusStart + status.length;
      span(out, ...labelCols, col => cell.rich(out, col, [run('Outstanding balance', FONTS.bold), run(' · 未结余额', FONTS.body)], 'outText'), 'outText');
      span(out, ...dateCols, col => cell.blank(out, col, 'outText'), 'outText');
      cell.num(out, amountCol, a.outstanding, 'outMoney');
    }
    for (let r = Math.min(payStart, statusStart); r <= Math.max(payStart + 4, out); r++) g.height(r, 15);

    // Chân trang.
    const foot = Math.max(payStart + 4, out) + 2;
    g.height(foot - 1, 18);
    span(foot, 0, last - 2, col => cell.text(foot, col, closingLine(doc), 'footer'), 'footer');
    span(foot, last - 1, last, col => cell.blank(foot, col, 'footerRight'), 'footerRight');
    g.height(foot, 18);

    return { lastRow: foot, header, lastData: total - 1, amountCol, xml: worksheet(g, cols) };
  }

  // Trang tính quanh lưới ô: A4 ngang, vừa một trang ngang. `folds`: có hàng thu gọn được (dòng cộng ở trên); `links`: [ô, ô đích] trong cùng trang.
  function worksheet(g, cols, { folds = false, links = [] } = {}) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr>${folds ? '<outlinePr summaryBelow="0"/>' : ''}<pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="90" zoomScaleNormal="90"/></sheetViews>
<sheetFormatPr defaultRowHeight="15" customHeight="1"${folds ? ' outlineLevelRow="1"' : ''}/>
<cols>${cols.map((width, col) => `<col min="${col + 1}" max="${col + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${g.sheetData()}</sheetData>
<mergeCells count="${g.merges.length}">${g.merges.map(range => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>
${links.length ? `<hyperlinks>${links.map(([from, to]) => `<hyperlink ref="${from}" location="${xml(to)}"/>`).join('')}</hyperlinks>\n` : ''}<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.35" bottom="0.5" header="0.2" footer="0.25"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;R&amp;"${FONT},Regular"&amp;9&amp;K5F6B7APage &amp;P of &amp;N</oddFooter></headerFooter>
</worksheet>`;
  }

  const files = doc => workbook('Debit Note', sheet(doc), STYLES);
  // Các phần của file một trang tính. `out`: { xml, lastRow, header, amountCol } như sheet() trả.
  function workbook(name, out, styles) {
    const lastCol = colName(out.amountCol);
    return {
      '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
      '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'${name}'!$A$1:$${lastCol}$${out.lastRow}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name}'!$${out.header}:$${out.header}</definedName></definedNames></workbook>`,
      'xl/styles.xml': styles,
      'xl/worksheets/sheet1.xml': out.xml,
    };
  }

  const xlsx = doc => base.zip(files(doc));
  // Tên file "Debit-<tên sổ>-<tháng>" (người dùng 27/11/2026, vd Debit-HTH419-Nov): chữ không phải ASCII bỏ, khoảng trắng thành "-".
  // doc.book đã bỏ dấu (DebitNoteV4.latin); ở đây bỏ thêm chữ Hán và ký tự không hợp tên file.
  const bookSlug = doc => doc.book.replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'khach';
  const baseName = doc => `Debit-${bookSlug(doc)}-${doc.monthShort}`
    + (doc.originLabel ? `-${doc.originLabel.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'kho'}` : '');
  // `kit`: phần dựng dùng chung với file nhiều tháng (debit-note-nhieu-thang-xlsx.js).
  const kit = { FONTS, XF, FMT, PAGE_UNITS, run, units, longest, totalOf, colName, styleBook, grid, tableCols, spread, textColumns, topOf, billLines, headRow, tripRow, worksheet, workbook, bookSlug };
  return { xlsx, files, sheet, baseName, widths, kit };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteV4Xlsx;
