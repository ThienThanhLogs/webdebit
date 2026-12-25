/* DEBIT-NHIEU-THANG-01: bản in (Xem bản in, PDF) của chứng từ nhiều tháng, A4 ngang, cùng thứ tự với file Excel: từng tháng | từng lần
 * trả, còn nợ, bảng container chia theo tháng, tài khoản nhận tiền. Khung trang và bảng container lấy của mẫu v4
 * (debit-note-v4.js), chia trang ở debit-note-chia-trang.js. Nhiều lần trả quá một trang thì phần tổng cũng sang trang, không dòng nào bị cắt. */
const DebitNoteNhieuThangIn = (() => {
  'use strict';
  const v4 = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');
  const model = typeof DebitNoteNhieuThang !== 'undefined' ? DebitNoteNhieuThang : require('./debit-note-nhieu-thang.js');
  const pager = typeof DebitNoteChiaTrang !== 'undefined' ? DebitNoteChiaTrang : require('./debit-note-chia-trang.js');
  const { shown, contactLine } = typeof DebitNoteV4Chu !== 'undefined' ? DebitNoteV4Chu : require('./debit-note-v4-chu.js');
  const { esc } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  const { frame, topBlock, footLine, table, section, pair, moneySpan, GAP, GROW, RULE } = v4.sheet;

  // Mọi thứ xếp được từ trên xuống, để chia trang: dòng của phần tổng, ô còn nợ, dòng tên tháng, chuyến.
  const items = doc => [...Array(Math.max(model.lines(doc).length, doc.payments.length)).keys()].map(sum => ({ sum })).concat({ out: true },
    ...doc.months.map(month => [{ band: month }, ...month.rows]));

  function info(doc) {
    const cust = doc.customer, meta = [['Period 账单期间', doc.period], ['Issue Date 开单日期', v4.dateText(doc.issueDate) ?? '[Issue date]'], ['Currency 币种', doc.currency]];
    return '<div data-blk="INFO" style="flex: none; padding: 0 40px; margin-top: -5.43px; margin-bottom: -4.95px"><div style="display: grid; grid-template-columns: 1fr auto; column-gap: 40px; align-items: start">'
      + section([{ text: 'BILL TO', bold: true }, { text: '客户' }], `<div style="font-weight: 700">${esc(shown(cust.nameEn, 'Customer name'))}${cust.nameZh ? `<span style="font-weight: 400"> ${esc(cust.nameZh)}</span>` : ''}</div>`
        + `<div>${esc(shown(cust.legal, 'Customer legal name & address'))}</div>`)
      + `<div style="display: grid; grid-template-columns: auto auto; column-gap: 16px; padding-right: 8px">${meta.map(([label, value]) => `<span style="color: #5F6B7A">${esc(label)}</span><span style="text-align: right">${esc(value)}</span>`).join('')}</div></div></div>`;
  }

  // Hai bảng tổng đứng cạnh nhau trên cùng một lưới, nên dòng của hai bên luôn thẳng hàng như trên file.
  const TWO = 'display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); column-gap: 48px';
  const LEFT = 'display: grid; grid-template-columns: 1fr 84px 120px; align-items: baseline; padding: 3px 8px', RIGHT = 'display: grid; grid-template-columns: 96px 1fr 120px; align-items: baseline; padding: 3px 8px';
  const EDGE = '; border-bottom: 1px solid #B8C0CB', TOTAL = '; padding: 5px 8px; border-top: 1px solid #14304F; border-bottom: 3px double #14304F; font-weight: 700';
  const both = (left, right) => `<div style="${TWO}"><div>${left}</div><div>${right}</div></div>`;
  function summary(doc, parts) {
    const lines = model.lines(doc), cn = (en, zh, num) => `<span${num ? ' style="text-align: right"' : ''}><span style="display: block; font-weight: 700">${en}</span><span style="display: block">${zh}</span></span>`;
    const HEAD = '; background: #E6EBF2; font-size: 11px; line-height: 16px; color: #14304F; padding: 6px 8px';
    const total = '<span>Total<span style="font-weight: 400"> · 合计</span></span>';
    const line = at => {
      const month = lines[at], paid = doc.payments[at];
      return both(month ? `<div data-month style="${LEFT}${EDGE}"><span>${esc(month.label)}</span><span style="text-align: right">${month.month?.total.count ?? ''}</span>${moneySpan(month.amount)}</div>` : '',
        paid ? `<div data-pay style="${RIGHT}${EDGE}"><span>${esc(v4.dateText(paid.date) ?? '')}</span><span>${esc(paid.label)}</span>${moneySpan(paid.amount)}</div>` : '');
    };
    const out = () => both(`<div style="${LEFT}${TOTAL}">${total}<span style="text-align: right">${doc.total.count}</span>${moneySpan(doc.opening + doc.total.amount + doc.adjustments)}</div>`,
      `<div style="${RIGHT}${TOTAL}"><span style="grid-column: 1 / 3">Total<span style="font-weight: 400"> · 合计</span></span>${moneySpan(doc.paid)}</div>`)
      + both('', `<div data-out style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px; padding: 7px 8px; background: #E6EBF2; color: #14304F; font-weight: 700">`
        + `<span style="font-size: 15px">Outstanding balance<span style="font-weight: 400; color: #5F6B7A"> 未结余额</span></span><span style="font-size: 20px; line-height: 24px">${v4.money(doc.outstanding)}</span></div>`);
    return `<div data-blk="SUM" style="flex: none; padding: 0 40px">${both(`<div style="${LEFT}${HEAD}">${cn('Month', '月份')}${cn('Containers', '柜数', true)}${cn('Charges', '账单金额', true)}</div>`,
      `<div style="${RIGHT}${HEAD}">${cn('Date', '日期')}${cn('Payments and deductions', '付款 / 扣款')}${cn('Amount', '金额', true)}</div>`)}${parts.map(item => (item.out ? out() : line(item.sum))).join('')}</div>`;
  }

  function payment(doc) {
    const p = doc.payment ?? {};
    return `<div data-blk="BOTTOM" style="flex: none; padding: 0 40px; margin-top: -5.43px; margin-bottom: -4.95px">${section([{ text: 'PAYMENT', bold: true }, { text: 'INFORMATION', bold: true }, { text: '付款信息' }],
      pair('Beneficiary 收款人', shown(p.beneficiary, 'Beneficiary')) + pair('Bank 开户银行', shown(p.bank, 'Bank')) + pair(`${p.accountLabelEn} ${p.accountLabelCn}`, shown(p.account, 'Account no.'), true)
      + pair('SWIFT Code SWIFT代码', shown(p.swift, 'SWIFT code')))}</div>`;
  }

  /** Một trang theo loại (single | first | middle | last) với các mục của `items`. */
  function pageHtml(doc, kind, parts, page = 1, pages = 1, { measure = false } = {}) {
    const full = kind === 'single' || kind === 'first', last = kind === 'single' || kind === 'last';
    const sums = parts.filter(item => item.sum !== undefined || item.out), rows = parts.filter(item => !sums.includes(item));
    const name = [shown(doc.customer.nameEn, 'Customer name'), doc.customer.nameZh].filter(Boolean).join(' ');
    const second = full ? contactLine(doc.company) : `Bill to 客户 ${name} · Period 账单期间 ${doc.period} · Currency 币种 ${doc.currency}`;
    const mail = String(doc.company.email ?? '').trim();
    return frame(kind, measure, `${topBlock(doc, 'STATEMENT', second)}${GAP}${RULE}${GAP}${full ? `${info(doc)}${GAP}` : ''}`
      + `${sums.length ? `${summary(doc, sums)}${GAP}` : ''}${rows.length || last ? table(doc, rows, last) : ''}${GROW}${last ? `${payment(doc)}${GAP}` : ''}`
      + footLine(last ? `Statement ${doc.period}${mail ? ` · Billing queries 账单查询: ${mail}` : ''}` : `Statement ${doc.period} · Continued on next page · 续下页`, page, pages));
  }

  // Không ngắt trang ngay sau dòng tên tháng, cũng không để ô còn nợ sang trang một mình.
  function cut(rest, low) {
    let at = low;
    while (at > 1 && (rest[at - 1].band || rest[at]?.out)) at--;
    return at;
  }
  function split(doc, target) {
    v4.fitColumns(doc, target);
    return pager.split(doc, target, items(doc), pageHtml, cut);
  }
  const whole = doc => [{ kind: 'single', rows: items(doc) }];   // một tờ liền để xem trên màn
  const pagesHtml = (doc, pages) => v4.pagesHtml(doc, pages, pageHtml);
  return { split, whole, pagesHtml, items, cut };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteNhieuThangIn;
