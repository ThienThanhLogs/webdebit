// @ts-check
/* DEBIT-NOTE-09: chữ dùng chung của debit note mẫu v4 cho bản in (debit-note-v4.js) và Excel (debit-note-v4-xlsx.js): câu liên hệ ở
 * đầu trang và chân trang, ô trống in [Tên trường], ước bề rộng chữ. Hai bản cùng lấy ở đây nên không lệch nhau. */
const DebitNoteV4Chu = (() => {
  'use strict';
  const blank = value => value === null || value === undefined || String(value).trim() === '';
  const shown = (value, label) => blank(value) ? `[${label}]` : String(value);
  // Dòng dưới tên công ty và chân trang cuối, chung cho bản in và Excel. MST, điện thoại, email trống thì bỏ cả nhãn, không in
  // [Tên trường] (DEBIT-NOTE-09): phần lớn công ty trên Sheet không ghi điện thoại, email.
  const contactLine = company => [shown(company.address, 'Company address'),
    ...[['Tax ID 税号', company.taxId], ['Tel 电话', company.tel], ['Email 邮箱', company.email]].filter(([, value]) => !blank(value)).map(([label, value]) => `${label}: ${value}`)].join(' · ');
  const closingLine = doc => `Debit Note ${shown(doc.number, 'Debit note no.')}${blank(doc.company.email) ? '' : ` · Billing queries 账单查询: ${doc.company.email}`}`;

  // Ước bề rộng chữ Times khi không có trình duyệt để đo (Node, và file Excel): chữ Hán 1em, m/w 0.75em, chữ mảnh (i, l, t…) 0.33em,
  // chữ hoa 0.67em, số 0.5em, chữ thường 0.48em. So với font thật: phần lớn lệch dưới 7%, chữ nhiều nét mảnh ước dư tới 12%.
  const estimate = (text, size = 12, bold = false) => [...String(text)].reduce((sum, ch) => sum + (/[\p{Script=Han}—（）]/u.test(ch) ? 1
    : /[mwMW]/.test(ch) ? 0.75 : /[fijlrstI]/.test(ch) ? 0.33 : /[A-Z]/.test(ch) ? 0.67 : /\d/.test(ch) ? 0.5 : /[a-z]/.test(ch) ? 0.48 : /\s/.test(ch) ? 0.25 : 0.3), 0)
    * size * (bold ? 1.08 : 1);
  // Bề rộng nhỏ nhất của chữ khi được xuống tối đa hai dòng (ngắt ở khoảng trắng, chỗ cân nhất); line đo một dòng.
  const twoLineWidth = (text, line) => {
    const words = String(text ?? '').split(/\s+/).filter(Boolean);
    return words.length < 2 ? line(words.join(' ')) : Math.min(...words.slice(1).map((_, index) => Math.max(line(words.slice(0, index + 1).join(' ')), line(words.slice(index + 1).join(' ')))));
  };
  return { shown, contactLine, closingLine, estimate, twoLineWidth };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteV4Chu;
