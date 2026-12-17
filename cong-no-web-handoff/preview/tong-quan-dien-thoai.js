/* Tổng quan trên điện thoại: dải "đang lọc gì" (AUDIT-UX-1217) và nút gập nhóm hạn trả ở thẻ Còn phải thu (DASH-10). Màn hẹp không đủ chỗ cho nhãn phạm vi cạnh tên từng khối, nên mọi
 * bộ lọc đang bật nằm một hàng, ghim ở mép trên khi cuộn; bấm viên nào thì bỏ lọc đó. Tháng có chỗ bỏ riêng ở ô chọn tháng. Màn rộng
 * ẩn dải này bằng CSS.
 *
 *   const strip = TongQuanDienThoai.create({ root, names, drop });
 *   names() → [['tier', 'Chưa đến hạn'], …]; drop(['tier', …]) bỏ các lọc đó rồi vẽ lại; strip.paint() sau mỗi lần vẽ.
 */
globalThis.TongQuanDienThoai = (() => {
  'use strict';
  const { esc } = CongNoFormat;
  const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function create({ root, names, drop }) {
    const bar = document.createElement('div');
    bar.className = 'dt-filters';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Đang lọc');
    root.before(bar);
    // Nút gập thêm vào sau mỗi lần vẽ vì thẻ được vẽ lại; `unfolded` giữ hàng nào đang mở. data-tip rỗng: chạm nút không bật chú thích của hàng.
    const unfolded = new Set();
    function folds() {
      for (const [key, name] of [['in', 'trong hạn'], ['late', 'quá hạn']]) {
        const row = root.querySelector(`.brk>.${key}`);
        if (!row) continue;
        const button = row.querySelector('.brk-more') ?? row.appendChild(Object.assign(document.createElement('button'), { type: 'button', className: 'brk-more' }));
        Object.assign(button.dataset, { fold: key, tip: '' });
        button.setAttribute('aria-expanded', String(unfolded.has(key)));
        button.setAttribute('aria-label', `Các nhóm ${name}`);
      }
    }
    root.addEventListener('click', event => {
      const key = event.target.closest?.('.brk-more')?.dataset.fold;
      if (!key) return;
      if (!unfolded.delete(key)) unfolded.add(key);
      folds();
    });
    bar.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      drop(button.dataset.drop === 'all' ? names().map(([key]) => key) : [button.dataset.drop]);
      bar.querySelector('button')?.focus({ preventScroll: true });   // viên vừa bấm đã mất, con trỏ sang viên còn lại
    });
    function paint() {
      folds();
      const on = names();
      bar.hidden = !on.length;
      bar.innerHTML = on.map(([key, name]) => `<button type="button" data-drop="${key}" aria-label="Bỏ lọc ${esc(name)}">${esc(name)}${CLOSE}</button>`).join('')
        + (on.length > 1 ? '<button type="button" class="all" data-drop="all">Bỏ hết</button>' : '');
      // Tiêu đề bảng ghim dưới dải này.
      root.style.setProperty('--dt-filters', `${bar.offsetHeight}px`);
    }
    return { paint };
  }
  return { create };
})();
