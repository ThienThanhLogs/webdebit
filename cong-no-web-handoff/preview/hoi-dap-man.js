/* Màn của bot trên trang Hỏi đáp (HOI-MAN-01 mục 4, specs/hoi-web.md): vẽ màn bộ não gửi kèm câu trả lời ở ngăn bên phải.
 * Khuôn ở tools/zalo_bot/man_khoi.py, API kiểm lại ở web/v7_hoi_man.py clean_man:
 *   bang   — bảng, bấm đầu cột để xếp (số xếp giảm dần trước, chữ xếp A→Z trước; bấm lại thì đảo).
 *   cot    — biểu đồ cột: cột 1 là nhãn, cột 2 là tiền hay số đếm; nhãn là tháng, ngày thì cột đứng theo thời gian.
 *   the_so — 1-4 thẻ số, có thể có dòng phụ ("36,1% tổng nợ · 9 khách") và tô đỏ (muc "xau").
 *   chong  — một thanh chia phần (tuổi nợ); thac — nợ đầu, tăng, giảm, nợ cuối. Vẽ ở hoi-dap-man-hinh.js.
 *   nhieu  — 2-4 khối trên xếp dọc, mỗi khối có tên riêng. Có `canh` là so sánh hai bên cạnh nhau: nửa đầu các khối cột trái,
 *            nửa sau cột phải, hai khối cùng hàng cùng loại; hai biểu đồ cột cùng hàng dùng chung một thang để so được bằng mắt.
 * Ô tiền là số nguyên đồng, hiện đủ "1.250.000 đ" qua CongNoFormat; ô trống (null) hiện "—", không phải 0. Mọi chữ gán bằng
 * textContent, không có HTML từ dữ liệu. Chỉ đọc. Cần cong-no-format.js và hoi-dap-man-hinh.js nạp trước. */
