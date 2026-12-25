/* Trang mẫu thành phần (thanh-phan-mau.html, CHUAN-GIAO-DIEN-01). Mọi tên khách và số tiền dưới đây là bịa; trang không gọi
   máy chủ. Mỗi khối dùng đúng API và lớp chung mà các màn thật sẽ dùng: CongNoFormat.money / moneyHtml, CongNoThanhPhan.table,
   CongNoModal.open, CongNoMenu.open và các lớp cn-… của cong-no-thanh-phan.css. */
(() => {
  'use strict';
  const F = CongNoFormat;
  const { esc, money, moneyHtml } = F;
  const $ = id => document.getElementById(id);

  // ---- Ô tiền: mọi trạng thái, trong bảng (không "đ") và đứng một mình (có "đ"). ----
  const STATES = [
    ['Có số', '48500000', {}],
    ['Số 0', '0', {}],
    ['Số âm', '-1250000', {}],
    ['Chưa có số', null, {}],
    ['Chưa tính', '315000', { pending: true }],
    ['Cộng thêm', '600000', { sign: true }],
    ['Lệch', '-80000', { sign: true }],
  ];
  $('hero').textContent = money('912400000', { unit: true });
  $('tien').tBodies[0].innerHTML = STATES.map(([label, value, options]) =>
    `<tr><td>${esc(label)}</td>${moneyHtml(value, { ...options, tag: 'td' })}${moneyHtml(value, { ...options, tag: 'td', unit: true })}</tr>`).join('');
  $('pairs').innerHTML = [['Phát sinh', '132000000'], ['Đã thu', '83500000'], ['Phụ phí chưa tính', '315000', { pending: true }], ['Còn nợ', '48500000']]
    .map(([label, value, options = {}]) => `<div class="cn-pair"><span>${esc(label)}</span>${moneyHtml(value, { ...options, unit: true })}</div>`).join('');

  // ---- Bảng mẫu 1: ma trận khách × tháng, rộng hơn khung nên cuộn trong khung; cột Khách ghim trái, cột Cộng ghim phải. ----
  const MONTHS = Array.from({ length: 12 }, (_, index) => `T${index + 1}`);
  const MATRIX = [
    ['Khách mẫu A', ['0', '0', '12400000', '0', '36150000', '0', '0', '58900000', '0', '41200000', '77300000', '104500000']],
    ['Khách mẫu B', ['0', '0', '0', '0', '0', '0', '9800000', '0', '0', '0', '23650000', '61000000']],
    ['Khách mẫu C', [null, null, null, null, null, null, null, null, '0', '18250000', '0', '45700000']],
    ['Khách mẫu D', ['0', '0', '0', '-2500000', '0', '0', '0', '0', '0', '0', '0', '0']],
    ['Khách mẫu E', ['7250000', '0', '0', '0', '0', '15600000', '0', '0', '33400000', '0', '52800000', '89150000']],
  ];
  const known = values => values.filter(value => value !== null);
  const rowTotal = values => F.sum(known(values)).toString();
  $('thang').tHead.innerHTML = `<tr><th scope="col" class="cn-pin">Khách</th>${MONTHS.map(month => `<th scope="col" class="cn-money">${month}</th>`).join('')}<th scope="col" class="cn-money is-key cn-pin-end">Cộng</th></tr>`;
  $('thang').tBodies[0].innerHTML = MATRIX.map(([name, values]) =>
    `<tr><th scope="row" class="cn-pin">${esc(name)}</th>${values.map(value => moneyHtml(value, { tag: 'td' })).join('')}${moneyHtml(rowTotal(values), { tag: 'td', cls: 'is-key cn-pin-end' })}</tr>`).join('');
  $('thang').tFoot.innerHTML = `<tr><th scope="row" class="cn-pin">Cộng</th>${MONTHS.map((_, index) => moneyHtml(F.sum(known(MATRIX.map(([, values]) => values[index]))).toString(), { tag: 'td' })).join('')}`
    + `${moneyHtml(F.sum(MATRIX.map(([, values]) => rowTotal(values))).toString(), { tag: 'td', cls: 'is-key cn-pin-end' })}</tr>`;
  CongNoThanhPhan.table($('thang-wrap'), { label: 'Còn nợ theo tháng, cuộn ngang để xem đủ 12 tháng' });
  CongNoThanhPhan.table($('tien-wrap'));

  // ---- Bảng mẫu 2: mỗi dòng một khách; màn hẹp thành khối tên – Còn nợ, các số khác xuống dưới. Lọc bằng viên. ----
  const GROUPS = [
    { key: 'qua-han', label: 'Quá hạn', tone: 'is-critical', alert: true },
    { key: 'chua-gia', label: 'Chưa giá', tone: 'is-warning' },
    { key: 'tra-thua', label: 'Trả thừa', tone: 'is-credit' },
  ];
  const BOOKS = [
    { name: 'Khách mẫu A', charges: '132000000', paid: '83500000', left: '48500000', group: 'qua-han' },
    { name: 'Khách mẫu B', charges: '61000000', paid: '61000000', left: '0', group: '' },
    { name: 'Khách mẫu C', charges: null, paid: '0', left: null, group: 'chua-gia' },
    { name: 'Khách mẫu D', charges: '20000000', paid: '22500000', left: '-2500000', group: 'tra-thua' },
    { name: 'Khách mẫu E, tên dài để thử xuống dòng trên màn hẹp', charges: '198200000', paid: '109050000', left: '89150000', group: 'qua-han' },
  ];
  const picked = new Set();
  const groupOf = key => GROUPS.find(group => group.key === key);
  const shown = () => BOOKS.filter(book => !picked.size || picked.has(book.group));

  function drawBooks() {
    const rows = shown();
    $('khach').tBodies[0].innerHTML = rows.map(book => {
      const group = groupOf(book.group);
      return `<tr><td>${esc(book.name)}</td>${moneyHtml(book.charges, { tag: 'td' })}${moneyHtml(book.paid, { tag: 'td' })}${moneyHtml(book.left, { tag: 'td', cls: 'is-key' })}`
        + `<td>${group ? `<span class="cn-tag ${group.tone}">${esc(group.label)}</span>` : ''}</td></tr>`;
    }).join('');
    const total = key => F.sum(known(rows.map(book => book[key]))).toString();
    $('khach').tFoot.innerHTML = `<tr><td>${rows.length} khách</td>${moneyHtml(total('charges'), { tag: 'td' })}${moneyHtml(total('paid'), { tag: 'td' })}${moneyHtml(total('left'), { tag: 'td', cls: 'is-key' })}<td></td></tr>`;
    CongNoThanhPhan.table($('khach-wrap'));
  }
  function drawChips() {
    const count = key => BOOKS.filter(book => book.group === key).length;
    $('chips').innerHTML = `<button type="button" class="cn-chip" data-group="" aria-pressed="${!picked.size}">Tất cả <span class="cn-count">${BOOKS.length}</span></button>`
      + GROUPS.map(group => `<button type="button" class="cn-chip" data-group="${group.key}" aria-pressed="${picked.has(group.key)}">${esc(group.label)} `
        + `<span class="cn-count${group.alert ? ' is-alert' : ''}">${count(group.key)}</span></button>`).join('');
    $('applied').innerHTML = picked.size
      ? [...picked].map(key => `<span class="cn-chip is-applied">${esc(groupOf(key).label)}<button type="button" class="cn-chip-x" data-drop="${key}" aria-label="Bỏ lọc ${esc(groupOf(key).label)}">✕</button></span>`).join('')
      : '<span class="cn-tag">Chưa lọc</span>';
  }
  function redraw(focusGroup) {
    drawChips();
    drawBooks();
    if (focusGroup !== undefined) $('chips').querySelector(`[data-group="${focusGroup}"]`)?.focus();
  }
  $('chips').addEventListener('click', event => {
    const chip = event.target.closest('.cn-chip');
    if (!chip) return;
    const key = chip.dataset.group;
    if (!key) picked.clear(); else if (picked.has(key)) picked.delete(key); else picked.add(key);
    redraw(key);
  });
  $('applied').addEventListener('click', event => {
    const drop = event.target.closest('.cn-chip-x');
    if (!drop) return;
    picked.delete(drop.dataset.drop);
    redraw(drop.dataset.drop);   // viên ✕ vừa mất: tiêu điểm về viên lọc cùng tên, không rơi về đầu trang
  });
  redraw();

  // ---- Bảng 3: bảng dài để thử đầu cột ghim khi cuộn dọc. Số tiền là bội của một mức bịa, chỉ để có nhiều dòng. ----
  const UNIT = 1250000n;
  const RECEIPTS = Array.from({ length: 26 }, (_, index) => {
    const charged = (index * 7) % 11 + 3, paid = (index * 5) % (charged + 1), priced = index % 9 !== 8;
    const amount = count => (BigInt(count) * UNIT).toString();
    return { name: `Khách mẫu ${String(index + 1).padStart(2, '0')}`, day: `${String(index % 28 + 1).padStart(2, '0')}/11/2026`, method: index % 3 ? 'Chuyển khoản' : 'Tiền mặt',
      charges: priced ? amount(charged) : null, paid: priced ? amount(paid) : '0', left: priced ? amount(charged - paid) : null };
  });
  $('phieu').tBodies[0].innerHTML = RECEIPTS.map(row => `<tr><th scope="row" class="cn-pin">${esc(row.name)}</th><td>${esc(row.day)}</td><td>${esc(row.method)}</td>`
    + `${moneyHtml(row.charges, { tag: 'td' })}${moneyHtml(row.paid, { tag: 'td' })}${moneyHtml(row.left, { tag: 'td', cls: 'is-key' })}</tr>`).join('');
  const receiptTotal = key => F.sum(known(RECEIPTS.map(row => row[key]))).toString();
  $('phieu').tFoot.innerHTML = `<tr><th scope="row" class="cn-pin">${RECEIPTS.length} dòng</th><td></td><td></td>${moneyHtml(receiptTotal('charges'), { tag: 'td' })}`
    + `${moneyHtml(receiptTotal('paid'), { tag: 'td' })}${moneyHtml(receiptTotal('left'), { tag: 'td', cls: 'is-key' })}</tr>`;
  CongNoThanhPhan.table($('phieu-wrap'), { label: 'Bảng dài, cuộn để xem đủ cột và dòng' });

  // ---- Hộp thoại: xem, nhập (giữ nháp), hỏi. ----
  const say = text => { $('result').textContent = text; };
  const pair = (label, html) => `<div class="cn-pair"><span>${esc(label)}</span>${html}</div>`;

  $('open-xem').addEventListener('click', () => CongNoModal.open({
    kind: 'xem', title: 'Phiếu thu 14/12/2026',
    body: pair('Hình thức', '<span class="cn-tag">Chuyển khoản</span>') + pair('Số tiền', moneyHtml('35000000', { unit: true }))
      + pair('Trừ nợ T10/2026', moneyHtml('20000000', { unit: true })) + pair('Trừ nợ T11/2026', moneyHtml('15000000', { unit: true })),
  }));

  const FORM = `<label class="cn-field"><span>Ngày thu</span><input class="cn-input" name="ngay" placeholder="dd/mm/yyyy" inputmode="numeric" autocomplete="off" aria-describedby="e-ngay"></label>
    <p class="cn-error" id="e-ngay"></p>
    <label class="cn-field"><span>Số tiền (đ)</span><input class="cn-input cn-money" name="so_tien" inputmode="numeric" autocomplete="off" aria-describedby="e-tien"></label>
    <p class="cn-error" id="e-tien"></p>
    <label class="cn-field"><span>Ghi chú</span><input class="cn-input" name="ghi_chu" maxlength="200" autocomplete="off"></label>`;
  function saveReceipt(box) {
    const field = name => box.body.querySelector(`[name="${name}"]`);
    const day = field('ngay').value.trim(), amount = F.readVnd(field('so_tien').value);
    const dayError = day ? (/^\d{2}\/\d{2}\/\d{4}$/.test(day) ? '' : 'Ngày ghi dạng dd/mm/yyyy') : 'Nhập ngày thu';
    const amountError = amount && amount !== '0' ? '' : 'Nhập số tiền';
    box.body.querySelector('#e-ngay').textContent = dayError;
    box.body.querySelector('#e-tien').textContent = amountError;
    field('ngay').setAttribute('aria-invalid', String(Boolean(dayError)));
    field('so_tien').setAttribute('aria-invalid', String(Boolean(amountError)));
    if (dayError || amountError) { field(dayError ? 'ngay' : 'so_tien').focus(); return; }
    box.done();
    say(`Đã ghi phiếu ${day} · ${money(amount, { unit: true })}`);
  }
  $('open-nhap').addEventListener('click', () => CongNoModal.open({
    kind: 'nhap', title: 'Ghi phiếu thu', body: FORM, draftKey: 'phieu-thu:khach-mau',
    actions: [{ label: 'Ghi phiếu', primary: true, run: saveReceipt }],
  }));

  $('open-hoi').addEventListener('click', () => CongNoModal.open({
    kind: 'hoi', title: 'Xóa dòng chuyến 03?',
    body: pair('Thành tiền của dòng', moneyHtml('4500000', { unit: true })) + pair('Còn nợ trước', moneyHtml('48500000', { unit: true }))
      + pair('Còn nợ sau', moneyHtml('44000000', { unit: true })),
    actions: [{ label: 'Xóa dòng', danger: true, run: box => { box.close('xong'); say('Đã xóa dòng chuyến 03'); } }],
    onClose: reason => { if (reason === 'thoi') say('Chưa xóa gì'); },
  }));

  // ---- Menu: việc chia nhóm theo phạm vi ảnh hưởng; mục đổi mọi sổ hay đụng tiền thì hỏi trước (tên kết thúc bằng "…"). ----
  const did = text => () => { $('menu-result').textContent = text; };
  const MENUS = {
    'menu-cot': { name: 'Cột mẫu', groups: [
      { label: 'Áp dụng cho mọi sổ', items: [{ label: 'Dời sang trái', icon: 'left', act: 'left', disabled: true, run: did('Đã dời sang trái') },
        { label: 'Dời sang phải', icon: 'right', act: 'right', run: did('Đã dời sang phải') },
        { label: 'Ẩn cột…', icon: 'hide', act: 'hide', run: () => CongNoModal.open({ kind: 'hoi', title: 'Ẩn cột mẫu ở mọi sổ?',
          body: pair('Sổ này, tháng 12/2026', '<b>500.000 đ → cột Khác</b>') + pair('Tổng tiền, số nợ', '<span>Không đổi</span>'),
          actions: [{ label: 'Ẩn ở mọi sổ', primary: true, run: box => { box.close('xong'); did('Đã ẩn cột mẫu')(); } }] }) }] },
      { items: [{ label: 'Quản lý loại phụ phí', icon: 'settings', act: 'manage', href: '#h-menu' }] }] },
    'menu-them': { name: 'Thêm cột phụ phí', groups: [{ label: 'Tách khỏi cột Khác', items: [
      { label: 'Loại mẫu A', icon: 'plus', act: 'a', amount: money('500000', { unit: true }), run: did('Đã thêm cột Loại mẫu A') },
      { label: 'Loại mẫu B', icon: 'plus', act: 'b', amount: money('200000', { unit: true }), run: did('Đã thêm cột Loại mẫu B') }] },
    // Nhóm gọn: tên ít khi dùng là nút nhỏ xếp ngang; mục khác loại (plain) là chữ không viền.
    { label: 'Thêm cột trống', compact: true, items: [...['Loại mẫu C', 'Loại mẫu D', 'Loại mẫu tên dài E', 'Loại mẫu G'].map((label, index) => (
      { label, icon: 'plus', act: `c${index + 1}`, run: did(`Đã thêm cột ${label}`) })), { label: '+ Loại mới…', icon: 'plus', act: 'moi', plain: true, run: did('Đang gõ tên loại mới') }] }] },
    'menu-dong': { name: 'Việc của dòng chuyến 03', groups: [{ items: [{ label: 'Sửa chuyến', icon: 'edit', act: 'edit', run: did('Đang sửa chuyến 03') }] },
      { items: [{ label: 'Xóa chuyến…', icon: 'trash', act: 'trash', danger: true, run: () => $('open-hoi').click() }] }] },
  };
  for (const [id, menu] of Object.entries(MENUS)) {
    $(id).addEventListener('click', () => { if (CongNoMenu.isOpen($(id))) CongNoMenu.close(); else CongNoMenu.open({ ...menu, opener: () => $(id) }); });
  }
})();
