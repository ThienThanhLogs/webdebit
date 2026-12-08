/* Phần của quản lý trên trang Hỏi đáp (HOI-MAN-01 mục 8, người dùng chọn 7/12/2026): ô chọn mức model cho câu sau, như ô chọn
 * model của Claude Code, và dòng chi phí dưới mỗi câu trả lời (tiền câu đó, đã tiêu hôm nay trên trần ngày của bot).
 *
 * Chỉ quản lý thấy: trang của người dùng có thẻ <html data-role="user"> (QUYEN-01), và API cũng bỏ mức model, chi phí của người
 * dùng. Mức chọn giữ trong localStorage của máy này, mặc định "Thường" (bộ trả lời đang bật, không gửi gì thêm). "Nhanh" và "Kỹ"
 * đi bộ trả lời gọi thẳng Anthropic với Haiku 5.5 hay Opus 5.5 (Hermes chỉ chạy một model). Số tiền là nano-USD, gán bằng
 * textContent. Nạp trước hoi-dap-trang.js; hoi-dap-chung.js đọc `muc()` lúc gửi câu. */
globalThis.HoiDapQuanLy = (() => {
  'use strict';
  const KEY = 'hoi-dap-muc';
  const NANO = 1e9;
  const MAX_NANO = 1e15;
  const TIERS = [
    { id: '', ten: 'Thường', model: 'Sonnet 5.5', mo: 'Thường: Sonnet 5.5, như mọi khi' },
    { id: 'nhanh', ten: 'Nhanh', model: 'Haiku 5.5', mo: 'Nhanh: Haiku 5.5, rẻ và nhanh, hợp câu đơn giản' },
    { id: 'ky', ten: 'Kỹ', model: 'Opus 5.5', mo: 'Kỹ: Opus 5.5, chậm hơn và đắt gấp đôi Thường, cho câu khó' },
  ];
  const NAMES = { 'claude-haiku-5-5': 'Haiku 5.5', 'claude-sonnet-5-5': 'Sonnet 5.5', 'claude-opus-5-5': 'Opus 5.5' };
  const admin = () => document.documentElement.dataset.role !== 'user';
  const known = id => TIERS.some(tier => tier.id && tier.id === id);

  // Mức đang chọn để gửi kèm câu hỏi: 'nhanh', 'ky', hay null ("Thường", hay không phải quản lý).
  function muc() {
    if (!admin()) return null;
    try {
      const saved = localStorage.getItem(KEY);
      return known(saved) ? saved : null;
    } catch {
      return null;   // localStorage bị tắt: luôn "Thường"
    }
  }

  function save(id) {
    try {
      if (known(id)) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY);
    } catch { /* bị tắt: chọn chỉ giữ tới khi tải lại trang */ }
  }

  // Ô chọn mức, đặt sau chip "Chỉ xem sổ" ở hàng dưới ô gõ. Không phải quản lý thì không vẽ gì.
  function gan(row) {
    if (!admin() || !row || row.querySelector('.hdt-muc')) return null;
    const label = document.createElement('label');
    label.className = 'hdt-an';
    label.htmlFor = 'hdt-muc';
    label.textContent = 'Mức model cho câu sau';
    const select = document.createElement('select');
    select.id = 'hdt-muc';
    select.className = 'hdt-muc';
    for (const tier of TIERS) {
      const option = document.createElement('option');
      option.value = tier.id;
      option.textContent = `${tier.ten} · ${tier.model}`;
      select.append(option);
    }
    let current = null;
    try { current = localStorage.getItem(KEY); } catch { /* bị tắt */ }
    select.value = known(current) ? current : '';
    const describe = () => { select.title = TIERS.find(tier => tier.id === select.value)?.mo ?? ''; };
    describe();
    select.addEventListener('change', () => { save(select.value); describe(); });
    const chip = row.querySelector('.hdt-chip');
    if (chip) chip.after(label, select); else row.prepend(label, select);
    return select;
  }

  // `chi_phi` máy chủ gửi → { cau, hom_nay, tran, model } đúng khuôn, hay null (không vẽ).
  function sach(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const fits = key => Number.isInteger(raw[key]) && raw[key] >= 0 && raw[key] <= MAX_NANO;
    if (!fits('cau') || !fits('hom_nay') || !fits('tran') || typeof raw.model !== 'string') return null;
    return { cau: raw.cau, hom_nay: raw.hom_nay, tran: raw.tran, model: raw.model };
  }

  const usd = (nano, digits) => (nano / NANO).toLocaleString('vi-VN', { minimumFractionDigits: digits, maximumFractionDigits: digits });

  // Dòng chi phí: "Opus 5.5 · câu này 0,031 USD · hôm nay 1,24/10 USD". Câu dưới 0,001 USD vẫn ghi 0,000 để thấy là có tính.
  function dong(cost) {
    const line = document.createElement('span');
    line.className = 'hdt-chi-phi';
    const name = NAMES[cost.model] ?? '';
    line.textContent = `${name ? `${name} · ` : ''}câu này ${usd(cost.cau, 3)} USD · hôm nay ${usd(cost.hom_nay, 2)}/${usd(cost.tran, 0)} USD`;
    line.title = 'Tiền model của câu này (cả phần đọc ảnh nếu có) và tiền bot đã dùng hôm nay trên trần ngày. Chỉ quản lý thấy.';
    return line;
  }

  return { muc, gan, sach, dong, TIERS };
})();
