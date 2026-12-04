(() => {
'use strict';
// THEO-DOI-02 (specs/theo-doi-02.md): ba tab của màn Theo dõi việc — Hôm nay · Bảng cột · Lịch sử (trang Nhật ký cũ).
// Tab đang mở ghi trên địa chỉ (#hom-nay, #bang, #lich-su) để tải lại hay gửi link vẫn đúng tab; đường cũ
// /nhat-ky-cong-viec.html (máy chủ phục vụ cùng trang này) mở tab Lịch sử. Phím ← → chuyển tab khi đang ở dải tab.
const TABS = ['hom-nay', 'bang', 'lich-su'];
const tabs = [...document.querySelectorAll('[role="tab"][data-tab]')];

function wanted() {
  const hash = location.hash.slice(1);
  if (TABS.includes(hash)) return hash;
  return location.pathname.endsWith('/nhat-ky-cong-viec.html') ? 'lich-su' : 'hom-nay';
}

function show(tab) {
  for (const button of tabs) {
    const on = button.dataset.tab === tab;
    button.setAttribute('aria-selected', on);
    button.tabIndex = on ? 0 : -1;
    document.getElementById(button.getAttribute('aria-controls')).hidden = !on;
  }
  document.body.dataset.tab = tab;
}

function pick(tab, focus) {
  history.replaceState(null, '', `#${tab}`);
  show(tab);
  if (focus) tabs.find(button => button.dataset.tab === tab).focus();
}

for (const button of tabs) {
  button.addEventListener('click', () => pick(button.dataset.tab));
  button.addEventListener('keydown', event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    pick(TABS[(TABS.indexOf(button.dataset.tab) + step + TABS.length) % TABS.length], true);
  });
}
// Link trong trang tới một tab (ví dụ "Mọi việc đã làm theo ngày: Lịch sử →" ở cột Đã lên web)
window.addEventListener('hashchange', () => show(wanted()));
show(wanted());
})();
