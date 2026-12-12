/* Thử lời dặn trước khi lưu (HOI-LOI-DAN-01, specs/hoi-loi-dan.md "Thử lời dặn trước khi lưu"): trong hộp "Lời dặn cho bot", quản lý bấm
 * "Thử với câu mẫu" để bot trả lời vài câu khó bằng lời dặn đang gõ và bằng lời dặn đang lưu; trang so đúng/sai, điểm văn phong và chữ
 * trả lời hai bên. Lần thử chạy ở bộ não (1-2 phút): trang bắt đầu bằng POST rồi hỏi GET mỗi 2 giây tới khi xong. Đóng hộp thì dừng hỏi,
 * lần thử vẫn chạy; mở lại là thấy tiếp. Hộp chính (hoi-dap-loi-dan.js) báo chữ đang gõ và chữ đang lưu qua sự kiện `hdt-ld-doi` trên
 * <dialog>. Chữ gán bằng textContent. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('hdt-ld'), opener = $('hdt-ld-mo'), box = $('hdt-ld-chu'), root = $('hdt-ld-thu');
  if (!dialog || !opener || !root || document.documentElement.dataset.role === 'user') return;
  const PATH = '/api/v7/admin/hoi-loi-dan/thu';
  const net = globalThis.CongNoNet;
  const els = { start: $('hdt-ld-thu-bat'), left: $('hdt-ld-thu-con'), note: $('hdt-ld-thu-tin'), bar: $('hdt-ld-thu-tien'),
    result: $('hdt-ld-thu-kq'), verdict: $('hdt-ld-thu-ketluan'), meta: $('hdt-ld-thu-luc'), stale: $('hdt-ld-thu-cu'), copy: $('hdt-ld-thu-chep'),
    table: $('hdt-ld-thu-bang'), swap: $('hdt-ld-thu-khac'), detail: $('hdt-ld-thu-cau'), detailTitle: $('hdt-ld-thu-cau-ten'), list: $('hdt-ld-thu-ds') };
  const FAIL = { loi: 'Lần thử bị lỗi: bot hay sổ không trả lời. Bạn bấm Thử lại.', khong_co_cau: 'Chưa dựng được câu mẫu từ sổ. Bạn thử lại sau ít phút.' };
  const MARKS = { dung: 'Đúng', khong_tra_loi: 'Chưa trả lời' };
  let seen = { saved: null, typed: '' };   // chữ đang lưu (null: chưa đọc xong) và chữ đang gõ, từ hộp chính
  let state = null;                        // trạng thái lần thử mới nhất máy chủ trả
  let posting = false;
  let timer = 0;
  let round = 0;                           // mỗi lần mở hộp một vòng: kết quả về muộn của vòng cũ thì bỏ

  const two = n => String(n).padStart(2, '0');
  const when = ms => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const num = (n, digits = 1) => n.toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const usd = nano => num(nano / 1e9, 2);
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  const running = () => posting || state?.trang_thai === 'chay';
  const average = side => (side.van_so ? num(side.van_tong / side.van_so) : '—');
  const good = row => row.diem === 'dung';

  function say(text, kind = '') {
    els.note.hidden = !text;
    els.note.textContent = text;
    if (kind) els.note.dataset.loai = kind; else delete els.note.dataset.loai;
  }

  function verdict(rows, mine) {
    const worse = rows.filter(row => good(row.luu) && !good(row.moi)).length;
    const better = rows.filter(row => !good(row.luu) && good(row.moi)).length;
    const gain = better ? `, đúng thêm ${better} câu` : '';
    if (worse) return { kind: 'xau', text: `${mine} làm sai thêm ${worse} câu${gain}: xem từng câu bên dưới.` };
    return { kind: better ? 'tot' : '', text: `${mine} không làm sai thêm câu nào${gain}.` };
  }

  function cell(side, label) {
    const node = el('div', 'hdt-ld-thu-ben');
    node.append(el('p', 'hdt-ld-thu-ben-ten', label));
    const head = el('p', 'hdt-ld-thu-nhan');
    const mark = el('span', 'hdt-ld-thu-diem', MARKS[side.diem] || 'Sai');
    mark.dataset.diem = side.diem === 'dung' ? 'dung' : side.diem === 'khong_tra_loi' ? 'chua' : 'sai';
    head.append(mark, el('span', '', side.van ? `Văn phong ${side.van}/5` : 'Chưa chấm văn phong'));
    node.append(head);
    if (side.ly_do) node.append(el('p', 'hdt-ld-thu-ly', side.ly_do));
    node.append(el('p', 'hdt-ld-thu-chu', side.tra_loi));
    return node;
  }

  function drawRows(table, rows, labels) {
    const sum = (side, key) => state.ket_qua[side][key];
    const line = (name, cells) => { const tr = el('tr'); tr.append(el('th', '', name), ...cells.map(text => el('td', '', text))); return tr; };
    const head = el('tr');
    head.append(el('th'), el('th', '', labels.luu), el('th', '', labels.moi));
    const count = side => `${sum(side, 'dung')}/${sum(side, 'so_cau')}`;
    table.replaceChildren(el('thead'), el('tbody'));
    table.tHead.append(head);
    table.tBodies[0].append(line('Trả lời đúng', [count('luu'), count('moi')]),
      line('Văn phong (1-5)', [average(state.ket_qua.luu), average(state.ket_qua.moi)]));
    // Câu hai bên khác nhau về đúng/sai nằm đầu, rồi theo thứ tự cũ.
    const differs = row => good(row.luu) !== good(row.moi);
    const sorted = [...rows].sort((a, b) => Number(differs(b)) - Number(differs(a)));
    els.list.replaceChildren(...sorted.map(row => {
      const item = el('li');
      if (differs(row)) item.dataset.khac = '1';
      const pair = el('div', 'hdt-ld-thu-hai');
      pair.append(cell(row.luu, labels.luu), cell(row.moi, labels.moi));
      item.append(el('p', 'hdt-ld-thu-hoi', row.cau), pair);
      return item;
    }));
    els.detailTitle.textContent = `Xem từng câu (${rows.length})`;
  }

  function drawResult() {
    const result = state?.trang_thai === 'xong' ? state.ket_qua : null;
    els.result.hidden = !result;
    if (!result) return;
    const labels = { luu: state.luu ? 'Đang lưu' : 'Không có lời dặn', moi: state.chu ? 'Đang gõ' : 'Không có lời dặn' };
    const found = verdict(result.cau, state.chu ? 'Lời dặn mới' : 'Bỏ lời dặn');
    els.verdict.textContent = found.text;
    if (found.kind) els.verdict.dataset.loai = found.kind; else delete els.verdict.dataset.loai;
    els.meta.textContent = `Lần thử lúc ${when(state.luc)}, ${state.nguoi} · tốn khoảng ${usd(state.chi_phi_nano)} USD`;
    const other = result.moi.khac_bo + result.luu.khac_bo;
    els.swap.hidden = !other;
    els.swap.textContent = `${other} câu do bộ trả lời cũ trả lời thay (Hermes đang bận): số này kém tin, thử lại khi bot rảnh.`;
    drawRows(els.table, result.cau, labels);
  }

  function sync() {
    const ready = seen.saved !== null && state !== null;
    const left = state ? state.con_lai : 0;
    els.start.disabled = !ready || running() || left < 1 || seen.typed === seen.saved;
    els.start.textContent = running() ? 'Đang thử…' : 'Thử với câu mẫu';
    els.left.textContent = state ? `Còn ${left}/${state.tran} lần thử hôm nay, mỗi lần khoảng ${num(state.uoc_nano / 1e9, 1)} USD.` : '';
    const stale = state?.trang_thai === 'xong' && state.chu !== seen.typed;
    els.stale.hidden = !stale;
    els.bar.hidden = state?.trang_thai !== 'chay';
    if (state?.trang_thai === 'chay') {
      els.bar.max = Math.max(state.tong, 1);
      els.bar.value = state.xong;
      say(state.tong ? `Đang thử: ${state.xong}/${state.tong} câu…` : 'Đang dựng câu mẫu từ sổ…');
    } else if (state?.trang_thai === 'loi') {
      say(FAIL[state.loi_thu] || FAIL.loi, 'loi');
    } else if (els.note.dataset.loai !== 'loi') {
      say('');
    }
  }

  function take(body, mine) {
    if (mine !== round) return false;
    const finished = state?.trang_thai === 'chay' && body.trang_thai === 'xong';
    state = body;
    drawResult();
    sync();
    // Kết quả nằm dưới ô gõ, ngoài tầm nhìn của hộp thấp: vừa thử xong thì cuộn tới khối.
    if (finished) root.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return true;
  }

  async function poll(mine) {
    clearTimeout(timer);
    if (mine !== round || state?.trang_thai !== 'chay') return;
    timer = setTimeout(async () => {
      try {
        if (take(await net.fetchJson(PATH, { what: 'kết quả thử lời dặn' }), mine)) poll(mine);
      } catch (error) {
        if (mine === round) say(net.messageOf(error, 'Chưa đọc được kết quả lần thử. Bạn đóng hộp rồi mở lại để xem tiếp.'), 'loi');
      }
    }, Number(root.dataset.poll) || 2000);
  }

  async function open() {
    const mine = ++round;
    clearTimeout(timer);
    state = null;
    say('');
    drawResult();
    sync();
    try {
      if (take(await net.fetchJson(PATH, { what: 'lần thử lời dặn' }), mine)) poll(mine);
    } catch (error) {
      if (mine === round) say(net.messageOf(error, 'Chưa đọc được lần thử lời dặn. Bạn mở lại sau ít phút.'), 'loi');
    }
  }

  els.start.addEventListener('click', async () => {
    const mine = round;
    posting = true;
    say('Đang bắt đầu…');
    sync();
    try {
      const body = await net.postJson(PATH, { chu: box.value }, { what: 'lần thử lời dặn' });
      posting = false;
      if (take(body, mine)) poll(mine);
    } catch (error) {
      posting = false;
      say(net.messageOf(error, 'Chưa bắt đầu thử được. Bạn bấm Thử lại.'), 'loi');
      sync();
    }
  });
  els.copy.addEventListener('click', () => {
    box.value = state.chu;
    box.dispatchEvent(new Event('input'));   // hộp chính cập nhật đếm chữ và nút Lưu
    box.focus();
  });
  dialog.addEventListener('hdt-ld-doi', event => { seen = event.detail; sync(); });
  dialog.addEventListener('close', () => { round += 1; clearTimeout(timer); });
  opener.addEventListener('click', open);
})();
