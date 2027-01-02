/* Những gì màn của lõi nhập liệu nói ngoài ô (NHAP-LIEU-01): khay "Chưa vào ô nào" và nút đếm ở dòng tổng, băng "đang dừng" trên bảng, và các dòng còn
   số chưa lưu cho lọc Cần xử lý. so-khach-v7-loi-dom.js dựng và gọi; hàm của phần khác (veChan, feeClear) nó đưa vào. */
const SoKhachV7LoiDongTong = (() => {
  'use strict';
  const { DUNG } = typeof SoKhachV7LoiO === 'undefined' ? require('./so-khach-v7-loi-o.js') : SoKhachV7LoiO;
  const SHOWN = 8;   // nêu từng ấy số (xuống dòng hai), còn lại đếm

  function tao({ root, s, card, shownMonth, button, escape, fmt, typeName, domRow, ten, boDo, veChan, feeClear, chuyenDi }) {
    const amount = value => (/^-?\d+$/.test(value) ? fmt(value) : value);

    function paintFoot() {
      const box = card(), note = box?.querySelector('.subtotal-note');
      if (!note) return;
      const month = shownMonth(), list = s.notices.filter(x => x.kind === 'chua-vao-o' || x.kind === 'chua-xoa'), waiting = s.outbox.filter(c => c.state === 'ask');
      const what = ({ tu: { col }, loai }) => (col === 'price' ? 'đơn giá' : col === 'date' ? 'ngày' : col.startsWith('line:') ? 'phụ phí' : typeName(col === 'other' ? `fee:${loai}` : col));   // khoản thêm ở ô Khác: tên loại của nó
      const from = x => {
        if (!x.tu) return '';
        const name = ten.get(x.tu.row);
        return `${what(x)} của ${name ? `chuyến ${name}` : 'một dòng đã rời bảng'}${x.code === 'ROW_MOVED' ? ', vừa chuyển tháng' : ''}`;
      };
      const chip = x => (x.kind === 'chua-xoa' ? `<span>Chưa xóa ${escape(from(x))}</span>` : button('so', x.id, escape(amount(x.value)), ` title="${escape(from(x) || 'Bấm để đưa vào ô đang chọn')}"`))
        + button('bo', x.id, '×', ` aria-label="Bỏ số ${escape(x.value === null ? '' : amount(x.value))}"`);
      // Bớt số cho vừa dòng thì rê chuột vẫn đọc được đủ: số chưa vào sổ không bị gộp mất.
      const full = `Chưa vào ô nào: ${[...list.filter(x => x.value !== null).map(x => x.value), ...s.loose ? [s.loose] : []].map(amount).join(', ')}`;
      const words = some => (list.length || s.loose ? `<span class="odd-extra" role="status"${list.length > some ? ` title="${escape(full)}"` : ''}>Chưa vào ô nào:${list.slice(0, some).map(chip).join(' ')}`
        + `${list.length > some ? ` ${some ? 'và ' : ''}${list.length - some} số${some ? ' khác' : ''}` : ''}${s.loose ? ` <span class="loi-dang-go">${escape(amount(s.loose))}</span>` : ''}</span>` : '');
      const prices = waiting.filter(c => c.addr.col === 'price').length, empty = waiting.filter(c => c.value === null && c.addr.col !== 'price'), typed = waiting.length - prices - empty.length;
      // Một ô gộp nhiều khoản thì đếm đủ khoản sẽ xóa.
      const voids = empty.reduce((sum, c) => sum + (feeClear(c.addr.row, c.addr.col.slice(4))?.count ?? 1), 0);
      const count = [prices && `${prices} giá chưa ghi`, typed && `${typed} phí chưa ghi`, voids && `${voids} khoản chờ xóa`].filter(Boolean).join(' · ');
      // Hết chuyến, hay hàng sổ không nhận số: câu như trang hôm nay. Có số chưa biết của ô nào thì nêu hết ở khay, bấm được.
      const o = s.active, khay = list.some(x => !x.giay || x.giay.month !== month && chuyenDi(x.giay.month)) || (s.loose && (s.cho || !o));
      if (!khay) {
        note.querySelector('.loi-cuoi')?.remove();
        const noi = list.map(x => ({ ...x.giay, value: x.value })), dung = o?.row === DUNG;
        if (s.loose) noi.push({ month, row: dung ? null : o.row, col: dung ? s.het?.col ?? 'price' : o.col, end: dung && Boolean(s.het?.end), value: s.loose });
        const said = veChan(note, noi.filter(x => x.month === month).map(x => ({ ...x, row: x.row && domRow(x.row) })), count);
        box.classList.toggle('has-stop', said || dung);
        return;
      }
      note.querySelector('.odd-end:not(.loi-cuoi)')?.remove();
      const html = some => words(some) + (count ? `<button type="button" class="odd-count">${count}</button>` : '');
      const source = html(SHOWN);
      let end = note.querySelector('.loi-cuoi');
      if ((end?.source ?? '') !== source) {
        if (!end) { note.insertAdjacentHTML('beforeend', '<span class="odd-end loi-cuoi"></span>'); end = note.lastElementChild; }
        end.source = source;
        // Không vừa một dòng thì xuống dòng hai (.two), không vừa hai dòng nữa mới nêu bớt số, sau cùng chỉ đếm.
        const fits = said => !said || said.scrollWidth <= said.clientWidth + 1 && said.scrollHeight <= 56;
        for (let some = SHOWN; some >= 0; some -= 1) {
          end.innerHTML = html(some);
          end.classList.remove('two');
          const said = end.querySelector('.odd-extra');
          if (fits(said)) break;
          end.classList.add('two');
          if (fits(said)) break;
        }
        if (end.classList.contains('two')) end.querySelector('.odd-extra').title = full;   // đã xuống dòng thì rê chuột vẫn đọc liền một mạch
        if (!source) end.remove();
      }
      box.classList.toggle('has-stop', source !== '' || s.active?.row === DUNG);
    }

    const dangDung = c => c.state === 'wait' && (s.chan.has('tat') || s.chan.has(c.saw.month));
    // Dòng còn số chưa lưu (bị từ chối, đang dừng, chữ sai bỏ lại): là việc phải làm, lọc Cần xử lý không giấu và viên tháng đếm (spec lõi mục 10 điểm 12).
    function loiChuaLuu() {
      const rows = new Map([...s.notices.filter(x => x.kind === 'xung-dot').map(x => [x.addr.row, x.thang]), ...s.outbox.filter(dangDung).map(c => [c.addr.row, c.saw.month]),
        ...[...boDo.values()].map(({ addr }) => [addr.row, s.thang.get(addr.row)])]);
      return [...rows].map(([row, month]) => ({ key: domRow(row), month }));
    }

    function paintStopped() {
      root.querySelector('.loi-dung')?.remove();
      const held = s.outbox.filter(dangDung);
      if (!s.chan.size || !card()) return;
      const why = s.chan.has('tat') ? 'hết phiên hoặc không còn quyền ghi' : `tháng ${[...s.chan.keys()].map(month => Number(month.slice(-2))).join(', ')} đang khóa`;
      card().insertAdjacentHTML('beforebegin', `<div class="loi-dung" role="alert">Chưa lưu ${held.length} số: ${why}. ${button('tiep', '', 'Gửi tiếp')}</div>`);
    }

    return { paintFoot, paintStopped, loiChuaLuu };
  }

  return { tao };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SoKhachV7LoiDongTong;
