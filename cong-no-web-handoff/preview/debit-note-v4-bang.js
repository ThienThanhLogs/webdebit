// @ts-check
/* Hộp Debit note màn rộng (DEBIT-THONG-TIN-IN-01): ba khối thông tin sẽ in, bảng gọn và dòng chân, dựng từ chứng từ của
 * debit-note-v4.js. Chỉ để xem và chọn trên màn; file Excel, PDF dựng riêng. Chỗ nào file sẽ in [Tên trường] thì ở đây phải thấy. */
const DebitNoteV4Bang = (() => {
  'use strict';
  const { esc, money, moneyHtml } = typeof CongNoFormat !== 'undefined' ? CongNoFormat : require('./cong-no-format.js');
  const v4 = typeof DebitNoteV4 !== 'undefined' ? DebitNoteV4 : require('./debit-note-v4.js');

  // ---- Ba khối thông tin sẽ in ----
  const blank = value => value === null || value === undefined || String(value).trim() === '';
  const gap = label => `<em>file in [${label}]</em>`;
  const shown = (value, label) => (blank(value) ? gap(label) : esc(value));
  // Số tài khoản viết liền thì tách nhóm ba cho dễ dò; số trên Sheet đã có dấu cách, dấu chấm thì để nguyên.
  const grouped = number => (/^\d{7,}$/.test(String(number ?? '')) ? String(number).replace(/\B(?=(\d{3})+$)/g, ' ') : String(number ?? ''));
  const lines = (...parts) => parts.filter(Boolean).join('<br>');
  const place = (address, taxId) => [address, blank(taxId) ? '' : `<span>MST ${esc(taxId)}</span>`].filter(Boolean).join(' · ');
  const empty = (name, label, why = '') => ({ empty: true, name, detail: lines(esc(why), `Để trống thì file in [${label}]`) });
  /** `bill`: đầu mục công ty khách đã chọn (tên, địa chỉ, MST đúng như sẽ in); `account`: đã chọn tài khoản; `noAccount`: tên công ty
   *  đứng tên chưa có tài khoản nào trên Sheet.
   *  @param {any} doc
   *  @param {{ bill?: { name: string, address?: string | null, taxId?: string | null } | null, account?: boolean, noAccount?: string }} [picked] */
  function blocks(doc, { bill = null, account = false, noAccount = '' } = {}) {
    const { company, payment } = doc, currency = String(payment.accountLabelEn ?? '').replace(/\s*Account$/, '');
    return {
      issuer: blank(company.name) ? empty('Chọn công ty', 'Company name')
        : { empty: false, name: company.name, detail: place(shown(company.address, 'Company address'), company.taxId) },
      account: blank(payment.account) && !account ? empty('Chọn tài khoản', 'Account no.', noAccount && `${noAccount} chưa có tài khoản ở cột ngân hàng trên Sheet.`)
        : { empty: false, name: blank(payment.beneficiary) ? '[Beneficiary]' : payment.beneficiary,
          detail: lines(`<strong>${blank(payment.account) ? gap('Account no.') : esc(grouped(payment.account))}</strong> ${esc(currency)}`,
            `${shown(payment.bank, 'Bank')} · ${blank(payment.swift) ? gap('SWIFT code') : `SWIFT ${esc(payment.swift)}`}`) },
      bill: bill ? { empty: false, name: bill.name, detail: place(esc(bill.address), bill.taxId) }
        : empty('Chọn khách', 'Customer legal name & address'),
    };
  }

  // ---- Bảng gọn: đúng dòng, đúng tên cột của file; bỏ cột phí mà cả tháng không có số ----
  const raw = (row, column) => (column.memo ? row.ocean : row.cells[column.code]) ?? null;
  const used = doc => doc.columns.filter(column => column.code === 'LUMP_SUM' || column.code === 'VAT' || doc.rows.some(row => (raw(row, column) ?? 0n) !== 0n));
  const day = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
  const table = doc => { const part = parts(doc); return `<table>${part.head}<tbody>${doc.rows.map(part.line).join('')}</tbody>${part.foot}</table>`; };
  /** Các mảnh của bảng: hàng tên cột, một dòng chuyến, dòng tổng; `sums` là các ô tiền của một dòng cộng và `span` là số cột chữ đứng
   *  trước chúng, để bảng nhiều tháng chen dòng cộng của từng tháng (debit-note-nhieu-thang-bang.js). @param {any} doc */
  function parts(doc) {
    const columns = used(doc), priced = columns.some(column => column.code === 'LUMP_SUM');
    const spot = item => `<td class="is-long">${esc(item.text)}${doc.showPlaceCn && item.cn ? `<i>${esc(item.cn)}</i>` : ''}</td>`;
    // Cột chữ: tên cột và ô của một dòng. Shipper, Consignee, Vessel, nơi đóng dài thì được xuống dòng như trên file (lớp is-long).
    const long = text => `<td class="is-long">${esc(text)}</td>`, plain = text => `<td>${esc(text)}</td>`;
    const col = (name, html) => ({ name, html });
    const before = [col('Container no.', row => plain(row.container)),
      ...(doc.vessel ? [col('Vessel', row => long(row.vessel))] : [col('Line', row => plain(row.line)), col('Shipper', row => long(row.shipper))]),
      ...(doc.consignee ? [col('Consignee', row => long(row.consignee))] : [])];
    const after = [col('Loading date', row => plain(day(row.date))), ...(doc.vessel ? [col('ETD', row => plain(day(row.etd))), col('ETA', row => plain(day(row.eta)))] : []),
      col('Loading place', row => spot(row.place)), col('POD', row => spot(row.pod))];
    const noPrice = '<td class="cn-money"><span class="dn4-thieu">Thiếu giá</span></td>';
    // Phí lẻ, điều chỉnh cả tháng: không có đơn giá, file để trống ô đó nên ở đây cũng trống.
    const cell = (row, column) => {
      const lacks = !row.feeOnly && row.amount === null;
      if (column.code === 'LUMP_SUM' && lacks) return noPrice;
      if (column.code === 'LUMP_SUM' && row.feeOnly) return '<td></td>';
      return moneyHtml(raw(row, column), { tag: 'td', cls: column.memo ? 'is-memo' : '' });
    };
    const amount = row => (row.amount === null && !priced ? noPrice : row.amount === null ? '<td></td>' : moneyHtml(row.amount, { tag: 'td' }));
    const line = row => `<tr${row.feeOnly ? ' class="is-extra"' : ''}><td>${row.no ?? ''}</td>${row.feeOnly ? `<td colspan="${before.length}">${esc(v4.extraLabel(row))}</td>`
      : before.map(item => item.html(row)).join('')}${after.map(item => item.html(row)).join('')}${columns.map(column => cell(row, column)).join('')}${amount(row)}</tr>`;
    // Tổng của cột chưa dòng nào có số là "—" (file in "–"), không phải 0: cả tháng chưa có giá khác với tháng 0 đồng.
    const sums = (rows, total) => { const sum = (value, has) => (rows.some(has) ? value ?? null : null);
      return columns.map(column => moneyHtml(sum(total.cells[column.code], row => raw(row, column) !== null), { tag: 'td', cls: column.memo ? 'is-memo' : '' })).join('')
        + moneyHtml(sum(total.amount, row => row.amount !== null), { tag: 'td' }); };
    const span = 1 + before.length + after.length;
    const heads = columns.map(column => `<th class="cn-money${column.memo ? ' is-memo" title="Chỉ để đối chiếu, không cộng vào Amount' : ''}">${esc(column.en)}</th>`).join('');
    return { line, sums, span, head: `<thead><tr><th>No.</th>${[...before, ...after].map(item => `<th>${item.name}</th>`).join('')}${heads}<th class="cn-money">Amount</th></tr></thead>`,
      foot: `<tfoot><tr><td colspan="${span}">${doc.total.count} container</td>${sums(doc.rows, doc.total)}</tr></tfoot>` };
  }

  /** Bảng không vừa hộp (dòng nào phải xuống hàng, hay tràn ngang) thì chữ nhỏ và khít hơn; vẫn không vừa thì chữ dài xuống dòng, sau cùng mới cuộn ngang.
   *  @param {HTMLElement} pane */
  function fit(pane) {
    const table = [...pane.querySelectorAll('table')].pop();   // bảng container; chứng từ nhiều tháng có hai bảng tổng đứng trên
    if (!table) return;
    table.classList.remove('is-dense');
    table.classList.toggle('is-dense', pane.scrollWidth > pane.clientWidth || [...table.tBodies[0].rows].some(row => row.offsetHeight > ONE_LINE));
  }
  const ONE_LINE = 40;   // dòng một hàng chữ cao 34px (so-khach-v7.css)

  // ---- Dòng chân: chỗ cần để ý, số debit, phần file in thêm, và phép tính của ACCOUNT STATUS khi có in ----
  function foot(doc, warnings = []) {
    const a = doc.account, hidden = doc.columns.length - used(doc).length, bold = value => `<b>${money(value)}</b>`;
    const adjusted = v4.hasAdjustments(a) ? ` ${a.adjustments < 0n ? '−' : '+'} điều chỉnh ${bold(a.adjustments < 0n ? -a.adjustments : a.adjustments)}` : '';
    return `<span>${warnings.length ? `<strong>${esc(warnings.join(' · '))}</strong>` : ''}${esc(doc.number)}${hidden ? `<span class="dn4-hidden"> · File in thêm ${hidden} cột phí trống theo mẫu</span>` : ''}</span>`
      + (doc.showAccount ? `<span class="dn4-balance">Nợ trước ${bold(a.opening)} + kỳ này ${bold(a.thisNote)}${adjusted} − đã thu ${bold(a.payments)} = còn nợ ${bold(a.outstanding)}</span>` : '');
  }
  return { blocks, table, parts, fit, foot, grouped };
})();
if (typeof module !== 'undefined') module.exports = DebitNoteV4Bang;
