/* DEBIT-NHIEU-THANG-01: phần xem trên màn của chứng từ nhiều tháng, cùng thứ tự với file Excel: từng tháng, từng lần trả, còn nợ, rồi mọi
 * container chia theo tháng. Tên cột là tên trong file; dòng chân nói bằng tiếng Việt. */
const DebitNoteNhieuThangBang = (() => {
  'use strict';
  const { esc, money, moneyHtml } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  const bang = typeof DebitNoteV4Bang !== 'undefined' ? DebitNoteV4Bang : require('./debit-note-v4-bang.js');

  const day = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '<span class="dn4-thieu">Không rõ ngày</span>');
  const cash = value => moneyHtml(value, { tag: 'td' });
  function summary(doc) {
    const month = (label, count, value) => `<tr><td>${label}</td><td class="cn-money">${count}</td>${cash(value)}</tr>`;
    const months = [doc.opening ? month('Opening balance', '', doc.opening) : '', ...doc.months.map(item => month(item.label, item.total.count, item.total.amount)),
      doc.adjustments ? month('Adjustments', '', doc.adjustments) : ''].join('');
    const paid = doc.payments.map(item => `<tr><td>${day(item.date)}</td><td>${esc(item.label)}</td>${cash(item.amount)}</tr>`).join('');
    return `<div class="dn4-gop"><table><thead><tr><th>Month</th><th class="cn-money">Containers</th><th class="cn-money">Charges</th></tr></thead><tbody>${months}</tbody>`
      + `<tfoot>${month('Total', doc.total.count, doc.opening + doc.total.amount + doc.adjustments)}</tfoot></table>`
      + `<table><thead><tr><th>Date</th><th>Payments and deductions</th><th class="cn-money">Amount</th></tr></thead><tbody>${paid}</tbody>`
      + `<tfoot><tr><td colspan="2">Total</td>${cash(doc.paid)}</tr></tfoot></table>`
      + `<p class="dn4-con-no"><span>Outstanding balance</span>${moneyHtml(doc.outstanding, { tag: 'b' })}</p></div>`;
  }
  function table(doc) {
    const part = bang.parts(doc);
    const band = item => `<tr class="is-month"><td colspan="${part.span}">${item.label}</td>${part.sums(item.rows, item.total)}</tr>`;
    return `${summary(doc)}<table class="dn4-chuyen">${part.head}<tbody>${doc.months.map(item => band(item) + item.rows.map(part.line).join('')).join('')}</tbody>${part.foot}</table>`;
  }
  function foot(doc, warnings = []) {
    const bold = value => `<b>${money(value)}</b>`, adjusted = doc.adjustments ? ` ${doc.adjustments < 0n ? '−' : '+'} điều chỉnh ${bold(doc.adjustments < 0n ? -doc.adjustments : doc.adjustments)}` : '';
    return `<span>${warnings.length ? `<strong>${esc(warnings.join(' · '))}</strong>` : ''}</span>`
      + `<span class="dn4-balance">Nợ trước ${bold(doc.opening)} + ${doc.months.length} tháng ${bold(doc.total.amount)}${adjusted} − đã trả ${bold(doc.paid)} = còn nợ ${bold(doc.outstanding)}</span>`;
  }
  return { table, foot };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteNhieuThangBang;