globalThis.HoiDapMan = (() => {
  'use strict';
  const F = CongNoFormat;
  const HINH = globalThis.HoiDapManHinh;
  const LOAI = { bang: 'Bảng', cot: 'Biểu đồ cột', the_so: 'Thẻ số', chong: 'Cơ cấu', thac: 'Tăng giảm', nhieu: 'Tổng hợp' };
  const KIEU = new Set(['chu', 'tien', 'so', 'ngay', 'ti_le']);
  const VAI = new Set(['dau', 'tang', 'giam', 'cuoi']);
  const ITEMS = { the_so: [1, 4], chong: [2, 6], thac: [3, 8] };
  const BLANK = '—';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const numeric = kieu => kieu === 'tien' || kieu === 'so';
  const isCell = (kieu, value) => value === null || (numeric(kieu) ? Number.isSafeInteger(value) : typeof value === 'string');
  const isValue = item => Boolean(item) && typeof item.nhan === 'string' && KIEU.has(item.kieu) && isCell(item.kieu, item.gia_tri);

  function okItems(man) {
    const [low, high] = ITEMS[man.loai];
    if (!Array.isArray(man.o) || man.o.length < low || man.o.length > high || !man.o.every(isValue)) return false;
    if (man.loai === 'the_so') return man.o.every(card => card.phu === undefined || (Array.isArray(card.phu) && card.phu.every(isValue)));
    if (man.loai === 'chong') return man.o.every(part => numeric(part.kieu) && (part.gia_tri === null || part.gia_tri >= 0));
    return man.o.every(item => VAI.has(item.vai) && item.kieu === 'tien' && item.gia_tri !== null);
  }

  /** Màn có đúng khuôn để vẽ không. API đã kiểm; ở đây chỉ chặn dữ liệu cũ hay hỏng trong sessionStorage làm vỡ trang. */
  function ok(man, nested = false) {
    if (!man || typeof man !== 'object' || typeof man.tieu_de !== 'string' || !LOAI[man.loai]) return false;
    if (man.loai === 'nhieu') {
      if (nested || !Array.isArray(man.khoi) || man.khoi.length < 2 || !man.khoi.every(block => ok(block, true))) return false;
      if (man.canh === undefined) return true;
      const half = man.khoi.length / 2;
      return man.canh === true && Number.isInteger(half) && man.khoi.every((block, i) => i >= half || block.loai === man.khoi[i + half].loai);
    }
    if (ITEMS[man.loai]) return okItems(man);
    const heads = man.cot;
    return Array.isArray(heads) && heads.length > 0 && heads.every(head => head && KIEU.has(head.kieu))
      && (man.loai !== 'cot' || heads.length === 2) && Array.isArray(man.dong)
      && man.dong.every(row => Array.isArray(row) && row.length === heads.length && row.every((cell, col) => isCell(heads[col].kieu, cell)));
  }

  function cellText(kieu, value) {
    if (value === null || value === undefined || value === '') return BLANK;
    if (kieu === 'tien') return F.full(BigInt(value));
    if (kieu === 'so') return value.toLocaleString('vi-VN');
    if (kieu === 'ti_le') return `${value}%`;
    return String(value);
  }

  /** Dòng phụ dưới tên màn: "Bảng · 12 dòng", "Biểu đồ cột · 6 thanh", "Thẻ số · 2 số", "Tổng hợp · 3 phần", "So sánh · 2 bên". */
  function ten(man) {
    if (man.loai === 'nhieu' && man.canh === true) return 'So sánh · 2 bên';
    const count = { the_so: [man.o?.length, 'số'], chong: [man.o?.length, 'phần'], thac: [man.o?.length, 'dòng'],
      nhieu: [man.khoi?.length, 'phần'] }[man.loai];
    if (count) return `${LOAI[man.loai]} · ${count[0]} ${count[1]}`;
    const shown = man.dong.length + (Number.isSafeInteger(man.con) ? man.con : 0);
    return `${LOAI[man.loai]} · ${shown.toLocaleString('vi-VN')} ${man.loai === 'cot' ? 'thanh' : 'dòng'}`;
  }

  // Khóa xếp cho ngày: "HH:MM dd/mm/yyyy", "dd/mm/yyyy", "mm/yyyy" → "yyyymmddHHMM" (thiếu phần nào thì 00).
  function dayKey(text) {
    const match = /^(?:(\d{2}):(\d{2}) )?(?:(\d{2})\/)?(\d{2})\/(\d{4})$/.exec(text);
    return match ? `${match[5]}${match[4]}${match[3] ?? '00'}${match[1] ?? '00'}${match[2] ?? '00'}` : text;
  }

  // So hai ô cùng cột; ô trống luôn xuống cuối, dù xếp chiều nào.
  function compare(kieu, a, b, down) {
    if (a === null || b === null) return (a === null) - (b === null);
    let order;
    if (numeric(kieu)) order = a < b ? -1 : a > b ? 1 : 0;
    else if (kieu === 'ngay') order = dayKey(a).localeCompare(dayKey(b));
    else order = a.localeCompare(b, 'vi', { sensitivity: 'base', numeric: true });
    return down ? -order : order;
  }

  function orderedRows(man, sort) {
    const rows = man.dong.map((row, index) => [row, index]);
    if (sort) rows.sort(([a, i], [b, j]) => compare(man.cot[sort.col].kieu, a[sort.col], b[sort.col], sort.down) || i - j);
    return rows.map(([row]) => row);
  }

  function table(man, count = man.dong.length, state = { sort: null }) {
    const wrap = el('div', 'hdm-bang-cuon');
    const grid = el('table', 'hdm-bang');
    const caption = el('caption', 'hdm-an', man.tieu_de);
    const headRow = el('tr');
    const body = el('tbody');
    const fill = () => {
      const sort = state.sort;
      body.replaceChildren(...orderedRows(man, sort).slice(0, count).map(row => {
        const line = el('tr');
        row.forEach((cell, col) => {
          const kieu = man.cot[col].kieu;
          const td = el('td', numeric(kieu) ? 'so' : kieu === 'ngay' ? 'ngay' : '', cellText(kieu, cell));
          if (cell === null) td.classList.add('trong');
          line.append(td);
        });
        return line;
      }));
      headRow.querySelectorAll('th').forEach((th, col) => {
        if (sort?.col === col) th.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending');
        else th.removeAttribute('aria-sort');
      });
    };
    man.cot.forEach((head, col) => {
      const th = el('th', numeric(head.kieu) ? 'so' : '');
      th.scope = 'col';
      const button = el('button', 'hdm-xep', head.nhan);
      button.type = 'button';
      button.title = 'Bấm để xếp theo cột này';
      button.addEventListener('click', () => {
        const sort = state.sort;
        state.sort = sort?.col === col ? { col, down: !sort.down } : { col, down: numeric(head.kieu) };
        fill();
      });
      th.append(button);
      headRow.append(th);
    });
    const head = el('thead');
    head.append(headRow);
    grid.append(caption, head, body);
    fill();
    if (!man.dong.length) wrap.append(el('p', 'hdm-trong', 'Không có dòng nào.'));
    else wrap.append(grid);
    return wrap;
  }

  // Cột đứng khi nhãn là tháng, ngày và không có số âm (khách trả dư thì giữ cột ngang, có màu riêng cho số âm).
  const upright = man => man.cot[0].kieu === 'ngay' && man.dong.length >= 2 && man.dong.every(([, value]) => value === null || value >= 0);

  /** Số lớn nhất (trị tuyệt đối) của cột số trong biểu đồ cột: độ dài thanh tính theo số này. */
  const peak = man => man.dong.reduce((max, [, value]) => {
    const size = value === null ? 0n : BigInt(Math.abs(value));
    return size > max ? size : max;
  }, 0n);

  // `scale`: thang chung khi so sánh hai biểu đồ cạnh nhau; không có thì lấy số lớn nhất của chính biểu đồ.
  function bars(man, scale) {
    if (HINH && man.kieu_ve === 'duong') return HINH.line(man, { el, cellText, scale });
    if (HINH && (man.kieu_ve === 'doc' || (!man.kieu_ve && upright(man)))) return HINH.columns(man, { el, cellText, scale });
    const list = el('ol', 'hdm-cot');
    const kieu = man.cot[1].kieu;
    const sizes = man.dong.map(([, value]) => (value === null ? null : BigInt(Math.abs(value))));
    const top = scale ?? peak(man);
    man.dong.forEach(([label, value], index) => {
      const item = el('li', value !== null && value < 0 ? 'am' : '');
      const track = el('span', 'hdm-ray');
      const fill = el('span', 'hdm-thanh');
      fill.style.width = `${sizes[index] === null ? 0 : F.barWidth(sizes[index], top)}%`;
      track.append(fill);
      track.setAttribute('aria-hidden', 'true');
      item.append(el('span', 'hdm-nhan', cellText(man.cot[0].kieu, label)), track, el('span', 'hdm-gia', cellText(kieu, value)));
      list.append(item);
    });
    list.setAttribute('aria-label', `${man.cot[0].nhan} và ${man.cot[1].nhan}`);
    return list;
  }

  function cards(man) {
    const grid = el('div', 'hdm-the');
    for (const card of man.o) {
      const box = el('div', card.muc === 'xau' ? 'hdm-o xau' : 'hdm-o');
      box.append(el('span', 'hdm-o-nhan', card.nhan), el('strong', `hdm-o-so${card.gia_tri === null ? ' trong' : ''}`, cellText(card.kieu, card.gia_tri)));
      if (card.phu?.length) box.append(el('span', 'hdm-o-phu', card.phu.map(part => `${cellText(part.kieu, part.gia_tri)} ${part.nhan}`).join(' · ')));
      grid.append(box);
    }
    return grid;
  }

  function body(man, scale) {
    const helpers = { el, cellText };
    if (man.loai === 'bang') return table(man);
    if (man.loai === 'cot') return bars(man, scale);
    if (man.loai === 'chong' && HINH) return HINH.stack(man, helpers);
    if (man.loai === 'thac' && HINH) return HINH.flow(man, helpers);
    return cards(man);
  }

  function rest(man, onMore) {
    if (!Number.isSafeInteger(man.con) || man.con <= 0) return null;
    const box = el('div');
    box.append(el('p', 'hdm-con', `Nguồn còn ${man.con.toLocaleString('vi-VN')} dòng chưa tải trong kết quả này.`));
    if (onMore) {
      const next = el('button', 'hdt-ghost', 'Tra tiếp trong cuộc hỏi');
      next.type = 'button';
      next.addEventListener('click', () => {
        onMore(man);
      });
      box.append(next);
    }
    return box;
  }

  function rowsView(man, scale) {
    const wrap = el('div');
    const controls = el('div', 'hdm-dieu-khien');
    const plot = el('div');
    const status = el('p', 'hdm-trang-thai');
    status.setAttribute('aria-live', 'polite');
    const step = man.loai === 'cot' ? 12 : 50;
    let count = Math.min(step, man.dong.length);
    let kind = man.loai;
    let style = man.kieu_ve;
    const tableState = { sort: null };
    const more = el('button', 'hdt-ghost', 'Xem tiếp');
    more.type = 'button';
    const draw = () => {
      const view = { ...man, loai: kind, kieu_ve: style, dong: orderedRows(man, tableState.sort).slice(0, count) };
      plot.replaceChildren(kind === 'bang' ? table(man, count, tableState) : body(view, scale ?? peak(man)));
      status.textContent = `Đang xem ${count}/${man.dong.length} dòng đã tải`;
      more.hidden = count >= man.dong.length;
    };
    if (man.cot.length === 2 && ['chu', 'ngay'].includes(man.cot[0].kieu) && numeric(man.cot[1].kieu)) {
      const label = el('label', '', 'Cách vẽ ');
      const select = el('select');
      for (const [value, text] of [['bang', 'Bảng'], ['ngang', 'Cột ngang'], ['doc', 'Cột đứng'], ['duong', 'Đường']]) {
        const option = el('option', '', text);
        option.value = value;
        select.append(option);
      }
      select.value = kind === 'bang' ? 'bang' : style ?? (upright(man) ? 'doc' : 'ngang');
      select.addEventListener('change', () => {
        kind = select.value === 'bang' ? 'bang' : 'cot';
        style = kind === 'cot' ? select.value : undefined;
        draw();
      });
      label.append(select);
      controls.append(label);
    }
    more.addEventListener('click', () => { count = Math.min(count + step, man.dong.length); draw(); });
    wrap.append(controls, plot, status, more);
    draw();
    return wrap;
  }

  /** Thang chung cho khối thứ `index` của màn so sánh: hai biểu đồ cột cùng hàng thì lấy số lớn hơn của cả hai. */
  function sharedScale(man, index) {
    if (man.canh !== true) return undefined;
    const half = man.khoi.length / 2;
    const pair = [man.khoi[index], man.khoi[index < half ? index + half : index - half]];
    return pair.every(block => block.loai === 'cot') ? pair.map(peak).reduce((a, b) => (a > b ? a : b)) : undefined;
  }

  /** Thân màn và dòng "còn N dòng" nếu bot cắt bớt; màn tổng hợp thì từng khối có tên riêng, xếp dọc; màn so sánh hai cột. */
  function ve(man, onMore = null) {
    const box = el('div', 'hdm');
    box.dataset.loai = man.loai;
    if (man.canh === true) {
      box.dataset.canh = '';
      box.style.setProperty('--hang', String(man.khoi.length / 2));
    }
    for (const [index, block] of (man.loai === 'nhieu' ? man.khoi : [man]).entries()) {
      const part = man.loai === 'nhieu' ? el('section', 'hdm-khoi') : box;
      if (part !== box) {
        part.dataset.loai = block.loai;
        part.append(el('h3', 'hdm-khoi-ten', block.tieu_de));
        box.append(part);
      }
      const scale = man.loai === 'nhieu' ? sharedScale(man, index) : undefined;
      part.append(block.dong ? rowsView(block, scale) : body(block, scale));
      const more = rest(block, onMore);
      if (more) part.append(more);
    }
    return box;
  }

  // Audit bot 18/12/2026 (BOT-04): câu trả lời mới không có màn thì ngăn phải vẫn giữ màn của câu trước, trông như số của câu
  // mới. Màn đang mở (`shown`, null khi ngăn đóng) không phải của câu trả lời mới nhất trong `items` thì dòng `node` dưới đầu
  // ngăn ghi rõ nó của câu hỏi nào; màn vẫn mở để đối chiếu.
  function cu(node, items, shown) {
    if (!node) return;
    const latest = items.findLast(row => row.k === 'a' && !row.error && !row.thoi);
    const old = Boolean(shown) && Boolean(latest) && latest !== shown;
    node.hidden = !old;
    if (!old) return;
    const asked = items.slice(0, items.indexOf(shown)).findLast(row => row.k === 'q')?.text ?? '';
    node.textContent = asked ? `Màn của câu hỏi trước: ${asked}` : 'Màn của câu hỏi trước';
    node.title = node.textContent;
  }

  return { ok, ve, ten, cellText, cu, LOAI };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapMan;
