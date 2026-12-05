/* Màn của bot trên trang Hỏi đáp (HOI-MAN-01 mục 4, specs/hoi-web.md): vẽ màn bộ não gửi kèm câu trả lời ở ngăn bên phải.
 * Ba loại, khuôn ở tools/zalo_bot/man.py, API kiểm lại ở web/v7_hoi.py clean_man:
 *   bang   — bảng, bấm đầu cột để xếp (số xếp giảm dần trước, chữ xếp A→Z trước; bấm lại thì đảo).
 *   cot    — biểu đồ cột ngang: cột 1 là nhãn (tên, tháng), cột 2 là tiền hay số đếm.
 *   the_so — 1-4 thẻ số.
 * Ô tiền là số nguyên đồng, hiện đủ "1.250.000 đ" qua CongNoFormat; ô trống (null) hiện "—", không phải 0. Mọi chữ gán bằng
 * textContent, không có HTML từ dữ liệu. Chỉ đọc. Cần cong-no-format.js nạp trước. */
globalThis.HoiDapMan = (() => {
  'use strict';
  const F = CongNoFormat;
  const LOAI = { bang: 'Bảng', cot: 'Biểu đồ cột', the_so: 'Thẻ số' };
  const KIEU = new Set(['chu', 'tien', 'so', 'ngay']);
  const BLANK = '—';

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const numeric = kieu => kieu === 'tien' || kieu === 'so';
  const isCell = (kieu, value) => value === null || (numeric(kieu) ? Number.isSafeInteger(value) : typeof value === 'string');

  /** Màn có đúng khuôn để vẽ không. API đã kiểm; ở đây chỉ chặn dữ liệu cũ hay hỏng trong sessionStorage làm vỡ trang. */
  function ok(man) {
    if (!man || typeof man !== 'object' || typeof man.tieu_de !== 'string' || !LOAI[man.loai]) return false;
    if (man.loai === 'the_so') return Array.isArray(man.o) && man.o.length > 0 && man.o.every(card => card && KIEU.has(card.kieu) && isCell(card.kieu, card.gia_tri));
    const heads = man.cot;
    return Array.isArray(heads) && heads.length > 0 && heads.every(head => head && KIEU.has(head.kieu))
      && (man.loai !== 'cot' || heads.length === 2) && Array.isArray(man.dong)
      && man.dong.every(row => Array.isArray(row) && row.length === heads.length && row.every((cell, col) => isCell(heads[col].kieu, cell)));
  }

  function cellText(kieu, value) {
    if (value === null || value === undefined || value === '') return BLANK;
    if (kieu === 'tien') return F.full(BigInt(value));
    if (kieu === 'so') return value.toLocaleString('vi-VN');
    return String(value);
  }

  /** Dòng phụ dưới tên màn: "Bảng · 12 dòng", "Biểu đồ cột · 6 thanh", "Thẻ số · 2 số". */
  function ten(man) {
    if (man.loai === 'the_so') return `${LOAI.the_so} · ${man.o.length} số`;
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

  function table(man) {
    const wrap = el('div', 'hdm-bang-cuon');
    const grid = el('table', 'hdm-bang');
    const caption = el('caption', 'hdm-an', man.tieu_de);
    const headRow = el('tr');
    const body = el('tbody');
    let sort = null;   // { col, down }; null là thứ tự bot gửi
    const fill = () => {
      const rows = man.dong.map((row, index) => [row, index]);
      if (sort) rows.sort(([a, i], [b, j]) => compare(man.cot[sort.col].kieu, a[sort.col], b[sort.col], sort.down) || i - j);
      body.replaceChildren(...rows.map(([row]) => {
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
        sort = sort?.col === col ? { col, down: !sort.down } : { col, down: numeric(head.kieu) };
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

  function bars(man) {
    const list = el('ol', 'hdm-cot');
    const kieu = man.cot[1].kieu;
    const sizes = man.dong.map(([, value]) => (value === null ? null : BigInt(Math.abs(value))));
    const top = sizes.reduce((max, size) => (size !== null && size > max ? size : max), 0n);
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
      const box = el('div', 'hdm-o');
      box.append(el('span', 'hdm-o-nhan', card.nhan), el('strong', `hdm-o-so${card.gia_tri === null ? ' trong' : ''}`, cellText(card.kieu, card.gia_tri)));
      grid.append(box);
    }
    return grid;
  }

  /** Thân màn (bảng, cột hay thẻ) và dòng "còn N dòng" nếu bot cắt bớt. */
  function ve(man) {
    const box = el('div', 'hdm');
    box.dataset.loai = man.loai;
    box.append(man.loai === 'bang' ? table(man) : man.loai === 'cot' ? bars(man) : cards(man));
    if (man.loai !== 'the_so' && Number.isSafeInteger(man.con) && man.con > 0) {
      box.append(el('p', 'hdm-con', `Còn ${man.con.toLocaleString('vi-VN')} dòng nữa không lên màn. Mở trang để xem hết.`));
    }
    return box;
  }

  return { ok, ve, ten, cellText, LOAI };
})();
if (typeof module !== 'undefined') module.exports = globalThis.HoiDapMan;
