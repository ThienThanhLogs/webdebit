/* Sổ khách V7 bản live — bảng chuyến trên điện thoại (DIEN-THOAI-CHUYEN-01, specs/v7-so-khach-dien-thoai.md).
 * Dưới 760px bảng chuyến chỉ hiện Số container (dưới là tuyến, hay việc còn thiếu) · Ngày · Thành tiền (so-khach-v7-phone.css); bấm một hàng mở khung chi
 * tiết từ dưới lên. Khung đọc nguyên chữ đang hiện trong các ô của hàng đó, nhãn lấy từ hàng tiêu đề cột: không tính lại
 * tiền (ARCH-03). Trên điện thoại bảng chuyến chỉ để xem: bấm hàng không mở sửa ô, không xóa, không duyệt (trình nghe bắt
 * ở pha capture của #app, chặn trước mọi phần khác). Màn rộng không đổi: lớp đánh dấu chỉ có tác dụng trong @media. */
(window.SoKhachV7LiveParts ??= {}).phone = ctx => {
  'use strict';
  const { root, escape } = ctx;
  const QUERY = '(max-width: 760px)';
  const media = typeof matchMedia === 'function' ? matchMedia(QUERY) : null;
  const narrow = () => Boolean(media?.matches);
  // Hàng chuyến của bảng (sổ gốc, web, lệch Sheet đã nối) và hàng chưa vào sổ (Sheet chờ duyệt, lệch chưa nối, booking có mà sổ chưa có).
  const ROWS = '.trip-card .trip-list tr[data-row], .trip-card tr.sheet-new, .trip-card tr.sheet-conflict:not([data-row]), .trip-card tr.booking-missing';
  const TAGS = { chua: 'Thiếu giá', kiem: 'Chờ kiểm', loai: 'Đã loại', duyet: 'Chờ duyệt', khac: 'Khác Sheet', cho: 'Chưa vào sổ' };
  // Nhãn trạng thái chung .cn-tag (CHUAN-GIAO-DIEN-01): việc phải làm (thiếu giá, chờ kiểm, khác Sheet) màu vàng, chờ duyệt màu xanh.
  const TONES = { chua: 'is-warning', kiem: 'is-warning', loai: '', duyet: 'is-info', khac: 'is-warning', cho: '' };

  let sheet = null;
  let openKey = null;
  let returnFocus = null;
  // Đang xem lần lượt các cont có phụ phí cần xem (nút ở dải việc): { rows: [{ key, month }], at }. Null là đi theo từng chuyến như thường.
  let asks = null;

  const card = () => root.querySelector?.('#the-so .trip-card') ?? null;
  const labelsOf = box => [...box.querySelectorAll('.ledger-head th')].map(th => th.textContent.trim());
  // Các ô của một hàng theo đúng thứ tự cột: ô trải nhiều cột (lý do của chuyến chưa vào sổ) thành từng chỗ trống.
  const cellsOf = row => [...row.cells].flatMap(td => td.colSpan > 1 ? Array(td.colSpan).fill(null) : [td]);
  const keyOf = row => row.dataset.row ? `row:${row.dataset.row}` : row.dataset.sheetNew ? `sheet:${row.dataset.sheetNew}` : null;
  // Các hàng mở được khung chi tiết; đang lọc Cần xử lý (so-khach-v7-kieu-bang-ui.js) thì chỉ các hàng đang thấy.
  const phoneRows = () => { const box = card(); return box ? [...box.querySelectorAll(box.classList.contains('is-todo') ? 'tr.ph-row.todo-row' : 'tr.ph-row')] : []; };
  const findRow = key => [...(card()?.querySelectorAll('tr.ph-row') ?? [])].find(row => keyOf(row) === key) ?? null;
  const statusOf = row => row.classList.contains('sheet-new') ? 'duyet'
    : row.classList.contains('booking-missing') ? 'cho'
      : row.classList.contains('sheet-conflict') && !row.dataset.row ? 'khac'
        : row.querySelector('.row-tag.review') ? 'kiem' : row.querySelector('.row-tag.rejected') ? 'loai'
          : row.querySelector('td.missing') ? 'chua' : null;
  // Việc còn thiếu của một hàng đã có số: Thành tiền chưa trừ cước tàu (chữ cam), phụ phí cần xem (tam giác ở góc). Màu và dấu không tự nói
  // được là việc gì nên dưới số container mỗi việc một dòng chữ, thay cho tuyến; chỉ lấy phần trước dấu phẩy của nhãn (so-khach-v7-ps-ui.js).
  // Khác Sheet không đổi số đang hiện nên chỉ ghi khi hàng không còn việc nào khác.
  const oceanMissing = row => Boolean(row.querySelector('td.amount-over'));
  const whyOf = row => {
    const work = [...(oceanMissing(row) ? ['chưa trừ cước tàu'] : []), ...(row.querySelector('.ps-mark')?.dataset.why.split(' · ') ?? []).map(text => text.split(',')[0]),
      ...[row.querySelector('.twice-mark')?.dataset.why].filter(Boolean)];
    return work.length || statusOf(row) ? work : [row.querySelector('.sheet-diff')?.dataset.why].filter(Boolean);
  };
  // Chữ của một ô như đang hiện, bỏ nhãn phụ, nút và ô chọn.
  const textOf = td => {
    if (!td) return '–';
    const sum = td.querySelector('.fee-sum');
    if (sum) return sum.textContent.trim();
    const copy = td.cloneNode(true);
    for (const node of copy.querySelectorAll('small, button:not(.sheet-diff), input, .fee-plus, .fee-dash, .ph-tag, .ph-route, .ph-dash')) node.remove();
    return copy.textContent.replace(/\s+/g, ' ').trim() || '–';
  };

  // Sau mỗi lần vẽ: đánh dấu ba ô của mỗi hàng chuyến; dưới số container là nhãn trạng thái, việc còn thiếu, hoặc tuyến khi không có việc gì.
  // Khung đang mở thì đọc lại.
  function phoneAfterRender() {
    const box = card();
    if (!box) { close(false); return; }
    const labels = labelsOf(box);
    const contAt = labels.indexOf('Số container'), routeAt = labels.indexOf('Tuyến');
    const marks = [['ph-date', labels.indexOf('Ngày chuyến')], ['ph-cont', contAt], ['ph-amt', labels.length - 1]];
    if (marks.some(([, index]) => index < 0)) return;
    const heads = box.querySelectorAll('.ledger-head th');
    for (const [name, index] of marks) heads[index]?.classList.add(name);
    for (const row of box.querySelectorAll(ROWS)) {
      const cells = cellsOf(row);
      if (cells.length !== labels.length) continue;
      row.classList.add('ph-row');
      for (const [name, index] of marks) cells[index].classList.add(name);
      if (!narrow()) continue;   // đổi khổ qua 760px thì sổ vẽ lại (so-khach-v7-ui.js)
      const status = statusOf(row);
      if (status) {
        // Nội dung cũ của ô (dấu –, nút Duyệt) bọc lại để chỉ ẩn trên điện thoại; trình đọc màn hình chỉ đọc nhãn. Nút ⋯
        // (NUT-XOA-DONG-02) ở lại làm con trực tiếp của ô: CSS đặt nó tuyệt đối theo ô, bọc vào span thì lệch khỏi cột.
        const amount = cells[labels.length - 1];
        const original = document.createElement('span');
        original.className = 'ph-orig';
        original.append(...[...amount.childNodes].filter(node => !node.classList?.contains('row-more')));
        amount.append(original);
        amount.insertAdjacentHTML('beforeend', '<span class="ph-dash">—</span>');
        row.classList.add('ph-tagged');
        if (!row.querySelector('.gone-tag')) cells[contAt].insertAdjacentHTML('beforeend', `<span class="ph-tag cn-tag ${TONES[status]} ${status}">${TAGS[status]}</span>`);
      }
      // Booking đã hủy hay đã xóa (BOOKING-GACH-01): nhãn đó thay nhãn trạng thái và mọi dòng nhắc khác, vì việc phải làm là giữ hay xóa cả chuyến.
      const gone = row.querySelector('.gone-tag');
      if (gone) cells[contAt].insertAdjacentHTML('beforeend', `<span class="ph-tag cn-tag is-gone">${escape(gone.textContent)}</span>`);
      const why = gone ? [] : whyOf(row), route = status || gone || why.length || routeAt < 0 ? '–' : textOf(cells[routeAt]);
      if (why.length) row.classList.add('ph-asked');
      cells[contAt].insertAdjacentHTML('beforeend', why.map(text => `<small class="ph-why">${escape(text)}</small>`).join('') + (route === '–' ? '' : `<span class="ph-route">${escape(route)}</span>`));
    }
    if (openKey) {
      const row = findRow(openKey);
      if (row) fill(row); else close(false);
    }
  }

  function detail(row) {
    const labels = labelsOf(card());
    const at = name => labels.indexOf(name);
    const cells = cellsOf(row);
    const unit = labels.findIndex(label => label === 'Đơn giá' || label === ctx.model.PACKAGE_PRICE);
    // Thông tin chuyến (hãng tàu, shipper, tuyến): ô trống không chiếm dòng, nơi đi và nơi đến gộp một dòng.
    const info = labels.map((label, index) => [label, index > 1 && index < unit && label !== 'Ngày chuyến' ? textOf(cells[index]) : '–'])
      .filter(([, value]) => value !== '–');
    const [from, to] = ['Nơi đi', 'Nơi đến'].map(name => info.find(([label]) => label === name)?.[1]);
    const infos = (from && to ? [['Tuyến', `${from} → ${to}`], ...info.filter(([label]) => !/^Nơi đ/.test(label))] : info)
      .map(([label, value]) => `<div class="ph-line"><span>${escape(label)}</span><span>${escape(value)}</span></div>`).join('');
    // GHI-CHU-CHUYEN-01: chỉ đọc, mỗi ô có ghi chú một dòng.
    const written = ctx.notesOf((row.dataset.row ?? '').replace('-', ':')).map(note => `<div class="ph-line ph-noted"><span>Ghi chú<small>${escape(note.name)}</small></span>`
      + `<span>${escape(note.text)}<small>${escape(note.signed)}</small></span></div>`).join('');
    const status = statusOf(row);
    const last = labels.length - 1;
    // COT-CUOC-TAU-01: DV hải quan, Nội địa nằm trong Đơn giá: đứng ngay dưới Đơn giá, không có dấu cộng.
    const inPrice = index => Boolean(cells[index]?.classList.contains('price-part'));
    const lines = labels.map((label, index) => [label, index]).filter(([, index]) => index >= unit);
    const money = [lines[0], ...lines.filter(([, index]) => inPrice(index)), ...lines.slice(1).filter(([, index]) => !inPrice(index))].map(([label, index]) => {
      const value = index === last && status ? TAGS[status] : textOf(cells[index]);
      if (index === last) return `<div class="ph-line total"><span>${escape(label)}</span><span>${escape(value)}${/\d$/.test(value) ? ' đ' : ''}</span></div>`;
      if (index !== unit && value === '–') return '';   // phí trống: không chiếm dòng
      if (inPrice(index)) return `<div class="ph-line part"><span>trong đó ${escape(label)}</span><span>${escape(value)}</span></div>`;
      return `<div class="ph-line"><span>${escape(label)}</span><span>${escape(value.replace(/^-(?=\d)/, '−'))}</span></div>`;
    }).join('');
    const why = row.querySelector('.sheet-why')?.textContent.trim();
    const note = status === 'duyet' ? `Chuyến mới từ Sheet, chưa tính vào nợ cho tới khi duyệt${why ? ` (${why})` : ''}.`
      : status === 'khac' ? `Sheet có chuyến này nhưng chưa nối được vào sổ (${why?.replace(/^Khác Sheet:\s*/, '') || 'chưa rõ'}).`
        : [{ chua: 'Chưa có giá nên chưa tính vào nợ.', cho: 'Booking có chuyến này mà sổ chưa có, nên chưa tính vào nợ.', kiem: 'Đang chờ kiểm, chưa tính vào nợ.',
          loai: 'Đã loại, không tính vào nợ.' }[status], ...['.twice-mark', '.sheet-diff', '.gone-tag'].map(mark => row.querySelector(mark)?.dataset.note)].filter(Boolean).join(' ');
    // Màn hẹp không vẽ ô Cước tàu và ô Khác nên mỗi việc còn thiếu của Thành tiền có một dòng cam ngay dưới nó.
    const ask = row.querySelector('.ps-mark')?.dataset;
    const asks = [...(oceanMissing(row) ? [{ ask: 'Chưa trừ cước tàu', sub: 'Đang cao hơn số phải thu', sum: '' }] : []), ...(ask ? [ask] : [])]
      .map(item => `<div><span>${escape(item.ask)}${item.sub ? `<small>${escape(item.sub)}</small>` : ''}</span><b>${escape(item.sum)}</b></div>`).join('');
    const stt = textOf(cells[0]);
    return { infos: written + infos, asks, title: textOf(cells[at('Số container')]),
      sub: `${stt === '–' ? 'Phí lẻ · ' : ''}${textOf(cells[at('Ngày chuyến')])}`, money, note };
  }

  function ensureSheet() {
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'ph-sheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="ph-veil" data-ph="close"></div><div class="ph-panel" role="dialog" aria-modal="true" aria-labelledby="ph-title">'
      + '<div class="ph-grip" aria-hidden="true"></div><div class="ph-head"><h2 id="ph-title" class="ph-title"></h2><button type="button" class="ph-close" data-ph="close">Đóng</button></div><div class="ph-sub"></div><div class="ph-money"></div><div class="ph-ask" hidden></div><p class="ph-note"></p><div class="ph-info"></div><div class="ph-act" hidden></div>'
      + '<div class="ph-nav"><button type="button" data-ph="prev" aria-label="Chuyến trước"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>'
      + '<span class="ph-at" aria-live="polite"></span><button type="button" data-ph="next" aria-label="Chuyến sau"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div></div>';
    sheet.addEventListener('click', event => {
      const act = event.target.closest('[data-ph]')?.dataset.ph;
      if (act === 'close') close(true);
      else if (act === 'prev' || act === 'next') (asks ? openAsk(asks.at + (act === 'next' ? 1 : -1)) : step(act === 'next' ? 1 : -1));
    });
    // Esc đóng khung ở bất kỳ đâu khi khung đang mở (tiêu điểm có thể đã rơi về trang khi nút vừa bấm bị tắt).
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !sheet.hidden) { event.preventDefault(); event.stopPropagation(); close(true); }
    }, true);
    document.body.append(sheet);
    return sheet;
  }

  function fill(row) {
    const view = detail(row);
    const box = ensureSheet();
    box.querySelector('.ph-title').textContent = view.title;
    box.querySelector('.ph-sub').textContent = view.sub;
    box.querySelector('.ph-info').innerHTML = view.infos;
    box.querySelector('.ph-money').innerHTML = view.money;
    const note = box.querySelector('.ph-note');
    note.textContent = view.note;
    note.hidden = !view.note;
    const rows = phoneRows();
    const index = rows.indexOf(row);
    const at = asks ? asks.at : index, count = asks ? asks.rows.length : rows.length;
    // Việc làm được ngay trên điện thoại: chỉ Giữ, Xóa của chuyến booking đã bỏ. Đóng khung rồi mới làm, vì Xóa mở hộp hỏi giữa màn.
    const act = box.querySelector('.ph-act'), gone = row.querySelector('.gone-tag');
    act.replaceChildren(...((gone && ctx.goneActions?.(gone.dataset.trip))?.items ?? []).map(item => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.act = item.act; button.textContent = item.label;
      button.addEventListener('click', () => { close(true); item.run(); });
      return button;
    }));
    act.hidden = !act.children.length;
    const ask = box.querySelector('.ph-ask');
    ask.hidden = !view.asks;
    ask.innerHTML = view.asks;
    box.querySelector('.ph-at').textContent = `${asks ? 'Cần xem' : 'Chuyến'} ${at + 1}/${count}`;
    box.querySelector('.ph-nav').hidden = count < 2;
    const [prev, next] = ['prev', 'next'].map(name => box.querySelector(`[data-ph="${name}"]`));
    prev.disabled = at <= 0;
    next.disabled = at < 0 || at >= count - 1;
    if (!box.hidden && document.activeElement?.disabled) box.querySelector('.ph-close').focus();
    openKey = keyOf(row) ?? `index:${index}`;
  }

  function open(row) {
    returnFocus = row;
    fill(row);
    sheet.hidden = false;
    document.documentElement.classList.add('ph-lock');
    sheet.querySelector('.ph-close').focus();
  }

  // Mở khung của cont thứ `at` trong các cont cần xem, sang đúng tháng của cont đó trước. Không thấy hàng thì đóng khung, trả false.
  function openAsk(at) {
    const item = asks?.rows[at];
    if (!item) return false;
    openKey = null;   // hàng đang mở thuộc tháng cũ: không để lần vẽ sang tháng mới coi là mất hàng mà đóng khung
    ctx.showMonth(item.month);
    const row = root.querySelector(`tr.ph-row[data-row="${CSS.escape(item.key)}"]`);
    if (!row) { close(false); return false; }
    asks.at = at;
    row.scrollIntoView({ block: 'center' });
    if (sheet && !sheet.hidden) { returnFocus = row; fill(row); } else open(row);
    return true;
  }
  function phoneAsks(rows) {
    if (!narrow()) return false;
    asks = { rows, at: 0 };
    return openAsk(0);
  }

  function close(back) {
    asks = null;
    if (!sheet || sheet.hidden) { openKey = null; return; }
    sheet.hidden = true;
    openKey = null;
    document.documentElement.classList.remove('ph-lock');
    if (back && returnFocus?.isConnected) returnFocus.querySelector('.ph-cont')?.focus?.();
    returnFocus = null;
  }

  function step(delta) {
    const rows = phoneRows();
    const current = openKey?.startsWith('index:') ? Number(openKey.slice(6)) : rows.findIndex(row => keyOf(row) === openKey);
    const next = rows[current + delta];
    if (next) { returnFocus = next; fill(next); }
  }

  // Pha capture trên #app: chạy trước trình nghe sửa ô, xóa, duyệt của các phần khác và chặn hẳn chúng trên điện thoại.
  const intercept = event => {
    if (!narrow()) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    const row = event.target.closest?.('tr.ph-row');
    if (!row || !root.contains(row)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    open(row);
  };
  root.addEventListener('click', intercept, true);
  root.addEventListener('keydown', intercept, true);
  media?.addEventListener?.('change', () => { if (!narrow()) close(false); });

  Object.assign(ctx, { phoneAfterRender, phoneAsks });
};
